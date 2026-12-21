import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  CameraPreset,
  CustomGeometryData,
  EditSubMode,
  EditorMode,
  MeshStats,
  SceneLightData,
  SceneObjectData,
  SculptBrushType,
  ShadingMode,
  TransformSpace,
  TransformTool,
  Vec3,
  WorldSettings,
} from '../types/studio';
import {
  applyModifierStack,
  applySculptBrush,
  createPrimitiveGeometry,
  deserializeGeometryData,
  extractUniqueVertices,
  getMeshStats,
  serializeGeometryData,
} from '../engine/geometryOps';
import { sampleObjectTransformAtFrame } from '../engine/sceneModel';

export interface ViewportHandle {
  setCameraPreset: (preset: CameraPreset) => void;
  focusObject: (id: string) => void;
  capturePNG: (scale?: number) => string | null;
  getExportScene: () => THREE.Group | null;
  getBaseGeometryForObject: (id: string) => THREE.BufferGeometry | null;
  getEffectiveGeometryForObject: (id: string) => THREE.BufferGeometry | null;
  getLiveObjectTransform: (id: string) => { position: Vec3; rotation: Vec3; scale: Vec3 } | null;
}

interface Viewport3DProps {
  objects: SceneObjectData[];
  lights: SceneLightData[];
  world: WorldSettings;
  selectedId: string | null;
  mode: EditorMode;
  editSubMode: EditSubMode;
  tool: TransformTool;
  space: TransformSpace;
  shading: ShadingMode;
  sculptBrush: SculptBrushType;
  sculptRadius: number;
  sculptStrength: number;
  selectedFaces: number[];
  selectedVertexIndex: number | null;
  currentFrame: number;
  isPlaying: boolean;
  startFrame: number;
  endFrame: number;
  fps: number;
  onSelectObject: (id: string | null) => void;
  onObjectTransform: (id: string, position: Vec3, rotation: Vec3, scale: Vec3, commit: boolean) => void;
  onToggleFaceSelection: (faceIndex: number, additive: boolean) => void;
  onSelectVertex: (vertexIndex: number | null, vertexLocalPos: Vec3 | null) => void;
  onCommitCustomGeometry: (id: string, data: CustomGeometryData) => void;
  onFrameAdvance: (nextFrame: number) => void;
  onStatsChange: (sceneStats: MeshStats, selectedStats: MeshStats | null) => void;
  hdrEnvTexture?: THREE.DataTexture | null;
}

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.45)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.18)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildGeometrySignature(obj: SceneObjectData): string {
  const customLen = obj.customGeometry ? obj.customGeometry.positions.length : 0;
  const colLen = obj.customGeometry?.colors ? obj.customGeometry.colors.length : 0;
  const colSample = obj.customGeometry?.colors
    ? `${colLen}:${Math.round((obj.customGeometry.colors[0] ?? 0) * 255)}:${Math.round(
        (obj.customGeometry.colors[Math.floor(colLen / 2)] ?? 0) * 255
      )}`
    : '0';
  const customHash = obj.customGeometry
    ? `${customLen}:${Math.round((obj.customGeometry.positions[0] ?? 0) * 1000)}:${Math.round(
        (obj.customGeometry.positions[Math.floor(customLen / 2)] ?? 0) * 1000
      )}:${Math.round((obj.customGeometry.positions[customLen - 1] ?? 0) * 1000)}:${colSample}`
    : 'none';
  return `${obj.kind}|${JSON.stringify(obj.params ?? {})}|${JSON.stringify(obj.modifiers)}|${customHash}`;
}

export const Viewport3D = React.forwardRef<ViewportHandle, Viewport3DProps>((props, ref) => {
  const {
    objects,
    lights,
    world,
    selectedId,
    mode,
    editSubMode,
    tool,
    space,
    shading,
    selectedFaces,
    selectedVertexIndex,
    currentFrame,
    isPlaying,
    onStatsChange,
    hdrEnvTexture,
  } = props;
  const { t } = useI18n();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Store latest props in refs so the WebGL lifecycle mounts exactly once
  const propsRef = useRef(props);
  propsRef.current = props;

  // Track objects manually moved/edited on the current frame so keyframes don't snap them back
  const editedAtFrameRef = useRef<{ frame: number; ids: Set<string> }>({
    frame: props.currentFrame,
    ids: new Set(),
  });
  const prevFrameRef = useRef<number>(props.currentFrame);
  const prevTransformSigRef = useRef<Map<string, string>>(new Map());

  // Imperative Three.js refs
  const engineRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    transformControls: TransformControls;
    transformHelper: THREE.Object3D;
    objectsRoot: THREE.Group;
    lightsRoot: THREE.Group;
    helpersRoot: THREE.Group;
    gridHelper: THREE.GridHelper;
    axesHelper: THREE.AxesHelper;
    contactShadow: THREE.Mesh;
    hemiLight: THREE.HemisphereLight;
    selectionBox: THREE.LineSegments;
    editWireframe: THREE.LineSegments;
    editFaceHighlight: THREE.Mesh;
    editVertices: THREE.Points;
    sculptCursor: THREE.Mesh;
    meshMap: Map<string, THREE.Mesh>;
    baseGeoMap: Map<string, THREE.BufferGeometry>;
    geoSigMap: Map<string, string>;
    lightHelperMap: Map<string, THREE.Object3D>;
    uniqueVertsCache: THREE.Vector3[];
    isSoftwareGl: boolean;
    requestRender: () => void;
    cameraGoal: { pos: THREE.Vector3; target: THREE.Vector3 } | null;
    isDraggingGizmo: boolean;
    texCache: Map<string, THREE.Texture>;
    defaultEnvTex: THREE.Texture | null;
    activeHdrEnvTex: THREE.Texture | null;
  } | null>(null);

  const buildMaterialForObject = (
    obj: SceneObjectData,
    shading: ShadingMode,
    isSoftwareGl: boolean,
    hasVertexColors = false
  ): THREE.Material => {
    const m = obj.material;
    if (shading === 'wireframe') {
      return new THREE.MeshBasicMaterial({
        color: '#c9d1dc',
        wireframe: true,
        side: THREE.DoubleSide,
      });
    }
    if (shading === 'normals') {
      return new THREE.MeshNormalMaterial({
        flatShading: m.flatShading,
        side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
      });
    }
    if (shading === 'xray') {
      return new THREE.MeshBasicMaterial({
        color: m.color,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
    }
    if (shading === 'solid') {
      return new THREE.MeshStandardMaterial({
        color: '#b8bec8',
        roughness: 0.56,
        metalness: 0.08,
        flatShading: m.flatShading,
        wireframe: m.wireframe,
        side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
      });
    }

    const eng = engineRef.current;
    let map: THREE.Texture | null = null;
    if (m.mapDataUrl && eng) {
      const flipY = m.mapFlipY ?? true;
      const cacheKey = `${m.mapDataUrl}::${flipY ? 1 : 0}`;
      map = eng.texCache.get(cacheKey) ?? null;
      if (!map) {
        const loader = new THREE.TextureLoader();
        map = loader.load(m.mapDataUrl, () => {
          eng.requestRender();
        });
        map.flipY = flipY;
        map.colorSpace = THREE.SRGBColorSpace;
        map.wrapS = THREE.RepeatWrapping;
        map.wrapT = THREE.RepeatWrapping;
        map.name = m.mapName ?? 'texture';
        eng.texCache.set(cacheKey, map);
      }
    }

    let normalMap: THREE.Texture | null = null;
    if (m.normalMapDataUrl && eng) {
      const flipY = m.normalMapFlipY ?? true;
      const cacheKey = `${m.normalMapDataUrl}::${flipY ? 1 : 0}`;
      normalMap = eng.texCache.get(cacheKey) ?? null;
      if (!normalMap) {
        const loader = new THREE.TextureLoader();
        normalMap = loader.load(m.normalMapDataUrl, () => {
          eng.requestRender();
        });
        normalMap.flipY = flipY;
        normalMap.colorSpace = THREE.NoColorSpace;
        normalMap.wrapS = THREE.RepeatWrapping;
        normalMap.wrapT = THREE.RepeatWrapping;
        normalMap.name = m.normalMapName ?? 'normal_map';
        eng.texCache.set(cacheKey, normalMap);
      }
    }

    const usePhysical = m.clearcoat > 0 || m.transmission > 0;
    if (usePhysical) {
      return new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(m.color),
        vertexColors: hasVertexColors,
        map,
        normalMap,
        roughness: m.roughness,
        metalness: m.metalness,
        emissive: new THREE.Color(m.emissive),
        emissiveIntensity: m.emissiveIntensity,
        clearcoat: m.clearcoat,
        clearcoatRoughness: 0.12,
        transmission: isSoftwareGl ? 0 : m.transmission,
        ior: 1.5,
        thickness: 0.8,
        transparent: m.opacity < 0.99 || (isSoftwareGl && m.transmission > 0.1),
        opacity: isSoftwareGl && m.transmission > 0.1 ? Math.min(m.opacity, 0.42) : m.opacity,
        wireframe: m.wireframe,
        flatShading: m.flatShading,
        side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
      });
    }

    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(m.color),
      vertexColors: hasVertexColors,
      map,
      normalMap,
      roughness: m.roughness,
      metalness: m.metalness,
      emissive: new THREE.Color(m.emissive),
      emissiveIntensity: m.emissiveIntensity,
      transparent: m.opacity < 0.99,
      opacity: m.opacity,
      wireframe: m.wireframe,
      flatShading: m.flatShading,
      side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    });
  };

  useImperativeHandle(ref, () => ({
    setCameraPreset(preset: CameraPreset) {
      const eng = engineRef.current;
      if (!eng) return;
      const target = new THREE.Vector3(0, 0.85, 0);
      let pos = new THREE.Vector3(5.6, 3.8, 6.2);
      switch (preset) {
        case 'front':
          pos = new THREE.Vector3(0, 1.0, 8.2);
          break;
        case 'back':
          pos = new THREE.Vector3(0, 1.0, -8.2);
          break;
        case 'left':
          pos = new THREE.Vector3(-8.2, 1.0, 0);
          break;
        case 'right':
          pos = new THREE.Vector3(8.2, 1.0, 0);
          break;
        case 'top':
          pos = new THREE.Vector3(0, 9.6, 0.05);
          break;
        case 'iso':
          pos = new THREE.Vector3(6.2, 5.2, 6.2);
          break;
        case 'perspective':
        default:
          pos = new THREE.Vector3(5.6, 3.8, 6.2);
          break;
      }
      if (eng.isSoftwareGl) {
        eng.camera.position.copy(pos);
        eng.controls.target.copy(target);
        eng.controls.update();
        eng.cameraGoal = null;
      } else {
        eng.cameraGoal = { pos, target };
      }
      eng.requestRender();
    },

    focusObject(id: string) {
      const eng = engineRef.current;
      if (!eng) return;
      const mesh = eng.meshMap.get(id);
      if (!mesh) return;
      const box = new THREE.Box3().setFromObject(mesh);
      const center = new THREE.Vector3();
      const size = new THREE.Vector3();
      box.getCenter(center);
      box.getSize(size);
      const radius = Math.max(size.x, size.y, size.z, 1.2);
      const dir = eng.camera.position.clone().sub(eng.controls.target).normalize();
      if (dir.lengthSq() < 0.01) dir.set(1, 0.7, 1).normalize();
      const nextPos = center.clone().addScaledVector(dir, radius * 2.6 + 1.2);
      if (eng.isSoftwareGl) {
        eng.controls.target.copy(center);
        eng.camera.position.copy(nextPos);
        eng.controls.update();
        eng.cameraGoal = null;
      } else {
        eng.cameraGoal = { pos: nextPos, target: center };
      }
      eng.requestRender();
    },

    capturePNG(scale = 1) {
      const eng = engineRef.current;
      if (!eng) return null;
      const prevHelperVis = eng.transformHelper.visible;
      const prevSelVis = eng.selectionBox.visible;
      const prevEditWire = eng.editWireframe.visible;
      const prevEditFace = eng.editFaceHighlight.visible;
      const prevEditVert = eng.editVertices.visible;
      const prevSculpt = eng.sculptCursor.visible;
      const prevHelpers = eng.helpersRoot.visible;

      eng.transformHelper.visible = false;
      eng.selectionBox.visible = false;
      eng.editWireframe.visible = false;
      eng.editFaceHighlight.visible = false;
      eng.editVertices.visible = false;
      eng.sculptCursor.visible = false;
      eng.helpersRoot.visible = false;

      const prevRatio = eng.renderer.getPixelRatio();
      if (!eng.isSoftwareGl && scale > 1) {
        eng.renderer.setPixelRatio(Math.min(scale, 2));
      }
      eng.renderer.render(eng.scene, eng.camera);
      const dataUrl = eng.renderer.domElement.toDataURL('image/png');
      if (!eng.isSoftwareGl && scale > 1) {
        eng.renderer.setPixelRatio(prevRatio);
      }

      eng.transformHelper.visible = prevHelperVis;
      eng.selectionBox.visible = prevSelVis;
      eng.editWireframe.visible = prevEditWire;
      eng.editFaceHighlight.visible = prevEditFace;
      eng.editVertices.visible = prevEditVert;
      eng.sculptCursor.visible = prevSculpt;
      eng.helpersRoot.visible = prevHelpers;
      eng.requestRender();
      return dataUrl;
    },

    getExportScene() {
      const eng = engineRef.current;
      if (!eng) return null;
      const cloneGroup = new THREE.Group();
      cloneGroup.name = 'Threelender_Export';
      eng.meshMap.forEach((mesh, id) => {
        const objData = propsRef.current.objects.find((o) => o.id === id);
        if (!objData || !objData.visible) return;
        const cloned = mesh.clone();
        cloned.name = objData.name;
        cloneGroup.add(cloned);
      });
      return cloneGroup;
    },

    getBaseGeometryForObject(id: string) {
      return engineRef.current?.baseGeoMap.get(id)?.clone() ?? null;
    },

    getEffectiveGeometryForObject(id: string) {
      return engineRef.current?.meshMap.get(id)?.geometry.clone() ?? null;
    },

    getLiveObjectTransform(id: string) {
      const m = engineRef.current?.meshMap.get(id);
      if (!m) return null;
      return {
        position: [m.position.x, m.position.y, m.position.z],
        rotation: [m.rotation.x, m.rotation.y, m.rotation.z],
        scale: [m.scale.x, m.scale.y, m.scale.z],
      };
    },
  }));

  // Helper to sync Edit Mode overlays onto selected mesh
  const syncOverlays = () => {
    const eng = engineRef.current;
    if (!eng) return;
    const p = propsRef.current;
    const selMesh = p.selectedId ? eng.meshMap.get(p.selectedId) : null;

    if (!selMesh || !selMesh.visible) {
      eng.selectionBox.visible = false;
      eng.editWireframe.visible = false;
      eng.editFaceHighlight.visible = false;
      eng.editVertices.visible = false;
      eng.sculptCursor.visible = false;
      eng.transformControls.detach();
      eng.transformHelper.visible = false;
      return;
    }

    // Selection outline box in Object Mode
    if (p.mode === 'object') {
      selMesh.updateWorldMatrix(true, false);
      const boxGeo = selMesh.geometry;
      boxGeo.computeBoundingBox();
      if (boxGeo.boundingBox) {
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        boxGeo.boundingBox.getSize(size);
        boxGeo.boundingBox.getCenter(center);
        const rawBox = new THREE.BoxGeometry(size.x + 0.02, size.y + 0.02, size.z + 0.02);
        const edges = new THREE.EdgesGeometry(rawBox);
        rawBox.dispose();
        eng.selectionBox.geometry.dispose();
        eng.selectionBox.geometry = edges;
        eng.selectionBox.geometry.translate(center.x, center.y, center.z);
        eng.selectionBox.position.copy(selMesh.position);
        eng.selectionBox.rotation.copy(selMesh.rotation);
        eng.selectionBox.scale.copy(selMesh.scale);
        eng.selectionBox.visible = true;
      }
      eng.editWireframe.visible = false;
      eng.editFaceHighlight.visible = false;
      eng.editVertices.visible = false;
      eng.sculptCursor.visible = false;

      if (p.tool !== 'select') {
        eng.transformControls.attach(selMesh);
        eng.transformControls.setMode(p.tool);
        eng.transformControls.setSpace(p.space);
        eng.transformHelper.visible = true;
      } else {
        eng.transformControls.detach();
        eng.transformHelper.visible = false;
      }
      return;
    }

    // Edit Mode overlays
    if (p.mode === 'edit') {
      eng.selectionBox.visible = false;
      eng.sculptCursor.visible = false;
      eng.transformControls.detach();
      eng.transformHelper.visible = false;

      const wire = new THREE.WireframeGeometry(selMesh.geometry);
      eng.editWireframe.geometry.dispose();
      eng.editWireframe.geometry = wire;
      eng.editWireframe.position.copy(selMesh.position);
      eng.editWireframe.rotation.copy(selMesh.rotation);
      eng.editWireframe.scale.copy(selMesh.scale);
      eng.editWireframe.visible = true;

      // Face highlight triangles
      if (p.editSubMode === 'face' && p.selectedFaces.length > 0) {
        const g = selMesh.geometry;
        const pos = g.getAttribute('position');
        const idx = g.getIndex();
        const highlightVerts: number[] = [];
        for (const f of p.selectedFaces) {
          const i0 = idx ? idx.getX(f * 3) : f * 3;
          const i1 = idx ? idx.getX(f * 3 + 1) : f * 3 + 1;
          const i2 = idx ? idx.getX(f * 3 + 2) : f * 3 + 2;
          if (i2 < pos.count) {
            highlightVerts.push(
              pos.getX(i0), pos.getY(i0), pos.getZ(i0),
              pos.getX(i1), pos.getY(i1), pos.getZ(i1),
              pos.getX(i2), pos.getY(i2), pos.getZ(i2)
            );
          }
        }
        const hGeo = new THREE.BufferGeometry();
        hGeo.setAttribute('position', new THREE.Float32BufferAttribute(highlightVerts, 3));
        eng.editFaceHighlight.geometry.dispose();
        eng.editFaceHighlight.geometry = hGeo;
        eng.editFaceHighlight.position.copy(selMesh.position);
        eng.editFaceHighlight.rotation.copy(selMesh.rotation);
        eng.editFaceHighlight.scale.copy(selMesh.scale);
        eng.editFaceHighlight.visible = highlightVerts.length > 0;
      } else {
        eng.editFaceHighlight.visible = false;
      }

      // Vertex points overlay
      if (p.editSubMode === 'vertex') {
        const verts = extractUniqueVertices(selMesh.geometry);
        eng.uniqueVertsCache = verts;
        const positions = new Float32Array(verts.length * 3);
        const colors = new Float32Array(verts.length * 3);
        for (let i = 0; i < verts.length; i++) {
          positions[i * 3] = verts[i].x;
          positions[i * 3 + 1] = verts[i].y;
          positions[i * 3 + 2] = verts[i].z;
          const isSel = i === p.selectedVertexIndex;
          colors[i * 3] = isSel ? 1.0 : 0.92;
          colors[i * 3 + 1] = isSel ? 0.56 : 0.94;
          colors[i * 3 + 2] = isSel ? 0.18 : 0.98;
        }
        const pGeo = new THREE.BufferGeometry();
        pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        pGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        eng.editVertices.geometry.dispose();
        eng.editVertices.geometry = pGeo;
        eng.editVertices.position.copy(selMesh.position);
        eng.editVertices.rotation.copy(selMesh.rotation);
        eng.editVertices.scale.copy(selMesh.scale);
        eng.editVertices.visible = true;
      } else {
        eng.editVertices.visible = false;
      }
      return;
    }

    // Sculpt Mode
    if (p.mode === 'sculpt') {
      eng.selectionBox.visible = false;
      eng.editWireframe.visible = false;
      eng.editFaceHighlight.visible = false;
      eng.editVertices.visible = false;
      eng.transformControls.detach();
      eng.transformHelper.visible = false;
    }
  };

  // Mount Three.js engine once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = propsRef.current.world.exposure;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(propsRef.current.world.background);
    scene.fog = new THREE.FogExp2(propsRef.current.world.fogColor, propsRef.current.world.fogDensity);

    // Mandatory studio environment map via RoomEnvironment on every device
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = propsRef.current.world.environmentIntensity;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.08, 250);
    camera.position.set(5.6, 3.8, 6.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.target.set(0, 0.85, 0);
    controls.minDistance = 0.8;
    controls.maxDistance = 60;
    controls.update();

    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setSize(0.85);
    const transformHelper = transformControls.getHelper();
    transformHelper.visible = false;
    scene.add(transformHelper);

    const objectsRoot = new THREE.Group();
    const lightsRoot = new THREE.Group();
    const helpersRoot = new THREE.Group();
    scene.add(objectsRoot);
    scene.add(lightsRoot);
    scene.add(helpersRoot);

    // Cool sky/ground hemisphere fill (never flat white ambient alone)
    const hemiLight = new THREE.HemisphereLight(0xb8cff5, 0x3b3530, 0.72);
    scene.add(hemiLight);

    // Blender-style studio grid & RGB axes
    const gridHelper = new THREE.GridHelper(24, 24, 0x454b57, 0x282c34);
    gridHelper.position.y = 0;
    const gridMat = gridHelper.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.65;
    gridMat.depthWrite = false;
    scene.add(gridHelper);

    const axesHelper = new THREE.AxesHelper(0.9);
    axesHelper.position.y = 0.015;
    axesHelper.scale.set(12, 0.001, 12);
    const axesMat = axesHelper.material as THREE.LineBasicMaterial;
    axesMat.transparent = true;
    axesMat.opacity = 0.55;
    scene.add(axesHelper);

    // Contact shadow disc directly beneath origin pedestal area
    const contactShadowGeo = new THREE.CircleGeometry(4.4, 48);
    contactShadowGeo.rotateX(-Math.PI / 2);
    const contactShadowTex = createContactShadowTexture();
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    contactShadow.position.y = 0.008;
    scene.add(contactShadow);

    // Selection wireframe box
    const selectionBox = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xe87a2e, transparent: true, opacity: 0.9 })
    );
    selectionBox.visible = false;
    scene.add(selectionBox);

    // Edit Mode wireframe overlay
    const editWireframe = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x3b4252, transparent: true, opacity: 0.85 })
    );
    editWireframe.visible = false;
    scene.add(editWireframe);

    // Edit Mode selected faces overlay
    const editFaceHighlight = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({
        color: 0xe87a2e,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthTest: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    editFaceHighlight.renderOrder = 5;
    editFaceHighlight.visible = false;
    scene.add(editFaceHighlight);

    // Edit Mode vertices overlay
    const editVertices = new THREE.Points(
      new THREE.BufferGeometry(),
      new THREE.PointsMaterial({
        size: 0.09,
        sizeAttenuation: true,
        vertexColors: true,
        depthTest: false,
      })
    );
    editVertices.renderOrder = 6;
    editVertices.visible = false;
    scene.add(editVertices);

    // Sculpt brush ring cursor
    const sculptCursorGeo = new THREE.RingGeometry(0.88, 1.0, 32);
    const sculptCursor = new THREE.Mesh(
      sculptCursorGeo,
      new THREE.MeshBasicMaterial({
        color: 0xe87a2e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthTest: false,
      })
    );
    sculptCursor.renderOrder = 8;
    sculptCursor.visible = false;
    scene.add(sculptCursor);

    // Pacing & on-demand render scheduler
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;
    let lastTransitionTime = performance.now();

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 6);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = window.requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const eng = engineRef.current;
        let keepGoing = false;

        if (eng?.cameraGoal) {
          const now = performance.now();
          const dt = Math.min(0.05, Math.max(0.001, (now - lastTransitionTime) / 1000));
          lastTransitionTime = now;
          eng.camera.position.x = THREE.MathUtils.damp(eng.camera.position.x, eng.cameraGoal.pos.x, 8, dt);
          eng.camera.position.y = THREE.MathUtils.damp(eng.camera.position.y, eng.cameraGoal.pos.y, 8, dt);
          eng.camera.position.z = THREE.MathUtils.damp(eng.camera.position.z, eng.cameraGoal.pos.z, 8, dt);
          eng.controls.target.x = THREE.MathUtils.damp(eng.controls.target.x, eng.cameraGoal.target.x, 8, dt);
          eng.controls.target.y = THREE.MathUtils.damp(eng.controls.target.y, eng.cameraGoal.target.y, 8, dt);
          eng.controls.target.z = THREE.MathUtils.damp(eng.controls.target.z, eng.cameraGoal.target.z, 8, dt);
          if (
            eng.camera.position.distanceTo(eng.cameraGoal.pos) < 0.02 &&
            eng.controls.target.distanceTo(eng.cameraGoal.target) < 0.02
          ) {
            eng.camera.position.copy(eng.cameraGoal.pos);
            eng.controls.target.copy(eng.cameraGoal.target);
            eng.cameraGoal = null;
          } else {
            keepGoing = true;
          }
        } else {
          lastTransitionTime = performance.now();
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || keepGoing) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    const engState = {
      renderer,
      scene,
      camera,
      controls,
      transformControls,
      transformHelper,
      objectsRoot,
      lightsRoot,
      helpersRoot,
      gridHelper,
      axesHelper,
      contactShadow,
      hemiLight,
      selectionBox,
      editWireframe,
      editFaceHighlight,
      editVertices,
      sculptCursor,
      meshMap: new Map<string, THREE.Mesh>(),
      baseGeoMap: new Map<string, THREE.BufferGeometry>(),
      geoSigMap: new Map<string, string>(),
      lightHelperMap: new Map<string, THREE.Object3D>(),
      uniqueVertsCache: [] as THREE.Vector3[],
      isSoftwareGl,
      requestRender,
      cameraGoal: null as { pos: THREE.Vector3; target: THREE.Vector3 } | null,
      isDraggingGizmo: false,
      texCache: new Map<string, THREE.Texture>(),
      defaultEnvTex: envTex,
      activeHdrEnvTex: null as THREE.Texture | null,
    };
    engineRef.current = engState;

    controls.addEventListener('start', () => {
      engState.cameraGoal = null;
    });
    controls.addEventListener('change', requestRender);

    transformControls.addEventListener('dragging-changed', (ev) => {
      const dragging = Boolean(ev.value);
      engState.isDraggingGizmo = dragging;
      controls.enabled = !dragging;
      const p = propsRef.current;
      if (p.selectedId) {
        if (editedAtFrameRef.current.frame !== p.currentFrame) {
          editedAtFrameRef.current = { frame: p.currentFrame, ids: new Set() };
        }
        editedAtFrameRef.current.ids.add(p.selectedId);
        if (!dragging) {
          const m = engState.meshMap.get(p.selectedId);
          if (m) {
            p.onObjectTransform(
              p.selectedId,
              [m.position.x, m.position.y, m.position.z],
              [m.rotation.x, m.rotation.y, m.rotation.z],
              [m.scale.x, m.scale.y, m.scale.z],
              true
            );
          }
        }
      }
      requestRender();
    });

    transformControls.addEventListener('objectChange', () => {
      if (!engState.isDraggingGizmo) return;
      const p = propsRef.current;
      if (!p.selectedId) return;
      const m = engState.meshMap.get(p.selectedId);
      if (!m) return;
      engState.selectionBox.position.copy(m.position);
      engState.selectionBox.rotation.copy(m.rotation);
      engState.selectionBox.scale.copy(m.scale);
      p.onObjectTransform(
        p.selectedId,
        [m.position.x, m.position.y, m.position.z],
        [m.rotation.x, m.rotation.y, m.rotation.z],
        [m.scale.x, m.scale.y, m.scale.z],
        false
      );
      requestRender();
    });

    // Pointer interaction for Object selection, Edit picking, and Sculpt strokes
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const invMatrix = new THREE.Matrix4();
    const hitLocal = new THREE.Vector3();
    const normalLocal = new THREE.Vector3();
    const normalMatrix = new THREE.Matrix3();
    const downPos = { x: 0, y: 0 };
    let isSculpting = false;
    let sculptModified = false;
    let lastHoverTime = 0;

    const updateNdc = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const doSculptAtEvent = (e: PointerEvent) => {
      const p = propsRef.current;
      if (p.mode !== 'sculpt' || !p.selectedId) return;
      const mesh = engState.meshMap.get(p.selectedId);
      if (!mesh) return;
      updateNdc(e);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObject(mesh, false);
      if (hits.length === 0) return;

      const hit = hits[0];
      invMatrix.copy(mesh.matrixWorld).invert();
      hitLocal.copy(hit.point).applyMatrix4(invMatrix);
      if (hit.face) {
        normalLocal.copy(hit.face.normal);
      } else {
        normalLocal.set(0, 1, 0);
      }

      const avgScale = Math.max(
        0.1,
        (Math.abs(mesh.scale.x) + Math.abs(mesh.scale.y) + Math.abs(mesh.scale.z)) / 3
      );
      const localRadius = p.sculptRadius / avgScale;

      if (
        applySculptBrush(
          mesh.geometry,
          hitLocal,
          normalLocal,
          p.sculptBrush,
          localRadius,
          p.sculptStrength
        )
      ) {
        sculptModified = true;
        // Also update sculpt cursor
        normalMatrix.getNormalMatrix(mesh.matrixWorld);
        const worldNorm = normalLocal.clone().applyMatrix3(normalMatrix).normalize();
        engState.sculptCursor.position.copy(hit.point).addScaledVector(worldNorm, 0.015);
        engState.sculptCursor.lookAt(hit.point.clone().add(worldNorm));
        engState.sculptCursor.scale.setScalar(p.sculptRadius);
        engState.sculptCursor.visible = true;
        requestRender();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      downPos.x = e.clientX;
      downPos.y = e.clientY;
      const p = propsRef.current;
      if (e.button !== 0 || engState.isDraggingGizmo) return;

      if (p.mode === 'sculpt' && p.selectedId) {
        const mesh = engState.meshMap.get(p.selectedId);
        if (!mesh) return;
        updateNdc(e);
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObject(mesh, false);
        if (hits.length > 0) {
          isSculpting = true;
          sculptModified = false;
          controls.enabled = false;
          doSculptAtEvent(e);
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const p = propsRef.current;
      if (isSculpting) {
        doSculptAtEvent(e);
        return;
      }
      if (p.mode === 'sculpt' && p.selectedId) {
        const now = performance.now();
        if (now - lastHoverTime < 40) return;
        lastHoverTime = now;
        const mesh = engState.meshMap.get(p.selectedId);
        if (!mesh) {
          engState.sculptCursor.visible = false;
          return;
        }
        updateNdc(e);
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObject(mesh, false);
        if (hits.length > 0) {
          const hit = hits[0];
          const wNorm = hit.face
            ? hit.face.normal.clone().applyMatrix3(normalMatrix.getNormalMatrix(mesh.matrixWorld)).normalize()
            : new THREE.Vector3(0, 1, 0);
          engState.sculptCursor.position.copy(hit.point).addScaledVector(wNorm, 0.015);
          engState.sculptCursor.lookAt(hit.point.clone().add(wNorm));
          engState.sculptCursor.scale.setScalar(p.sculptRadius);
          engState.sculptCursor.visible = true;
        } else {
          engState.sculptCursor.visible = false;
        }
        requestRender();
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const p = propsRef.current;
      if (isSculpting) {
        isSculpting = false;
        controls.enabled = true;
        if (sculptModified && p.selectedId) {
          const mesh = engState.meshMap.get(p.selectedId);
          if (mesh) {
            p.onCommitCustomGeometry(p.selectedId, serializeGeometryData(mesh.geometry));
          }
        }
        return;
      }

      if (e.button !== 0 || engState.isDraggingGizmo) return;
      const moveDist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (moveDist > 6) return;

      updateNdc(e);
      raycaster.setFromCamera(pointerNdc, camera);

      if (p.mode === 'object') {
        const meshes = Array.from(engState.meshMap.values()).filter((m) => m.visible);
        const hits = raycaster.intersectObjects(meshes, false);
        if (hits.length > 0) {
          const hitId = hits[0].object.userData.objectId as string;
          if (hitId) p.onSelectObject(hitId);
        } else {
          p.onSelectObject(null);
        }
      } else if (p.mode === 'edit' && p.selectedId) {
        const mesh = engState.meshMap.get(p.selectedId);
        if (!mesh) return;
        const hits = raycaster.intersectObject(mesh, false);
        if (hits.length === 0) return;

        if (p.editSubMode === 'face' && typeof hits[0].faceIndex === 'number') {
          p.onToggleFaceSelection(hits[0].faceIndex, e.shiftKey);
        } else if (p.editSubMode === 'vertex') {
          invMatrix.copy(mesh.matrixWorld).invert();
          const ptLocal = hits[0].point.clone().applyMatrix4(invMatrix);
          let bestIdx = -1;
          let bestDist = Infinity;
          engState.uniqueVertsCache.forEach((v, idx) => {
            const d = v.distanceToSquared(ptLocal);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = idx;
            }
          });
          if (bestIdx >= 0) {
            const v = engState.uniqueVertsCache[bestIdx];
            p.onSelectVertex(bestIdx, [v.x, v.y, v.z]);
          }
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(container.clientWidth, 100);
      const h = Math.max(container.clientHeight, 100);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    // First draw
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      engState.meshMap.forEach((m) => {
        m.geometry.dispose();
        (Array.isArray(m.material) ? m.material : [m.material]).forEach((mat) => mat.dispose());
      });
      engState.baseGeoMap.forEach((g) => g.dispose());
      engState.texCache.forEach((t) => t.dispose());
      engState.activeHdrEnvTex?.dispose();
      envTex.dispose();
      contactShadowGeo.dispose();
      contactShadowMat.dispose();
      contactShadowTex.dispose();
      gridHelper.geometry.dispose();
      (Array.isArray(gridHelper.material) ? gridHelper.material : [gridHelper.material]).forEach((m) => m.dispose());
      axesHelper.geometry.dispose();
      (Array.isArray(axesHelper.material) ? axesHelper.material : [axesHelper.material]).forEach((m) => m.dispose());
      selectionBox.geometry.dispose();
      (Array.isArray(selectionBox.material) ? selectionBox.material : [selectionBox.material]).forEach((m) => m.dispose());
      editWireframe.geometry.dispose();
      (Array.isArray(editWireframe.material) ? editWireframe.material : [editWireframe.material]).forEach((m) => m.dispose());
      editFaceHighlight.geometry.dispose();
      (Array.isArray(editFaceHighlight.material) ? editFaceHighlight.material : [editFaceHighlight.material]).forEach((m) => m.dispose());
      editVertices.geometry.dispose();
      (Array.isArray(editVertices.material) ? editVertices.material : [editVertices.material]).forEach((m) => m.dispose());
      sculptCursorGeo.dispose();
      (Array.isArray(sculptCursor.material) ? sculptCursor.material : [sculptCursor.material]).forEach((m) => m.dispose());
      controls.dispose();
      transformControls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      engineRef.current = null;
    };
  }, []);

  // Swap live HDR equirectangular environment map (or revert to RoomEnvironment)
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    if (eng.activeHdrEnvTex) {
      eng.activeHdrEnvTex.dispose();
      eng.activeHdrEnvTex = null;
    }

    if (hdrEnvTexture) {
      const pmrem = new THREE.PMREMGenerator(eng.renderer);
      pmrem.compileEquirectangularShader();
      const rt = pmrem.fromEquirectangular(hdrEnvTexture);
      eng.activeHdrEnvTex = rt.texture;
      eng.scene.environment = rt.texture;
      pmrem.dispose();
    } else {
      eng.scene.environment = eng.defaultEnvTex;
    }
    eng.requestRender();
  }, [hdrEnvTexture]);

  // Sync objects, materials, geometry, and modifiers
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    const currentIds = new Set(objects.map((o) => o.id));

    // Remove deleted meshes
    eng.meshMap.forEach((mesh, id) => {
      if (!currentIds.has(id)) {
        eng.objectsRoot.remove(mesh);
        mesh.geometry.dispose();
        (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((mat) => mat.dispose());
        eng.meshMap.delete(id);
        eng.baseGeoMap.get(id)?.dispose();
        eng.baseGeoMap.delete(id);
        eng.geoSigMap.delete(id);
      }
    });

    let totalVerts = 0;
    let totalTris = 0;
    let totalEdges = 0;
    let selStats: MeshStats | null = null;

    for (const obj of objects) {
      let mesh = eng.meshMap.get(obj.id);
      const sig = buildGeometrySignature(obj);

      if (!mesh) {
        const baseGeo = obj.customGeometry
          ? deserializeGeometryData(obj.customGeometry)
          : createPrimitiveGeometry(obj.kind, obj.params);
        const effGeo = applyModifierStack(baseGeo, obj.modifiers);
        const hasVC = Boolean(effGeo.getAttribute('color'));
        const mat = buildMaterialForObject(obj, shading, eng.isSoftwareGl, hasVC);
        mesh = new THREE.Mesh(effGeo, mat);
        mesh.userData.objectId = obj.id;
        eng.objectsRoot.add(mesh);
        eng.meshMap.set(obj.id, mesh);
        eng.baseGeoMap.set(obj.id, baseGeo);
        eng.geoSigMap.set(obj.id, sig);
      } else {
        if (eng.geoSigMap.get(obj.id) !== sig) {
          eng.baseGeoMap.get(obj.id)?.dispose();
          const baseGeo = obj.customGeometry
            ? deserializeGeometryData(obj.customGeometry)
            : createPrimitiveGeometry(obj.kind, obj.params);
          const effGeo = applyModifierStack(baseGeo, obj.modifiers);
          mesh.geometry.dispose();
          mesh.geometry = effGeo;
          eng.baseGeoMap.set(obj.id, baseGeo);
          eng.geoSigMap.set(obj.id, sig);
        }

        // Update material
        const hasVC = Boolean(mesh.geometry.getAttribute('color'));
        (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => m.dispose());
        mesh.material = buildMaterialForObject(obj, shading, eng.isSoftwareGl, hasVC);
      }

      mesh.visible = obj.visible;
      mesh.castShadow = obj.castShadow && !eng.isSoftwareGl;
      mesh.receiveShadow = obj.receiveShadow && !eng.isSoftwareGl;

      // Detect frame change or playback start so keyframes re-drive animated objects
      const frameChanged = prevFrameRef.current !== currentFrame;
      if (frameChanged || isPlaying || editedAtFrameRef.current.frame !== currentFrame) {
        editedAtFrameRef.current = { frame: currentFrame, ids: new Set() };
      }

      const transformSig = `${obj.position.join(',')}|${obj.rotation.join(',')}|${obj.scale.join(',')}`;
      const prevSig = prevTransformSigRef.current.get(obj.id);
      if (!frameChanged && !isPlaying && prevSig !== undefined && prevSig !== transformSig) {
        editedAtFrameRef.current.ids.add(obj.id);
      }
      prevTransformSigRef.current.set(obj.id, transformSig);

      // Apply keyframe sample unless the user just manually edited this object on the current frame
      if (!eng.isDraggingGizmo) {
        const isManuallyEditedAtFrame =
          !isPlaying &&
          editedAtFrameRef.current.frame === currentFrame &&
          editedAtFrameRef.current.ids.has(obj.id);
        const sampled =
          obj.keyframes.length > 0 && (isPlaying || !isManuallyEditedAtFrame)
            ? sampleObjectTransformAtFrame(obj, currentFrame)
            : { position: obj.position, rotation: obj.rotation, scale: obj.scale };
        mesh.position.set(sampled.position[0], sampled.position[1], sampled.position[2]);
        mesh.rotation.set(sampled.rotation[0], sampled.rotation[1], sampled.rotation[2]);
        mesh.scale.set(sampled.scale[0], sampled.scale[1], sampled.scale[2]);
      }

      if (obj.visible) {
        const st = getMeshStats(mesh.geometry);
        totalVerts += st.vertices;
        totalTris += st.triangles;
        totalEdges += st.edges;
        if (obj.id === selectedId) {
          selStats = st;
        }
      }
    }

    onStatsChange({ vertices: totalVerts, triangles: totalTris, edges: totalEdges }, selStats);

    // Expose key state on body for testability
    document.body.dataset.mode = mode;
    document.body.dataset.shading = shading;
    document.body.dataset.objects = String(objects.length);
    document.body.dataset.selected = selectedId ?? '';

    prevFrameRef.current = currentFrame;
    syncOverlays();
    eng.requestRender();
  }, [
    objects,
    selectedId,
    mode,
    editSubMode,
    tool,
    space,
    shading,
    selectedFaces,
    selectedVertexIndex,
    currentFrame,
    isPlaying,
  ]);

  // Sync lights & world settings
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    eng.scene.background = new THREE.Color(world.background);
    eng.scene.environmentIntensity = world.environmentIntensity;
    eng.renderer.toneMappingExposure = world.exposure;
    eng.scene.fog = world.fogEnabled
      ? new THREE.FogExp2(world.fogColor, world.fogDensity)
      : null;
    eng.gridHelper.visible = world.showGrid;
    eng.axesHelper.visible = world.showAxes;
    eng.helpersRoot.visible = world.showLightHelpers;

    // Rebuild lights cleanly when lights/world change
    while (eng.lightsRoot.children.length > 0) {
      const child = eng.lightsRoot.children[0];
      eng.lightsRoot.remove(child);
    }
    while (eng.helpersRoot.children.length > 0) {
      const child = eng.helpersRoot.children[0];
      eng.helpersRoot.remove(child);
    }

    for (const ld of lights) {
      if (!ld.visible) continue;
      if (ld.kind === 'directional') {
        const dir = new THREE.DirectionalLight(ld.color, ld.intensity);
        dir.position.set(ld.position[0], ld.position[1], ld.position[2]);
        dir.target.position.set(ld.target[0], ld.target[1], ld.target[2]);
        if (ld.castShadow && !eng.isSoftwareGl) {
          dir.castShadow = true;
          dir.shadow.mapSize.set(1024, 1024);
          dir.shadow.camera.near = 0.5;
          dir.shadow.camera.far = 35;
          dir.shadow.camera.left = -8;
          dir.shadow.camera.right = 8;
          dir.shadow.camera.top = 8;
          dir.shadow.camera.bottom = -8;
          dir.shadow.bias = -0.0005;
          dir.shadow.normalBias = 0.02;
        }
        eng.lightsRoot.add(dir);
        eng.lightsRoot.add(dir.target);
        if (world.showLightHelpers) {
          eng.helpersRoot.add(new THREE.DirectionalLightHelper(dir, 0.8));
        }
      } else if (ld.kind === 'point') {
        const pt = new THREE.PointLight(ld.color, ld.intensity, 45, 2);
        pt.position.set(ld.position[0], ld.position[1], ld.position[2]);
        eng.lightsRoot.add(pt);
        if (world.showLightHelpers) {
          eng.helpersRoot.add(new THREE.PointLightHelper(pt, 0.35));
        }
      } else if (ld.kind === 'spot') {
        const sp = new THREE.SpotLight(
          ld.color,
          ld.intensity,
          40,
          ld.angle ?? Math.PI / 4,
          ld.penumbra ?? 0.5,
          2
        );
        sp.position.set(ld.position[0], ld.position[1], ld.position[2]);
        sp.target.position.set(ld.target[0], ld.target[1], ld.target[2]);
        eng.lightsRoot.add(sp);
        eng.lightsRoot.add(sp.target);
        if (world.showLightHelpers) {
          eng.helpersRoot.add(new THREE.SpotLightHelper(sp));
        }
      }
    }

    eng.requestRender();
  }, [lights, world]);

  // Animation playback loop (paced cleanly on software WebGL)
  useEffect(() => {
    if (!isPlaying) return;
    let timerId = 0;
    let lastTime = performance.now();
    let accum = 0;
    let active = true;

    const step = () => {
      if (!active) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      const p = propsRef.current;
      accum += dt * p.fps;
      if (accum >= 1) {
        const whole = Math.floor(accum);
        accum -= whole;
        let next = p.currentFrame + whole;
        if (next > p.endFrame) {
          next = p.startFrame;
        }
        p.onFrameAdvance(next);
      }
      const eng = engineRef.current;
      const delay = eng?.isSoftwareGl ? 110 : 16;
      timerId = window.setTimeout(step, delay);
    };
    timerId = window.setTimeout(step, 50);

    return () => {
      active = false;
      window.clearTimeout(timerId);
    };
  }, [isPlaying]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#17191e]">
      <div
        ref={mountRef}
        data-testid="viewport-canvas-mount"
        className={`h-full w-full ${mode === 'sculpt' ? 'cursor-crosshair' : 'cursor-default'}`}
      />
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#14161b]/95 text-center p-6">
          <div className="max-w-sm border border-[#30343d] bg-[#1a1c20] p-6 rounded-lg">
            <p className="text-base font-semibold text-[#eceef2]">{t.webglLostTitle}</p>
            <p className="mt-2 text-xs text-[#9aa0ab]">
              {t.webglLostDesc}
            </p>
          </div>
        </div>
      )}
    </div>
  );
});

Viewport3D.displayName = 'Viewport3D';
