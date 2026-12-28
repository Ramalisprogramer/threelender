import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { convertObject3DToSceneObjects } from './threejsConverter';
import {
  applyParsedMTLToObjects,
  exportSceneTo3DSBuffer,
  exportSceneToDXFText,
  exportSceneToOBJAndMTL,
  parse3DSBuffer,
  parseDXFText,
} from './cadFormats';
import type { CameraKeyframe, SceneObjectData } from '../types/studio';
import { buildCameraNodeForExport, type CameraExportState } from './animationExport';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportSceneToGLB(
  exportRoot: THREE.Object3D,
  filename = 'threelender-scene.glb',
  animations: THREE.AnimationClip[] = [],
  cameraOpts?: {
    camera?: CameraExportState;
    cameraKeyframes?: CameraKeyframe[];
  }
): Promise<void> {
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    const opts: Record<string, unknown> = { binary: true };
    if (animations.length > 0) {
      opts.animations = animations;
    }

    let rootToExport: THREE.Object3D = exportRoot;
    const camNode = cameraOpts
      ? buildCameraNodeForExport(cameraOpts.camera, cameraOpts.cameraKeyframes, 'Threelender_Camera')
      : null;
    if (camNode) {
      const wrapper = new THREE.Group();
      wrapper.name = exportRoot.name || 'Threelender_Scene';
      // Shallow clone children recursively sharing geometries/materials to avoid mutating the live group
      exportRoot.children.forEach((child) => {
        wrapper.add(child.clone(true));
      });
      wrapper.add(camNode);
      rootToExport = wrapper;
    }

    exporter.parse(
      rootToExport,
      (result) => {
        if (result instanceof ArrayBuffer) {
          triggerDownload(new Blob([result], { type: 'model/gltf-binary' }), filename);
        } else {
          const json = JSON.stringify(result, null, 2);
          triggerDownload(new Blob([json], { type: 'application/json' }), filename.replace(/\.glb$/, '.gltf'));
        }
        resolve();
      },
      (err) => reject(err),
      opts
    );
  });
}

export function exportSceneToOBJ(exportRoot: THREE.Object3D, filename = 'threelender-scene.obj'): void {
  const exporter = new OBJExporter();
  const objText = exporter.parse(exportRoot);
  triggerDownload(new Blob([objText], { type: 'text/plain;charset=utf-8' }), filename);
}

export function exportSceneToSTL(exportRoot: THREE.Object3D, filename = 'threelender-scene.stl'): void {
  const exporter = new STLExporter();
  const stl = exporter.parse(exportRoot, { binary: true });
  triggerDownload(new Blob([stl], { type: 'application/octet-stream' }), filename);
}

export function exportTextFile(content: string, filename: string, mime = 'application/json'): void {
  triggerDownload(new Blob([content], { type: mime }), filename);
}

export function exportBinaryFile(buffer: ArrayBuffer, filename: string, mime = 'application/octet-stream'): void {
  triggerDownload(new Blob([buffer], { type: mime }), filename);
}

export function exportDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Parses a native Three.js ObjectLoader JSON or BufferGeometry JSON into editable SceneObjectData[].
 */
export function importThreeJsJsonObject(parsed: Record<string, unknown>, baseName: string): SceneObjectData[] {
  const meta = parsed.metadata as Record<string, unknown> | undefined;
  if (meta?.type === 'BufferGeometry' || meta?.type === 'Geometry') {
    const loader = new THREE.BufferGeometryLoader();
    const geo = loader.parse(parsed as unknown as THREE.BufferGeometryJSON);
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: '#cbd2dc', roughness: 0.45, metalness: 0.1 })
    );
    mesh.name = baseName;
    const objects = convertObject3DToSceneObjects(mesh, baseName);
    geo.dispose();
    (mesh.material as THREE.Material).dispose();
    return objects;
  }

  const loader = new THREE.ObjectLoader();
  const root = loader.parse(parsed);
  return convertObject3DToSceneObjects(root, baseName);
}


export function exportSceneTo3DS(
  exportRoot: THREE.Object3D,
  filename = 'threelender-scene.3ds'
): { warnings: string[]; meshCount: number; materialCount: number } {
  const res = exportSceneTo3DSBuffer(exportRoot);
  triggerDownload(new Blob([res.buffer], { type: 'application/octet-stream' }), filename);
  return { warnings: res.warnings, meshCount: res.meshCount, materialCount: res.materialCount };
}

export function exportSceneToDXF(
  exportRoot: THREE.Object3D,
  filename = 'threelender-scene.dxf'
): void {
  const dxfText = exportSceneToDXFText(exportRoot);
  triggerDownload(new Blob([dxfText], { type: 'application/dxf;charset=utf-8' }), filename);
}

export function exportSceneToOBJWithMTL(
  exportRoot: THREE.Object3D,
  baseName = 'threelender-scene'
): { objFilename: string; mtlFilename: string } {
  const res = exportSceneToOBJAndMTL(exportRoot, baseName);
  triggerDownload(new Blob([res.objText], { type: 'text/plain;charset=utf-8' }), res.objFilename);
  window.setTimeout(() => {
    triggerDownload(new Blob([res.mtlText], { type: 'text/plain;charset=utf-8' }), res.mtlFilename);
  }, 150);
  return { objFilename: res.objFilename, mtlFilename: res.mtlFilename };
}

export interface ImportModelReport {
  objects: SceneObjectData[];
  warnings: string[];
  format: string;
}

/**
 * Converts any supported 3D/CAD model file (.glb, .gltf, .obj [+ .mtl], .stl, .ply, .fbx, .dae, .3ds, .dxf)
 * into editable Three.js-backed SceneObjectData[] with warnings for format limits.
 */
export async function importModelFileWithReport(
  file: File,
  companionFiles: File[] = []
): Promise<ImportModelReport> {
  const lower = file.name.toLowerCase();
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'İdxal Edilmiş Model';

  if (lower.endsWith('.3ds')) {
    const buf = await file.arrayBuffer();
    const texMap = new Map<string, string>();
    const createdUrls: string[] = [];
    for (const cf of companionFiles) {
      if (/\.(png|jpe?g)$/i.test(cf.name)) {
        const u = URL.createObjectURL(cf);
        texMap.set(cf.name.toLowerCase(), u);
        createdUrls.push(u);
      }
    }
    try {
      const res = parse3DSBuffer(buf, baseName, { textureUrlMap: texMap });
      return { objects: res.objects, warnings: res.warnings, format: '3DS' };
    } finally {
      if (createdUrls.length > 0) {
        window.setTimeout(() => createdUrls.forEach((u) => URL.revokeObjectURL(u)), 10000);
      }
    }
  }

  if (lower.endsWith('.dxf')) {
    const text = await file.text();
    const res = parseDXFText(text, baseName);
    return { objects: res.objects, warnings: res.warnings, format: 'DXF' };
  }

  if (lower.endsWith('.obj')) {
    const text = await file.text();
    const loader = new OBJLoader();
    const group = loader.parse(text);
    let objects = convertObject3DToSceneObjects(group, baseName);
    const warnings: string[] = [];

    // Automatically locate matching companion .mtl file if provided alongside .obj
    const mtllibMatch = text.match(/^mtllib\s+(.+)$/im);
    const targetMtlName = mtllibMatch?.[1]?.trim().split(/[\\/]/).pop()?.toLowerCase();
    const mtlFile =
      companionFiles.find((f) => f.name.toLowerCase() === targetMtlName) ??
      companionFiles.find((f) => f.name.toLowerCase().endsWith('.mtl'));

    if (mtlFile) {
      const mtlText = await mtlFile.text();
      const applied = applyParsedMTLToObjects(objects, text, mtlText);
      objects = applied.objects;
      if (applied.matchedCount > 0) {
        warnings.push(`${mtlFile.name} material faylı qoşuldu (${applied.matchedCount} obyekt).`);
      }
      // Attach any companion texture files referenced by map_Kd
      for (const texRef of applied.textureRefs) {
        const fname = texRef.split(/[\\/]/).pop()?.toLowerCase();
        if (!fname) continue;
        const texFile = companionFiles.find((f) => f.name.toLowerCase() === fname);
        if (!texFile) continue;
        const dataUrl = await new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result ?? ''));
          r.onerror = () => resolve('');
          r.readAsDataURL(texFile);
        });
        if (!dataUrl) continue;
        objects = objects.map((obj) =>
          obj.material.mapName?.toLowerCase().endsWith(fname)
            ? { ...obj, material: { ...obj.material, mapDataUrl: dataUrl, mapName: texFile.name } }
            : obj
        );
      }
    } else if (mtllibMatch) {
      warnings.push(`OBJ "${targetMtlName}" material faylına istinad edir — onu OBJ ilə birlikdə seçin.`);
    }

    return { objects, warnings, format: 'OBJ' };
  }

  const objects = await importModelFile(file);
  return { objects, warnings: [], format: lower.split('.').pop()?.toUpperCase() ?? '3D' };
}

/**
 * Converts any supported 3D model file (.glb, .gltf, .obj, .stl, .ply, .fbx, .dae)
 * into editable Three.js-backed SceneObjectData[].
 */
export async function importModelFile(file: File): Promise<SceneObjectData[]> {
  const lower = file.name.toLowerCase();
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'İdxal Edilmiş Model';

  if (lower.endsWith('.3ds')) {
    const buf = await file.arrayBuffer();
    return parse3DSBuffer(buf, baseName).objects;
  }

  if (lower.endsWith('.dxf')) {
    const text = await file.text();
    return parseDXFText(text, baseName).objects;
  }

  if (lower.endsWith('.obj')) {
    const text = await file.text();
    const loader = new OBJLoader();
    const group = loader.parse(text);
    return convertObject3DToSceneObjects(group, baseName);
  }

  if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
    const buf = await file.arrayBuffer();
    const loader = new GLTFLoader();
    return new Promise((resolve, reject) => {
      loader.parse(
        buf,
        '',
        (gltf) => resolve(convertObject3DToSceneObjects(gltf.scene, baseName)),
        (err) => reject(err)
      );
    });
  }

  if (lower.endsWith('.stl')) {
    const buf = await file.arrayBuffer();
    const loader = new STLLoader();
    const geo = loader.parse(buf);
    const hasColors = Boolean(geo.getAttribute('color'));
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        color: hasColors ? '#ffffff' : '#cbd2dc',
        vertexColors: hasColors,
        roughness: 0.42,
        metalness: 0.12,
      })
    );
    mesh.name = baseName;
    const objects = convertObject3DToSceneObjects(mesh, baseName);
    geo.dispose();
    (mesh.material as THREE.Material).dispose();
    return objects;
  }

  if (lower.endsWith('.ply')) {
    const buf = await file.arrayBuffer();
    const loader = new PLYLoader();
    const geo = loader.parse(buf);
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    const hasColors = Boolean(geo.getAttribute('color'));
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        color: hasColors ? '#ffffff' : '#d0d7e2',
        vertexColors: hasColors,
        roughness: 0.48,
        metalness: 0.08,
      })
    );
    mesh.name = baseName;
    const objects = convertObject3DToSceneObjects(mesh, baseName);
    geo.dispose();
    (mesh.material as THREE.Material).dispose();
    return objects;
  }

  if (lower.endsWith('.fbx')) {
    const buf = await file.arrayBuffer();
    const loader = new FBXLoader();
    const group = loader.parse(buf, '');
    return convertObject3DToSceneObjects(group, baseName);
  }

  if (lower.endsWith('.dae')) {
    const text = await file.text();
    const loader = new ColladaLoader();
    const collada = loader.parse(text, '');
    if (!collada?.scene) return [];
    return convertObject3DToSceneObjects(collada.scene, baseName);
  }

  return [];
}
