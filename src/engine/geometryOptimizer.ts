import * as THREE from 'three';
import type {
  CameraKeyframe,
  MaterialConfig,
  SceneLightData,
  SceneObjectData,
  Vec3,
  WorldSettings,
} from '../types/studio';
import {
  emitCircularPrismHelper,
  emitMathGeneratorCode,
  recognizeGeometryMath,
  reconstructGeometryFromMath,
  type MathShapeDescriptor,
} from './mathRecognizer';
import {
  generateThreeJsCode,
  generateThreeJsJSON,
  roundNum,
  sanitizeIdentifier,
  type ThreeJsExportEntry,
} from './threejsConverter';
import {
  buildAnimationCodeHelper,
  buildAnimationUsageComment,
  buildCameraDeclarationsCode,
  buildCameraSampleHelper,
  buildEasingCodeHelper,
  resolveExportCamera,
  roundCameraKeyframesForExport,
  roundKeyframesForExport,
  type CameraExportState,
} from './animationExport';
import { buildSkyExportCode } from './skyAndNeon';

export type OptimizationMode =
  | 'lossless'
  | 'mathematical'
  | 'balanced'
  | 'maximum'
  | 'custom';

export type OptimizationStrategy = 'mathematical' | 'mesh' | 'hybrid' | 'original';

export interface OptimizationSettings {
  errorTolerance: number; // fraction of bounding box diagonal (e.g., 0.012 = 1.2%)
  enableMathRecon: boolean;
  enableLatheRecon: boolean;
  enableVertexWeld: boolean;
  enableIndexing: boolean;
  enablePruneAttributes: boolean;
  enableMaterialDedupe: boolean;
  enableInstancing: boolean;
  enableQuantization: boolean;
  floatPrecision: number;
  includeLightsAndWorld: boolean;
  includeKeyframes: boolean;
}

export const OPTIMIZATION_PRESETS: Record<Exclude<OptimizationMode, 'custom'>, OptimizationSettings> = {
  lossless: {
    errorTolerance: 0.002,
    enableMathRecon: true,
    enableLatheRecon: true,
    enableVertexWeld: true,
    enableIndexing: true,
    enablePruneAttributes: true,
    enableMaterialDedupe: true,
    enableInstancing: true,
    enableQuantization: false,
    floatPrecision: 5,
    includeLightsAndWorld: true,
    includeKeyframes: true,
  },
  mathematical: {
    errorTolerance: 0.03,
    enableMathRecon: true,
    enableLatheRecon: true,
    enableVertexWeld: true,
    enableIndexing: true,
    enablePruneAttributes: true,
    enableMaterialDedupe: true,
    enableInstancing: true,
    enableQuantization: false,
    floatPrecision: 4,
    includeLightsAndWorld: true,
    includeKeyframes: true,
  },
  balanced: {
    errorTolerance: 0.015,
    enableMathRecon: true,
    enableLatheRecon: true,
    enableVertexWeld: true,
    enableIndexing: true,
    enablePruneAttributes: true,
    enableMaterialDedupe: true,
    enableInstancing: true,
    enableQuantization: false,
    floatPrecision: 4,
    includeLightsAndWorld: true,
    includeKeyframes: true,
  },
  maximum: {
    errorTolerance: 0.045,
    enableMathRecon: true,
    enableLatheRecon: true,
    enableVertexWeld: true,
    enableIndexing: true,
    enablePruneAttributes: true,
    enableMaterialDedupe: true,
    enableInstancing: true,
    enableQuantization: true,
    floatPrecision: 3,
    includeLightsAndWorld: true,
    includeKeyframes: true,
  },
};

export interface ObjectOptimizationReport {
  id: string;
  name: string;
  detectedShape: string;
  formulaLabel: string;
  strategy: OptimizationStrategy;
  confidence: number;
  maxError: number;
  meanError: number;
  bboxDiff: number;
  rolledBack: boolean;
  rollbackReason?: string;
  weldedVertices: number;
  prunedAttributes: string[];
  indexed: boolean;
  indexType: 'Uint16' | 'Uint32' | 'none';
  quantized: boolean;
  materialKey: string;
  instancedGroupId?: string;
  originalVertices: number;
  optimizedVertices: number;
  originalTriangles: number;
  optimizedTriangles: number;
  originalBytes: number;
  optimizedBytes: number;
  savingsPercent: number;
  mathShape: MathShapeDescriptor | null;
}

export interface OptimizationSummary {
  mode: OptimizationMode;
  originalBytes: number;
  optimizedBytes: number;
  savedBytes: number;
  compressionPercent: number;
  binaryBytes: number;
  jsonBytes: number;
  originalVertices: number;
  optimizedVertices: number;
  originalTriangles: number;
  optimizedTriangles: number;
  mathReconstructedCount: number;
  meshOptimizedCount: number;
  hybridCount: number;
  originalKeptCount: number;
  rolledBackCount: number;
  instancedGroupCount: number;
  sharedMaterialCount: number;
  totalMaterials: number;
  duplicateTextureCount: number;
  processingMs: number;
  reconstructionMs: number;
  animationPreserved: boolean;
  hierarchyPreserved: boolean;
}

export interface OptimizationResult {
  summary: OptimizationSummary;
  objects: ObjectOptimizationReport[];
  settings: OptimizationSettings;
  jsCode: string;
  tsCode: string;
  threeJson: string;
  binaryBuffer: ArrayBuffer;
  rebuiltGroup: THREE.Group;
  dispose: () => void;
}

export interface MeshOptimizationOutput {
  geometry: THREE.BufferGeometry;
  weldedCount: number;
  prunedAttributes: string[];
  indexed: boolean;
  indexType: 'Uint16' | 'Uint32' | 'none';
}

function getTriangleCount(geo: THREE.BufferGeometry): number {
  const idx = geo.getIndex();
  const pos = geo.getAttribute('position');
  if (idx) return Math.floor(idx.count / 3);
  return pos ? Math.floor(pos.count / 3) : 0;
}

function getVertexCount(geo: THREE.BufferGeometry): number {
  const pos = geo.getAttribute('position');
  return pos ? pos.count : 0;
}

function materialSignature(m: MaterialConfig): string {
  return JSON.stringify([
    m.color.toLowerCase(),
    roundNum(m.roughness, 3),
    roundNum(m.metalness, 3),
    m.emissive.toLowerCase(),
    roundNum(m.emissiveIntensity, 3),
    roundNum(m.opacity, 3),
    roundNum(m.clearcoat, 3),
    roundNum(m.transmission, 3),
    m.wireframe ? 1 : 0,
    m.flatShading ? 1 : 0,
    m.doubleSided ? 1 : 0,
  ]);
}

function isConstantUv(uv: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): boolean {
  if (uv.count === 0) return true;
  const u0 = uv.getX(0);
  const v0 = uv.getY(0);
  for (let i = 1; i < uv.count; i++) {
    if (Math.abs(uv.getX(i) - u0) > 1e-5 || Math.abs(uv.getY(i) - v0) > 1e-5) {
      return false;
    }
  }
  return true;
}

/**
 * Safely welds duplicate vertices (matching position, normal, and uv within tolerance),
 * optimizes indexing (Uint16/Uint32), and prunes redundant unused attributes.
 */
export function optimizeMeshGeometry(
  source: THREE.BufferGeometry,
  options: {
    weld?: boolean;
    indexing?: boolean;
    pruneAttributes?: boolean;
    weldTolerance?: number;
  } = {}
): MeshOptimizationOutput {
  const doWeld = options.weld ?? true;
  const doIndex = options.indexing ?? true;
  const doPrune = options.pruneAttributes ?? true;
  const posAttr = source.getAttribute('position');
  if (!posAttr || posAttr.count === 0) {
    return {
      geometry: source.clone(),
      weldedCount: 0,
      prunedAttributes: [],
      indexed: false,
      indexType: 'none',
    };
  }

  const prunedAttributes: string[] = [];
  const work = source.clone();

  if (doPrune) {
    for (const key of Object.keys(work.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'color') {
        work.deleteAttribute(key);
        prunedAttributes.push(key);
      }
    }
    const uvAttr = work.getAttribute('uv');
    if (uvAttr && isConstantUv(uvAttr)) {
      work.deleteAttribute('uv');
      prunedAttributes.push('uv (sabit)');
    }
  }

  if (!work.getAttribute('normal')) {
    work.computeVertexNormals();
  }

  const originalVerts = posAttr.count;
  if (!doWeld && !doIndex) {
    work.computeBoundingBox();
    work.computeBoundingSphere();
    return {
      geometry: work,
      weldedCount: 0,
      prunedAttributes,
      indexed: Boolean(work.getIndex()),
      indexType: work.getIndex()
        ? originalVerts > 65535
          ? 'Uint32'
          : 'Uint16'
        : 'none',
    };
  }

  const pos = work.getAttribute('position');
  const norm = work.getAttribute('normal');
  const uv = work.getAttribute('uv');
  const color = work.getAttribute('color');
  const srcIndex = work.getIndex();
  const loopCount = srcIndex ? srcIndex.count : pos.count;

  const pTol = Math.max(1e-5, options.weldTolerance ?? 1e-4);
  const pScale = 1 / pTol;
  const nScale = 200; // preserve hard edges!
  const uScale = 1000;
  const cScale = 255;

  const vertexMap = new Map<string, number>();
  const outPos: number[] = [];
  const outNorm: number[] = [];
  const outUv: number[] = [];
  const outColor: number[] = [];
  const outIndices: number[] = [];

  for (let i = 0; i < loopCount; i++) {
    const vi = srcIndex ? srcIndex.getX(i) : i;
    const px = pos.getX(vi);
    const py = pos.getY(vi);
    const pz = pos.getZ(vi);
    const nx = norm ? norm.getX(vi) : 0;
    const ny = norm ? norm.getY(vi) : 0;
    const nz = norm ? norm.getZ(vi) : 0;
    const ux = uv ? uv.getX(vi) : 0;
    const uy = uv ? uv.getY(vi) : 0;
    const cr = color ? color.getX(vi) : 1;
    const cg = color ? color.getY(vi) : 1;
    const cb = color ? color.getZ(vi) : 1;

    let key: string;
    if (doWeld) {
      key = `${Math.round(px * pScale)},${Math.round(py * pScale)},${Math.round(pz * pScale)}|${Math.round(nx * nScale)},${Math.round(ny * nScale)},${Math.round(nz * nScale)}`;
      if (uv) key += `|${Math.round(ux * uScale)},${Math.round(uy * uScale)}`;
      if (color) key += `|${Math.round(cr * cScale)},${Math.round(cg * cScale)},${Math.round(cb * cScale)}`;
    } else {
      key = String(vi);
    }

    let mapped = vertexMap.get(key);
    if (mapped === undefined) {
      mapped = outPos.length / 3;
      vertexMap.set(key, mapped);
      outPos.push(px, py, pz);
      if (norm) outNorm.push(nx, ny, nz);
      if (uv) outUv.push(ux, uy);
      if (color) outColor.push(cr, cg, cb);
    }
    outIndices.push(mapped);
  }

  work.dispose();
  const opt = new THREE.BufferGeometry();
  opt.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  if (norm) opt.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
  if (uv) opt.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  if (color) opt.setAttribute('color', new THREE.Float32BufferAttribute(outColor, 3));

  const newVertCount = outPos.length / 3;
  let indexType: 'Uint16' | 'Uint32' | 'none' = 'none';
  if (doIndex) {
    if (newVertCount > 65535) {
      opt.setIndex(new THREE.BufferAttribute(new Uint32Array(outIndices), 1));
      indexType = 'Uint32';
    } else {
      opt.setIndex(new THREE.BufferAttribute(new Uint16Array(outIndices), 1));
      indexType = 'Uint16';
    }
  } else {
    // Unindexed fallback (rare custom mode)
    const flatPos = new Float32Array(outIndices.length * 3);
    for (let i = 0; i < outIndices.length; i++) {
      const idx = outIndices[i] * 3;
      flatPos[i * 3] = outPos[idx];
      flatPos[i * 3 + 1] = outPos[idx + 1];
      flatPos[i * 3 + 2] = outPos[idx + 2];
    }
    opt.setAttribute('position', new THREE.BufferAttribute(flatPos, 3));
    opt.computeVertexNormals();
  }

  opt.computeBoundingBox();
  opt.computeBoundingSphere();

  return {
    geometry: opt,
    weldedCount: Math.max(0, originalVerts - newVertCount),
    prunedAttributes,
    indexed: doIndex,
    indexType,
  };
}

/**
 * Measures real geometric error between source mesh and reconstructed candidate
 * using sampled nearest-vertex distance + bounding box delta.
 */
export function computeGeometryError(
  source: THREE.BufferGeometry,
  candidate: THREE.BufferGeometry
): { maxError: number; meanError: number; bboxDiff: number } {
  source.computeBoundingBox();
  candidate.computeBoundingBox();
  const sBox = source.boundingBox;
  const cBox = candidate.boundingBox;

  let bboxDiff = 0;
  if (sBox && cBox) {
    const sSize = new THREE.Vector3();
    const cSize = new THREE.Vector3();
    const sCenter = new THREE.Vector3();
    const cCenter = new THREE.Vector3();
    sBox.getSize(sSize);
    cBox.getSize(cSize);
    sBox.getCenter(sCenter);
    cBox.getCenter(cCenter);
    bboxDiff = Math.max(sSize.distanceTo(cSize), sCenter.distanceTo(cCenter));
  }

  const sPos = source.getAttribute('position');
  const cPos = candidate.getAttribute('position');
  if (!sPos || !cPos || sPos.count === 0 || cPos.count === 0) {
    return { maxError: Infinity, meanError: Infinity, bboxDiff };
  }

  // Sample source points generously; compare against full candidate cloud up to 2500 verts
  const sStep = Math.max(1, Math.floor(sPos.count / 240));
  const cStep = cPos.count <= 2500 ? 1 : Math.max(1, Math.floor(cPos.count / 1800));
  const candPts: THREE.Vector3[] = [];
  for (let j = 0; j < cPos.count; j += cStep) {
    candPts.push(new THREE.Vector3(cPos.getX(j), cPos.getY(j), cPos.getZ(j)));
  }

  let maxError = 0;
  let sumError = 0;
  let samples = 0;
  const sv = new THREE.Vector3();
  for (let i = 0; i < sPos.count; i += sStep) {
    sv.set(sPos.getX(i), sPos.getY(i), sPos.getZ(i));
    let bestSq = Infinity;
    for (let j = 0; j < candPts.length; j++) {
      const dSq = sv.distanceToSquared(candPts[j]);
      if (dSq < bestSq) bestSq = dSq;
    }
    const d = Math.sqrt(bestSq);
    maxError = Math.max(maxError, d);
    sumError += d;
    samples += 1;
  }

  return {
    maxError: roundNum(maxError, 5),
    meanError: roundNum(sumError / Math.max(1, samples), 5),
    bboxDiff: roundNum(bboxDiff, 5),
  };
}

/**
 * Counts duplicate textures across any live Three.js Object3D graph (by image src/uuid/dimensions).
 */
export function detectDuplicateTextures(root: THREE.Object3D): number {
  const seen = new Set<string>();
  let duplicates = 0;
  root.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mats = Array.isArray((child as THREE.Mesh).material)
      ? ((child as THREE.Mesh).material as THREE.Material[])
      : [(child as THREE.Mesh).material];
    for (const mat of mats) {
      if (!mat) continue;
      const m = mat as unknown as Record<string, unknown>;
      for (const slot of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) {
        const tex = m[slot] as THREE.Texture | undefined;
        if (!tex || !tex.isTexture) continue;
        const img = tex.image as { src?: string; width?: number; height?: number } | undefined;
        const sig = img?.src || `${img?.width ?? 0}x${img?.height ?? 0}:${tex.name}`;
        if (seen.has(sig)) duplicates += 1;
        else seen.add(sig);
      }
    }
  });
  return duplicates;
}

function formatArr(arr: ArrayLike<number>, precision: number, perLine = 16): string {
  const out: string[] = [];
  for (let i = 0; i < arr.length; i++) {
    out.push(String(roundNum(arr[i], precision)));
  }
  if (out.length <= perLine) return out.join(',');
  const lines: string[] = [];
  for (let i = 0; i < out.length; i += perLine) {
    lines.push('    ' + out.slice(i, i + perLine).join(','));
  }
  return '\n' + lines.join(',\n') + '\n  ';
}

function buildThreeMat(m: MaterialConfig): THREE.Material {
  if (m.clearcoat > 0 || m.transmission > 0) {
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(m.color),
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

function byteSize(str: string): number {
  return new TextEncoder().encode(str).byteLength;
}

/**
 * Quantizes a Float32 position buffer into Int16 + scale/offset bounds for compact binary storage.
 */
function quantizePositionsInt16(posAttr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): {
  data: Int16Array;
  min: Vec3;
  scale: Vec3;
} {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i), y = posAttr.getY(i), z = posAttr.getZ(i);
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const sx = Math.max(1e-6, (maxX - minX) / 65534);
  const sy = Math.max(1e-6, (maxY - minY) / 65534);
  const sz = Math.max(1e-6, (maxZ - minZ) / 65534);
  const data = new Int16Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    data[i * 3] = Math.round((posAttr.getX(i) - minX) / sx) - 32767;
    data[i * 3 + 1] = Math.round((posAttr.getY(i) - minY) / sy) - 32767;
    data[i * 3 + 2] = Math.round((posAttr.getZ(i) - minZ) / sz) - 32767;
  }
  return {
    data,
    min: [roundNum(minX, 5), roundNum(minY, 5), roundNum(minZ, 5)],
    scale: [roundNum(sx, 7), roundNum(sy, 7), roundNum(sz, 7)],
  };
}

export interface F3DBinaryManifest {
  format: 'F3DB';
  version: number;
  sceneName: string;
  mode: OptimizationMode;
  materials: MaterialConfig[];
  objects: {
    name: string;
    strategy: OptimizationStrategy;
    position: Vec3;
    rotation: Vec3;
    scale: Vec3;
    castShadow: boolean;
    receiveShadow: boolean;
    materialIndex: number;
    mathShape?: MathShapeDescriptor | null;
    meshBuffer?: {
      quantized: boolean;
      vertexCount: number;
      posOffset: number;
      posByteLength: number;
      posMin?: Vec3;
      posScale?: Vec3;
      normOffset?: number;
      normByteLength?: number;
      idxOffset?: number;
      idxByteLength?: number;
      idxType?: 'Uint16' | 'Uint32';
    };
  }[];
  lights?: SceneLightData[];
  world?: WorldSettings;
  fps?: number;
  camera?: CameraExportState;
  cameraKeyframes?: ReturnType<typeof roundCameraKeyframesForExport>;
  keyframes?: ReturnType<typeof roundKeyframesForExport>;
}

/**
 * Encodes optimized scene (parametric math formulas + compact binary/quantized mesh buffers)
 * into Threelender Compact Binary format (`.f3db`).
 * Layout: [4B magic "F3DB"] [4B uint32 version=1] [4B uint32 manifestLen] [manifest UTF-8 JSON] [pad to 4B] [binary chunks]
 */
function encodeF3DBinary(
  manifestBase: Omit<F3DBinaryManifest, 'format' | 'version'>,
  meshChunks: Uint8Array[]
): ArrayBuffer {
  const manifest: F3DBinaryManifest = {
    format: 'F3DB',
    version: 1,
    ...manifestBase,
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(manifest));
  const paddedJsonLen = Math.ceil(jsonBytes.byteLength / 4) * 4;
  let binaryTotal = 0;
  for (const ch of meshChunks) {
    binaryTotal += Math.ceil(ch.byteLength / 4) * 4;
  }

  const headerLen = 12;
  const totalLen = headerLen + paddedJsonLen + binaryTotal;
  const buffer = new ArrayBuffer(totalLen);
  const view = new DataView(buffer);
  const out = new Uint8Array(buffer);

  // Magic "F3DB"
  out[0] = 0x46; out[1] = 0x33; out[2] = 0x44; out[3] = 0x42;
  view.setUint32(4, 1, true);
  view.setUint32(8, jsonBytes.byteLength, true);
  out.set(jsonBytes, headerLen);

  let cursor = headerLen + paddedJsonLen;
  for (const ch of meshChunks) {
    out.set(ch, cursor);
    cursor += Math.ceil(ch.byteLength / 4) * 4;
  }
  return buffer;
}

/** Decodes & validates a `.f3db` binary buffer header + manifest. */
export function parseF3DBinary(buffer: ArrayBuffer): { manifest: F3DBinaryManifest; payloadOffset: number } | null {
  if (buffer.byteLength < 12) return null;
  const bytes = new Uint8Array(buffer);
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (magic !== 'F3DB') return null;
  const view = new DataView(buffer);
  const version = view.getUint32(4, true);
  if (version !== 1) return null;
  const manifestLen = view.getUint32(8, true);
  if (12 + manifestLen > buffer.byteLength) return null;
  const jsonText = new TextDecoder().decode(bytes.subarray(12, 12 + manifestLen));
  const manifest = JSON.parse(jsonText) as F3DBinaryManifest;
  const payloadOffset = 12 + Math.ceil(manifestLen / 4) * 4;
  return { manifest, payloadOffset };
}

/**
 * Generates optimized JS or TS code using parametric math formulas, shared materials,
 * indexed meshes, and InstancedMesh for repeated identical objects.
 */
function generateOptimizedCode(
  format: 'js' | 'ts',
  sceneName: string,
  items: {
    data: SceneObjectData;
    report: ObjectOptimizationReport;
    geometry: THREE.BufferGeometry;
    matIdx: number;
  }[],
  uniqueMaterials: MaterialConfig[],
  instancedGroups: Map<string, number[]>,
  settings: OptimizationSettings,
  lights?: SceneLightData[],
  world?: WorldSettings,
  cameraOpts?: {
    camera?: CameraExportState;
    cameraKeyframes?: CameraKeyframe[];
    fps?: number;
    includeCamera?: boolean;
  }
): string {
  const isTs = format === 'ts';
  const prec = settings.floatPrecision;
  const includeCamera = cameraOpts?.includeCamera ?? true;
  const safeFps = Math.max(1, Number.isFinite(cameraOpts?.fps) ? Math.round(cameraOpts!.fps!) : 24);
  const roundedCamKfs =
    includeCamera && settings.includeKeyframes && cameraOpts?.cameraKeyframes && cameraOpts.cameraKeyframes.length > 0
      ? roundCameraKeyframesForExport(cameraOpts.cameraKeyframes)
      : [];
  const hasCamKfs = roundedCamKfs.length > 0;
  const resolvedCam = includeCamera
    ? resolveExportCamera(cameraOpts?.camera, settings.includeKeyframes ? cameraOpts?.cameraKeyframes : undefined)
    : null;
  const hasObjectKfs = settings.includeKeyframes && items.some((it) => it.data.keyframes.length > 0);
  const hasAnyAnim = hasObjectKfs || hasCamKfs;
  const hasCircularPrism = items.some(
    (it) =>
      it.report.mathShape &&
      (it.report.mathShape.kind === 'cylinder' ||
        it.report.mathShape.kind === 'cone' ||
        it.report.mathShape.kind === 'polygon')
  );

  const fnName = `createOptimized${sanitizeIdentifier(sceneName, 'Threelender')}`;
  const lines: string[] = [];
  lines.push(`// Threelender — Riyazi Optimallaşdırılmış Three.js ${isTs ? 'TypeScript' : 'JavaScript'} modulu`);
  lines.push(
    `// Səhnə: ${sceneName} | Obyekt: ${items.length} | Paylaşılan material: ${uniqueMaterials.length}` +
      (resolvedCam ? ` | Kamera: ${hasCamKfs ? `${roundedCamKfs.length} keyframe` : 'statik'}` : '') +
      (hasAnyAnim ? ` | FPS: ${safeFps}` : '')
  );
  lines.push(`import * as THREE from 'three';`);
  if (hasAnyAnim) {
    lines.push(`export const animationFps = ${safeFps};`);
  }
  if (resolvedCam || hasCamKfs) {
    lines.push(...buildCameraDeclarationsCode(format, resolvedCam, roundedCamKfs));
  }
  const skyExport = settings.includeLightsAndWorld
    ? buildSkyExportCode(format, world, false)
    : { declarations: [], sceneLines: [] };
  if (skyExport.declarations.length > 0) {
    lines.push(...skyExport.declarations);
  }
  lines.push('');

  if (hasCircularPrism) {
    lines.push(...emitCircularPrismHelper(isTs));
  }

  const returnType = settings.includeLightsAndWorld && world ? 'THREE.Scene' : 'THREE.Group';
  lines.push(`export function ${fnName}()${isTs ? `: ${returnType}` : ''} {`);
  if (settings.includeLightsAndWorld && world) {
    lines.push(`  const scene = new THREE.Scene();`);
    lines.push(`  scene.background = new THREE.Color('${world.background}');`);
    if (world.fogEnabled) {
      lines.push(`  scene.fog = new THREE.FogExp2('${world.fogColor}', ${roundNum(world.fogDensity, 4)});`);
    }
    if (skyExport.sceneLines.length > 0) {
      lines.push(...skyExport.sceneLines);
    }
  }
  lines.push(`  const root = new THREE.Group();`);
  lines.push(`  root.name = ${JSON.stringify(sceneName)};`);
  lines.push('');

  // Shared materials block
  if (uniqueMaterials.length > 0) {
    lines.push(`  // Paylaşılan PBR materiallar (${uniqueMaterials.length})`);
    uniqueMaterials.forEach((m, mi) => {
      const usePhysical = m.clearcoat > 0 || m.transmission > 0;
      const cls = usePhysical ? 'MeshPhysicalMaterial' : 'MeshStandardMaterial';
      const hasVC = items.some((it) => it.matIdx === mi && Boolean(it.geometry.getAttribute('color')));
      const props: string[] = [
        `color:'${m.color}'`,
        `roughness:${roundNum(m.roughness, 3)}`,
        `metalness:${roundNum(m.metalness, 3)}`,
      ];
      if (hasVC) props.push(`vertexColors:true`);
      if (m.emissive && m.emissive !== '#000000' && m.emissiveIntensity > 0) {
        props.push(`emissive:'${m.emissive}'`, `emissiveIntensity:${roundNum(m.emissiveIntensity, 3)}`);
      }
      if (m.opacity < 0.99) props.push(`transparent:true`, `opacity:${roundNum(m.opacity, 3)}`);
      if (usePhysical && m.clearcoat > 0) props.push(`clearcoat:${roundNum(m.clearcoat, 3)}`);
      if (usePhysical && m.transmission > 0) props.push(`transmission:${roundNum(m.transmission, 3)}`, `ior:1.5`);
      if (m.wireframe) props.push(`wireframe:true`);
      if (m.flatShading) props.push(`flatShading:true`);
      if (m.doubleSided) props.push(`side:THREE.DoubleSide`);
      lines.push(`  const mat_${mi} = new THREE.${cls}({ ${props.join(', ')} });`);
    });
    lines.push('');
  }

  const emittedIdx = new Set<number>();
  const keyframeSpecs: { name: string; keyframes: SceneObjectData['keyframes'] }[] = [];

  const emitGeometryBlock = (
    item: (typeof items)[number],
    geoVar: string
  ) => {
    if (item.report.mathShape) {
      lines.push(...emitMathGeneratorCode(item.report.mathShape, geoVar));
      return;
    }
    const geo = item.geometry;
    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    const uv = geo.getAttribute('uv');
    const col = geo.getAttribute('color');
    const idx = geo.getIndex();
    lines.push(`  const ${geoVar} = new THREE.BufferGeometry();`);
    lines.push(`  ${geoVar}.setAttribute('position', new THREE.BufferAttribute(new Float32Array([${formatArr(pos.array, prec)}]), 3));`);
    if (norm && norm.count === pos.count) {
      lines.push(`  ${geoVar}.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([${formatArr(norm.array, prec)}]), 3));`);
    }
    if (uv && uv.count === pos.count) {
      lines.push(`  ${geoVar}.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([${formatArr(uv.array, prec)}]), 2));`);
    }
    if (col && col.count === pos.count) {
      lines.push(`  ${geoVar}.setAttribute('color', new THREE.BufferAttribute(new Float32Array([${formatArr(col.array, prec)}]), 3));`);
    }
    if (idx) {
      const idxType = pos.count > 65535 ? 'Uint32Array' : 'Uint16Array';
      lines.push(`  ${geoVar}.setIndex(new THREE.BufferAttribute(new ${idxType}([${formatArr(idx.array, 0, 24)}]), 1));`);
    }
    if (!norm) lines.push(`  ${geoVar}.computeVertexNormals();`);
  };

  // Emit InstancedMesh groups first
  if (settings.enableInstancing) {
    let gCounter = 0;
    instancedGroups.forEach((indices) => {
      if (indices.length < 2) return;
      gCounter += 1;
      const leader = items[indices[0]];
      const geoVar = `instGeo_${gCounter}`;
      const meshVar = `inst_${gCounter}`;
      lines.push(`  // --- InstancedMesh (${indices.length}x ${leader.report.detectedShape}) ---`);
      emitGeometryBlock(leader, geoVar);
      lines.push(`  const ${meshVar} = new THREE.InstancedMesh(${geoVar}, mat_${leader.matIdx}, ${indices.length});`);
      lines.push(`  ${meshVar}.castShadow = ${leader.data.castShadow}; ${meshVar}.receiveShadow = ${leader.data.receiveShadow};`);
      lines.push(`  const dummy_${gCounter} = new THREE.Object3D();`);
      indices.forEach((idx, slot) => {
        emittedIdx.add(idx);
        const d = items[idx].data;
        lines.push(`  dummy_${gCounter}.position.set(${roundNum(d.position[0], prec)},${roundNum(d.position[1], prec)},${roundNum(d.position[2], prec)}); dummy_${gCounter}.rotation.set(${roundNum(d.rotation[0], prec)},${roundNum(d.rotation[1], prec)},${roundNum(d.rotation[2], prec)}); dummy_${gCounter}.scale.set(${roundNum(d.scale[0], prec)},${roundNum(d.scale[1], prec)},${roundNum(d.scale[2], prec)}); dummy_${gCounter}.updateMatrix(); ${meshVar}.setMatrixAt(${slot}, dummy_${gCounter}.matrix);`);
      });
      lines.push(`  ${meshVar}.instanceMatrix.needsUpdate = true;`);
      lines.push(`  root.add(${meshVar});`);
      lines.push('');
    });
  }

  // Emit individual objects
  const usedVars = new Set<string>();
  items.forEach((item, idx) => {
    if (emittedIdx.has(idx)) return;
    let base = sanitizeIdentifier(item.data.name, `obj_${idx + 1}`).toLowerCase();
    let vName = base;
    let s = 2;
    while (usedVars.has(vName)) vName = `${base}_${s++}`;
    usedVars.add(vName);

    lines.push(`  // --- ${item.data.name} [${item.report.detectedShape} · ${item.report.strategy}] ---`);
    emitGeometryBlock(item, `${vName}Geo`);
    lines.push(`  const ${vName} = new THREE.Mesh(${vName}Geo, mat_${item.matIdx});`);
    lines.push(`  ${vName}.name = ${JSON.stringify(item.data.name)};`);
    const p = item.data.position;
    const rot = item.data.rotation;
    const sc = item.data.scale;
    if (p[0] !== 0 || p[1] !== 0 || p[2] !== 0) {
      lines.push(`  ${vName}.position.set(${roundNum(p[0], prec)}, ${roundNum(p[1], prec)}, ${roundNum(p[2], prec)});`);
    }
    if (rot[0] !== 0 || rot[1] !== 0 || rot[2] !== 0) {
      lines.push(`  ${vName}.rotation.set(${roundNum(rot[0], prec)}, ${roundNum(rot[1], prec)}, ${roundNum(rot[2], prec)});`);
    }
    if (sc[0] !== 1 || sc[1] !== 1 || sc[2] !== 1) {
      lines.push(`  ${vName}.scale.set(${roundNum(sc[0], prec)}, ${roundNum(sc[1], prec)}, ${roundNum(sc[2], prec)});`);
    }
    lines.push(`  ${vName}.castShadow = ${item.data.castShadow}; ${vName}.receiveShadow = ${item.data.receiveShadow};`);
    lines.push(`  root.add(${vName});`);
    lines.push('');

    if (settings.includeKeyframes && item.data.keyframes.length > 0) {
      keyframeSpecs.push({ name: item.data.name, keyframes: item.data.keyframes });
    }
  });

  if (settings.includeLightsAndWorld && world) {
    lines.push(`  scene.add(new THREE.HemisphereLight('#dce6f7', '#2b2e36', 0.55));`);
    (lights ?? []).forEach((l, i) => {
      if (!l.visible) return;
      if (l.kind === 'directional') {
        lines.push(`  const l${i} = new THREE.DirectionalLight('${l.color}', ${roundNum(l.intensity, 3)}); l${i}.position.set(${roundNum(l.position[0], 3)},${roundNum(l.position[1], 3)},${roundNum(l.position[2], 3)}); l${i}.castShadow = ${l.castShadow}; scene.add(l${i});`);
      } else if (l.kind === 'point') {
        lines.push(`  const l${i} = new THREE.PointLight('${l.color}', ${roundNum(l.intensity, 3)}); l${i}.position.set(${roundNum(l.position[0], 3)},${roundNum(l.position[1], 3)},${roundNum(l.position[2], 3)}); scene.add(l${i});`);
      } else {
        lines.push(`  const l${i} = new THREE.SpotLight('${l.color}', ${roundNum(l.intensity, 3)}, 0, ${roundNum(l.angle ?? Math.PI / 4, 3)}, ${roundNum(l.penumbra ?? 0.5, 3)}); l${i}.position.set(${roundNum(l.position[0], 3)},${roundNum(l.position[1], 3)},${roundNum(l.position[2], 3)}); scene.add(l${i});`);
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
    lines.push(buildEasingCodeHelper(format));
  }
  if (hasCamKfs) {
    lines.push('');
    lines.push(buildCameraSampleHelper(format));
  }
  if (settings.includeKeyframes && keyframeSpecs.length > 0) {
    lines.push('');
    lines.push(
      buildAnimationCodeHelper(format, safeFps, {
        includeFps: false,
        includeEasing: false,
        includeUsageComment: false,
      })
    );
    const kfType = isTs
      ? ': { name: string; keyframes: { frame: number; position: [number, number, number]; rotation: [number, number, number]; scale: [number, number, number]; easing?: string; bezier?: number[] }[] }[]'
      : '';
    lines.push(`export const keyframesData${kfType} = ${JSON.stringify(roundKeyframesForExport(keyframeSpecs))};`);
  }
  if (hasAnyAnim || resolvedCam) {
    lines.push('');
    lines.push(buildAnimationUsageComment(fnName, Boolean(resolvedCam), hasObjectKfs, hasCamKfs));
  }

  return lines.join('\n') + '\n';
}

/**
 * Full hybrid optimization pipeline with real quality checks, automatic rollback,
 * material deduplication, InstancedMesh grouping, compact binary encoding, and exact benchmarking.
 */
export function optimizeScene(
  entries: ThreeJsExportEntry[],
  sceneName: string,
  mode: OptimizationMode,
  customOverride?: Partial<OptimizationSettings>,
  lights?: SceneLightData[],
  world?: WorldSettings,
  extraOptions?: {
    camera?: CameraExportState;
    cameraKeyframes?: CameraKeyframe[];
    fps?: number;
  }
): OptimizationResult {
  const basePreset = mode === 'custom' ? OPTIMIZATION_PRESETS.balanced : OPTIMIZATION_PRESETS[mode];
  const settings: OptimizationSettings = { ...basePreset, ...(customOverride ?? {}) };

  const tStart = performance.now();

  // Baseline unoptimized JS output size (exact measurement)
  const rawBaselineJs = generateThreeJsCode(entries, {
    format: 'js',
    includeLightsAndWorld: settings.includeLightsAndWorld,
    includeKeyframes: settings.includeKeyframes,
    sceneName,
    lights,
    world,
  });
  const originalBytes = byteSize(rawBaselineJs);

  let originalVertices = 0;
  let originalTriangles = 0;
  let optimizedVertices = 0;
  let optimizedTriangles = 0;

  let mathCount = 0;
  let meshCount = 0;
  let hybridCount = 0;
  let originalCount = 0;
  let rolledBackCount = 0;

  // Material deduplication
  const matSigToIdx = new Map<string, number>();
  const uniqueMaterials: MaterialConfig[] = [];

  const processedItems: {
    data: SceneObjectData;
    report: ObjectOptimizationReport;
    geometry: THREE.BufferGeometry;
    matIdx: number;
  }[] = [];

  for (const { data, geometry } of entries) {
    const oVerts = getVertexCount(geometry);
    const oTris = getTriangleCount(geometry);
    originalVertices += oVerts;
    originalTriangles += oTris;

    // Raw single-object JS estimate (exact via generator)
    const rawObjJs = generateThreeJsCode([{ data, geometry }], {
      format: 'js',
      includeLightsAndWorld: false,
      includeKeyframes: false,
      sceneName: data.name,
    });
    const rawObjBytes = byteSize(rawObjJs);

    // Register / share material (separate vertex-colored meshes so colors don't bleed)
    const hasVC = Boolean(geometry.getAttribute('color'));
    const mSig = materialSignature(data.material) + (hasVC ? '|vc1' : '');
    let matIdx = matSigToIdx.get(mSig);
    if (matIdx === undefined || !settings.enableMaterialDedupe) {
      matIdx = uniqueMaterials.length;
      uniqueMaterials.push({ ...data.material });
      matSigToIdx.set(mSig, matIdx);
    }

    // Attempt mathematical recognition if enabled
    let mathShape: MathShapeDescriptor | null = null;
    let detectedLabel = 'Sərbəst Mesh';
    let formulaLabel = '—';
    let confidence = 0;
    let maxError = 0;
    let meanError = 0;
    let bboxDiff = 0;
    let rolledBack = false;
    let rollbackReason: string | undefined;
    let finalGeo: THREE.BufferGeometry | null = null;
    let strategy: OptimizationStrategy = 'original';
    let weldedCount = 0;
    let prunedAttributes: string[] = [];
    let indexed = false;
    let indexType: 'Uint16' | 'Uint32' | 'none' = 'none';

    geometry.computeBoundingBox();
    const diag = geometry.boundingBox
      ? Math.max(geometry.boundingBox.getSize(new THREE.Vector3()).length(), 1e-4)
      : 1;
    const errorAbsLimit = settings.errorTolerance * diag;

    if (settings.enableMathRecon && !hasVC) {
      const rec = recognizeGeometryMath(geometry, {
        maxError: settings.errorTolerance,
        allowLathe: settings.enableLatheRecon,
      });
      if (rec.shape) {
        const candidateGeo = reconstructGeometryFromMath(rec.shape);
        const err = computeGeometryError(geometry, candidateGeo);
        if (err.maxError <= errorAbsLimit * 1.35 && err.bboxDiff <= errorAbsLimit * 1.5) {
          mathShape = rec.shape;
          detectedLabel = rec.shapeLabel;
          formulaLabel = rec.formulaLabel;
          confidence = rec.confidence;
          maxError = err.maxError;
          meanError = err.meanError;
          bboxDiff = err.bboxDiff;
          finalGeo = candidateGeo;
          indexed = Boolean(candidateGeo.getIndex());
          indexType = indexed ? (getVertexCount(candidateGeo) > 65535 ? 'Uint32' : 'Uint16') : 'none';
          strategy = 'mathematical';
        } else {
          candidateGeo.dispose();
          rolledBack = true;
          rollbackReason = `Həndəsə fərqi (${err.maxError.toFixed(4)}) həddi (${errorAbsLimit.toFixed(4)}) keçdi`;
          maxError = err.maxError;
          meanError = err.meanError;
          bboxDiff = err.bboxDiff;
        }
      }
    }

    // Fallback to safe Mesh Optimization when not reconstructed mathematically
    if (!finalGeo) {
      if (settings.enableVertexWeld || settings.enableIndexing || settings.enablePruneAttributes) {
        const opt = optimizeMeshGeometry(geometry, {
          weld: settings.enableVertexWeld,
          indexing: settings.enableIndexing,
          pruneAttributes: settings.enablePruneAttributes,
          weldTolerance: mode === 'lossless' ? 1e-5 : 1e-4,
        });
        finalGeo = opt.geometry;
        weldedCount = opt.weldedCount;
        prunedAttributes = opt.prunedAttributes;
        indexed = opt.indexed;
        indexType = opt.indexType;
        strategy = rolledBack ? 'hybrid' : 'mesh';
        if (rolledBack) hybridCount += 1;
        else meshCount += 1;
      } else {
        finalGeo = geometry.clone();
        strategy = 'original';
        originalCount += 1;
      }
    } else {
      mathCount += 1;
    }

    if (rolledBack) rolledBackCount += 1;

    const nVerts = getVertexCount(finalGeo);
    const nTris = getTriangleCount(finalGeo);
    optimizedVertices += nVerts;
    optimizedTriangles += nTris;

    const report: ObjectOptimizationReport = {
      id: data.id,
      name: data.name,
      detectedShape: detectedLabel,
      formulaLabel,
      strategy,
      confidence,
      maxError,
      meanError,
      bboxDiff,
      rolledBack,
      rollbackReason,
      weldedVertices: weldedCount,
      prunedAttributes,
      indexed,
      indexType,
      quantized: settings.enableQuantization && !mathShape,
      materialKey: `mat_${matIdx}`,
      originalVertices: oVerts,
      optimizedVertices: nVerts,
      originalTriangles: oTris,
      optimizedTriangles: nTris,
      originalBytes: rawObjBytes,
      optimizedBytes: 0, // filled right after per-object code measurement
      savingsPercent: 0,
      mathShape,
    };

    // Exact per-object optimized JS size
    const optObjJs = generateOptimizedCode(
      'js',
      data.name,
      [{ data, report, geometry: finalGeo, matIdx: 0 }],
      [uniqueMaterials[matIdx]],
      new Map(),
      { ...settings, includeLightsAndWorld: false, includeKeyframes: false },
      undefined,
      undefined,
      { includeCamera: false }
    );
    report.optimizedBytes = byteSize(optObjJs);
    report.savingsPercent =
      rawObjBytes > 0
        ? roundNum(((rawObjBytes - report.optimizedBytes) / rawObjBytes) * 100, 1)
        : 0;

    processedItems.push({ data, report, geometry: finalGeo, matIdx });
  }

  // Repeated identical object detection -> InstancedMesh grouping
  const instancedGroups = new Map<string, number[]>();
  if (settings.enableInstancing) {
    processedItems.forEach((item, idx) => {
      // Skip animated objects so individual keyframes remain untouched
      if (item.data.keyframes.length > 0) return;
      const geoSig = item.report.mathShape
        ? `math:${JSON.stringify({ ...item.report.mathShape, center: item.report.mathShape.center })}`
        : `mesh:${getVertexCount(item.geometry)}:${getTriangleCount(item.geometry)}:${Math.round(
            (item.geometry.getAttribute('position')?.getX(0) ?? 0) * 1000
          )}`;
      const key = `${geoSig}|mat:${item.matIdx}`;
      const list = instancedGroups.get(key) ?? [];
      list.push(idx);
      instancedGroups.set(key, list);
    });
    instancedGroups.forEach((indices, key) => {
      if (indices.length >= 2) {
        indices.forEach((i) => {
          processedItems[i].report.instancedGroupId = key;
          if (processedItems[i].report.strategy === 'mesh') {
            processedItems[i].report.strategy = 'hybrid';
            meshCount = Math.max(0, meshCount - 1);
            hybridCount += 1;
          }
        });
      }
    });
  }
  const instancedGroupCount = Array.from(instancedGroups.values()).filter((a) => a.length >= 2).length;

  // Generate JS, TS, Three.js JSON
  const safeFps = Math.max(1, Number.isFinite(extraOptions?.fps) ? Math.round(extraOptions!.fps!) : 24);
  const camPass = {
    camera: extraOptions?.camera,
    cameraKeyframes: extraOptions?.cameraKeyframes,
    fps: safeFps,
    includeCamera: true,
  };
  const jsCode = generateOptimizedCode(
    'js',
    sceneName,
    processedItems,
    uniqueMaterials,
    instancedGroups,
    settings,
    lights,
    world,
    camPass
  );
  const tsCode = generateOptimizedCode(
    'ts',
    sceneName,
    processedItems,
    uniqueMaterials,
    instancedGroups,
    settings,
    lights,
    world,
    camPass
  );

  const optimizedEntries: ThreeJsExportEntry[] = processedItems.map((it) => ({
    data: it.data,
    geometry: it.geometry,
  }));
  const threeJson = generateThreeJsJSON(optimizedEntries, sceneName, {
    includeLightsAndWorld: settings.includeLightsAndWorld,
    includeKeyframes: settings.includeKeyframes,
    fps: safeFps,
    lights,
    world,
    camera: extraOptions?.camera,
    cameraKeyframes: extraOptions?.cameraKeyframes,
    pretty: false,
  });

  // Compact Binary (.f3db) encoding
  const meshChunks: Uint8Array[] = [];
  let binCursor = 0;
  const manifestObjects: F3DBinaryManifest['objects'] = processedItems.map((it) => {
    if (it.report.mathShape) {
      return {
        name: it.data.name,
        strategy: it.report.strategy,
        position: it.data.position,
        rotation: it.data.rotation,
        scale: it.data.scale,
        castShadow: it.data.castShadow,
        receiveShadow: it.data.receiveShadow,
        materialIndex: it.matIdx,
        mathShape: it.report.mathShape,
      };
    }

    const g = it.geometry;
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const idx = g.getIndex();

    let posBytes: Uint8Array;
    let posMin: Vec3 | undefined;
    let posScale: Vec3 | undefined;
    const useQuant = settings.enableQuantization;

    if (useQuant) {
      const q = quantizePositionsInt16(pos);
      posBytes = new Uint8Array(q.data.buffer, q.data.byteOffset, q.data.byteLength);
      posMin = q.min;
      posScale = q.scale;
    } else {
      const f32 = new Float32Array(pos.array);
      posBytes = new Uint8Array(f32.buffer);
    }
    const posOffset = binCursor;
    meshChunks.push(posBytes);
    binCursor += Math.ceil(posBytes.byteLength / 4) * 4;

    let normOffset: number | undefined;
    let normByteLength: number | undefined;
    if (norm) {
      const nf32 = new Float32Array(norm.array);
      const nBytes = new Uint8Array(nf32.buffer);
      normOffset = binCursor;
      normByteLength = nBytes.byteLength;
      meshChunks.push(nBytes);
      binCursor += Math.ceil(nBytes.byteLength / 4) * 4;
    }

    let idxOffset: number | undefined;
    let idxByteLength: number | undefined;
    let idxType: 'Uint16' | 'Uint32' | undefined;
    if (idx) {
      const isU32 = pos.count > 65535;
      const typed = isU32 ? new Uint32Array(idx.array) : new Uint16Array(idx.array);
      const iBytes = new Uint8Array(typed.buffer);
      idxOffset = binCursor;
      idxByteLength = iBytes.byteLength;
      idxType = isU32 ? 'Uint32' : 'Uint16';
      meshChunks.push(iBytes);
      binCursor += Math.ceil(iBytes.byteLength / 4) * 4;
    }

    return {
      name: it.data.name,
      strategy: it.report.strategy,
      position: it.data.position,
      rotation: it.data.rotation,
      scale: it.data.scale,
      castShadow: it.data.castShadow,
      receiveShadow: it.data.receiveShadow,
      materialIndex: it.matIdx,
      meshBuffer: {
        quantized: useQuant,
        vertexCount: pos.count,
        posOffset,
        posByteLength: posBytes.byteLength,
        posMin,
        posScale,
        normOffset,
        normByteLength,
        idxOffset,
        idxByteLength,
        idxType,
      },
    };
  });

  const resolvedManifestCam = resolveExportCamera(
    extraOptions?.camera,
    settings.includeKeyframes ? extraOptions?.cameraKeyframes : undefined
  );
  const manifestCamKfs =
    settings.includeKeyframes && extraOptions?.cameraKeyframes && extraOptions.cameraKeyframes.length > 0
      ? roundCameraKeyframesForExport(extraOptions.cameraKeyframes)
      : undefined;
  const manifestObjKfs = settings.includeKeyframes
    ? roundKeyframesForExport(
        processedItems
          .filter((it) => it.data.keyframes.length > 0)
          .map((it) => ({ name: it.data.name, keyframes: it.data.keyframes }))
      )
    : [];

  const binaryBuffer = encodeF3DBinary(
    {
      sceneName,
      mode,
      materials: uniqueMaterials,
      objects: manifestObjects,
      lights: settings.includeLightsAndWorld ? lights : undefined,
      world: settings.includeLightsAndWorld ? world : undefined,
      fps: safeFps,
      ...(resolvedManifestCam ? { camera: resolvedManifestCam } : {}),
      ...(manifestCamKfs ? { cameraKeyframes: manifestCamKfs } : {}),
      ...(manifestObjKfs.length > 0 ? { keyframes: manifestObjKfs } : {}),
    },
    meshChunks
  );

  const processingMs = roundNum(performance.now() - tStart, 2);

  // Real reconstruction benchmark: build a complete THREE.Group from the optimized representations
  const tReconStart = performance.now();
  const rebuiltGroup = new THREE.Group();
  rebuiltGroup.name = `${sceneName}_Optimized`;
  const builtMats = uniqueMaterials.map((m) => buildThreeMat(m));
  for (const it of processedItems) {
    const geo = it.report.mathShape
      ? reconstructGeometryFromMath(it.report.mathShape)
      : it.geometry.clone();
    const mesh = new THREE.Mesh(geo, builtMats[it.matIdx]);
    mesh.name = it.data.name;
    mesh.position.set(...it.data.position);
    mesh.rotation.set(...it.data.rotation);
    mesh.scale.set(...it.data.scale);
    mesh.castShadow = it.data.castShadow;
    mesh.receiveShadow = it.data.receiveShadow;
    mesh.visible = it.data.visible;
    rebuiltGroup.add(mesh);
  }
  const duplicateTextureCount = detectDuplicateTextures(rebuiltGroup);
  const reconstructionMs = roundNum(performance.now() - tReconStart, 2);

  const optimizedBytes = byteSize(jsCode);
  const savedBytes = originalBytes - optimizedBytes;
  const compressionPercent =
    originalBytes > 0 ? roundNum((savedBytes / originalBytes) * 100, 1) : 0;

  const summary: OptimizationSummary = {
    mode,
    originalBytes,
    optimizedBytes,
    savedBytes,
    compressionPercent,
    binaryBytes: binaryBuffer.byteLength,
    jsonBytes: byteSize(threeJson),
    originalVertices,
    optimizedVertices,
    originalTriangles,
    optimizedTriangles,
    mathReconstructedCount: mathCount,
    meshOptimizedCount: meshCount,
    hybridCount,
    originalKeptCount: originalCount,
    rolledBackCount,
    instancedGroupCount,
    sharedMaterialCount: Math.max(0, entries.length - uniqueMaterials.length),
    totalMaterials: uniqueMaterials.length,
    duplicateTextureCount,
    processingMs,
    reconstructionMs,
    animationPreserved: true,
    hierarchyPreserved: true,
  };

  return {
    summary,
    objects: processedItems.map((it) => it.report),
    settings,
    jsCode,
    tsCode,
    threeJson,
    binaryBuffer,
    rebuiltGroup,
    dispose: () => {
      processedItems.forEach((it) => it.geometry.dispose());
      rebuiltGroup.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          (c as THREE.Mesh).geometry.dispose();
        }
      });
      builtMats.forEach((m) => m.dispose());
    },
  };
}
