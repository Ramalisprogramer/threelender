import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {
  CameraKeyframe,
  MaterialConfig,
  SceneLightData,
  SceneObjectData,
  WorldSettings,
} from '../types/studio';
import { serializeGeometryData } from './geometryOps';
import { DEFAULT_MATERIAL, generateId } from './sceneModel';
import {
  buildAnimationCodeHelper,
  buildAnimationUsageComment,
  buildCameraDeclarationsCode,
  buildCameraNodeForExport,
  buildCameraSampleHelper,
  buildEasingCodeHelper,
  buildSceneAnimationClip,
  resolveExportCamera,
  roundCameraKeyframesForExport,
  roundKeyframesForExport,
  type CameraExportState,
} from './animationExport';
import { buildSkyExportCode, extractSkyConfigFromWorld } from './skyAndNeon';

export const SUPPORTED_MODEL_EXTENSIONS = [
  '.tlndr',
  '.glb',
  '.gltf',
  '.obj',
  '.mtl',
  '.stl',
  '.ply',
  '.fbx',
  '.dae',
  '.3ds',
  '.dxf',
  '.c4d',
  '.psd',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.tga',
  '.hdr',
  '.blend',
  '.ts',
  '.json',
  '.zip',
] as const;

export const IMPORT_ACCEPT_ATTR = SUPPORTED_MODEL_EXTENSIONS.join(',');

export type ThreeJsOutputMode = 'js' | 'ts' | 'json';

export interface ThreeJsExportEntry {
  data: SceneObjectData;
  geometry: THREE.BufferGeometry;
}

export interface ThreeJsCodeOptions {
  format: 'js' | 'ts';
  includeLightsAndWorld: boolean;
  includeKeyframes: boolean;
  sceneName: string;
  lights?: SceneLightData[];
  world?: WorldSettings;
  precision?: number;
  fps?: number;
  camera?: CameraExportState;
  cameraKeyframes?: CameraKeyframe[];
}

export function isSupportedImportFile(filename: string): boolean {
  const lower = filename.toLowerCase();
  return SUPPORTED_MODEL_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function roundNum(value: number, precision = 4): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, precision);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function sanitizeIdentifier(raw: string, fallback = 'model'): string {
  const map: Record<string, string> = {
    ə: 'e', Ə: 'E',
    ş: 's', Ş: 'S',
    ç: 'c', Ç: 'C',
    ğ: 'g', Ğ: 'G',
    ı: 'i', İ: 'I',
    ö: 'o', Ö: 'O',
    ü: 'u', Ü: 'U',
  };
  const ascii = raw
    .replace(/[əƏşŞçÇğĞıİöÖüÜ]/g, (ch) => map[ch] ?? ch)
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!ascii) return fallback;
  const safe = /^[0-9]/.test(ascii) ? `_${ascii}` : ascii;
  return safe.slice(0, 40);
}

/**
 * Detects whether a parsed JSON value is a native Three.js ObjectLoader JSON
 * (Scene / Group / Mesh) or standalone BufferGeometry JSON.
 */
export function isThreeJsObjectJson(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const rec = value as Record<string, unknown>;
  if (rec.metadata && typeof rec.metadata === 'object') {
    const meta = rec.metadata as Record<string, unknown>;
    if (
      meta.type === 'Object' ||
      meta.type === 'BufferGeometry' ||
      meta.type === 'Geometry' ||
      typeof meta.generator === 'string'
    ) {
      return Boolean(rec.object || rec.data);
    }
  }
  if (rec.object && typeof rec.object === 'object') {
    const obj = rec.object as Record<string, unknown>;
    if (typeof obj.type === 'string' && typeof obj.uuid === 'string') {
      return true;
    }
  }
  return false;
}

function toHexColor(c: unknown, fallback: string): string {
  if (c instanceof THREE.Color) {
    return `#${c.getHexString()}`;
  }
  return fallback;
}

/**
 * Safely extracts a PNG data URL (when in a browser environment) and metadata
 * from a Three.js Texture (supports data URIs, Image/Canvas/ImageBitmap, and DataTexture).
 */
export function extractDataUrlFromThreeTexture(tex: THREE.Texture | null | undefined): {
  dataUrl?: string;
  name?: string;
  flipY?: boolean;
} {
  if (!tex) return {};
  const name = tex.name || undefined;
  const flipY = typeof tex.flipY === 'boolean' ? tex.flipY : undefined;
  const img = tex.image as
    | HTMLImageElement
    | HTMLCanvasElement
    | ImageBitmap
    | {
        src?: string;
        width?: number;
        height?: number;
        data?: Uint8Array | Uint8ClampedArray;
      }
    | undefined;

  if (!img) return { name, flipY };
  const src = (img as { src?: string }).src;
  if (typeof src === 'string' && src.startsWith('data:')) {
    return { dataUrl: src, name, flipY };
  }

  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const w = Number((img as { width?: number }).width) || 0;
    const h = Number((img as { height?: number }).height) || 0;
    if (w > 0 && h > 0) {
      const rawData = (img as { data?: Uint8Array | Uint8ClampedArray }).data;
      if (rawData && rawData.length >= w * h * 3) {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = Math.min(w, 2048);
          canvas.height = Math.min(h, 2048);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            const srcCanvas = document.createElement('canvas');
            srcCanvas.width = w;
            srcCanvas.height = h;
            const sctx = srcCanvas.getContext('2d');
            if (sctx) {
              const imageData = sctx.createImageData(w, h);
              if (rawData.length >= w * h * 4) {
                imageData.data.set(rawData.subarray(0, w * h * 4));
              } else {
                const dst = imageData.data;
                for (let i = 0, j = 0; i < w * h * 3; i += 3, j += 4) {
                  dst[j] = rawData[i];
                  dst[j + 1] = rawData[i + 1];
                  dst[j + 2] = rawData[i + 2];
                  dst[j + 3] = 255;
                }
              }
              sctx.putImageData(imageData, 0, 0);
              ctx.drawImage(srcCanvas, 0, 0, canvas.width, canvas.height);
              return { dataUrl: canvas.toDataURL('image/png'), name, flipY };
            }
          }
        } catch {
          // Ignore unsupported DataTexture buffer
        }
      }

      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(w, 2048);
        canvas.height = Math.min(h, 2048);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img as CanvasImageSource, 0, 0, canvas.width, canvas.height);
          return { dataUrl: canvas.toDataURL('image/png'), name, flipY };
        }
      } catch {
        // Ignore tainted canvas
      }
    }
  }
  return { name, flipY };
}

/**
 * Extracts editable PBR MaterialConfig properties (including embedded diffuse/normal maps)
 * from any Three.js material.
 */
export function extractMaterialConfigFromThree(
  mat: THREE.Material | THREE.Material[] | undefined
): MaterialConfig {
  const target = Array.isArray(mat) ? mat[0] : mat;
  if (!target) {
    return { ...DEFAULT_MATERIAL, color: '#cbd2dc', roughness: 0.45, metalness: 0.1 };
  }

  const m = target as THREE.MeshPhysicalMaterial &
    THREE.MeshStandardMaterial &
    THREE.MeshPhongMaterial &
    THREE.MeshBasicMaterial;
  const color = toHexColor(m.color, '#cbd2dc');
  const emissive = toHexColor(m.emissive, '#000000');

  let roughness = DEFAULT_MATERIAL.roughness;
  if (typeof m.roughness === 'number' && Number.isFinite(m.roughness)) {
    roughness = THREE.MathUtils.clamp(m.roughness, 0, 1);
  } else if (typeof m.shininess === 'number' && Number.isFinite(m.shininess)) {
    roughness = THREE.MathUtils.clamp(1 - Math.sqrt(m.shininess / 100), 0.05, 1);
  }

  const metalness =
    typeof m.metalness === 'number' && Number.isFinite(m.metalness)
      ? THREE.MathUtils.clamp(m.metalness, 0, 1)
      : 0.08;

  const emissiveIntensity =
    typeof m.emissiveIntensity === 'number' && Number.isFinite(m.emissiveIntensity)
      ? Math.max(0, m.emissiveIntensity)
      : emissive !== '#000000'
      ? 1
      : 0;

  const opacity =
    typeof m.opacity === 'number' && Number.isFinite(m.opacity)
      ? THREE.MathUtils.clamp(m.opacity, 0.05, 1)
      : 1;

  const clearcoat =
    typeof m.clearcoat === 'number' && Number.isFinite(m.clearcoat)
      ? THREE.MathUtils.clamp(m.clearcoat, 0, 1)
      : 0;

  const transmission =
    typeof m.transmission === 'number' && Number.isFinite(m.transmission)
      ? THREE.MathUtils.clamp(m.transmission, 0, 1)
      : 0;

  const diffTex = extractDataUrlFromThreeTexture(m.map);
  const normTex = extractDataUrlFromThreeTexture(m.normalMap);

  return {
    color,
    roughness: roundNum(roughness, 3),
    metalness: roundNum(metalness, 3),
    emissive,
    emissiveIntensity: roundNum(emissiveIntensity, 3),
    opacity: roundNum(opacity, 3),
    clearcoat: roundNum(clearcoat, 3),
    transmission: roundNum(transmission, 3),
    wireframe: Boolean(m.wireframe),
    flatShading: Boolean(m.flatShading),
    doubleSided: m.side === THREE.DoubleSide,
    ...(diffTex.dataUrl ? { mapDataUrl: diffTex.dataUrl } : {}),
    ...(diffTex.name ? { mapName: diffTex.name } : {}),
    ...(diffTex.flipY !== undefined ? { mapFlipY: diffTex.flipY } : {}),
    ...(normTex.dataUrl ? { normalMapDataUrl: normTex.dataUrl } : {}),
    ...(normTex.name ? { normalMapName: normTex.name } : {}),
    ...(normTex.flipY !== undefined ? { normalMapFlipY: normTex.flipY } : {}),
  };
}

function normalizeGeometryAttributes(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  const pos = g.getAttribute('position');
  if (!g.getAttribute('uv') && pos) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
  }

  // Preserve vertex colors normalized as linear RGB Float32 (itemSize 3)
  const rawCol = g.getAttribute('color');
  if (rawCol && pos && rawCol.count === pos.count && rawCol.itemSize >= 3) {
    const out = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const r = rawCol.getX(i);
      const gg = rawCol.getY(i);
      const b = rawCol.getZ(i);
      out[i * 3] = Number.isFinite(r) ? THREE.MathUtils.clamp(r, 0, 1) : 1;
      out[i * 3 + 1] = Number.isFinite(gg) ? THREE.MathUtils.clamp(gg, 0, 1) : 1;
      out[i * 3 + 2] = Number.isFinite(b) ? THREE.MathUtils.clamp(b, 0, 1) : 1;
    }
    g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  } else if (rawCol) {
    g.deleteAttribute('color');
  }

  // Strip extra attributes (tangent, skinIndex, etc.) so mergeGeometries and JSON stay clean
  for (const attrName of Object.keys(g.attributes)) {
    if (
      attrName !== 'position' &&
      attrName !== 'normal' &&
      attrName !== 'uv' &&
      attrName !== 'color'
    ) {
      g.deleteAttribute(attrName);
    }
  }
  return g;
}

function sliceGeometryRange(
  nonIndexed: THREE.BufferGeometry,
  start: number,
  count: number
): THREE.BufferGeometry | null {
  const pos = nonIndexed.getAttribute('position');
  if (!pos) return null;
  const safeStart = Math.max(0, start);
  const safeEnd = Math.min(pos.count, safeStart + Math.max(0, count));
  const actualCount = safeEnd - safeStart;
  if (actualCount < 3) return null;

  const sliced = new THREE.BufferGeometry();
  const copyAttr = (name: string, itemSize: number) => {
    const src = nonIndexed.getAttribute(name);
    if (!src) return;
    const arr = new Float32Array(actualCount * itemSize);
    for (let i = 0; i < actualCount; i++) {
      const si = safeStart + i;
      arr[i * itemSize] = src.getX(si);
      if (itemSize >= 2) arr[i * itemSize + 1] = src.getY(si);
      if (itemSize >= 3) arr[i * itemSize + 2] = src.getZ(si);
    }
    sliced.setAttribute(name, new THREE.BufferAttribute(arr, itemSize));
  };

  copyAttr('position', 3);
  if (nonIndexed.getAttribute('normal')) copyAttr('normal', 3);
  if (nonIndexed.getAttribute('uv')) copyAttr('uv', 2);
  if (nonIndexed.getAttribute('color')) copyAttr('color', 3);
  return sliced;
}

function bakeVertexColor(geo: THREE.BufferGeometry, hexColor: string): void {
  const pos = geo.getAttribute('position');
  if (!pos) return;
  const tint = new THREE.Color(hexColor);
  const existing = geo.getAttribute('color');
  const out = new Float32Array(pos.count * 3);
  if (existing && existing.count === pos.count && existing.itemSize >= 3) {
    for (let i = 0; i < pos.count; i++) {
      out[i * 3] = existing.getX(i) * tint.r;
      out[i * 3 + 1] = existing.getY(i) * tint.g;
      out[i * 3 + 2] = existing.getZ(i) * tint.b;
    }
  } else {
    for (let i = 0; i < pos.count; i++) {
      out[i * 3] = tint.r;
      out[i * 3 + 1] = tint.g;
      out[i * 3 + 2] = tint.b;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
}

function ensureColorAttributeConsistency(geos: THREE.BufferGeometry[]): void {
  const anyColor = geos.some((g) => Boolean(g.getAttribute('color')));
  if (!anyColor) return;
  for (const g of geos) {
    if (!g.getAttribute('color')) {
      bakeVertexColor(g, '#ffffff');
    }
  }
}

function materialGroupKey(m: MaterialConfig): string {
  return [
    m.color.toLowerCase(),
    m.roughness,
    m.metalness,
    m.emissive.toLowerCase(),
    m.emissiveIntensity,
    m.opacity,
    m.clearcoat,
    m.transmission,
    m.wireframe ? 1 : 0,
    m.flatShading ? 1 : 0,
    m.doubleSided ? 1 : 0,
    m.mapName ?? '',
    m.mapFlipY ?? true,
    m.mapDataUrl ? m.mapDataUrl.length + ':' + m.mapDataUrl.slice(-24) : '',
    m.normalMapName ?? '',
    m.normalMapFlipY ?? true,
    m.normalMapDataUrl ? m.normalMapDataUrl.length + ':' + m.normalMapDataUrl.slice(-24) : '',
  ].join('|');
}

/**
 * Converts any loaded Three.js Object3D hierarchy (GLTF, OBJ, FBX, DAE, STL, PLY, ObjectLoader)
 * into editable Threelender SceneObjectData[] with normalized transforms and preserved PBR materials,
 * embedded textures, multi-material groups, and vertex colors.
 */
export function convertObject3DToSceneObjects(
  root: THREE.Object3D,
  baseName: string,
  options: { maxSeparateMeshes?: number; normalizeSize?: boolean; preserveTransforms?: boolean } = {}
): SceneObjectData[] {
  const maxSeparate = options.maxSeparateMeshes ?? 24;
  const shouldNormalize = options.normalizeSize ?? true;
  const preserveTransforms = Boolean(options.preserveTransforms) && !shouldNormalize;

  root.updateMatrixWorld(true);

  const collected: {
    name: string;
    geometry: THREE.BufferGeometry;
    material: MaterialConfig;
    castShadow: boolean;
    receiveShadow: boolean;
    worldMatrix?: THREE.Matrix4;
  }[] = [];

  root.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    if (child.name === '__threelender_sky_dome__') return;
    const mesh = child as THREE.Mesh;
    const posAttr = mesh.geometry?.getAttribute('position');
    if (!posAttr || posAttr.count < 3) return;

    const baseGeo = normalizeGeometryAttributes(mesh.geometry);
    if (!preserveTransforms) {
      baseGeo.applyMatrix4(mesh.matrixWorld);
    }
    baseGeo.computeVertexNormals();

    const meshName = mesh.name?.trim() || `${baseName}_${collected.length + 1}`;
    const rawMats = Array.isArray(mesh.material) ? mesh.material : null;
    const groups = mesh.geometry.groups;

    if (rawMats && rawMats.length > 1 && groups && groups.length > 0) {
      // Split indexed or non-indexed multi-material mesh into per-material sub-meshes
      // Note: baseGeo is non-indexed, so if mesh.geometry was indexed we map group ranges directly
      // only when start/count already correspond to triangle vertices (after toNonIndexed, Three.js
      // preserves group offsets in expanded vertex counts!).
      const baseCount = baseGeo.getAttribute('position').count;
      const rawCount = mesh.geometry.index
        ? mesh.geometry.index.count
        : mesh.geometry.getAttribute('position').count;
      const scaleIdx = rawCount > 0 ? baseCount / rawCount : 1;

      const byMatIdx = new Map<number, THREE.BufferGeometry[]>();
      for (const grp of groups) {
        const matIdx = grp.materialIndex ?? 0;
        const mat = rawMats[matIdx] ?? rawMats[0];
        if (!mat) continue;
        const s = Math.round(grp.start * scaleIdx);
        const c = Math.round(grp.count * scaleIdx);
        const sliced = sliceGeometryRange(baseGeo, s, c);
        if (!sliced) continue;
        const list = byMatIdx.get(matIdx);
        if (list) list.push(sliced);
        else byMatIdx.set(matIdx, [sliced]);
      }

      if (byMatIdx.size > 0) {
        byMatIdx.forEach((parts, matIdx) => {
          ensureColorAttributeConsistency(parts);
          const mergedPart = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
          if (parts.length > 1) {
            parts.forEach((p) => p.dispose());
          }
          if (!mergedPart) return;
          mergedPart.computeBoundingBox();
          const matObj = rawMats[matIdx] ?? rawMats[0];
          const matLabel = matObj?.name?.trim();
          collected.push({
            name:
              byMatIdx.size === 1
                ? meshName
                : matLabel
                ? `${meshName} (${matLabel})`
                : `${meshName}_${matIdx + 1}`,
            geometry: mergedPart,
            material: extractMaterialConfigFromThree(matObj),
            castShadow: Boolean(mesh.castShadow),
            receiveShadow: mesh.receiveShadow !== false,
            ...(preserveTransforms ? { worldMatrix: mesh.matrixWorld.clone() } : {}),
          });
        });
        baseGeo.dispose();
        return;
      }
    }

    baseGeo.computeBoundingBox();
    collected.push({
      name: meshName,
      geometry: baseGeo,
      material: extractMaterialConfigFromThree(mesh.material),
      castShadow: Boolean(mesh.castShadow),
      receiveShadow: mesh.receiveShadow !== false,
      ...(preserveTransforms ? { worldMatrix: mesh.matrixWorld.clone() } : {}),
    });
  });

  if (collected.length === 0) return [];

  // Compute global bounding box across all meshes so multi-part models keep relative layout
  const globalBox = new THREE.Box3();
  for (const item of collected) {
    if (item.geometry.boundingBox) {
      globalBox.union(item.geometry.boundingBox);
    }
  }

  let scaleFactor = 1;
  const shift = new THREE.Vector3(0, 0, 0);
  if (shouldNormalize && !globalBox.isEmpty()) {
    const size = new THREE.Vector3();
    globalBox.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    if (maxDim > 8 || maxDim < 0.25) {
      scaleFactor = 2.4 / maxDim;
    }
    const center = new THREE.Vector3();
    globalBox.getCenter(center);
    shift.set(-center.x, -globalBox.min.y, -center.z);
  }

  const applyGlobalNormalization = (geo: THREE.BufferGeometry) => {
    if (!shouldNormalize) return;
    if (shift.lengthSq() > 1e-8) {
      geo.translate(shift.x, shift.y, shift.z);
    }
    if (Math.abs(scaleFactor - 1) > 1e-4) {
      geo.scale(scaleFactor, scaleFactor, scaleFactor);
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  };

  let itemsToEmit = collected;

  // If too many sub-meshes exist, first merge parts that share the exact same PBR material & textures
  if (collected.length > maxSeparate) {
    // Bake deferred world matrices into geometries before merging buckets
    for (const c of collected) {
      if (c.worldMatrix) {
        c.geometry.applyMatrix4(c.worldMatrix);
        c.geometry.computeVertexNormals();
        c.geometry.computeBoundingBox();
        c.worldMatrix = undefined;
      }
    }
    const bucketMap = new Map<
      string,
      { name: string; material: MaterialConfig; parts: THREE.BufferGeometry[] }
    >();
    for (const c of collected) {
      const key = materialGroupKey(c.material);
      const existing = bucketMap.get(key);
      if (existing) {
        existing.parts.push(c.geometry);
      } else {
        bucketMap.set(key, { name: c.name, material: c.material, parts: [c.geometry] });
      }
    }

    const groupedItems: typeof collected = [];
    bucketMap.forEach((bucket) => {
      if (bucket.parts.length === 1) {
        groupedItems.push({
          name: bucket.name,
          geometry: bucket.parts[0],
          material: bucket.material,
          castShadow: true,
          receiveShadow: true,
        });
        return;
      }
      ensureColorAttributeConsistency(bucket.parts);
      const mergedBucket = mergeGeometries(bucket.parts, false);
      bucket.parts.forEach((p) => {
        if (p !== mergedBucket) p.dispose();
      });
      if (!mergedBucket) return;
      mergedBucket.computeVertexNormals();
      mergedBucket.computeBoundingBox();
      groupedItems.push({
        name: bucket.name,
        geometry: mergedBucket,
        material: bucket.material,
        castShadow: true,
        receiveShadow: true,
      });
    });

    if (groupedItems.length <= maxSeparate) {
      itemsToEmit = groupedItems;
    } else {
      // Keep textured material groups separate (so textures don't bleed onto untextured parts)
      // and merge remaining untextured groups into a single mesh with baked vertex colors!
      const textured = groupedItems.filter((it) => Boolean(it.material.mapDataUrl));
      const untextured = groupedItems.filter((it) => !it.material.mapDataUrl);

      const keptTextured = textured.slice(0, Math.max(0, maxSeparate - 1));
      const overflowTextured = textured.slice(keptTextured.length);
      const toBakeAndMerge = [...untextured, ...overflowTextured];

      const nextEmit: typeof collected = [...keptTextured];
      if (toBakeAndMerge.length > 0) {
        const parts = toBakeAndMerge.map((c) => {
          applyGlobalNormalization(c.geometry);
          bakeVertexColor(c.geometry, c.material.color);
          return c.geometry;
        });
        const merged = mergeGeometries(parts, false);
        const firstMat = toBakeAndMerge[0].material;
        parts.forEach((p) => {
          if (p !== merged) p.dispose();
        });
        if (merged) {
          merged.computeVertexNormals();
          merged.computeBoundingBox();
          merged.computeBoundingSphere();

          // If only untextured merged item exists, emit right away (already normalized)
          if (keptTextured.length === 0) {
            const obj: SceneObjectData = {
              id: generateId('imp'),
              name: baseName,
              kind: 'imported',
              position: [0, 0, 0],
              rotation: [0, 0, 0],
              scale: [1, 1, 1],
              visible: true,
              locked: false,
              castShadow: true,
              receiveShadow: true,
              material: {
                ...firstMat,
                color: '#ffffff',
                mapDataUrl: undefined,
                mapName: undefined,
                mapFlipY: undefined,
              },
              modifiers: [],
              keyframes: [],
              customGeometry: serializeGeometryData(merged),
            };
            merged.dispose();
            return [obj];
          }

          // Otherwise emit textured groups + the color-baked merged mesh
          const results: SceneObjectData[] = [];
          for (let i = 0; i < keptTextured.length; i++) {
            const item = keptTextured[i];
            applyGlobalNormalization(item.geometry);
            const localCenter = new THREE.Vector3();
            item.geometry.computeBoundingBox();
            if (item.geometry.boundingBox) {
              item.geometry.boundingBox.getCenter(localCenter);
              item.geometry.translate(-localCenter.x, -localCenter.y, -localCenter.z);
              item.geometry.computeBoundingBox();
              item.geometry.computeBoundingSphere();
            }
            results.push({
              id: generateId('imp'),
              name: item.name,
              kind: 'imported',
              position: [
                roundNum(localCenter.x, 4),
                roundNum(localCenter.y, 4),
                roundNum(localCenter.z, 4),
              ],
              rotation: [0, 0, 0],
              scale: [1, 1, 1],
              visible: true,
              locked: false,
              castShadow: item.castShadow,
              receiveShadow: item.receiveShadow,
              material: item.material,
              modifiers: [],
              keyframes: [],
              customGeometry: serializeGeometryData(item.geometry),
            });
            item.geometry.dispose();
          }

          const mergedCenter = new THREE.Vector3();
          merged.computeBoundingBox();
          if (merged.boundingBox) {
            merged.boundingBox.getCenter(mergedCenter);
            merged.translate(-mergedCenter.x, -mergedCenter.y, -mergedCenter.z);
            merged.computeBoundingBox();
            merged.computeBoundingSphere();
          }
          results.push({
            id: generateId('imp'),
            name: baseName,
            kind: 'imported',
            position: [
              roundNum(mergedCenter.x, 4),
              roundNum(mergedCenter.y, 4),
              roundNum(mergedCenter.z, 4),
            ],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
            visible: true,
            locked: false,
            castShadow: true,
            receiveShadow: true,
            material: {
              ...firstMat,
              color: '#ffffff',
              mapDataUrl: undefined,
              mapName: undefined,
              mapFlipY: undefined,
            },
            modifiers: [],
            keyframes: [],
            customGeometry: serializeGeometryData(merged),
          });
          merged.dispose();
          return results;
        }
      }
      itemsToEmit = nextEmit;
    }
  }

  // Keep each mesh separate; when preserveTransforms is true keep exact local pivot + TRS
  // so imported keyframes align 1:1 without double-rotation or baked-scale distortion.
  const results: SceneObjectData[] = [];
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');

  for (let i = 0; i < itemsToEmit.length; i++) {
    const item = itemsToEmit[i];

    const displayName =
      preserveTransforms && item.name
        ? item.name
        : itemsToEmit.length === 1
        ? baseName
        : item.name.startsWith('mesh_') || item.name === 'Object_0'
        ? `${baseName} ${i + 1}`
        : item.name;

    if (preserveTransforms && item.worldMatrix) {
      item.worldMatrix.decompose(tmpPos, tmpQuat, tmpScale);
      tmpEuler.setFromQuaternion(tmpQuat, 'XYZ');
      item.geometry.computeBoundingBox();
      item.geometry.computeBoundingSphere();
      results.push({
        id: generateId('imp'),
        name: displayName,
        kind: 'imported',
        position: [roundNum(tmpPos.x, 4), roundNum(tmpPos.y, 4), roundNum(tmpPos.z, 4)],
        rotation: [roundNum(tmpEuler.x, 4), roundNum(tmpEuler.y, 4), roundNum(tmpEuler.z, 4)],
        scale: [roundNum(tmpScale.x, 4), roundNum(tmpScale.y, 4), roundNum(tmpScale.z, 4)],
        visible: true,
        locked: false,
        castShadow: item.castShadow,
        receiveShadow: item.receiveShadow,
        material: item.material,
        modifiers: [],
        keyframes: [],
        customGeometry: serializeGeometryData(item.geometry),
      });
      item.geometry.dispose();
      continue;
    }

    applyGlobalNormalization(item.geometry);

    const localCenter = new THREE.Vector3();
    item.geometry.computeBoundingBox();
    if (item.geometry.boundingBox) {
      item.geometry.boundingBox.getCenter(localCenter);
      item.geometry.translate(-localCenter.x, -localCenter.y, -localCenter.z);
      item.geometry.computeBoundingBox();
      item.geometry.computeBoundingSphere();
    }

    results.push({
      id: generateId('imp'),
      name: displayName,
      kind: 'imported',
      position: [
        roundNum(localCenter.x, 4),
        roundNum(localCenter.y, 4),
        roundNum(localCenter.z, 4),
      ],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      visible: true,
      locked: false,
      castShadow: item.castShadow,
      receiveShadow: item.receiveShadow,
      material: item.material,
      modifiers: [],
      keyframes: [],
      customGeometry: serializeGeometryData(item.geometry),
    });
    item.geometry.dispose();
  }

  return results;
}

function formatNumberArray(arr: ArrayLike<number>, precision: number, perLine = 12): string {
  const parts: string[] = [];
  for (let i = 0; i < arr.length; i++) {
    parts.push(String(roundNum(arr[i], precision)));
  }
  if (parts.length <= perLine) {
    return parts.join(', ');
  }
  const lines: string[] = [];
  for (let i = 0; i < parts.length; i += perLine) {
    lines.push('    ' + parts.slice(i, i + perLine).join(', '));
  }
  return '\n' + lines.join(',\n') + '\n  ';
}

function formatVec3Literal(v: [number, number, number], precision: number): string {
  return `${roundNum(v[0], precision)}, ${roundNum(v[1], precision)}, ${roundNum(v[2], precision)}`;
}

/**
 * Generates clean, self-contained, runnable Three.js ES module code (.js or .ts).
 */
export function generateThreeJsCode(
  entries: ThreeJsExportEntry[],
  options: ThreeJsCodeOptions
): string {
  const isTs = options.format === 'ts';
  const prec = options.precision ?? 4;
  const exportFnName = options.includeLightsAndWorld
    ? `create${sanitizeIdentifier(options.sceneName, 'ThreelenderScene')}`
    : `create${sanitizeIdentifier(options.sceneName, 'ThreelenderModel')}`;

  const usedNames = new Set<string>();
  const uniqueVar = (base: string, idx: number) => {
    const clean = sanitizeIdentifier(base, `mesh_${idx + 1}`).toLowerCase();
    let candidate = clean;
    let suffix = 2;
    while (usedNames.has(candidate)) {
      candidate = `${clean}_${suffix++}`;
    }
    usedNames.add(candidate);
    return candidate;
  };

  const safeFps = Math.max(1, Number.isFinite(options.fps) ? Math.round(options.fps!) : 24);
  const roundedCamKfs =
    options.includeKeyframes && options.cameraKeyframes && options.cameraKeyframes.length > 0
      ? roundCameraKeyframesForExport(options.cameraKeyframes)
      : [];
  const hasCamKfs = roundedCamKfs.length > 0;
  const resolvedCam = resolveExportCamera(options.camera, options.includeKeyframes ? options.cameraKeyframes : undefined);
  const hasObjectKfs = options.includeKeyframes && entries.some((e) => e.data.keyframes.length > 0);
  const hasAnyAnim = hasObjectKfs || hasCamKfs;

  const lines: string[] = [];
  lines.push(`// Threelender tərəfindən yaradılmış Three.js ${isTs ? 'TypeScript' : 'JavaScript'} modulu`);
  lines.push(`// Səhnə: ${options.sceneName}`);
  lines.push(`// Obyekt sayı: ${entries.length}`);
  if (resolvedCam) {
    lines.push(`// Kamera: ${hasCamKfs ? `${roundedCamKfs.length} keyframe` : 'statik'}`);
  }
  if (hasAnyAnim) {
    lines.push(`// FPS: ${safeFps}`);
  }
  lines.push(`import * as THREE from 'three';`);
  if (hasAnyAnim) {
    lines.push(`export const animationFps = ${safeFps};`);
  }
  if (resolvedCam || hasCamKfs) {
    lines.push(...buildCameraDeclarationsCode(options.format, resolvedCam, roundedCamKfs));
  }
  const skyExport = options.includeLightsAndWorld
    ? buildSkyExportCode(options.format, options.world, false)
    : { declarations: [], sceneLines: [] };
  if (skyExport.declarations.length > 0) {
    lines.push(...skyExport.declarations);
  }
  lines.push('');

  if (options.includeLightsAndWorld && options.world) {
    lines.push(`export function ${exportFnName}()${isTs ? ': THREE.Scene' : ''} {`);
    lines.push(`  const scene = new THREE.Scene();`);
    lines.push(`  scene.background = new THREE.Color('${options.world.background}');`);
    if (options.world.fogEnabled) {
      lines.push(
        `  scene.fog = new THREE.FogExp2('${options.world.fogColor}', ${roundNum(options.world.fogDensity, 4)});`
      );
    }
    if (skyExport.sceneLines.length > 0) {
      lines.push(...skyExport.sceneLines);
    }
    lines.push(`  const root = new THREE.Group();`);
    lines.push(`  root.name = ${JSON.stringify(options.sceneName)};`);
  } else {
    lines.push(`export function ${exportFnName}()${isTs ? ': THREE.Group' : ''} {`);
    lines.push(`  const root = new THREE.Group();`);
    lines.push(`  root.name = ${JSON.stringify(options.sceneName)};`);
  }

  lines.push('');

  const keyframeSpecs: { name: string; keyframes: SceneObjectData['keyframes'] }[] = [];

  entries.forEach(({ data, geometry }, idx) => {
    const varName = uniqueVar(data.name, idx);
    const geoVar = `${varName}Geo`;
    const matVar = `${varName}Mat`;
    const meshVar = `${varName}Mesh`;

    const pos = geometry.getAttribute('position');
    if (!pos || pos.count === 0) return;

    const norm = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    const col = geometry.getAttribute('color');
    const hasVertexColors = Boolean(col && col.count === pos.count && col.itemSize >= 3);
    const index = geometry.getIndex();

    lines.push(`  // --- ${data.name} ---`);
    lines.push(`  const ${geoVar} = new THREE.BufferGeometry();`);
    lines.push(
      `  ${geoVar}.setAttribute('position', new THREE.BufferAttribute(new Float32Array([${formatNumberArray(
        pos.array,
        prec,
        12
      )}]), 3));`
    );
    if (norm && norm.count === pos.count) {
      lines.push(
        `  ${geoVar}.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([${formatNumberArray(
          norm.array,
          prec,
          12
        )}]), 3));`
      );
    }
    if (uv && uv.count === pos.count) {
      lines.push(
        `  ${geoVar}.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([${formatNumberArray(
          uv.array,
          prec,
          12
        )}]), 2));`
      );
    }
    if (hasVertexColors && col) {
      const rgbArr = new Float32Array(pos.count * 3);
      for (let ci = 0; ci < pos.count; ci++) {
        rgbArr[ci * 3] = col.getX(ci);
        rgbArr[ci * 3 + 1] = col.getY(ci);
        rgbArr[ci * 3 + 2] = col.getZ(ci);
      }
      lines.push(
        `  ${geoVar}.setAttribute('color', new THREE.BufferAttribute(new Float32Array([${formatNumberArray(
          rgbArr,
          prec,
          12
        )}]), 3));`
      );
    }
    if (index && index.count > 0) {
      const idxType = pos.count > 65535 ? 'Uint32Array' : 'Uint16Array';
      lines.push(
        `  ${geoVar}.setIndex(new THREE.BufferAttribute(new ${idxType}([${formatNumberArray(
          index.array,
          0,
          18
        )}]), 1));`
      );
    }
    if (!norm) {
      lines.push(`  ${geoVar}.computeVertexNormals();`);
    }

    const m = data.material;
    const usePhysical = m.clearcoat > 0 || m.transmission > 0;
    const matClass = usePhysical ? 'MeshPhysicalMaterial' : 'MeshStandardMaterial';
    const matProps: string[] = [
      `color: '${m.color}'`,
      `roughness: ${roundNum(m.roughness, 3)}`,
      `metalness: ${roundNum(m.metalness, 3)}`,
    ];
    if (hasVertexColors) {
      matProps.push(`vertexColors: true`);
    }
    if (m.emissive && m.emissive !== '#000000' && m.emissiveIntensity > 0) {
      matProps.push(`emissive: '${m.emissive}'`);
      matProps.push(`emissiveIntensity: ${roundNum(m.emissiveIntensity, 3)}`);
    }
    if (m.opacity < 0.99) {
      matProps.push(`transparent: true`);
      matProps.push(`opacity: ${roundNum(m.opacity, 3)}`);
    }
    if (usePhysical && m.clearcoat > 0) {
      matProps.push(`clearcoat: ${roundNum(m.clearcoat, 3)}`);
    }
    if (usePhysical && m.transmission > 0) {
      matProps.push(`transmission: ${roundNum(m.transmission, 3)}`);
      matProps.push(`ior: 1.5`);
    }
    if (m.wireframe) matProps.push(`wireframe: true`);
    if (m.flatShading) matProps.push(`flatShading: true`);
    if (m.doubleSided) matProps.push(`side: THREE.DoubleSide`);

    lines.push(`  const ${matVar} = new THREE.${matClass}({`);
    lines.push(`    ${matProps.join(',\n    ')},`);
    lines.push(`  });`);

    lines.push(`  const ${meshVar} = new THREE.Mesh(${geoVar}, ${matVar});`);
    lines.push(`  ${meshVar}.name = ${JSON.stringify(data.name)};`);
    lines.push(`  ${meshVar}.position.set(${formatVec3Literal(data.position, prec)});`);
    lines.push(`  ${meshVar}.rotation.set(${formatVec3Literal(data.rotation, prec)});`);
    lines.push(`  ${meshVar}.scale.set(${formatVec3Literal(data.scale, prec)});`);
    lines.push(`  ${meshVar}.castShadow = ${data.castShadow};`);
    lines.push(`  ${meshVar}.receiveShadow = ${data.receiveShadow};`);
    lines.push(`  root.add(${meshVar});`);
    lines.push('');

    if (options.includeKeyframes && data.keyframes.length > 0) {
      keyframeSpecs.push({ name: data.name, keyframes: data.keyframes });
    }
  });

  if (options.includeLightsAndWorld) {
    lines.push(`  // --- İşıqlandırma ---`);
    lines.push(`  const hemiLight = new THREE.HemisphereLight('#dce6f7', '#2b2e36', 0.55);`);
    lines.push(`  scene.add(hemiLight);`);

    (options.lights ?? []).forEach((light, i) => {
      if (!light.visible) return;
      const lv = `light_${i + 1}`;
      if (light.kind === 'directional') {
        lines.push(`  const ${lv} = new THREE.DirectionalLight('${light.color}', ${roundNum(light.intensity, 3)});`);
        lines.push(`  ${lv}.position.set(${formatVec3Literal(light.position, prec)});`);
        lines.push(`  ${lv}.target.position.set(${formatVec3Literal(light.target, prec)});`);
        lines.push(`  ${lv}.castShadow = ${light.castShadow};`);
        lines.push(`  scene.add(${lv});`);
        lines.push(`  scene.add(${lv}.target);`);
      } else if (light.kind === 'point') {
        lines.push(`  const ${lv} = new THREE.PointLight('${light.color}', ${roundNum(light.intensity, 3)});`);
        lines.push(`  ${lv}.position.set(${formatVec3Literal(light.position, prec)});`);
        lines.push(`  ${lv}.castShadow = ${light.castShadow};`);
        lines.push(`  scene.add(${lv});`);
      } else {
        lines.push(
          `  const ${lv} = new THREE.SpotLight('${light.color}', ${roundNum(light.intensity, 3)}, 0, ${roundNum(
            light.angle ?? Math.PI / 4,
            3
          )}, ${roundNum(light.penumbra ?? 0.5, 3)});`
        );
        lines.push(`  ${lv}.position.set(${formatVec3Literal(light.position, prec)});`);
        lines.push(`  ${lv}.target.position.set(${formatVec3Literal(light.target, prec)});`);
        lines.push(`  ${lv}.castShadow = ${light.castShadow};`);
        lines.push(`  scene.add(${lv});`);
        lines.push(`  scene.add(${lv}.target);`);
      }
    });

    lines.push(`  scene.add(root);`);
    lines.push(`  return scene;`);
    lines.push(`}`);
  } else {
    lines.push(`  return root;`);
    lines.push(`}`);
  }

  if (hasAnyAnim) {
    lines.push('');
    lines.push(buildEasingCodeHelper(options.format));
  }
  if (hasCamKfs) {
    lines.push('');
    lines.push(buildCameraSampleHelper(options.format));
  }
  if (options.includeKeyframes && keyframeSpecs.length > 0) {
    lines.push('');
    lines.push(
      buildAnimationCodeHelper(options.format, safeFps, {
        includeFps: false,
        includeEasing: false,
        includeUsageComment: false,
      })
    );
    lines.push('');
    lines.push(`// Açar kadr (Keyframe) animasiya verilənləri`);
    const kfType = isTs
      ? ': { name: string; keyframes: { frame: number; position: [number, number, number]; rotation: [number, number, number]; scale: [number, number, number]; easing?: string; bezier?: number[] }[] }[]'
      : '';
    lines.push(
      `export const keyframesData${kfType} = ${JSON.stringify(roundKeyframesForExport(keyframeSpecs))};`
    );
  }
  if (hasAnyAnim || resolvedCam) {
    lines.push('');
    lines.push(buildAnimationUsageComment(exportFnName, Boolean(resolvedCam), hasObjectKfs, hasCamKfs));
  }

  return lines.join('\n') + '\n';
}

function buildThreeMaterial(m: MaterialConfig, hasVertexColors = false): THREE.Material {
  if (m.clearcoat > 0 || m.transmission > 0) {
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(m.color),
      vertexColors: hasVertexColors,
      roughness: m.roughness,
      metalness: m.metalness,
      emissive: new THREE.Color(m.emissive),
      emissiveIntensity: m.emissiveIntensity,
      clearcoat: m.clearcoat,
      transmission: m.transmission,
      ior: 1.5,
      transparent: m.opacity < 0.99,
      opacity: m.opacity,
      wireframe: m.wireframe,
      flatShading: m.flatShading,
      side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    });
  }
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(m.color),
    vertexColors: hasVertexColors,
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
}

/**
 * Generates native Three.js ObjectLoader JSON (`toJSON()`).
 * Loadable with: `new THREE.ObjectLoader().parse(JSON.parse(text))`
 */
export function generateThreeJsJSON(
  entries: ThreeJsExportEntry[],
  sceneName: string,
  options: {
    includeLightsAndWorld?: boolean;
    includeKeyframes?: boolean;
    fps?: number;
    lights?: SceneLightData[];
    world?: WorldSettings;
    camera?: CameraExportState;
    cameraKeyframes?: CameraKeyframe[];
    pretty?: boolean;
  } = {}
): string {
  const includeScene = Boolean(options.includeLightsAndWorld && options.world);
  const root: THREE.Scene | THREE.Group = includeScene ? new THREE.Scene() : new THREE.Group();
  root.name = sceneName;

  if (includeScene && options.world && root instanceof THREE.Scene) {
    root.background = new THREE.Color(options.world.background);
    if (options.world.fogEnabled) {
      root.fog = new THREE.FogExp2(options.world.fogColor, options.world.fogDensity);
    }
  }

  const createdGeos: THREE.BufferGeometry[] = [];
  const createdMats: THREE.Material[] = [];

  for (const { data, geometry } of entries) {
    const geo = geometry.clone();
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    const mat = buildThreeMaterial(data.material, Boolean(geo.getAttribute('color')));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = data.name;
    mesh.position.set(data.position[0], data.position[1], data.position[2]);
    mesh.rotation.set(data.rotation[0], data.rotation[1], data.rotation[2]);
    mesh.scale.set(data.scale[0], data.scale[1], data.scale[2]);
    mesh.castShadow = data.castShadow;
    mesh.receiveShadow = data.receiveShadow;
    mesh.visible = data.visible;
    root.add(mesh);
    createdGeos.push(geo);
    createdMats.push(mat);
  }

  if (includeScene && options.lights) {
    for (const l of options.lights) {
      if (!l.visible) continue;
      if (l.kind === 'directional') {
        const light = new THREE.DirectionalLight(l.color, l.intensity);
        light.name = l.name;
        light.position.set(...l.position);
        light.castShadow = l.castShadow;
        root.add(light);
      } else if (l.kind === 'point') {
        const light = new THREE.PointLight(l.color, l.intensity);
        light.name = l.name;
        light.position.set(...l.position);
        light.castShadow = l.castShadow;
        root.add(light);
      } else {
        const light = new THREE.SpotLight(l.color, l.intensity, 0, l.angle ?? Math.PI / 4, l.penumbra ?? 0.5);
        light.name = l.name;
        light.position.set(...l.position);
        light.castShadow = l.castShadow;
        root.add(light);
      }
    }
  }

  const safeFps = Math.max(1, Number.isFinite(options.fps) ? Math.round(options.fps!) : 24);
  const includeKf = options.includeKeyframes !== false;
  const activeCamKfs = includeKf && options.cameraKeyframes && options.cameraKeyframes.length > 0
    ? options.cameraKeyframes
    : undefined;
  const resolvedCam = resolveExportCamera(options.camera, activeCamKfs);

  if (resolvedCam) {
    const camNode = buildCameraNodeForExport(resolvedCam, activeCamKfs, 'Threelender_Camera');
    if (camNode) root.add(camNode);
  }

  const skyCfg = includeScene ? extractSkyConfigFromWorld(options.world) : null;
  if (resolvedCam || activeCamKfs || skyCfg) {
    root.userData = {
      ...root.userData,
      threelender: {
        fps: safeFps,
        ...(resolvedCam ? { camera: resolvedCam } : {}),
        ...(activeCamKfs ? { cameraKeyframes: roundCameraKeyframesForExport(activeCamKfs) } : {}),
        ...(skyCfg ? { sky: skyCfg } : {}),
      },
    };
  }

  if (includeKf) {
    const clip = buildSceneAnimationClip(
      entries.map((e) => e.data),
      safeFps,
      'Threelender_Animation',
      activeCamKfs,
      'Threelender_Camera'
    );
    if (clip) {
      root.animations = [clip];
    }
  }
  const json = root.toJSON();
  createdGeos.forEach((g) => g.dispose());
  createdMats.forEach((m) => m.dispose());

  return JSON.stringify(json, null, options.pretty ? 2 : undefined);
}
