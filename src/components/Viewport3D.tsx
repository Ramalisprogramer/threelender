import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  applyHologramMaterialShader,
  applyNeonMaterialShader,
  createProceduralSkyDome,
  type ProceduralSkyDome,
} from '../engine/skyAndNeon';
import type {
  CameraKeyframe,
  CameraPreset,
  CustomGeometryData,
  EditSubMode,
  EditorMode,
  MeshStats,
  PrimitiveKind,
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
  getPrimitiveBottomOffset,
  serializeGeometryData,
} from '../engine/geometryOps';
import { sampleCameraAtFrame, sampleObjectTransformAtFrame } from '../engine/sceneModel';

export interface VideoRenderSession {
  drawFrame: (
    frame: number,
    targetCanvas: HTMLCanvasElement,
    frameIndex: number,
    totalFrames: number,
    cameraMode: 'scene' | 'turntable'
  ) => void;
  end: () => void;
}

export interface ViewportHandle {
  setCameraPreset: (preset: CameraPreset) => void;
  focusObject: (id: string) => void;
  capturePNG: (scale?: number) => string | null;
  getExportScene: () => THREE.Group | null;
  getBaseGeometryForObject: (id: string) => THREE.BufferGeometry | null;
  getEffectiveGeometryForObject: (id: string) => THREE.BufferGeometry | null;
  getLiveObjectTransform: (id: string) => { position: Vec3; rotation: Vec3; scale: Vec3 } | null;
  getLiveCameraState: () => { position: Vec3; target: Vec3; fov: number } | null;
  applyCameraState: (position: Vec3, target: Vec3, fov?: number) => void;
  pickDropPosition: (
    clientX: number,
    clientY: number,
    kind: PrimitiveKind
  ) => { position: Vec3; surfaceY: number } | null;
  setDropPreview: (pos: Vec3 | null, surfaceY?: number) => void;
  beginVideoRenderSession: (
    width: number,
    height: number,
    includeGrid: boolean
  ) => VideoRenderSession | null;
}

interface Viewport3DProps {
  objects: SceneObjectData[];
  lights: SceneLightData[];
  world: WorldSettings;
  selectedId: string | null;
  selectedIds?: string[];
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
  onSelectObject: (id: string | null, additive?: boolean) => void;
  onObjectTransform: (id: string, position: Vec3, rotation: Vec3, scale: Vec3, commit: boolean) => void;
  onObjectsTransform?: (
    updates: Array<{ id: string; position: Vec3; rotation: Vec3; scale: Vec3 }>,
    commit: boolean
  ) => void;
  onObjectTransformStart?: () => void;
  onObjectTransformCancel?: () => void;
  onToggleFaceSelection: (faceIndex: number, additive: boolean) => void;
  onSelectVertex: (vertexIndex: number | null, vertexLocalPos: Vec3 | null) => void;
  onCommitCustomGeometry: (id: string, data: CustomGeometryData) => void;
  onFrameAdvance: (nextFrame: number) => void;
  onStatsChange: (sceneStats: MeshStats, selectedStats: MeshStats | null) => void;
  hdrEnvTexture?: THREE.DataTexture | null;
  customSkyTexture?: THREE.DataTexture | null;
  cameraKeyframes?: CameraKeyframe[];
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
    selectedIds,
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
    customSkyTexture,
    cameraKeyframes,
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
    composer: EffectComposer;
    bloomPass: UnrealBloomPass;
    skyDome: ProceduralSkyDome;
    renderFrame: (frameOverride?: number) => void;
    transformControls: TransformControls;
    transformHelper: THREE.Object3D;
    objectsRoot: THREE.Group;
    lightsRoot: THREE.Group;
    objectLightsRoot: THREE.Group;
    helpersRoot: THREE.Group;
    gridHelper: THREE.GridHelper;
    axesHelper: THREE.AxesHelper;
    contactShadow: THREE.Mesh;
    hemiLight: THREE.HemisphereLight;
    selectionBox: THREE.LineSegments;
    secondaryBoxesGroup: THREE.Group;
    editWireframe: THREE.LineSegments;
    editFaceHighlight: THREE.Mesh;
    editVertices: THREE.Points;
    sculptCursor: THREE.Mesh;
    dropPreviewRing: THREE.Mesh;
    holoTimeUniform: { value: number };
    meshMap: Map<string, THREE.Mesh>;
    objectLightMap: Map<string, THREE.PointLight>;
    baseGeoMap: Map<string, THREE.BufferGeometry>;
    geoSigMap: Map<string, string>;
    matStateMap: Map<string, { matRef: SceneObjectData['material']; shading: ShadingMode; hasVC: boolean }>;
    unitEdgesGeo: THREE.EdgesGeometry;
    lightHelperMap: Map<string, THREE.Object3D>;
    uniqueVertsCache: THREE.Vector3[];
    isSoftwareGl: boolean;
    requestRender: () => void;
    cameraGoal: { pos: THREE.Vector3; target: THREE.Vector3 } | null;
    isDraggingGizmo: boolean;
    isRenderingVideo: boolean;
    texCache: Map<string, THREE.Texture>;
    defaultEnvTex: THREE.Texture | null;
    activeHdrEnvTex: THREE.Texture | null;
    prevSync: {
      objects: SceneObjectData[] | null;
      shading: ShadingMode | null;
      selectedId: string | null;
      selectedIds: string[] | undefined;
      mode: EditorMode | null;
      statsSig: string;
    };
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

    const glowMode = m.glowMode ?? 'none';
    const emissiveHex =
      glowMode !== 'none' && m.emissive.toLowerCase() === '#000000'
        ? m.color
        : m.emissive;

    if (glowMode === 'hologram') {
      const holoCol = new THREE.Color(emissiveHex);
      const holoMat = new THREE.MeshStandardMaterial({
        color: holoCol.clone().multiplyScalar(0.28),
        vertexColors: hasVertexColors,
        map,
        normalMap,
        roughness: 0.18,
        metalness: 0.05,
        emissive: holoCol,
        emissiveIntensity: Math.min(2.2, Math.max(0.75, m.emissiveIntensity)),
        transparent: true,
        opacity: Math.min(m.opacity, 0.52),
        depthWrite: false,
        wireframe: m.wireframe,
        flatShading: m.flatShading,
        side: THREE.DoubleSide,
      });
      if (eng) {
        applyHologramMaterialShader(holoMat, eng.holoTimeUniform);
      }
      return holoMat;
    }

    if (glowMode === 'neon' || glowMode === 'pulse') {
      const neonCol = new THREE.Color(emissiveHex);
      const neonMat = new THREE.MeshStandardMaterial({
        color: neonCol.clone().multiplyScalar(0.16),
        vertexColors: hasVertexColors,
        map,
        normalMap,
        roughness: 0.14,
        metalness: 0.05,
        emissive: new THREE.Color('#000000'),
        emissiveIntensity: 0,
        transparent: m.opacity < 0.99,
        opacity: m.opacity,
        wireframe: m.wireframe,
        flatShading: m.flatShading,
        side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
      });
      applyNeonMaterialShader(neonMat, neonCol, { value: m.emissiveIntensity });
      return neonMat;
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
        emissive: new THREE.Color(emissiveHex),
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
      emissive: new THREE.Color(emissiveHex),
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
      const prevSecVis = eng.secondaryBoxesGroup.visible;
      const prevEditWire = eng.editWireframe.visible;
      const prevEditFace = eng.editFaceHighlight.visible;
      const prevEditVert = eng.editVertices.visible;
      const prevSculpt = eng.sculptCursor.visible;
      const prevDropRing = eng.dropPreviewRing.visible;
      const prevHelpers = eng.helpersRoot.visible;

      eng.transformHelper.visible = false;
      eng.selectionBox.visible = false;
      eng.secondaryBoxesGroup.visible = false;
      eng.editWireframe.visible = false;
      eng.editFaceHighlight.visible = false;
      eng.editVertices.visible = false;
      eng.sculptCursor.visible = false;
      eng.dropPreviewRing.visible = false;
      eng.helpersRoot.visible = false;

      const prevRatio = eng.renderer.getPixelRatio();
      const capSize = new THREE.Vector2();
      eng.renderer.getSize(capSize);
      if (!eng.isSoftwareGl && scale > 1) {
        const nextRatio = Math.min(scale, 2);
        eng.renderer.setPixelRatio(nextRatio);
        eng.composer.setPixelRatio(nextRatio);
        eng.composer.setSize(capSize.x, capSize.y);
      }
      eng.renderFrame();
      const dataUrl = eng.renderer.domElement.toDataURL('image/png');
      if (!eng.isSoftwareGl && scale > 1) {
        eng.renderer.setPixelRatio(prevRatio);
        eng.composer.setPixelRatio(prevRatio);
        eng.composer.setSize(capSize.x, capSize.y);
      }

      eng.transformHelper.visible = prevHelperVis;
      eng.selectionBox.visible = prevSelVis;
      eng.secondaryBoxesGroup.visible = prevSecVis;
      eng.editWireframe.visible = prevEditWire;
      eng.editFaceHighlight.visible = prevEditFace;
      eng.editVertices.visible = prevEditVert;
      eng.sculptCursor.visible = prevSculpt;
      eng.dropPreviewRing.visible = prevDropRing;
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

    getLiveCameraState() {
      const eng = engineRef.current;
      if (!eng) return null;
      return {
        position: [eng.camera.position.x, eng.camera.position.y, eng.camera.position.z],
        target: [eng.controls.target.x, eng.controls.target.y, eng.controls.target.z],
        fov: eng.camera.fov,
      };
    },

    applyCameraState(position: Vec3, target: Vec3, fov?: number) {
      const eng = engineRef.current;
      if (!eng) return;
      eng.cameraGoal = null;
      eng.camera.position.set(position[0], position[1], position[2]);
      eng.controls.target.set(target[0], target[1], target[2]);
      if (typeof fov === 'number' && Number.isFinite(fov) && Math.abs(eng.camera.fov - fov) > 1e-3) {
        eng.camera.fov = fov;
        eng.camera.updateProjectionMatrix();
      }
      eng.controls.update();
      eng.requestRender();
    },

    pickDropPosition(clientX: number, clientY: number, kind: PrimitiveKind) {
      const eng = engineRef.current;
      if (!eng) return null;
      const rect = eng.renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      const rc = new THREE.Raycaster();
      rc.setFromCamera(ndc, eng.camera);
      const bottomOffset = getPrimitiveBottomOffset(kind);

      const meshes = Array.from(eng.meshMap.values()).filter((m) => m.visible);
      const hits = rc.intersectObjects(meshes, false);
      if (hits.length > 0) {
        const hit = hits[0];
        const pt = hit.point.clone();
        const worldNormal = new THREE.Vector3(0, 1, 0);
        if (hit.face) {
          const nMat = new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld);
          worldNormal.copy(hit.face.normal).applyMatrix3(nMat).normalize();
        }
        const pos = pt.clone();
        if (worldNormal.y > 0.45) {
          pos.y = pt.y + bottomOffset;
        } else {
          pos.addScaledVector(worldNormal, Math.max(0.35, bottomOffset));
        }
        return {
          position: [
            Number(pos.x.toFixed(2)),
            Number(pos.y.toFixed(2)),
            Number(pos.z.toFixed(2)),
          ] as Vec3,
          surfaceY: Number(pt.y.toFixed(3)),
        };
      }

      const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const hitPt = new THREE.Vector3();
      if (rc.ray.intersectPlane(groundPlane, hitPt)) {
        const x = THREE.MathUtils.clamp(hitPt.x, -45, 45);
        const z = THREE.MathUtils.clamp(hitPt.z, -45, 45);
        return {
          position: [
            Number(x.toFixed(2)),
            Number(bottomOffset.toFixed(2)),
            Number(z.toFixed(2)),
          ] as Vec3,
          surfaceY: 0,
        };
      }

      return {
        position: [0, Number(bottomOffset.toFixed(2)), 0] as Vec3,
        surfaceY: 0,
      };
    },

    setDropPreview(pos: Vec3 | null, surfaceY?: number) {
      const eng = engineRef.current;
      if (!eng) return;
      if (!pos) {
        if (eng.dropPreviewRing.visible) {
          eng.dropPreviewRing.visible = false;
          eng.requestRender();
        }
        return;
      }
      const ringY = (typeof surfaceY === 'number' ? surfaceY : 0) + 0.025;
      eng.dropPreviewRing.position.set(pos[0], ringY, pos[2]);
      eng.dropPreviewRing.visible = true;
      eng.requestRender();
    },

    beginVideoRenderSession(width: number, height: number, includeGrid: boolean) {
      const eng = engineRef.current;
      if (!eng) return null;

      const prevSize = new THREE.Vector2();
      eng.renderer.getSize(prevSize);
      const prevPixelRatio = eng.renderer.getPixelRatio();
      const prevAspect = eng.camera.aspect;
      const prevFov = eng.camera.fov;
      const prevCamPos = eng.camera.position.clone();
      const prevTarget = eng.controls.target.clone();
      const prevDamping = eng.controls.enableDamping;

      const prevHelperVis = eng.transformHelper.visible;
      const prevSelVis = eng.selectionBox.visible;
      const prevSecVis = eng.secondaryBoxesGroup.visible;
      const prevEditWire = eng.editWireframe.visible;
      const prevEditFace = eng.editFaceHighlight.visible;
      const prevEditVert = eng.editVertices.visible;
      const prevSculpt = eng.sculptCursor.visible;
      const prevDropRing = eng.dropPreviewRing.visible;
      const prevHelpers = eng.helpersRoot.visible;
      const prevGrid = eng.gridHelper.visible;
      const prevAxes = eng.axesHelper.visible;

      const savedMeshTransforms = new Map<
        string,
        { pos: THREE.Vector3; rot: THREE.Euler; scale: THREE.Vector3 }
      >();
      eng.meshMap.forEach((mesh, id) => {
        savedMeshTransforms.set(id, {
          pos: mesh.position.clone(),
          rot: mesh.rotation.clone(),
          scale: mesh.scale.clone(),
        });
      });

      const orbitOffset = prevCamPos.clone().sub(prevTarget);
      const orbitRadius = Math.max(0.5, Math.hypot(orbitOffset.x, orbitOffset.z));
      const orbitStartAngle = Math.atan2(orbitOffset.x, orbitOffset.z);
      const orbitHeight = orbitOffset.y;

      eng.isRenderingVideo = true;
      eng.cameraGoal = null;
      eng.controls.enableDamping = false;

      eng.transformHelper.visible = false;
      eng.selectionBox.visible = false;
      eng.secondaryBoxesGroup.visible = false;
      eng.editWireframe.visible = false;
      eng.editFaceHighlight.visible = false;
      eng.editVertices.visible = false;
      eng.sculptCursor.visible = false;
      eng.dropPreviewRing.visible = false;
      eng.helpersRoot.visible = false;
      eng.gridHelper.visible = includeGrid;
      eng.axesHelper.visible = includeGrid;

      eng.renderer.setPixelRatio(1);
      eng.renderer.setSize(width, height, false);
      eng.composer.setPixelRatio(1);
      eng.composer.setSize(width, height);
      eng.bloomPass.resolution.set(width, height);
      eng.camera.aspect = width / Math.max(1, height);
      eng.camera.updateProjectionMatrix();

      let ended = false;

      return {
        drawFrame(
          frame: number,
          targetCanvas: HTMLCanvasElement,
          frameIndex: number,
          totalFrames: number,
          cameraMode: 'scene' | 'turntable'
        ) {
          if (ended) return;
          const p = propsRef.current;

          // Update animated objects for this exact frame
          for (const obj of p.objects) {
            const mesh = eng.meshMap.get(obj.id);
            if (!mesh) continue;
            const sampled =
              obj.keyframes.length > 0
                ? sampleObjectTransformAtFrame(obj, frame)
                : { position: obj.position, rotation: obj.rotation, scale: obj.scale };
            mesh.position.set(sampled.position[0], sampled.position[1], sampled.position[2]);
            mesh.rotation.set(sampled.rotation[0], sampled.rotation[1], sampled.rotation[2]);
            mesh.scale.set(sampled.scale[0], sampled.scale[1], sampled.scale[2]);
            const objLight = eng.objectLightMap.get(obj.id);
            if (objLight) objLight.position.copy(mesh.position);
          }

          // Update camera for this exact frame
          if (cameraMode === 'turntable') {
            const progress = totalFrames > 1 ? frameIndex / totalFrames : 0;
            const angle = orbitStartAngle + progress * Math.PI * 2;
            eng.camera.position.set(
              prevTarget.x + Math.sin(angle) * orbitRadius,
              prevTarget.y + orbitHeight,
              prevTarget.z + Math.cos(angle) * orbitRadius
            );
            eng.controls.target.copy(prevTarget);
            eng.camera.fov = prevFov;
            eng.camera.aspect = width / Math.max(1, height);
            eng.camera.updateProjectionMatrix();
            eng.camera.lookAt(prevTarget);
          } else {
            const camSample = sampleCameraAtFrame(p.cameraKeyframes, frame);
            if (camSample) {
              eng.camera.position.set(camSample.position[0], camSample.position[1], camSample.position[2]);
              eng.controls.target.set(camSample.target[0], camSample.target[1], camSample.target[2]);
              eng.camera.fov = camSample.fov;
              eng.camera.aspect = width / Math.max(1, height);
              eng.camera.updateProjectionMatrix();
              eng.camera.lookAt(eng.controls.target);
            } else {
              eng.camera.position.copy(prevCamPos);
              eng.controls.target.copy(prevTarget);
              eng.camera.fov = prevFov;
              eng.camera.aspect = width / Math.max(1, height);
              eng.camera.updateProjectionMatrix();
              eng.camera.lookAt(prevTarget);
            }
          }

          eng.renderFrame(frame);
          const ctx = targetCanvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
            ctx.drawImage(eng.renderer.domElement, 0, 0, targetCanvas.width, targetCanvas.height);
          }
        },
        end() {
          if (ended) return;
          ended = true;
          eng.renderer.setPixelRatio(prevPixelRatio);
          eng.renderer.setSize(prevSize.x, prevSize.y, false);
          eng.composer.setPixelRatio(prevPixelRatio);
          eng.composer.setSize(prevSize.x, prevSize.y);
          eng.bloomPass.resolution.set(prevSize.x, prevSize.y);
          eng.camera.aspect = prevAspect;
          eng.camera.fov = prevFov;
          eng.camera.position.copy(prevCamPos);
          eng.controls.target.copy(prevTarget);
          eng.camera.updateProjectionMatrix();
          eng.controls.enableDamping = prevDamping;
          eng.controls.update();

          savedMeshTransforms.forEach((tr, id) => {
            const m = eng.meshMap.get(id);
            if (m) {
              m.position.copy(tr.pos);
              m.rotation.copy(tr.rot);
              m.scale.copy(tr.scale);
              const objLight = eng.objectLightMap.get(id);
              if (objLight) objLight.position.copy(tr.pos);
            }
          });

          eng.transformHelper.visible = prevHelperVis;
          eng.selectionBox.visible = prevSelVis;
          eng.secondaryBoxesGroup.visible = prevSecVis;
          eng.editWireframe.visible = prevEditWire;
          eng.editFaceHighlight.visible = prevEditFace;
          eng.editVertices.visible = prevEditVert;
          eng.sculptCursor.visible = prevSculpt;
          eng.dropPreviewRing.visible = prevDropRing;
          eng.helpersRoot.visible = prevHelpers;
          eng.gridHelper.visible = prevGrid;
          eng.axesHelper.visible = prevAxes;

          eng.isRenderingVideo = false;
          eng.requestRender();
        },
      };
    },
  }));

  const clearSecondaryBoxes = (group: THREE.Group) => {
    for (let i = 0; i < group.children.length; i++) {
      group.children[i].visible = false;
    }
  };

  const getActiveSelectionIds = () => {
    const p = propsRef.current;
    if (p.selectedIds && p.selectedIds.length > 0) return p.selectedIds;
    return p.selectedId ? [p.selectedId] : [];
  };

  const updateSelectionBoxes = () => {
    const eng = engineRef.current;
    if (!eng) return;
    const p = propsRef.current;
    const activeIds = getActiveSelectionIds();
    const selMesh = p.selectedId ? eng.meshMap.get(p.selectedId) : null;
    if (!selMesh || !selMesh.visible || p.mode !== 'object') {
      eng.selectionBox.visible = false;
      clearSecondaryBoxes(eng.secondaryBoxesGroup);
      eng.secondaryBoxesGroup.visible = false;
      return;
    }

    const visibleSelected = activeIds
      .map((id) => ({ id, mesh: eng.meshMap.get(id) }))
      .filter((entry): entry is { id: string; mesh: THREE.Mesh } => Boolean(entry.mesh && entry.mesh.visible));

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();

    if (visibleSelected.length > 1) {
      const unionBox = new THREE.Box3();
      let sharedMat = eng.secondaryBoxesGroup.userData.lineMat as THREE.LineBasicMaterial | undefined;
      if (!sharedMat) {
        sharedMat = new THREE.LineBasicMaterial({
          color: 0xf0a46a,
          transparent: true,
          opacity: 0.65,
        });
        eng.secondaryBoxesGroup.userData.lineMat = sharedMat;
      }
      const anchorMat = (
        Array.isArray(eng.selectionBox.material)
          ? eng.selectionBox.material[0]
          : eng.selectionBox.material
      ) as THREE.LineBasicMaterial;

      let poolIdx = 0;
      for (const entry of visibleSelected) {
        entry.mesh.updateWorldMatrix(true, false);
        unionBox.expandByObject(entry.mesh);
        if (!entry.mesh.geometry.boundingBox) {
          entry.mesh.geometry.computeBoundingBox();
        }
        const bb = entry.mesh.geometry.boundingBox;
        if (bb) {
          bb.getSize(size);
          bb.getCenter(center);
          let line = eng.secondaryBoxesGroup.children[poolIdx] as THREE.LineSegments | undefined;
          if (!line) {
            line = new THREE.LineSegments(eng.unitEdgesGeo, sharedMat);
            eng.secondaryBoxesGroup.add(line);
          }
          poolIdx += 1;
          line.material = entry.id === p.selectedId ? anchorMat : sharedMat;
          line.position
            .copy(center)
            .multiply(entry.mesh.scale)
            .applyQuaternion(entry.mesh.quaternion)
            .add(entry.mesh.position);
          line.quaternion.copy(entry.mesh.quaternion);
          line.scale.set(
            (size.x + 0.015) * entry.mesh.scale.x,
            (size.y + 0.015) * entry.mesh.scale.y,
            (size.z + 0.015) * entry.mesh.scale.z
          );
          line.visible = true;
        }
      }
      for (let i = poolIdx; i < eng.secondaryBoxesGroup.children.length; i++) {
        eng.secondaryBoxesGroup.children[i].visible = false;
      }
      eng.secondaryBoxesGroup.visible = poolIdx > 0;

      if (!unionBox.isEmpty()) {
        unionBox.getSize(size);
        unionBox.getCenter(center);
        if (eng.selectionBox.geometry !== eng.unitEdgesGeo) {
          eng.selectionBox.geometry.dispose();
          eng.selectionBox.geometry = eng.unitEdgesGeo;
        }
        eng.selectionBox.position.copy(center);
        eng.selectionBox.rotation.set(0, 0, 0);
        eng.selectionBox.scale.set(size.x + 0.04, size.y + 0.04, size.z + 0.04);
        eng.selectionBox.visible = true;
      } else {
        eng.selectionBox.visible = false;
      }
      return;
    }

    clearSecondaryBoxes(eng.secondaryBoxesGroup);
    eng.secondaryBoxesGroup.visible = false;
    selMesh.updateWorldMatrix(true, false);
    const boxGeo = selMesh.geometry;
    if (!boxGeo.boundingBox) {
      boxGeo.computeBoundingBox();
    }
    if (boxGeo.boundingBox) {
      boxGeo.boundingBox.getSize(size);
      boxGeo.boundingBox.getCenter(center);
      if (eng.selectionBox.geometry !== eng.unitEdgesGeo) {
        eng.selectionBox.geometry.dispose();
        eng.selectionBox.geometry = eng.unitEdgesGeo;
      }
      eng.selectionBox.position
        .copy(center)
        .multiply(selMesh.scale)
        .applyQuaternion(selMesh.quaternion)
        .add(selMesh.position);
      eng.selectionBox.quaternion.copy(selMesh.quaternion);
      eng.selectionBox.scale.set(
        (size.x + 0.02) * selMesh.scale.x,
        (size.y + 0.02) * selMesh.scale.y,
        (size.z + 0.02) * selMesh.scale.z
      );
      eng.selectionBox.visible = true;
    }
  };

  // Helper to sync Edit Mode overlays onto selected mesh
  const syncOverlays = () => {
    const eng = engineRef.current;
    if (!eng) return;
    const p = propsRef.current;
    const selMesh = p.selectedId ? eng.meshMap.get(p.selectedId) : null;

    if (!selMesh || !selMesh.visible) {
      eng.selectionBox.visible = false;
      clearSecondaryBoxes(eng.secondaryBoxesGroup);
      eng.secondaryBoxesGroup.visible = false;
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
      updateSelectionBoxes();
      eng.editWireframe.visible = false;
      eng.editFaceHighlight.visible = false;
      eng.editVertices.visible = false;
      eng.sculptCursor.visible = false;

      if (p.tool !== 'select') {
        if (eng.transformControls.object !== selMesh) {
          eng.transformControls.attach(selMesh);
        }
        if (eng.transformControls.getMode() !== p.tool) {
          eng.transformControls.setMode(p.tool);
        }
        if (eng.transformControls.space !== p.space) {
          eng.transformControls.setSpace(p.space);
        }
        eng.transformHelper.visible = true;
      } else {
        if (eng.transformControls.object) {
          eng.transformControls.detach();
        }
        eng.transformHelper.visible = false;
      }
      return;
    }

    // Edit Mode overlays
    if (p.mode === 'edit') {
      eng.selectionBox.visible = false;
      clearSecondaryBoxes(eng.secondaryBoxesGroup);
      eng.secondaryBoxesGroup.visible = false;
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

    // Procedural atmospheric Sky Dome (Rayleigh + Mie + clouds + stars + horizon glow)
    const skyDome = createProceduralSkyDome();
    skyDome.applyWorld(propsRef.current.world);
    scene.add(skyDome.mesh);

    // Mandatory studio environment map via RoomEnvironment on every device
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = propsRef.current.world.environmentIntensity;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.08, 250);
    camera.position.set(5.6, 3.8, 6.2);

    // HDR EffectComposer + UnrealBloomPass for real luminous neon glow
    const glCtx = renderer.getContext();
    const hasHalfFloatRT =
      renderer.capabilities.isWebGL2 &&
      Boolean(
        glCtx.getExtension('EXT_color_buffer_float') ||
          glCtx.getExtension('EXT_color_buffer_half_float')
      );
    const composerRT = new THREE.WebGLRenderTarget(width, height, {
      type: hasHalfFloatRT ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: !isSoftwareGl && renderer.capabilities.isWebGL2 ? 4 : 0,
    });
    const composer = new EffectComposer(renderer, composerRT);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(width, height);
    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      propsRef.current.world.bloomStrength ?? 0.28,
      propsRef.current.world.bloomRadius ?? 0.24,
      propsRef.current.world.bloomThreshold ?? 1.38
    );
    // Shape mip weights tightly around light sources to eliminate giant screen-wide fog washout
    const tightMipWeights = [1.0, 0.56, 0.22, 0.06, 0.015];
    for (let i = 0; i < bloomPass.bloomTintColors.length; i++) {
      const w = tightMipWeights[i] ?? 0.015;
      bloomPass.bloomTintColors[i].set(w, w, w);
    }
    const outputPass = new OutputPass();
    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);

    const holoTimeUniform = { value: 0 };
    const objectLightMap = new Map<string, THREE.PointLight>();
    const liveAnimStartMs = performance.now();

    const renderFrame = (frameOverride?: number) => {
      const p = propsRef.current;
      const f = frameOverride ?? p.currentFrame;
      const frameTimeSec = (f - 1) / Math.max(1, p.fps);
      const glowTimeSec =
        frameOverride !== undefined || p.isPlaying
          ? frameTimeSec
          : isSoftwareGl
          ? 0
          : (performance.now() - liveAnimStartMs) * 0.001;

      holoTimeUniform.value = glowTimeSec;

      // Rhythmic luminous modulation for per-object 'pulse' mode
      const eng = engineRef.current;
      if (eng) {
        for (const obj of p.objects) {
          if (!obj.visible || obj.material.glowMode !== 'pulse') continue;
          const pulseFactor = 0.62 + 0.38 * Math.cos(glowTimeSec * 4.2);
          const mesh = eng.meshMap.get(obj.id);
          if (mesh && !Array.isArray(mesh.material)) {
            const neonUniform = mesh.material.userData?.neonIntensityUniform as
              | { value: number }
              | undefined;
            if (neonUniform) {
              neonUniform.value = obj.material.emissiveIntensity * pulseFactor;
            } else if ('emissiveIntensity' in mesh.material) {
              (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity =
                obj.material.emissiveIntensity * pulseFactor;
            }
          }
          const pt = objectLightMap.get(obj.id);
          if (pt) {
            const basePower =
              obj.material.emitLightIntensity ?? Math.min(4.0, obj.material.emissiveIntensity * 1.5);
            pt.intensity = basePower * pulseFactor;
          }
        }
      }

      if (skyDome.mesh.visible) {
        skyDome.mesh.position.copy(camera.position);
        skyDome.setTime(frameTimeSec);
      }
      if (p.world.bloomEnabled) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    };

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
    const objectLightsRoot = new THREE.Group();
    const helpersRoot = new THREE.Group();
    scene.add(objectsRoot);
    scene.add(lightsRoot);
    scene.add(objectLightsRoot);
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
    const _unitBox = new THREE.BoxGeometry(1, 1, 1);
    const unitEdgesGeo = new THREE.EdgesGeometry(_unitBox);
    _unitBox.dispose();

    const selectionBox = new THREE.LineSegments(
      unitEdgesGeo,
      new THREE.LineBasicMaterial({ color: 0xe87a2e, transparent: true, opacity: 0.9 })
    );
    selectionBox.visible = false;
    scene.add(selectionBox);

    // Individual object wireframe boxes when multiple objects are selected
    const secondaryBoxesGroup = new THREE.Group();
    secondaryBoxesGroup.visible = false;
    scene.add(secondaryBoxesGroup);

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

    // Drag-and-drop 3D landing ring preview
    const dropPreviewGeo = new THREE.RingGeometry(0.42, 0.56, 36);
    dropPreviewGeo.rotateX(-Math.PI / 2);
    const dropPreviewRing = new THREE.Mesh(
      dropPreviewGeo,
      new THREE.MeshBasicMaterial({
        color: 0xe87a2e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthTest: false,
      })
    );
    dropPreviewRing.renderOrder = 9;
    dropPreviewRing.visible = false;
    scene.add(dropPreviewRing);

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
        if (eng?.isRenderingVideo) {
          renderBusy = false;
          return;
        }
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
        renderFrame();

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
      composer,
      bloomPass,
      skyDome,
      renderFrame,
      transformControls,
      transformHelper,
      objectsRoot,
      lightsRoot,
      objectLightsRoot,
      helpersRoot,
      gridHelper,
      axesHelper,
      contactShadow,
      hemiLight,
      selectionBox,
      secondaryBoxesGroup,
      editWireframe,
      editFaceHighlight,
      editVertices,
      sculptCursor,
      dropPreviewRing,
      holoTimeUniform,
      meshMap: new Map<string, THREE.Mesh>(),
      objectLightMap,
      baseGeoMap: new Map<string, THREE.BufferGeometry>(),
      geoSigMap: new Map<string, string>(),
      matStateMap: new Map<string, { matRef: SceneObjectData['material']; shading: ShadingMode; hasVC: boolean }>(),
      unitEdgesGeo,
      lightHelperMap: new Map<string, THREE.Object3D>(),
      uniqueVertsCache: [] as THREE.Vector3[],
      isSoftwareGl,
      requestRender,
      cameraGoal: null as { pos: THREE.Vector3; target: THREE.Vector3 } | null,
      isDraggingGizmo: false,
      isRenderingVideo: false,
      texCache: new Map<string, THREE.Texture>(),
      defaultEnvTex: envTex,
      activeHdrEnvTex: null as THREE.Texture | null,
      prevSync: {
        objects: null as SceneObjectData[] | null,
        shading: null as ShadingMode | null,
        selectedId: null as string | null,
        selectedIds: undefined as string[] | undefined,
        mode: null as EditorMode | null,
        statsSig: '',
      },
    };
    engineRef.current = engState;

    controls.addEventListener('start', () => {
      engState.cameraGoal = null;
    });
    controls.addEventListener('change', requestRender);

    // Multi-object rigid group drag snapshot (relative to active anchor mesh)
    let groupDrag: {
      anchorId: string;
      anchorPos0: THREE.Vector3;
      anchorQuat0: THREE.Quaternion;
      anchorScale0: THREE.Vector3;
      others: Array<{
        id: string;
        mesh: THREE.Mesh;
        pos0: THREE.Vector3;
        quat0: THREE.Quaternion;
        scale0: THREE.Vector3;
      }>;
    } | null = null;
    const tmpDeltaPos = new THREE.Vector3();
    const tmpDeltaQuat = new THREE.Quaternion();
    const tmpAnchorInvQuat = new THREE.Quaternion();
    const tmpOffset = new THREE.Vector3();
    const tmpScaleRatio = new THREE.Vector3();

    const applyGroupTransformFromAnchor = (anchorMesh: THREE.Mesh) => {
      const updates: Array<{ id: string; position: Vec3; rotation: Vec3; scale: Vec3 }> = [];
      const p = propsRef.current;
      if (p.selectedId) {
        updates.push({
          id: p.selectedId,
          position: [anchorMesh.position.x, anchorMesh.position.y, anchorMesh.position.z],
          rotation: [anchorMesh.rotation.x, anchorMesh.rotation.y, anchorMesh.rotation.z],
          scale: [anchorMesh.scale.x, anchorMesh.scale.y, anchorMesh.scale.z],
        });
      }
      if (groupDrag && groupDrag.others.length > 0) {
        const tcMode = transformControls.getMode();
        if (tcMode === 'translate') {
          tmpDeltaPos.subVectors(anchorMesh.position, groupDrag.anchorPos0);
          for (const other of groupDrag.others) {
            other.mesh.position.copy(other.pos0).add(tmpDeltaPos);
            updates.push({
              id: other.id,
              position: [other.mesh.position.x, other.mesh.position.y, other.mesh.position.z],
              rotation: [other.mesh.rotation.x, other.mesh.rotation.y, other.mesh.rotation.z],
              scale: [other.mesh.scale.x, other.mesh.scale.y, other.mesh.scale.z],
            });
          }
        } else if (tcMode === 'rotate') {
          tmpAnchorInvQuat.copy(groupDrag.anchorQuat0).invert();
          tmpDeltaQuat.multiplyQuaternions(anchorMesh.quaternion, tmpAnchorInvQuat);
          for (const other of groupDrag.others) {
            tmpOffset.subVectors(other.pos0, groupDrag.anchorPos0).applyQuaternion(tmpDeltaQuat);
            other.mesh.position.copy(groupDrag.anchorPos0).add(tmpOffset);
            other.mesh.quaternion.multiplyQuaternions(tmpDeltaQuat, other.quat0);
            updates.push({
              id: other.id,
              position: [other.mesh.position.x, other.mesh.position.y, other.mesh.position.z],
              rotation: [other.mesh.rotation.x, other.mesh.rotation.y, other.mesh.rotation.z],
              scale: [other.mesh.scale.x, other.mesh.scale.y, other.mesh.scale.z],
            });
          }
        } else if (tcMode === 'scale') {
          tmpScaleRatio.set(
            Math.abs(groupDrag.anchorScale0.x) > 1e-6
              ? anchorMesh.scale.x / groupDrag.anchorScale0.x
              : 1,
            Math.abs(groupDrag.anchorScale0.y) > 1e-6
              ? anchorMesh.scale.y / groupDrag.anchorScale0.y
              : 1,
            Math.abs(groupDrag.anchorScale0.z) > 1e-6
              ? anchorMesh.scale.z / groupDrag.anchorScale0.z
              : 1
          );
          for (const other of groupDrag.others) {
            tmpOffset.subVectors(other.pos0, groupDrag.anchorPos0).multiply(tmpScaleRatio);
            other.mesh.position.copy(groupDrag.anchorPos0).add(tmpOffset);
            other.mesh.scale.copy(other.scale0).multiply(tmpScaleRatio);
            updates.push({
              id: other.id,
              position: [other.mesh.position.x, other.mesh.position.y, other.mesh.position.z],
              rotation: [other.mesh.rotation.x, other.mesh.rotation.y, other.mesh.rotation.z],
              scale: [other.mesh.scale.x, other.mesh.scale.y, other.mesh.scale.z],
            });
          }
        }
      }
      return updates;
    };

    const emitTransformUpdates = (
      updates: Array<{ id: string; position: Vec3; rotation: Vec3; scale: Vec3 }>,
      commit: boolean
    ) => {
      if (updates.length === 0) return;
      const p = propsRef.current;
      if (updates.length > 1 && p.onObjectsTransform) {
        p.onObjectsTransform(updates, commit);
      } else {
        const u = updates[0];
        p.onObjectTransform(u.id, u.position, u.rotation, u.scale, commit);
      }
    };

    transformControls.addEventListener('dragging-changed', (ev) => {
      const dragging = Boolean(ev.value);
      engState.isDraggingGizmo = dragging;
      controls.enabled = !dragging;
      const p = propsRef.current;
      if (p.selectedId) {
        const activeIds = getActiveSelectionIds();
        if (editedAtFrameRef.current.frame !== p.currentFrame) {
          editedAtFrameRef.current = { frame: p.currentFrame, ids: new Set() };
        }
        for (const id of activeIds) {
          editedAtFrameRef.current.ids.add(id);
        }
        const m = engState.meshMap.get(p.selectedId);
        if (dragging && m) {
          const others: NonNullable<typeof groupDrag>['others'] = [];
          for (const id of activeIds) {
            if (id === p.selectedId) continue;
            const om = engState.meshMap.get(id);
            if (!om || !om.visible) continue;
            others.push({
              id,
              mesh: om,
              pos0: om.position.clone(),
              quat0: om.quaternion.clone(),
              scale0: om.scale.clone(),
            });
          }
          groupDrag = {
            anchorId: p.selectedId,
            anchorPos0: m.position.clone(),
            anchorQuat0: m.quaternion.clone(),
            anchorScale0: m.scale.clone(),
            others,
          };
          p.onObjectTransformStart?.();
        } else if (!dragging) {
          if (m && groupDrag) {
            const moved =
              m.position.distanceToSquared(groupDrag.anchorPos0) > 1e-10 ||
              Math.abs(m.quaternion.angleTo(groupDrag.anchorQuat0)) > 1e-5 ||
              m.scale.distanceToSquared(groupDrag.anchorScale0) > 1e-10;
            if (moved) {
              const updates = applyGroupTransformFromAnchor(m);
              emitTransformUpdates(updates, true);
            } else {
              p.onObjectTransformCancel?.();
            }
          } else if (m) {
            const updates = applyGroupTransformFromAnchor(m);
            emitTransformUpdates(updates, true);
          } else {
            p.onObjectTransformCancel?.();
          }
          groupDrag = null;
        }
      } else {
        if (!dragging) {
          p.onObjectTransformCancel?.();
        }
        groupDrag = null;
      }
      requestRender();
    });

    transformControls.addEventListener('objectChange', () => {
      if (!engState.isDraggingGizmo) return;
      const p = propsRef.current;
      if (!p.selectedId) return;
      const m = engState.meshMap.get(p.selectedId);
      if (!m) return;
      const updates = applyGroupTransformFromAnchor(m);
      for (const u of updates) {
        const objLight = engState.objectLightMap.get(u.id);
        if (objLight) {
          objLight.position.set(u.position[0], u.position[1], u.position[2]);
        }
      }
      if (groupDrag && groupDrag.others.length > 0) {
        updateSelectionBoxes();
      } else {
        engState.selectionBox.position.copy(m.position);
        engState.selectionBox.rotation.copy(m.rotation);
        engState.selectionBox.scale.copy(m.scale);
      }
      emitTransformUpdates(updates, false);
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
        const additive = e.ctrlKey || e.metaKey || e.shiftKey;
        const meshes = Array.from(engState.meshMap.values()).filter((m) => m.visible);
        const hits = raycaster.intersectObjects(meshes, false);
        if (hits.length > 0) {
          const hitId = hits[0].object.userData.objectId as string;
          if (hitId) p.onSelectObject(hitId, additive);
        } else if (!additive) {
          p.onSelectObject(null, false);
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
      composer.setSize(w, h);
      bloomPass.resolution.set(w, h);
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
      if (selectionBox.geometry !== unitEdgesGeo) {
        selectionBox.geometry.dispose();
      }
      unitEdgesGeo.dispose();
      (Array.isArray(selectionBox.material) ? selectionBox.material : [selectionBox.material]).forEach((m) => m.dispose());
      secondaryBoxesGroup.clear();
      (secondaryBoxesGroup.userData.lineMat as THREE.Material | undefined)?.dispose();
      editWireframe.geometry.dispose();
      (Array.isArray(editWireframe.material) ? editWireframe.material : [editWireframe.material]).forEach((m) => m.dispose());
      editFaceHighlight.geometry.dispose();
      (Array.isArray(editFaceHighlight.material) ? editFaceHighlight.material : [editFaceHighlight.material]).forEach((m) => m.dispose());
      editVertices.geometry.dispose();
      (Array.isArray(editVertices.material) ? editVertices.material : [editVertices.material]).forEach((m) => m.dispose());
      sculptCursorGeo.dispose();
      (Array.isArray(sculptCursor.material) ? sculptCursor.material : [sculptCursor.material]).forEach((m) => m.dispose());
      dropPreviewGeo.dispose();
      (Array.isArray(dropPreviewRing.material) ? dropPreviewRing.material : [dropPreviewRing.material]).forEach((m) => m.dispose());
      objectLightMap.forEach((pt) => pt.dispose());
      objectLightMap.clear();
      objectLightsRoot.clear();
      controls.dispose();
      transformControls.dispose();
      skyDome.dispose();
      bloomPass.dispose();
      outputPass.dispose();
      composer.dispose();
      composerRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      engineRef.current = null;
    };
  }, []);

  // Swap custom sky HDR texture when imported or cleared
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.skyDome.setCustomHdrTexture(customSkyTexture ?? null);
    eng.skyDome.applyWorld(propsRef.current.world, () => eng.requestRender());
    eng.requestRender();
  }, [customSkyTexture]);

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

    const structureChanged =
      eng.prevSync.objects !== objects ||
      eng.prevSync.shading !== shading ||
      eng.prevSync.selectedId !== selectedId ||
      eng.prevSync.selectedIds !== selectedIds ||
      eng.prevSync.mode !== mode;

    // Detect frame change or playback start once per sync so keyframes re-drive animated objects cleanly
    const frameChanged = prevFrameRef.current !== currentFrame;
    if (frameChanged || isPlaying || editedAtFrameRef.current.frame !== currentFrame) {
      editedAtFrameRef.current = { frame: currentFrame, ids: new Set() };
    }

    if (structureChanged) {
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
          eng.matStateMap.delete(id);
          const staleLight = eng.objectLightMap.get(id);
          if (staleLight) {
            eng.objectLightsRoot.remove(staleLight);
            staleLight.dispose();
            eng.objectLightMap.delete(id);
          }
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
          eng.matStateMap.set(obj.id, { matRef: obj.material, shading, hasVC });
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

          // Only rebuild & recompile material when material config, shading mode, or vertex colors actually changed
          const hasVC = Boolean(mesh.geometry.getAttribute('color'));
          const prevMat = eng.matStateMap.get(obj.id);
          if (
            !prevMat ||
            prevMat.matRef !== obj.material ||
            prevMat.shading !== shading ||
            prevMat.hasVC !== hasVC
          ) {
            (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => m.dispose());
            mesh.material = buildMaterialForObject(obj, shading, eng.isSoftwareGl, hasVC);
            eng.matStateMap.set(obj.id, { matRef: obj.material, shading, hasVC });
          }
        }

        mesh.visible = obj.visible;
        mesh.castShadow = obj.castShadow && !eng.isSoftwareGl;
        mesh.receiveShadow = obj.receiveShadow && !eng.isSoftwareGl;

        // Per-object emitted PointLight sync (Neon / Lamp / Pulse / Luminous objects)
        const wantsObjectLight =
          obj.visible &&
          Boolean(obj.material.emitLight) &&
          ((obj.material.glowMode ?? 'none') !== 'none' || obj.material.emissiveIntensity > 0);
        let objLight = eng.objectLightMap.get(obj.id);
        if (wantsObjectLight) {
          const lightHex =
            obj.material.emissive.toLowerCase() !== '#000000'
              ? obj.material.emissive
              : obj.material.color;
          const power =
            obj.material.emitLightIntensity ??
            Math.min(4.0, Math.max(1.2, obj.material.emissiveIntensity * 1.5));
          const dist = obj.material.emitLightDistance ?? 6.5;
          if (!objLight) {
            objLight = new THREE.PointLight(lightHex, power, dist, 2);
            eng.objectLightsRoot.add(objLight);
            eng.objectLightMap.set(obj.id, objLight);
          } else {
            objLight.color.set(lightHex);
            objLight.intensity = power;
            objLight.distance = dist;
          }
          objLight.position.copy(mesh.position);
        } else if (objLight) {
          eng.objectLightsRoot.remove(objLight);
          objLight.dispose();
          eng.objectLightMap.delete(obj.id);
        }

        const transformSig = `${obj.position.join(',')}|${obj.rotation.join(',')}|${obj.scale.join(',')}`;
        const prevSig = prevTransformSigRef.current.get(obj.id);
        if (!frameChanged && !isPlaying && prevSig !== undefined && prevSig !== transformSig) {
          editedAtFrameRef.current.ids.add(obj.id);
        }
        prevTransformSigRef.current.set(obj.id, transformSig);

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

      const statsSig = `${totalVerts}:${totalTris}:${totalEdges}:${selStats ? `${selStats.vertices}:${selStats.triangles}:${selStats.edges}` : 'none'}`;
      if (statsSig !== eng.prevSync.statsSig) {
        eng.prevSync.statsSig = statsSig;
        onStatsChange({ vertices: totalVerts, triangles: totalTris, edges: totalEdges }, selStats);
      }

      // Expose key state on body for testability
      document.body.dataset.mode = mode;
      document.body.dataset.shading = shading;
      document.body.dataset.objects = String(objects.length);
      document.body.dataset.selected = selectedId ?? '';
      document.body.dataset.selectedIds = (selectedIds && selectedIds.length > 0 ? selectedIds : selectedId ? [selectedId] : []).join(',');

      eng.prevSync.objects = objects;
      eng.prevSync.shading = shading;
      eng.prevSync.selectedId = selectedId;
      eng.prevSync.selectedIds = selectedIds;
      eng.prevSync.mode = mode;
    }

    // Fast transform-only pass (runs on every playback frame with zero material/geometry/stats overhead)
    if (!eng.isDraggingGizmo) {
      for (const obj of objects) {
        const mesh = eng.meshMap.get(obj.id);
        if (!mesh) continue;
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
        const objLight = eng.objectLightMap.get(obj.id);
        if (objLight) {
          objLight.position.copy(mesh.position);
        }
      }
    }

    // Drive camera smoothly from camera keyframes when frame advances or playback is active
    if (!eng.isRenderingVideo && cameraKeyframes && cameraKeyframes.length > 0) {
      const camFrameChanged = prevFrameRef.current !== currentFrame;
      if (isPlaying || camFrameChanged) {
        const camSample = sampleCameraAtFrame(cameraKeyframes, currentFrame);
        if (camSample) {
          eng.cameraGoal = null;
          eng.camera.position.set(camSample.position[0], camSample.position[1], camSample.position[2]);
          eng.controls.target.set(camSample.target[0], camSample.target[1], camSample.target[2]);
          if (Math.abs(eng.camera.fov - camSample.fov) > 1e-3) {
            eng.camera.fov = camSample.fov;
            eng.camera.updateProjectionMatrix();
          }
          eng.controls.update();
        }
      }
    }

    prevFrameRef.current = currentFrame;
    syncOverlays();
    eng.requestRender();
  }, [
    objects,
    selectedId,
    selectedIds,
    mode,
    editSubMode,
    tool,
    space,
    shading,
    selectedFaces,
    selectedVertexIndex,
    currentFrame,
    isPlaying,
    cameraKeyframes,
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
    eng.skyDome.applyWorld(world, () => eng.requestRender());
    eng.bloomPass.strength = world.bloomStrength ?? 0.28;
    eng.bloomPass.radius = world.bloomRadius ?? 0.24;
    eng.bloomPass.threshold = world.bloomThreshold ?? 1.38;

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
          dir.shadow.mapSize.set(2048, 2048);
          dir.shadow.camera.near = 0.5;
          dir.shadow.camera.far = 55;
          dir.shadow.camera.left = -14;
          dir.shadow.camera.right = 14;
          dir.shadow.camera.top = 14;
          dir.shadow.camera.bottom = -14;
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

  // Animation playback loop (VSync requestAnimationFrame on GPU, paced fallback on software WebGL)
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let timerId = 0;
    let lastTime = performance.now();
    let accum = 0;
    let active = true;

    const advance = () => {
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
      if (eng?.isSoftwareGl) {
        timerId = window.setTimeout(advance, 90);
      } else {
        rafId = window.requestAnimationFrame(advance);
      }
    };

    const eng = engineRef.current;
    if (eng?.isSoftwareGl) {
      timerId = window.setTimeout(advance, 50);
    } else {
      rafId = window.requestAnimationFrame(advance);
    }

    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [isPlaying]);

  // Smooth idle animation loop ONLY when visible Pulse or Hologram objects exist on GPU
  const hasLiveGlowAnim = objects.some(
    (o) => o.visible && (o.material.glowMode === 'pulse' || o.material.glowMode === 'hologram')
  );
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng || isPlaying || !hasLiveGlowAnim || eng.isSoftwareGl) return;
    let rafId = 0;
    let lastMs = 0;
    let active = true;
    const tick = (now: number) => {
      if (!active) return;
      if (now - lastMs >= 33) {
        lastMs = now;
        eng.requestRender();
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
    };
  }, [hasLiveGlowAnim, isPlaying]);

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
