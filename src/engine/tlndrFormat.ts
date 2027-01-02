/**
 * Threelender Native Binary Project Format (`.tlndr` v1)
 *
 * Ultra-optimized, 100% lossless full-scene container designed exclusively for Threelender:
 * - Outer 12-byte header: Magic 'TLND', uint16 version (1), uint16 compression (0=raw, 1=deflate-raw), uint32 uncompressedLen
 * - Deduplicated binary geometry pool: Float32 positions, Int8 normals, Float32 UVs, Uint8 vertex colors, Uint16/Uint32 indices
 * - Deduplicated raw binary asset pool: Custom 360° Skybox images + object diffuse/normal textures (zero Base64 overhead)
 * - Full lossless scene manifest: objects, modifiers, nested groups, lights, materials (incl. Neon/Holo/Lamp/Pulse & PointLight),
 *   keyframes (with easing & bezier), camera keyframes, live camera state, FPS, timeline bounds, Bloom, and full Skybox/Custom Skybox
 * - Compressed with native DEFLATE (`CompressionStream('deflate-raw')`) -> typically 90-96% smaller than JSON
 */

import * as THREE from 'three';
import type {
  CameraKeyframe,
  CustomGeometryData,
  KeyframeEasingType as EasingPreset,
  KeyframeTrackPoint as Keyframe,
  MaterialConfig,
  SceneAudioTrack,
  SceneDocument,
  SceneGroupData,
  SceneLightData,
  SceneObjectData,
  Vec3,
  WorldSettings,
} from '../types/studio';
import { createDefaultLights, createDefaultWorld, SCENE_SCHEMA_VERSION } from './sceneModel';
import {
  createPrimitiveGeometry,
  deserializeGeometryData,
  serializeGeometryData,
} from './geometryOps';
import { computeGeometryError, optimizeMeshGeometry } from './geometryOptimizer';
import { recognizeGeometryMath } from './mathRecognizer';

export const TLNDR_EXTENSION = '.tlndr';
export const TLNDR_MAGIC = 0x444e4c54; // 'TLND' little-endian
export const TLNDR_VERSION_V1 = 1;
export const TLNDR_VERSION = 2;
const TLNDR_V2_HEADER_BYTES = 24;
const MAX_TLNDR_UNCOMPRESSED_BYTES = 128 * 1024 * 1024; // 128 MB safety cap

export type TlndrOptimizationLevel = 'lossless' | 'balanced' | 'maximum' | 'super';
export type TlndrEntropyCodec = 'auto' | 'deflate' | 'brotli' | 'lzma2';
export type TlndrCompFlag = 0 | 1 | 2 | 3; // 0=none, 1=deflate-raw, 2=brotli-11, 3=lzma2

export const TLNDR_OPTIMIZATION_LEVELS: TlndrOptimizationLevel[] = [
  'lossless',
  'balanced',
  'maximum',
  'super',
];

export interface TlndrGuardrailFallbacks {
  positionsToFloat32: number;
  normalsToFloat32: number;
  colorsToRawRgb: number;
  keyframesToJson: number;
  keyframesToFloat32: number;
  indicesToRaw: number;
  reasons: string[];
}

export interface TlndrEncodeOptions {
  optimizationLevel?: TlndrOptimizationLevel;
  /** Entropy codec for v2 separate block compression (default: 'auto' -> Brotli-11 in super, DEFLATE otherwise) */
  entropyCodec?: TlndrEntropyCodec;
  /** Experimental/Lossy: drop normal buffer and recompute smooth normals on decode */
  recomputeNormals?: boolean;
  /** Experimental/Lossy: encode keyframe transforms as IEEE-754 Float16 (half size) */
  halfFloatKeyframes?: boolean;
  /** Experimental/Lossy: quantize positions to 12-bit (0..4095) instead of 16-bit */
  quant12Positions?: boolean;
  /** Experimental/Lossy: Black Hole extreme compression (Q10 + f16 keyframes + thin keyframes + drop normals) */
  blackHoleMode?: boolean;
  /** Experimental/Lossy: extreme 8-bit position quantization (0..255, 1 byte/axis) */
  quant8Positions?: boolean;
  /** Experimental/Lossy: 4-bit per-channel color quantization + aggressive keyframe thinning (every 4th frame) */
  ultraThinMode?: boolean;
}

export function hasLossyTlndrOptions(options?: TlndrEncodeOptions): boolean {
  if (!options) return false;
  return Boolean(
    options.recomputeNormals ||
      options.halfFloatKeyframes ||
      options.quant12Positions ||
      options.quant8Positions ||
      options.blackHoleMode ||
      options.ultraThinMode
  );
}

export interface TlndrCameraSnapshot {
  position: Vec3;
  target: Vec3;
  fov: number;
}

export interface TlndrEncodeResult {
  buffer: ArrayBuffer;
  stats: {
    compressedBytes: number;
    uncompressedBytes: number;
    uniqueGeometries: number;
    dedupedGeometries: number;
    uniqueAssets: number;
    optimizationLevel: TlndrOptimizationLevel;
    formatVersion: number;
    manifestCompFlag: TlndrCompFlag;
    binCompFlag: TlndrCompFlag;
    manifestUncompressedBytes: number;
    manifestCompressedBytes: number;
    binUncompressedBytes: number;
    binCompressedBytes: number;
    parametricRestored: number;
    weldedMeshes: number;
    quantizedGeometries: number;
    staticTracksPruned: number;
    redundantKeyframesPruned: number;
    lossyOptionsActive: boolean;
    guardrailFallbacks: TlndrGuardrailFallbacks;
  };
}

export interface TlndrDecodeResult {
  doc: SceneDocument;
  camera?: TlndrCameraSnapshot;
  stats: {
    compressedBytes: number;
    uncompressedBytes: number;
    uniqueGeometries: number;
    uniqueAssets: number;
    optimizationLevel?: TlndrOptimizationLevel;
    formatVersion: number;
    manifestCompFlag: TlndrCompFlag;
    binCompFlag: TlndrCompFlag;
  };
}

interface TlndrGeometryDesc {
  vertCount: number;
  posOffset: number;
  /** When present, positions are stored as Uint16 or Uint8 quantized inside [min, min + scale] instead of Float32 */
  posQuant?: { min: Vec3; scale: Vec3; bits?: 8 | 10 | 12 | 16 };
  /** 'delta16-soa' = per-axis delta + zigzag + high/low byte-plane split (super mode) */
  posEnc?: 'delta16-soa';
  normOffset: number; // -1 if absent
  /** 'f32' = exact Float32 normals (lossless mode); omitted = Int8 quantized normals */
  normEnc?: 'f32';
  /** When true and normOffset === -1, smooth normals are recomputed on decode */
  recomputeNormals?: boolean;
  uvOffset: number; // -1 if absent
  colOffset: number; // -1 if absent
  /** 'palette' = RGB palette table + 1-byte per-vertex index (super mode, <= 256 unique colors) */
  colEnc?: 'palette';
  colPaletteCount?: number;
  idxOffset: number; // -1 if absent
  idxType: 0 | 1 | 2; // 0=none, 1=Uint16, 2=Uint32
  idxCount: number;
  idxByteLength?: number;
  /** 'delta-varint' = zigzag delta + LEB128 varint encoded indices (super mode) */
  idxEnc?: 'delta-varint';
}

interface TlndrAssetDesc {
  mime: string;
  byteOffset: number;
  byteLength: number;
}

type TlndrMaterialEntry = Omit<MaterialConfig, 'mapDataUrl' | 'normalMapDataUrl'> & {
  mapAssetIndex?: number;
  normalMapAssetIndex?: number;
};

interface TlndrObjectManifest extends Omit<SceneObjectData, 'customGeometry' | 'material'> {
  geoIndex?: number;
  /** Index into manifest.materials[] (super mode deduplication) */
  matIndex?: number;
  material?: TlndrMaterialEntry;
  /** Binary keyframe table reference (super mode) */
  kfOffset?: number;
  kfCount?: number;
  kfByteLength?: number;
  /** 'f16' = IEEE-754 Float16 SoA keyframes (optional compact mode) */
  kfEnc?: 'f16';
  /** Decomposed axis-aligned boxes [cx, cy, cz, sx, sy, sz][] (super mode logical compression) */
  boxParts?: [number, number, number, number, number, number][];
}

interface TlndrWorldManifest extends Omit<WorldSettings, 'skyImageDataUrl'> {
  skyAssetIndex?: number;
}

interface TlndrAudioTrackManifest extends Omit<SceneAudioTrack, 'dataUrl'> {
  assetIndex: number;
}

interface TlndrManifest {
  format: 'threelender-tlndr';
  version: number;
  optLevel?: TlndrOptimizationLevel;
  name: string;
  startFrame: number;
  endFrame: number;
  fps: number;
  world: TlndrWorldManifest;
  lights: SceneLightData[];
  groups?: SceneGroupData[];
  cameraKeyframes?: CameraKeyframe[];
  audioTracks?: TlndrAudioTrackManifest[];
  /** Embedded procedural Three.js source script (super mode) */
  sourceScriptAssetIndex?: number;
  sourceScriptName?: string;
  camera?: TlndrCameraSnapshot;
  materials?: TlndrMaterialEntry[];
  objects: TlndrObjectManifest[];
  geometries: TlndrGeometryDesc[];
  assets: TlndrAssetDesc[];
}

const EASING_TABLE: EasingPreset[] = [
  'linear',
  'step',
  'easeInQuad',
  'easeOutQuad',
  'easeInOutQuad',
  'easeInCubic',
  'easeOutCubic',
  'easeInOutCubic',
  'easeInBack',
  'easeOutBack',
  'easeInOutBack',
  'easeInElastic',
  'easeOutElastic',
  'easeInOutElastic',
  'easeInBounce',
  'easeOutBounce',
  'easeInOutBounce',
  'custom',
];

function zigzagEncode(n: number): number {
  return (n << 1) ^ (n >> 31);
}

function zigzagDecode(n: number): number {
  return (n >>> 1) ^ -(n & 1);
}

function encodeDelta16SoA(qPos: Uint16Array, vertCount: number): Uint8Array {
  const out = new Uint8Array(vertCount * 3 * 2);
  let hiPos = 0;
  let loPos = vertCount * 3;
  for (let axis = 0; axis < 3; axis++) {
    let prev = 0;
    for (let i = 0; i < vertCount; i++) {
      const val = qPos[i * 3 + axis];
      // Wrap delta into signed 16-bit [-32768, 32767] so zigzagEncode is 100% bijective in uint16
      const d16 = ((val - prev) << 16) >> 16;
      prev = val;
      const zz = ((d16 << 1) ^ (d16 >> 31)) & 0xffff;
      out[hiPos++] = (zz >>> 8) & 0xff;
      out[loPos++] = zz & 0xff;
    }
  }
  return out;
}

function decodeDelta16SoA(bytes: Uint8Array, vertCount: number): Uint16Array {
  const out = new Uint16Array(vertCount * 3);
  let hiPos = 0;
  let loPos = vertCount * 3;
  for (let axis = 0; axis < 3; axis++) {
    let prev = 0;
    for (let i = 0; i < vertCount; i++) {
      const zz = ((bytes[hiPos++] << 8) | bytes[loPos++]) & 0xffff;
      const d16 = (zz >>> 1) ^ -(zz & 1);
      const val = (prev + d16) & 0xffff;
      prev = val;
      out[i * 3 + axis] = val;
    }
  }
  return out;
}

function encodeIndexDeltaVarint(indices: number[]): Uint8Array {
  const chunks: number[] = [];
  let prev = 0;
  for (let i = 0; i < indices.length; i++) {
    const idx = indices[i] | 0;
    let zz = zigzagEncode(idx - prev) >>> 0;
    prev = idx;
    while (zz >= 0x80) {
      chunks.push((zz & 0x7f) | 0x80);
      zz >>>= 7;
    }
    chunks.push(zz & 0x7f);
  }
  return new Uint8Array(chunks);
}

function decodeIndexDeltaVarint(bytes: Uint8Array, count: number): number[] {
  const out = new Array<number>(count);
  let cursor = 0;
  let prev = 0;
  for (let i = 0; i < count; i++) {
    let zz = 0;
    let shift = 0;
    while (cursor < bytes.length) {
      const b = bytes[cursor++];
      zz |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) break;
      shift += 7;
    }
    const delta = zigzagDecode(zz >>> 0);
    prev += delta;
    out[i] = prev >>> 0;
  }
  return out;
}

function encodeColorPalette(uCol: Uint8Array, vertCount: number): { bytes: Uint8Array; paletteCount: number } | null {
  const paletteMap = new Map<number, number>();
  const palette: number[] = [];
  const indices = new Uint8Array(vertCount);
  for (let i = 0; i < vertCount; i++) {
    const r = uCol[i * 3];
    const g = uCol[i * 3 + 1];
    const b = uCol[i * 3 + 2];
    const key = (r << 16) | (g << 8) | b;
    let idx = paletteMap.get(key);
    if (idx === undefined) {
      if (palette.length >= 256 * 3) return null;
      idx = palette.length / 3;
      palette.push(r, g, b);
      paletteMap.set(key, idx);
    }
    indices[i] = idx;
  }
  const paletteCount = palette.length / 3;
  const totalBytes = palette.length + indices.byteLength;
  if (totalBytes >= uCol.byteLength) return null;
  const out = new Uint8Array(totalBytes);
  out.set(palette, 0);
  out.set(indices, palette.length);
  return { bytes: out, paletteCount };
}

function decodeColorPalette(bytes: Uint8Array, vertCount: number, paletteCount: number): Uint8Array {
  const palLen = paletteCount * 3;
  const out = new Uint8Array(vertCount * 3);
  for (let i = 0; i < vertCount; i++) {
    const pIdx = bytes[palLen + i] * 3;
    out[i * 3] = bytes[pIdx] ?? 255;
    out[i * 3 + 1] = bytes[pIdx + 1] ?? 255;
    out[i * 3 + 2] = bytes[pIdx + 2] ?? 255;
  }
  return out;
}

function vec3Exact(a: Vec3, b: Vec3): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

function isTrackStaticAtBase(kfs: Keyframe[], obj: SceneObjectData): boolean {
  if (kfs.length === 0) return false;
  for (const k of kfs) {
    if (k.bezier) return false;
    if (
      !vec3Exact(k.position, obj.position) ||
      !vec3Exact(k.rotation, obj.rotation) ||
      !vec3Exact(k.scale, obj.scale)
    ) {
      return false;
    }
  }
  return true;
}

function canonicalStableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalStableJson).join(',')}]`;
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec)
    .filter((k) => rec[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStableJson(rec[k])}`).join(',')}}`;
}

function hasHalfFloatOverflow(kfs: Keyframe[]): boolean {
  for (const k of kfs) {
    const vals = [...k.position, ...k.rotation, ...k.scale];
    for (let i = 0; i < vals.length; i++) {
      if (!Number.isFinite(vals[i]) || Math.abs(vals[i]) > 65504) return true;
    }
  }
  return false;
}

function verifyNormalQuantMaxAngleDeg(orig: number[], qNorm: Int8Array): number {
  let maxDeg = 0;
  const vertCount = Math.floor(orig.length / 3);
  for (let i = 0; i < vertCount; i++) {
    const ox = orig[i * 3];
    const oy = orig[i * 3 + 1];
    const oz = orig[i * 3 + 2];
    const oLen = Math.hypot(ox, oy, oz);
    if (!Number.isFinite(oLen) || oLen < 1e-4) continue;
    const dx = qNorm[i * 3] / 127;
    const dy = qNorm[i * 3 + 1] / 127;
    const dz = qNorm[i * 3 + 2] / 127;
    const dLen = Math.hypot(dx, dy, dz);
    if (!Number.isFinite(dLen) || dLen < 1e-4) return 180;
    const dot = Math.max(-1, Math.min(1, (ox * dx + oy * dy + oz * dz) / (oLen * dLen)));
    const deg = (Math.acos(dot) * 180) / Math.PI;
    if (deg > maxDeg) maxDeg = deg;
  }
  return maxDeg;
}

function pruneRedundantKeyframes(kfs: Keyframe[]): Keyframe[] {
  if (kfs.length <= 2) return kfs;
  const out: Keyframe[] = [kfs[0]];
  for (let i = 1; i < kfs.length - 1; i++) {
    const prev = out[out.length - 1];
    const cur = kfs[i];
    const next = kfs[i + 1];
    const sameEasing =
      (prev.easing ?? 'easeInOutQuad') === (cur.easing ?? 'easeInOutQuad') &&
      (cur.easing ?? 'easeInOutQuad') === (next.easing ?? 'easeInOutQuad') &&
      !cur.bezier &&
      !prev.bezier &&
      !next.bezier;
    if (
      sameEasing &&
      vec3Exact(prev.position, cur.position) &&
      vec3Exact(cur.position, next.position) &&
      vec3Exact(prev.rotation, cur.rotation) &&
      vec3Exact(cur.rotation, next.rotation) &&
      vec3Exact(prev.scale, cur.scale) &&
      vec3Exact(cur.scale, next.scale)
    ) {
      continue;
    }
    out.push(cur);
  }
  out.push(kfs[kfs.length - 1]);
  return out;
}

/**
 * Compact binary keyframe table (12 Float32/Uint32-ish slots per keyframe? No:
 * 10 Float32s + 1 Uint8 easing = 41 bytes, or only if no custom bezier).
 * Falls back to JSON when any keyframe has a custom bezier curve.
 */
function thinKeyframesForBlackHole(kfs: Keyframe[], step = 2): Keyframe[] {
  if (kfs.length <= 3) return kfs;
  const out: Keyframe[] = [kfs[0]];
  for (let i = 1; i < kfs.length - 1; i++) {
    // Keep every `step`-th keyframe unless it's a step or custom bezier curve
    const cur = kfs[i];
    if (cur.easing === 'step' || cur.bezier || i % step === 0) {
      out.push(cur);
    }
  }
  out.push(kfs[kfs.length - 1]);
  return out;
}

function encodeKeyframesBinary(kfs: Keyframe[], useHalfFloat = false): Uint8Array | null {
  if (kfs.length === 0) return null;
  for (const k of kfs) {
    if (k.bezier) return null;
  }
  const n = kfs.length;
  if (useHalfFloat) {
    const out = new Uint8Array(n * 23);
    const view = new DataView(out.buffer);
    const f16Base = n * 4;
    const f16Stride = n * 2;
    const easeBase = f16Base + 9 * f16Stride;
    for (let i = 0; i < n; i++) {
      const k = kfs[i];
      view.setFloat32(i * 4, k.frame, true);
      const vals = [
        k.position[0], k.position[1], k.position[2],
        k.rotation[0], k.rotation[1], k.rotation[2],
        k.scale[0], k.scale[1], k.scale[2],
      ];
      for (let c = 0; c < 9; c++) {
        const clamped = Math.max(-65504, Math.min(65504, Number.isFinite(vals[c]) ? vals[c] : 0));
        view.setUint16(f16Base + c * f16Stride + i * 2, THREE.DataUtils.toHalfFloat(clamped), true);
      }
      const eIdx = EASING_TABLE.indexOf(k.easing ?? 'easeInOutQuad');
      out[easeBase + i] = eIdx >= 0 ? eIdx : 4;
    }
    return out;
  }
  // Structure-of-Arrays (SoA) for much stronger DEFLATE compression:
  // frames (Float32[n]), px,py,pz, rx,ry,rz, sx,sy,sz (Float32[n] each), easing (Uint8[n])
  const out = new Uint8Array(n * 41);
  const view = new DataView(out.buffer);
  const stride = n * 4;
  for (let i = 0; i < n; i++) {
    const k = kfs[i];
    view.setFloat32(0 * stride + i * 4, k.frame, true);
    view.setFloat32(1 * stride + i * 4, k.position[0], true);
    view.setFloat32(2 * stride + i * 4, k.position[1], true);
    view.setFloat32(3 * stride + i * 4, k.position[2], true);
    view.setFloat32(4 * stride + i * 4, k.rotation[0], true);
    view.setFloat32(5 * stride + i * 4, k.rotation[1], true);
    view.setFloat32(6 * stride + i * 4, k.rotation[2], true);
    view.setFloat32(7 * stride + i * 4, k.scale[0], true);
    view.setFloat32(8 * stride + i * 4, k.scale[1], true);
    view.setFloat32(9 * stride + i * 4, k.scale[2], true);
    const eIdx = EASING_TABLE.indexOf(k.easing ?? 'easeInOutQuad');
    out[10 * stride + i] = eIdx >= 0 ? eIdx : 4;
  }
  return out;
}

function decodeKeyframesBinary(bytes: Uint8Array, count: number, useHalfFloat = false): Keyframe[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Array<Keyframe>(count);
  if (useHalfFloat) {
    const f16Base = count * 4;
    const f16Stride = count * 2;
    const easeBase = f16Base + 9 * f16Stride;
    for (let i = 0; i < count; i++) {
      const easingByte = bytes[easeBase + i] ?? 4;
      const g = (c: number) =>
        THREE.DataUtils.fromHalfFloat(view.getUint16(f16Base + c * f16Stride + i * 2, true));
      out[i] = {
        frame: view.getFloat32(i * 4, true),
        position: [g(0), g(1), g(2)],
        rotation: [g(3), g(4), g(5)],
        scale: [g(6), g(7), g(8)],
        easing: EASING_TABLE[easingByte] ?? 'easeInOutQuad',
      };
    }
    return out;
  }
  const stride = count * 4;
  for (let i = 0; i < count; i++) {
    const easingByte = bytes[10 * stride + i] ?? 1;
    out[i] = {
      frame: view.getFloat32(0 * stride + i * 4, true),
      position: [
        view.getFloat32(1 * stride + i * 4, true),
        view.getFloat32(2 * stride + i * 4, true),
        view.getFloat32(3 * stride + i * 4, true),
      ],
      rotation: [
        view.getFloat32(4 * stride + i * 4, true),
        view.getFloat32(5 * stride + i * 4, true),
        view.getFloat32(6 * stride + i * 4, true),
      ],
      scale: [
        view.getFloat32(7 * stride + i * 4, true),
        view.getFloat32(8 * stride + i * 4, true),
        view.getFloat32(9 * stride + i * 4, true),
      ],
      easing: EASING_TABLE[easingByte] ?? 'easeInOutQuad',
    };
  }
  return out;
}

function align4(n: number): number {
  return (n + 3) & ~3;
}

function hashCustomGeometry(g: CustomGeometryData): string {
  let h = 2166136261 >>> 0;
  const mix = (n: number) => {
    h ^= n | 0;
    h = Math.imul(h, 16777619) >>> 0;
  };
  const mixArr = (arr: number[] | undefined, scale: number) => {
    if (!arr) {
      mix(-1);
      return;
    }
    mix(arr.length);
    const step = Math.max(1, Math.floor(arr.length / 128));
    for (let i = 0; i < arr.length; i += step) {
      mix(Math.round(arr[i] * scale));
    }
    if (arr.length > 0) {
      mix(Math.round(arr[arr.length - 1] * scale));
    }
  };
  mixArr(g.positions, 10000);
  mixArr(g.normals, 1000);
  mixArr(g.uvs, 10000);
  mixArr(g.colors, 255);
  mixArr(g.indices, 1);
  return `${g.positions.length}:${g.normals?.length ?? 0}:${g.uvs?.length ?? 0}:${g.colors?.length ?? 0}:${g.indices?.length ?? 0}:${h.toString(36)}`;
}

function customGeoEquals(a: CustomGeometryData, b: CustomGeometryData): boolean {
  const arrEq = (x?: number[], y?: number[]) => {
    if (!x && !y) return true;
    if (!x || !y || x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) {
      if (Math.abs(x[i] - y[i]) > 1e-6) return false;
    }
    return true;
  };
  return (
    arrEq(a.positions, b.positions) &&
    arrEq(a.normals, b.normals) &&
    arrEq(a.uvs, b.uvs) &&
    arrEq(a.colors, b.colors) &&
    arrEq(a.indices, b.indices)
  );
}

function dataUrlToBinary(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:([^;,]+)?(?:;base64)?,(.*)$/i.exec(dataUrl);
  if (!m) return null;
  const mime = (m[1] || 'application/octet-stream').trim();
  const body = m[2] || '';
  if (/;base64,/i.test(dataUrl.slice(0, 64))) {
    try {
      const bin = atob(body);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return { mime, bytes };
    } catch {
      return null;
    }
  }
  try {
    const decoded = decodeURIComponent(body);
    return { mime, bytes: new TextEncoder().encode(decoded) };
  } catch {
    return null;
  }
}

function binaryToDataUrl(bytes: Uint8Array, mime: string): string {
  const CHUNK = 0x8000;
  let bin = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    bin += String.fromCharCode(...slice);
  }
  return `data:${mime};base64,${btoa(bin)}`;
}

async function getNodeZlib(): Promise<typeof import('node:zlib') | null> {
  if (typeof window !== 'undefined' || typeof process === 'undefined' || !process.versions?.node) {
    return null;
  }
  try {
    const spec = 'node:zlib';
    return (await import(/* @vite-ignore */ spec)) as typeof import('node:zlib');
  } catch {
    return null;
  }
}

async function compressBrotliViaTauri(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const out = await invoke<number[]>('tlndr_brotli_compress', { bytes: Array.from(data) });
      if (Array.isArray(out) && out.length > 0 && out.length < data.byteLength) {
        return new Uint8Array(out);
      }
      return null;
    } catch {
      return null;
    }
  }
  const zlib = await getNodeZlib();
  if (zlib && typeof zlib.brotliCompressSync === 'function') {
    try {
      const out = zlib.brotliCompressSync(data, {
        params: {
          [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
          [zlib.constants.BROTLI_PARAM_LGWIN]: 22,
        },
      });
      const u8 = new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
      return u8.byteLength < data.byteLength ? u8 : null;
    } catch {
      return null;
    }
  }
  return null;
}

async function decompressBrotliViaTauri(data: Uint8Array, maxBytes?: number): Promise<Uint8Array> {
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    const { invoke } = await import('@tauri-apps/api/core');
    const out = await invoke<number[]>('tlndr_brotli_decompress', {
      bytes: Array.from(data),
      maxBytes: typeof maxBytes === 'number' ? maxBytes : null,
    });
    return new Uint8Array(out);
  }
  const zlib = await getNodeZlib();
  if (zlib && typeof zlib.brotliDecompressSync === 'function') {
    const out = zlib.brotliDecompressSync(data);
    return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
  }
  throw new Error('TLNDR_BROTLI_REQUIRES_DESKTOP');
}

async function compressLzma2ViaTauri(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const out = await invoke<number[]>('tlndr_lzma2_compress', { bytes: Array.from(data) });
      if (Array.isArray(out) && out.length > 0 && out.length < data.byteLength) {
        return new Uint8Array(out);
      }
      return null;
    } catch {
      return null;
    }
  }
  return null;
}

async function decompressLzma2ViaTauri(data: Uint8Array, maxBytes?: number): Promise<Uint8Array> {
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    const { invoke } = await import('@tauri-apps/api/core');
    const out = await invoke<number[]>('tlndr_lzma2_decompress', {
      bytes: Array.from(data),
      maxBytes: typeof maxBytes === 'number' ? maxBytes : null,
    });
    return new Uint8Array(out);
  }
  throw new Error('TLNDR_LZMA2_REQUIRES_DESKTOP');
}

async function compressDeflateRaw(data: Uint8Array): Promise<{ compressed: boolean; bytes: Uint8Array }> {
  if (data.byteLength === 0) return { compressed: false, bytes: data };
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      const copy = new Uint8Array(data.byteLength);
      copy.set(data);
      void writer.write(copy).then(() => writer.close()).catch(() => {});
      const resp = new Response(cs.readable);
      const outBuf = await resp.arrayBuffer();
      const out = new Uint8Array(outBuf);
      if (out.byteLength < data.byteLength) {
        return { compressed: true, bytes: out };
      }
      return { compressed: false, bytes: data };
    } catch {
      // Fallback below
    }
  }
  const zlib = await getNodeZlib();
  if (zlib && typeof zlib.deflateRawSync === 'function') {
    const out = zlib.deflateRawSync(data, { level: 9 });
    const u8 = new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
    if (u8.byteLength < data.byteLength) return { compressed: true, bytes: u8 };
  }
  return { compressed: false, bytes: data };
}

async function decompressDeflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (data.byteLength === 0) return new Uint8Array(0);
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    void writer.write(copy).then(() => writer.close()).catch(() => {});
    const resp = new Response(ds.readable);
    const outBuf = await resp.arrayBuffer();
    return new Uint8Array(outBuf);
  }
  const zlib = await getNodeZlib();
  if (zlib && typeof zlib.inflateRawSync === 'function') {
    const out = zlib.inflateRawSync(data);
    return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
  }
  throw new Error('TLNDR_DEFLATE_UNSUPPORTED');
}

async function compressBlock(
  data: Uint8Array,
  codec: TlndrEntropyCodec,
  isSuper: boolean
): Promise<{ flag: TlndrCompFlag; bytes: Uint8Array }> {
  if (data.byteLength === 0) return { flag: 0, bytes: data };
  let bestFlag: TlndrCompFlag = 0;
  let bestBytes: Uint8Array = data;
  const consider = (flag: TlndrCompFlag, candidate: Uint8Array | null) => {
    if (candidate && candidate.byteLength > 0 && candidate.byteLength < bestBytes.byteLength) {
      bestFlag = flag;
      bestBytes = candidate;
    }
  };

  if (codec === 'auto' && isSuper) {
    // Race all available lossless codecs independently for this block and keep strictly the smallest
    consider(2, await compressBrotliViaTauri(data));
    consider(3, await compressLzma2ViaTauri(data));
    const def = await compressDeflateRaw(data);
    if (def.compressed) consider(1, def.bytes);
    return { flag: bestFlag, bytes: bestBytes };
  }

  const effective: TlndrEntropyCodec = codec === 'auto' ? 'deflate' : codec;

  if (effective === 'lzma2') {
    consider(3, await compressLzma2ViaTauri(data));
    if (bestFlag === 0) consider(2, await compressBrotliViaTauri(data));
    if (bestFlag === 0) {
      const def = await compressDeflateRaw(data);
      if (def.compressed) consider(1, def.bytes);
    }
    return { flag: bestFlag, bytes: bestBytes };
  }

  if (effective === 'brotli') {
    consider(2, await compressBrotliViaTauri(data));
    const def = await compressDeflateRaw(data);
    if (def.compressed) consider(1, def.bytes);
    return { flag: bestFlag, bytes: bestBytes };
  }

  const def = await compressDeflateRaw(data);
  if (def.compressed) consider(1, def.bytes);
  return { flag: bestFlag, bytes: bestBytes };
}

async function decompressBlock(data: Uint8Array, flag: number, maxBytes?: number): Promise<Uint8Array> {
  if (flag === 0) return data;
  if (flag === 1) return decompressDeflateRaw(data);
  if (flag === 2) return decompressBrotliViaTauri(data, maxBytes);
  if (flag === 3) return decompressLzma2ViaTauri(data, maxBytes);
  throw new Error(`TLNDR_UNSUPPORTED_COMP_FLAG:${flag}`);
}

export function isTlndrBuffer(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 12) return false;
  const view = new DataView(buffer);
  return view.getUint32(0, true) === TLNDR_MAGIC;
}

function isAllZeroUvs(uvs: number[] | undefined): boolean {
  if (!uvs || uvs.length === 0) return true;
  for (let i = 0; i < uvs.length; i++) {
    if (Math.abs(uvs[i]) > 1e-6) return false;
  }
  return true;
}

function canDropRedundantPrimitiveGeometry(obj: SceneObjectData): boolean {
  if (!obj.customGeometry || obj.kind === 'imported' || obj.modifiers.length > 0) {
    return false;
  }
  if (obj.customGeometry.colors && obj.customGeometry.colors.length > 0) {
    return false;
  }
  let primGeo: THREE.BufferGeometry | null = null;
  let curGeo: THREE.BufferGeometry | null = null;
  try {
    primGeo = createPrimitiveGeometry(obj.kind, obj.params);
    curGeo = deserializeGeometryData(obj.customGeometry);
    const primPos = primGeo.getAttribute('position');
    const curPos = curGeo.getAttribute('position');
    if (!primPos || !curPos || primPos.count === 0 || curPos.count === 0) return false;
    primGeo.computeBoundingBox();
    curGeo.computeBoundingBox();
    if (!primGeo.boundingBox || !curGeo.boundingBox) return false;
    const primSize = primGeo.boundingBox.getSize(new THREE.Vector3());
    const curSize = curGeo.boundingBox.getSize(new THREE.Vector3());
    const diag = Math.max(primSize.length(), 1e-4);
    if (primSize.distanceTo(curSize) > diag * 0.015) return false;
    const err = computeGeometryError(curGeo, primGeo);
    return err.maxError <= diag * 0.015 && err.bboxDiff <= diag * 0.015;
  } catch {
    return false;
  } finally {
    primGeo?.dispose();
    curGeo?.dispose();
  }
}

function extractAxisAlignedBoxesFromGeo(
  geo: CustomGeometryData
): { boxes: [number, number, number, number, number, number][]; remaining: CustomGeometryData | null } | null {
  if (!geo.positions || geo.positions.length < 36) return null;
  if (geo.colors && geo.colors.length > 0) return null;

  const vCount = Math.floor(geo.positions.length / 3);
  const idx = geo.indices && geo.indices.length >= 3
    ? geo.indices
    : Array.from({ length: vCount }, (_, i) => i);
  const triCount = Math.floor(idx.length / 3);
  if (triCount < 12) return null;

  // Union-Find connected components by quantized vertex position
  const parent = new Int32Array(vCount).fill(-1);
  const find = (x: number): number => {
    while (parent[x] >= 0) x = parent[x];
    return x;
  };
  const union = (a: number, b: number) => {
    a = find(a);
    b = find(b);
    if (a !== b) {
      if (parent[a] < parent[b]) {
        parent[a] += parent[b];
        parent[b] = a;
      } else {
        parent[b] += parent[a];
        parent[a] = b;
      }
    }
  };
  const keyToFirst = new Map<string, number>();
  for (let i = 0; i < vCount; i++) {
    const k = `${Math.round(geo.positions[i * 3] * 1000)},${Math.round(geo.positions[i * 3 + 1] * 1000)},${Math.round(geo.positions[i * 3 + 2] * 1000)}`;
    const first = keyToFirst.get(k);
    if (first !== undefined) union(first, i);
    else keyToFirst.set(k, i);
  }
  for (let t = 0; t < triCount; t++) {
    const a = idx[t * 3];
    const b = idx[t * 3 + 1];
    const c = idx[t * 3 + 2];
    union(a, b);
    union(b, c);
  }

  const comps = new Map<number, number[]>();
  for (let t = 0; t < triCount; t++) {
    const r = find(idx[t * 3]);
    let arr = comps.get(r);
    if (!arr) {
      arr = [];
      comps.set(r, arr);
    }
    arr.push(t);
  }

  const boxes: [number, number, number, number, number, number][] = [];
  const boxTris = new Uint8Array(triCount);

  for (const tris of comps.values()) {
    if (tris.length !== 12) continue;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    const corners = new Set<string>();
    let valid = true;

    for (const t of tris) {
      for (let k = 0; k < 3; k++) {
        const vi = idx[t * 3 + k];
        const x = geo.positions[vi * 3];
        const y = geo.positions[vi * 3 + 1];
        const z = geo.positions[vi * 3 + 2];
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
          valid = false;
          break;
        }
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (z < minZ) minZ = z;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        if (z > maxZ) maxZ = z;
        corners.add(`${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`);
      }
      if (!valid) break;
    }
    if (!valid || corners.size !== 8) continue;

    const sx = maxX - minX;
    const sy = maxY - minY;
    const sz = maxZ - minZ;
    if (sx < 1e-4 || sy < 1e-4 || sz < 1e-4) continue;
    const diag = Math.hypot(sx, sy, sz);
    const tol = Math.max(1e-5, diag * 1e-4);

    // Every vertex must sit precisely on one of the 8 corners of [min, max]
    let allOnCorners = true;
    for (const t of tris) {
      for (let k = 0; k < 3; k++) {
        const vi = idx[t * 3 + k];
        const x = geo.positions[vi * 3];
        const y = geo.positions[vi * 3 + 1];
        const z = geo.positions[vi * 3 + 2];
        const dx = Math.min(Math.abs(x - minX), Math.abs(x - maxX));
        const dy = Math.min(Math.abs(y - minY), Math.abs(y - maxY));
        const dz = Math.min(Math.abs(z - minZ), Math.abs(z - maxZ));
        if (dx > tol || dy > tol || dz > tol) {
          allOnCorners = false;
          break;
        }
      }
      if (!allOnCorners) break;
    }
    if (!allOnCorners) continue;

    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    boxes.push([
      Number(cx.toFixed(5)),
      Number(cy.toFixed(5)),
      Number(cz.toFixed(5)),
      Number(sx.toFixed(5)),
      Number(sy.toFixed(5)),
      Number(sz.toFixed(5)),
    ]);
    for (const t of tris) boxTris[t] = 1;
  }

  if (boxes.length === 0) return null;

  // Rebuild remaining non-box triangles if any
  const remPos: number[] = [];
  const remNorm: number[] = [];
  const remUv: number[] = [];
  const hasNorm = Boolean(geo.normals && geo.normals.length === vCount * 3);
  const hasUv = Boolean(geo.uvs && geo.uvs.length === vCount * 2);
  let remTriCount = 0;
  for (let t = 0; t < triCount; t++) {
    if (boxTris[t]) continue;
    remTriCount += 1;
    for (let k = 0; k < 3; k++) {
      const vi = idx[t * 3 + k];
      remPos.push(geo.positions[vi * 3], geo.positions[vi * 3 + 1], geo.positions[vi * 3 + 2]);
      if (hasNorm) remNorm.push(geo.normals![vi * 3], geo.normals![vi * 3 + 1], geo.normals![vi * 3 + 2]);
      if (hasUv) remUv.push(geo.uvs![vi * 2], geo.uvs![vi * 2 + 1]);
    }
  }
  if (remTriCount === 0) {
    return { boxes, remaining: null };
  }
  return {
    boxes,
    remaining: {
      positions: remPos,
      ...(hasNorm ? { normals: remNorm } : {}),
      ...(hasUv ? { uvs: remUv } : {}),
    },
  };
}

function reconstructWithBoxParts(
  boxes: [number, number, number, number, number, number][],
  baseGeo?: CustomGeometryData
): CustomGeometryData {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const appendGeometry = (src: THREE.BufferGeometry) => {
    const pos = src.getAttribute('position');
    const norm = src.getAttribute('normal');
    const uv = src.getAttribute('uv');
    const idx = src.getIndex();
    const baseVert = positions.length / 3;
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(norm ? norm.getX(i) : 0, norm ? norm.getY(i) : 1, norm ? norm.getZ(i) : 0);
      uvs.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
    }
    if (idx) {
      for (let i = 0; i < idx.count; i++) indices.push(baseVert + idx.getX(i));
    } else {
      for (let i = 0; i < pos.count; i++) indices.push(baseVert + i);
    }
  };

  for (const [cx, cy, cz, sx, sy, sz] of boxes) {
    const b = new THREE.BoxGeometry(sx, sy, sz);
    b.translate(cx, cy, cz);
    appendGeometry(b);
    b.dispose();
  }

  if (baseGeo) {
    const remThree = deserializeGeometryData(baseGeo);
    if (!remThree.getAttribute('normal')) remThree.computeVertexNormals();
    appendGeometry(remThree);
    remThree.dispose();
  }

  return { positions, normals, uvs, indices };
}

function tryRecognizeAsBoxPrimitive(obj: SceneObjectData): SceneObjectData | null {
  if (!obj.customGeometry || obj.kind !== 'imported' || obj.modifiers.length > 0) {
    return null;
  }
  if (obj.customGeometry.colors && obj.customGeometry.colors.length > 0) {
    return null;
  }
  let geo: THREE.BufferGeometry | null = null;
  try {
    geo = deserializeGeometryData(obj.customGeometry);
    const rec = recognizeGeometryMath(geo, { maxError: 0.012, allowLathe: false });
    if (!rec.shape || rec.shape.kind !== 'box') return null;
    if (rec.shape.center.some((v) => Math.abs(v) > 1e-3)) return null;
    const sx = obj.scale[0] * rec.shape.width;
    const sy = obj.scale[1] * rec.shape.height;
    const sz = obj.scale[2] * rec.shape.depth;
    if (sx <= 1e-4 || sy <= 1e-4 || sz <= 1e-4) return null;
    return {
      ...obj,
      kind: 'cube',
      scale: [sx, sy, sz],
      customGeometry: undefined,
      params: undefined,
    };
  } catch {
    return null;
  } finally {
    geo?.dispose();
  }
}

function optimizeCustomGeoForTlndr(
  geo: CustomGeometryData,
  level: TlndrOptimizationLevel
): { geo: CustomGeometryData; welded: boolean } {
  if (level === 'lossless') return { geo, welded: false };

  const stripUvs = isAllZeroUvs(geo.uvs);
  const work: CustomGeometryData = stripUvs
    ? {
        positions: geo.positions,
        ...(geo.normals ? { normals: geo.normals } : {}),
        ...(geo.colors ? { colors: geo.colors } : {}),
        ...(geo.indices ? { indices: geo.indices } : {}),
      }
    : geo;

  const threeGeo = deserializeGeometryData(work);
  try {
    const weldTol = level === 'super' ? 1e-4 : level === 'maximum' ? 5e-5 : 1e-5;
    const opt = optimizeMeshGeometry(threeGeo, {
      weld: true,
      indexing: true,
      pruneAttributes: true,
      weldTolerance: weldTol,
    });
    const serialized = serializeGeometryData(opt.geometry);
    opt.geometry.dispose();
    if (stripUvs && serialized.uvs) {
      delete serialized.uvs;
    }
    return {
      geo: serialized,
      welded: opt.weldedCount > 0 || (opt.indexed && !work.indices),
    };
  } catch {
    return { geo: work, welded: false };
  } finally {
    threeGeo.dispose();
  }
}

/**
 * Encodes a complete Threelender SceneDocument (including Skybox / Custom Skybox,
 * HDR Bloom, Neon/Luminous materials, nested groups, modifiers, vertex colors,
 * object keyframes, camera keyframes, and optional live camera) into a compact
 * `.tlndr` binary ArrayBuffer with selectable optimization level.
 */
export async function encodeTlndr(
  doc: SceneDocument,
  camera?: TlndrCameraSnapshot,
  options?: TlndrEncodeOptions
): Promise<TlndrEncodeResult> {
  const level: TlndrOptimizationLevel = options?.optimizationLevel ?? 'lossless';
  const entropyCodec: TlndrEntropyCodec = options?.entropyCodec ?? 'auto';
  const isLossyAllowed = level !== 'lossless';
  const blackHole = Boolean(options?.blackHoleMode && isLossyAllowed);
  const ultraThin = Boolean(options?.ultraThinMode && isLossyAllowed);
  const useQuantPos =
    level === 'maximum' ||
    level === 'super' ||
    Boolean(isLossyAllowed && (options?.quant12Positions || options?.quant8Positions || blackHole || ultraThin));
  const quantBits: 8 | 10 | 12 | 16 = options?.quant8Positions || ultraThin
    ? 8
    : blackHole
    ? 10
    : options?.quant12Positions
    ? 12
    : 16;
  const quantMax = quantBits === 8 ? 255 : quantBits === 10 ? 1023 : quantBits === 12 ? 4095 : 65535;
  const dropNormals = Boolean((options?.recomputeNormals || blackHole || ultraThin) && isLossyAllowed);
  const useHalfFloatKf = Boolean((options?.halfFloatKeyframes || blackHole || ultraThin) && isLossyAllowed);
  const lossyOptionsActive = isLossyAllowed && hasLossyTlndrOptions(options);

  const guardrails: TlndrGuardrailFallbacks = {
    positionsToFloat32: 0,
    normalsToFloat32: 0,
    colorsToRawRgb: 0,
    keyframesToJson: 0,
    keyframesToFloat32: 0,
    indicesToRaw: 0,
    reasons: [],
  };
  const recordFallbackReason = (reason: string) => {
    if (!guardrails.reasons.includes(reason)) guardrails.reasons.push(reason);
  };

  // Stream-grouped binary lanes keep homogeneous bytes contiguous for Brotli/LZMA2/DEFLATE
  type LaneId = 'pos' | 'norm' | 'uv' | 'col' | 'idx' | 'kf' | 'assets';
  const LANE_ORDER: LaneId[] = ['pos', 'norm', 'uv', 'col', 'idx', 'kf', 'assets'];
  const lanes: Record<LaneId, { chunks: Uint8Array[]; cursor: number }> = {
    pos: { chunks: [], cursor: 0 },
    norm: { chunks: [], cursor: 0 },
    uv: { chunks: [], cursor: 0 },
    col: { chunks: [], cursor: 0 },
    idx: { chunks: [], cursor: 0 },
    kf: { chunks: [], cursor: 0 },
    assets: { chunks: [], cursor: 0 },
  };
  const pushToLane = (lane: LaneId, bytes: Uint8Array): number => {
    const l = lanes[lane];
    const offset = align4(l.cursor);
    if (offset > l.cursor) {
      l.chunks.push(new Uint8Array(offset - l.cursor));
      l.cursor = offset;
    }
    l.chunks.push(bytes);
    l.cursor += bytes.byteLength;
    return offset;
  };
  const laneFixups: { lane: LaneId; apply: (base: number) => void }[] = [];

  // Deduplicated media asset pool (Custom Skybox + diffuse/normal maps)
  const assetUrlToIdx = new Map<string, number>();
  const assets: TlndrAssetDesc[] = [];
  const registerAsset = (dataUrl: string | undefined): number | undefined => {
    if (!dataUrl) return undefined;
    const existing = assetUrlToIdx.get(dataUrl);
    if (existing !== undefined) return existing;
    const decoded = dataUrlToBinary(dataUrl);
    if (!decoded) return undefined;
    const relOffset = pushToLane('assets', decoded.bytes);
    const idx = assets.length;
    const desc: TlndrAssetDesc = {
      mime: decoded.mime,
      byteOffset: relOffset,
      byteLength: decoded.bytes.byteLength,
    };
    assets.push(desc);
    laneFixups.push({ lane: 'assets', apply: (base) => { desc.byteOffset = base + relOffset; } });
    assetUrlToIdx.set(dataUrl, idx);
    return idx;
  };

  // Deduplicated binary geometry pool
  const geoHashBuckets = new Map<string, { idx: number; geo: CustomGeometryData }[]>();
  const geometries: TlndrGeometryDesc[] = [];
  let totalCustomGeos = 0;
  let weldedMeshes = 0;
  let quantizedGeometries = 0;

  const registerGeometry = (rawGeo: CustomGeometryData | undefined): number | undefined => {
    if (!rawGeo || !Array.isArray(rawGeo.positions) || rawGeo.positions.length < 9) return undefined;
    totalCustomGeos += 1;
    const optRes = optimizeCustomGeoForTlndr(rawGeo, level);
    const geo = optRes.geo;
    if (optRes.welded) weldedMeshes += 1;

    const h = hashCustomGeometry(geo);
    const bucket = geoHashBuckets.get(h);
    if (bucket) {
      for (const entry of bucket) {
        if (customGeoEquals(entry.geo, geo)) return entry.idx;
      }
    }

    const vertCount = Math.floor(geo.positions.length / 3);
    let posOffset = 0;
    let posQuant: { min: Vec3; scale: Vec3; bits?: 8 | 10 | 12 | 16 } | undefined;
    let posEnc: 'delta16-soa' | undefined;

    if (useQuantPos && vertCount >= 3) {
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      let allFinite = true;
      for (let i = 0; i < vertCount; i++) {
        const x = geo.positions[i * 3];
        const y = geo.positions[i * 3 + 1];
        const z = geo.positions[i * 3 + 2];
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
          allFinite = false;
          break;
        }
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (z < minZ) minZ = z;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        if (z > maxZ) maxZ = z;
      }
      const sx = Math.max(maxX - minX, 1e-6);
      const sy = Math.max(maxY - minY, 1e-6);
      const sz = Math.max(maxZ - minZ, 1e-6);
      const diag = Math.hypot(sx, sy, sz);
      // Guardrail threshold: strict for default Q16, relaxed only when user opts into lossy Q12/Q10/Q8
      const maxAllowedPosErr =
        quantBits === 16 ? Math.max(1e-4, diag * 1e-4) : Math.max(1e-2, diag / quantMax);

      if (!allFinite || !Number.isFinite(diag)) {
        guardrails.positionsToFloat32 += 1;
        recordFallbackReason('pos_nonfinite_float32_fallback');
      } else if (quantBits === 8) {
        const q8 = new Uint8Array(vertCount * 3);
        const rawQ = new Uint8Array(vertCount * 3);
        let maxErr = 0;
        for (let axis = 0; axis < 3; axis++) {
          const minA = axis === 0 ? minX : axis === 1 ? minY : minZ;
          const sA = axis === 0 ? sx : axis === 1 ? sy : sz;
          let prev = 0;
          for (let i = 0; i < vertCount; i++) {
            const v = geo.positions[i * 3 + axis];
            const q = Math.max(0, Math.min(255, Math.round(((v - minA) / sA) * 255)));
            rawQ[axis * vertCount + i] = q;
            q8[axis * vertCount + i] = (q - prev) & 0xff;
            prev = q;
            const rec = minA + (q / 255) * sA;
            const err = Math.abs(rec - v);
            if (err > maxErr) maxErr = err;
          }
        }
        if (maxErr <= maxAllowedPosErr) {
          posOffset = pushToLane('pos', q8);
          posQuant = { min: [minX, minY, minZ], scale: [sx, sy, sz], bits: 8 };
          quantizedGeometries += 1;
        } else {
          guardrails.positionsToFloat32 += 1;
          recordFallbackReason('pos_error_exceeded_float32_fallback');
        }
      } else {
        const qPos = new Uint16Array(vertCount * 3);
        for (let i = 0; i < vertCount; i++) {
          const x = geo.positions[i * 3];
          const y = geo.positions[i * 3 + 1];
          const z = geo.positions[i * 3 + 2];
          qPos[i * 3] = Math.max(0, Math.min(quantMax, Math.round(((x - minX) / sx) * quantMax)));
          qPos[i * 3 + 1] = Math.max(0, Math.min(quantMax, Math.round(((y - minY) / sy) * quantMax)));
          qPos[i * 3 + 2] = Math.max(0, Math.min(quantMax, Math.round(((z - minZ) / sz) * quantMax)));
        }
        // Round-trip guardrail verification (catches overflow or extreme bbox precision loss)
        const encoded = level === 'super' ? encodeDelta16SoA(qPos, vertCount) : null;
        const verifiedQ = encoded ? decodeDelta16SoA(encoded, vertCount) : qPos;
        let maxErr = 0;
        let mismatch = false;
        for (let i = 0; i < vertCount * 3; i++) {
          if (verifiedQ[i] !== qPos[i]) {
            mismatch = true;
            break;
          }
          const axis = i % 3;
          const minA = axis === 0 ? minX : axis === 1 ? minY : minZ;
          const sA = axis === 0 ? sx : axis === 1 ? sy : sz;
          const rec = minA + (verifiedQ[i] / quantMax) * sA;
          const err = Math.abs(rec - geo.positions[i]);
          if (err > maxErr) maxErr = err;
        }
        if (!mismatch && maxErr <= maxAllowedPosErr) {
          posOffset = pushToLane('pos', encoded ?? new Uint8Array(qPos.buffer));
          posQuant = {
            min: [minX, minY, minZ],
            scale: [sx, sy, sz],
            ...(quantBits !== 16 ? { bits: quantBits } : {}),
          };
          if (encoded) posEnc = 'delta16-soa';
          quantizedGeometries += 1;
        } else {
          guardrails.positionsToFloat32 += 1;
          recordFallbackReason(mismatch ? 'delta16_roundtrip_mismatch_float32_fallback' : 'pos_error_exceeded_float32_fallback');
        }
      }
    }

    if (!posQuant) {
      const fPos = new Float32Array(vertCount * 3);
      for (let i = 0; i < vertCount * 3; i++) {
        const v = geo.positions[i];
        fPos[i] = Number.isFinite(v) ? v : 0;
      }
      posOffset = pushToLane('pos', new Uint8Array(fPos.buffer));
    }

    let normOffset = -1;
    let normEnc: 'f32' | undefined;
    if (!dropNormals && geo.normals && geo.normals.length === vertCount * 3) {
      if (level === 'lossless') {
        const fNorm = new Float32Array(vertCount * 3);
        for (let i = 0; i < vertCount * 3; i++) {
          const v = geo.normals[i];
          fNorm[i] = Number.isFinite(v) ? v : 0;
        }
        normOffset = pushToLane('norm', new Uint8Array(fNorm.buffer));
        normEnc = 'f32';
      } else {
        const iNorm = new Int8Array(vertCount * 3);
        for (let i = 0; i < vertCount * 3; i++) {
          const v = geo.normals[i];
          iNorm[i] = Math.max(-127, Math.min(127, Math.round((Number.isFinite(v) ? v : 0) * 127)));
        }
        // Guardrail: verify Int8 normal angle error stays within 2.5 degrees
        const maxAngleDeg = verifyNormalQuantMaxAngleDeg(geo.normals, iNorm);
        if (maxAngleDeg <= 2.5) {
          normOffset = pushToLane('norm', new Uint8Array(iNorm.buffer));
        } else {
          const fNorm = new Float32Array(vertCount * 3);
          for (let i = 0; i < vertCount * 3; i++) {
            const v = geo.normals[i];
            fNorm[i] = Number.isFinite(v) ? v : 0;
          }
          normOffset = pushToLane('norm', new Uint8Array(fNorm.buffer));
          normEnc = 'f32';
          guardrails.normalsToFloat32 += 1;
          recordFallbackReason('normal_angle_exceeded_float32_fallback');
        }
      }
    }

    let uvOffset = -1;
    if (geo.uvs && geo.uvs.length === vertCount * 2 && (level === 'lossless' || !isAllZeroUvs(geo.uvs))) {
      const fUv = new Float32Array(vertCount * 2);
      for (let i = 0; i < vertCount * 2; i++) {
        const v = geo.uvs[i];
        fUv[i] = Number.isFinite(v) ? v : 0;
      }
      uvOffset = pushToLane('uv', new Uint8Array(fUv.buffer));
    }

    let colOffset = -1;
    let colEnc: 'palette' | undefined;
    let colPaletteCount: number | undefined;
    if (geo.colors && geo.colors.length === vertCount * 3) {
      const uCol = new Uint8Array(vertCount * 3);
      for (let i = 0; i < vertCount * 3; i++) {
        const v = geo.colors[i];
        const c8 = Math.max(0, Math.min(255, Math.round((Number.isFinite(v) ? v : 1) * 255)));
        uCol[i] = ultraThin ? Math.round(c8 / 17) * 17 : c8;
      }
      if (level === 'super') {
        const pal = encodeColorPalette(uCol, vertCount);
        if (pal) {
          // Guardrail: verify exact palette round-trip matches every RGB byte
          const check = decodeColorPalette(pal.bytes, vertCount, pal.paletteCount);
          let ok = check.length === uCol.length;
          if (ok) {
            for (let i = 0; i < uCol.length; i++) {
              if (check[i] !== uCol[i]) {
                ok = false;
                break;
              }
            }
          }
          if (ok) {
            colOffset = pushToLane('col', pal.bytes);
            colEnc = 'palette';
            colPaletteCount = pal.paletteCount;
          } else {
            colOffset = pushToLane('col', uCol);
            guardrails.colorsToRawRgb += 1;
            recordFallbackReason('color_palette_roundtrip_raw_fallback');
          }
        } else {
          colOffset = pushToLane('col', uCol);
          guardrails.colorsToRawRgb += 1;
          recordFallbackReason('color_palette_gt256_or_larger_raw_fallback');
        }
      } else {
        colOffset = pushToLane('col', uCol);
      }
    }

    let idxOffset = -1;
    let idxType: 0 | 1 | 2 = 0;
    let idxCount = 0;
    let idxByteLength: number | undefined;
    let idxEnc: 'delta-varint' | undefined;
    if (geo.indices && geo.indices.length >= 3) {
      idxCount = geo.indices.length;
      if (level === 'super') {
        const varBytes = encodeIndexDeltaVarint(geo.indices);
        const decodedCheck = decodeIndexDeltaVarint(varBytes, idxCount);
        let ok = decodedCheck.length === idxCount;
        if (ok) {
          for (let i = 0; i < idxCount; i++) {
            if (decodedCheck[i] !== (geo.indices[i] >>> 0)) {
              ok = false;
              break;
            }
          }
        }
        if (ok) {
          idxType = vertCount > 65535 ? 2 : 1;
          idxOffset = pushToLane('idx', varBytes);
          idxByteLength = varBytes.byteLength;
          idxEnc = 'delta-varint';
        } else {
          guardrails.indicesToRaw += 1;
          recordFallbackReason('index_varint_mismatch_raw_fallback');
        }
      }
      if (idxOffset < 0) {
        if (vertCount > 65535) {
          idxType = 2;
          const arr = new Uint32Array(idxCount);
          for (let i = 0; i < idxCount; i++) arr[i] = geo.indices[i] >>> 0;
          idxOffset = pushToLane('idx', new Uint8Array(arr.buffer));
          idxByteLength = arr.byteLength;
        } else {
          idxType = 1;
          const arr = new Uint16Array(idxCount);
          for (let i = 0; i < idxCount; i++) arr[i] = geo.indices[i] & 0xffff;
          idxOffset = pushToLane('idx', new Uint8Array(arr.buffer));
          idxByteLength = arr.byteLength;
        }
      }
    }

    const idx = geometries.length;
    const desc: TlndrGeometryDesc = {
      vertCount,
      posOffset,
      ...(posQuant ? { posQuant } : {}),
      ...(posEnc ? { posEnc } : {}),
      normOffset,
      ...(normEnc ? { normEnc } : {}),
      ...(dropNormals ? { recomputeNormals: true } : {}),
      uvOffset,
      colOffset,
      ...(colEnc ? { colEnc, colPaletteCount } : {}),
      idxOffset,
      idxType,
      idxCount,
      ...(idxByteLength !== undefined ? { idxByteLength } : {}),
      ...(idxEnc ? { idxEnc } : {}),
    };
    const relPos = desc.posOffset;
    laneFixups.push({ lane: 'pos', apply: (base) => { desc.posOffset = base + relPos; } });
    if (desc.normOffset >= 0) {
      const rel = desc.normOffset;
      laneFixups.push({ lane: 'norm', apply: (base) => { desc.normOffset = base + rel; } });
    }
    if (desc.uvOffset >= 0) {
      const rel = desc.uvOffset;
      laneFixups.push({ lane: 'uv', apply: (base) => { desc.uvOffset = base + rel; } });
    }
    if (desc.colOffset >= 0) {
      const rel = desc.colOffset;
      laneFixups.push({ lane: 'col', apply: (base) => { desc.colOffset = base + rel; } });
    }
    if (desc.idxOffset >= 0) {
      const rel = desc.idxOffset;
      laneFixups.push({ lane: 'idx', apply: (base) => { desc.idxOffset = base + rel; } });
    }
    geometries.push(desc);
    if (bucket) bucket.push({ idx, geo });
    else geoHashBuckets.set(h, [{ idx, geo }]);
    return idx;
  };

  // World + Custom Skybox binary asset
  const { skyImageDataUrl, ...worldRest } = doc.world;
  const skyAssetIndex = registerAsset(skyImageDataUrl);
  const worldManifest: TlndrWorldManifest = {
    ...worldRest,
    ...(skyAssetIndex !== undefined ? { skyAssetIndex } : {}),
  };

  // Objects
  let parametricRestored = 0;
  let staticTracksPruned = 0;
  let redundantKeyframesPruned = 0;
  const matKeyToIdx = new Map<string, number>();
  const materialsTable: TlndrMaterialEntry[] = [];
  const registerMaterial = (mat: TlndrMaterialEntry): number => {
    const key = canonicalStableJson(mat);
    const existing = matKeyToIdx.get(key);
    if (existing !== undefined) return existing;
    const idx = materialsTable.length;
    materialsTable.push(mat);
    matKeyToIdx.set(key, idx);
    return idx;
  };

  const objectManifests: TlndrObjectManifest[] = doc.objects.map((rawObj) => {
    let obj = rawObj;
    if (level !== 'lossless' && obj.customGeometry) {
      if (canDropRedundantPrimitiveGeometry(obj)) {
        obj = { ...obj, customGeometry: undefined };
        parametricRestored += 1;
      } else if (level === 'super') {
        const recognized = tryRecognizeAsBoxPrimitive(obj);
        if (recognized) {
          obj = recognized;
          parametricRestored += 1;
        }
      }
    }
    const { customGeometry, material, keyframes, ...objRest } = obj;
    const { mapDataUrl, normalMapDataUrl, ...matRest } = material;
    let effectiveGeo = customGeometry;
    let boxParts: [number, number, number, number, number, number][] | undefined;
    const hasTexture = Boolean(mapDataUrl || normalMapDataUrl);
    if (level === 'super' && effectiveGeo && !hasTexture && effectiveGeo.uvs) {
      // Logically lossless: untextured meshes never sample UV coordinates
      effectiveGeo = {
        positions: effectiveGeo.positions,
        ...(effectiveGeo.normals ? { normals: effectiveGeo.normals } : {}),
        ...(effectiveGeo.colors ? { colors: effectiveGeo.colors } : {}),
        ...(effectiveGeo.indices ? { indices: effectiveGeo.indices } : {}),
      };
    }
    if (level === 'super' && obj.kind === 'imported' && effectiveGeo && !hasTexture) {
      const decomp = extractAxisAlignedBoxesFromGeo(effectiveGeo);
      if (decomp && decomp.boxes.length > 0) {
        boxParts = decomp.boxes;
        effectiveGeo = decomp.remaining ?? undefined;
        parametricRestored += decomp.boxes.length;
      }
    }
    const geoIndex = registerGeometry(effectiveGeo);
    const mapAssetIndex = registerAsset(mapDataUrl);
    const normalMapAssetIndex = registerAsset(normalMapDataUrl);
    const matEntry: TlndrMaterialEntry = {
      ...matRest,
      ...(mapAssetIndex !== undefined ? { mapAssetIndex } : {}),
      ...(normalMapAssetIndex !== undefined ? { normalMapAssetIndex } : {}),
    };

    if (level === 'super') {
      const matIndex = registerMaterial(matEntry);
      const origKfs = keyframes ?? [];
      let baseKfs = pruneRedundantKeyframes(origKfs);
      redundantKeyframesPruned += Math.max(0, origKfs.length - baseKfs.length);
      if (isTrackStaticAtBase(baseKfs, obj)) {
        staticTracksPruned += 1;
        baseKfs = [];
      }
      const prunedKfs = ultraThin
        ? thinKeyframesForBlackHole(baseKfs, 4)
        : blackHole
        ? thinKeyframesForBlackHole(baseKfs, 2)
        : baseKfs;

      const wantsF16 = useHalfFloatKf && !hasHalfFloatOverflow(prunedKfs);
      if (useHalfFloatKf && !wantsF16 && prunedKfs.length > 0) {
        guardrails.keyframesToFloat32 += 1;
        recordFallbackReason('kf_f16_overflow_float32_fallback');
      }

      const kfBin = encodeKeyframesBinary(prunedKfs, wantsF16);
      if (kfBin) {
        const relKfOffset = pushToLane('kf', kfBin);
        const manifestObj: TlndrObjectManifest = {
          ...objRest,
          keyframes: [],
          kfOffset: relKfOffset,
          kfCount: prunedKfs.length,
          kfByteLength: kfBin.byteLength,
          ...(wantsF16 ? { kfEnc: 'f16' as const } : {}),
          ...(geoIndex !== undefined ? { geoIndex } : {}),
          ...(boxParts && boxParts.length > 0 ? { boxParts } : {}),
          matIndex,
        };
        laneFixups.push({ lane: 'kf', apply: (base) => { manifestObj.kfOffset = base + relKfOffset; } });
        return manifestObj;
      }
      if (prunedKfs.length > 0) {
        guardrails.keyframesToJson += 1;
        recordFallbackReason('kf_custom_bezier_json_fallback');
      }
      return {
        ...objRest,
        keyframes: prunedKfs,
        ...(geoIndex !== undefined ? { geoIndex } : {}),
        ...(boxParts && boxParts.length > 0 ? { boxParts } : {}),
        matIndex,
      };
    }

    if (level !== 'lossless' && (useHalfFloatKf || blackHole || ultraThin)) {
      const origKfs = keyframes ?? [];
      const prunedKfs = ultraThin
        ? thinKeyframesForBlackHole(origKfs, 4)
        : blackHole
        ? thinKeyframesForBlackHole(origKfs, 2)
        : origKfs;
      const wantsF16 = useHalfFloatKf && !hasHalfFloatOverflow(prunedKfs);
      if (useHalfFloatKf && !wantsF16 && prunedKfs.length > 0) {
        guardrails.keyframesToFloat32 += 1;
        recordFallbackReason('kf_f16_overflow_float32_fallback');
      }
      const kfBin = encodeKeyframesBinary(prunedKfs, wantsF16);
      if (kfBin) {
        const relKfOffset = pushToLane('kf', kfBin);
        const manifestObj: TlndrObjectManifest = {
          ...objRest,
          keyframes: [],
          kfOffset: relKfOffset,
          kfCount: prunedKfs.length,
          kfByteLength: kfBin.byteLength,
          ...(wantsF16 ? { kfEnc: 'f16' as const } : {}),
          ...(geoIndex !== undefined ? { geoIndex } : {}),
          material: matEntry,
        };
        laneFixups.push({ lane: 'kf', apply: (base) => { manifestObj.kfOffset = base + relKfOffset; } });
        return manifestObj;
      }
      return {
        ...objRest,
        keyframes: prunedKfs,
        ...(geoIndex !== undefined ? { geoIndex } : {}),
        material: matEntry,
      };
    }

    return {
      ...objRest,
      keyframes,
      ...(geoIndex !== undefined ? { geoIndex } : {}),
      material: matEntry,
    };
  });

  // Audio tracks stored in the deduplicated raw binary asset pool (zero Base64 overhead)
  const audioTrackManifests: TlndrAudioTrackManifest[] = [];
  if (Array.isArray(doc.audioTracks) && doc.audioTracks.length > 0) {
    for (const tr of doc.audioTracks) {
      const assetIndex = registerAsset(tr.dataUrl);
      if (assetIndex !== undefined) {
        const { dataUrl: _dataUrl, ...rest } = tr;
        audioTrackManifests.push({ ...rest, assetIndex });
      }
    }
  }

  // Optional procedural source script stored raw in binary asset pool (super mode)
  let sourceScriptAssetIndex: number | undefined;
  if (level === 'super' && typeof doc.sourceScript === 'string' && doc.sourceScript.length > 0) {
    const scriptBytes = new TextEncoder().encode(doc.sourceScript);
    const relOffset = pushToLane('assets', scriptBytes);
    sourceScriptAssetIndex = assets.length;
    const desc: TlndrAssetDesc = {
      mime: 'text/javascript;charset=utf-8',
      byteOffset: relOffset,
      byteLength: scriptBytes.byteLength,
    };
    assets.push(desc);
    laneFixups.push({ lane: 'assets', apply: (base) => { desc.byteOffset = base + relOffset; } });
  }

  // Assemble contiguous binary pool grouped by stream lane & patch descriptors
  const laneBases: Record<LaneId, number> = {
    pos: 0,
    norm: 0,
    uv: 0,
    col: 0,
    idx: 0,
    kf: 0,
    assets: 0,
  };
  let binUncompressedBytes = 0;
  for (const laneId of LANE_ORDER) {
    const alignedBase = align4(binUncompressedBytes);
    laneBases[laneId] = alignedBase;
    binUncompressedBytes = alignedBase + lanes[laneId].cursor;
  }
  for (const fix of laneFixups) {
    fix.apply(laneBases[fix.lane]);
  }
  const binaryPool = new Uint8Array(binUncompressedBytes);
  for (const laneId of LANE_ORDER) {
    let writePos = laneBases[laneId];
    for (const chunk of lanes[laneId].chunks) {
      binaryPool.set(chunk, writePos);
      writePos += chunk.byteLength;
    }
  }

  const manifest: TlndrManifest = {
    format: 'threelender-tlndr',
    version: doc.version || SCENE_SCHEMA_VERSION,
    optLevel: level,
    name: doc.name,
    startFrame: doc.startFrame,
    endFrame: doc.endFrame,
    fps: doc.fps,
    world: worldManifest,
    lights: doc.lights,
    ...(doc.groups && doc.groups.length > 0 ? { groups: doc.groups } : {}),
    ...(doc.cameraKeyframes && doc.cameraKeyframes.length > 0
      ? { cameraKeyframes: doc.cameraKeyframes }
      : {}),
    ...(audioTrackManifests.length > 0 ? { audioTracks: audioTrackManifests } : {}),
    ...(sourceScriptAssetIndex !== undefined
      ? { sourceScriptAssetIndex, sourceScriptName: doc.sourceScriptName || 'scene.ts' }
      : {}),
    ...(camera ? { camera } : {}),
    ...(level === 'super' && materialsTable.length > 0 ? { materials: materialsTable } : {}),
    objects: objectManifests,
    geometries,
    assets,
  };

  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest));
  const isSuper = level === 'super';
  // Compress Manifest JSON and Binary Pool SEPARATELY so their dictionaries never pollute each other
  const manifestComp = await compressBlock(manifestBytes, entropyCodec, isSuper);
  const binComp = await compressBlock(binaryPool, entropyCodec, isSuper);

  const out = new Uint8Array(
    TLNDR_V2_HEADER_BYTES + manifestComp.bytes.byteLength + binComp.bytes.byteLength
  );
  const headerView = new DataView(out.buffer);
  headerView.setUint32(0, TLNDR_MAGIC, true);
  headerView.setUint16(4, TLNDR_VERSION, true);
  headerView.setUint8(6, manifestComp.flag);
  headerView.setUint8(7, binComp.flag);
  headerView.setUint32(8, manifestBytes.byteLength, true);
  headerView.setUint32(12, manifestComp.bytes.byteLength, true);
  headerView.setUint32(16, binaryPool.byteLength, true);
  headerView.setUint32(20, binComp.bytes.byteLength, true);
  out.set(manifestComp.bytes, TLNDR_V2_HEADER_BYTES);
  out.set(binComp.bytes, TLNDR_V2_HEADER_BYTES + manifestComp.bytes.byteLength);

  return {
    buffer: out.buffer,
    stats: {
      compressedBytes: out.byteLength,
      uncompressedBytes: manifestBytes.byteLength + binaryPool.byteLength,
      uniqueGeometries: geometries.length,
      dedupedGeometries: Math.max(0, totalCustomGeos - geometries.length),
      uniqueAssets: assets.length,
      optimizationLevel: level,
      formatVersion: TLNDR_VERSION,
      manifestCompFlag: manifestComp.flag,
      binCompFlag: binComp.flag,
      manifestUncompressedBytes: manifestBytes.byteLength,
      manifestCompressedBytes: manifestComp.bytes.byteLength,
      binUncompressedBytes: binaryPool.byteLength,
      binCompressedBytes: binComp.bytes.byteLength,
      parametricRestored,
      weldedMeshes,
      quantizedGeometries,
      staticTracksPruned,
      redundantKeyframesPruned,
      lossyOptionsActive,
      guardrailFallbacks: guardrails,
    },
  };
}

/**
 * Decodes a `.tlndr` binary ArrayBuffer (v1 combined or v2 separate-block container)
 * back into a complete, editable SceneDocument with full backward compatibility.
 */
export async function decodeTlndr(buffer: ArrayBuffer): Promise<TlndrDecodeResult> {
  if (buffer.byteLength < 12) {
    throw new Error('TLNDR_INVALID_HEADER');
  }
  const headerView = new DataView(buffer);
  const magic = headerView.getUint32(0, true);
  if (magic !== TLNDR_MAGIC) {
    throw new Error('TLNDR_INVALID_MAGIC');
  }
  const version = headerView.getUint16(4, true);
  if (version !== TLNDR_VERSION_V1 && version !== TLNDR_VERSION) {
    throw new Error(`TLNDR_UNSUPPORTED_VERSION:${version}`);
  }

  let manifestJson: string;
  let binaryPool: Uint8Array;
  let totalUncompressedBytes: number;
  let manifestCompFlag: TlndrCompFlag;
  let binCompFlag: TlndrCompFlag;

  if (version === TLNDR_VERSION) {
    if (buffer.byteLength < TLNDR_V2_HEADER_BYTES) {
      throw new Error('TLNDR_INVALID_HEADER');
    }
    manifestCompFlag = headerView.getUint8(6) as TlndrCompFlag;
    binCompFlag = headerView.getUint8(7) as TlndrCompFlag;
    const manifestUncompLen = headerView.getUint32(8, true);
    const manifestCompLen = headerView.getUint32(12, true);
    const binUncompLen = headerView.getUint32(16, true);
    const binCompLen = headerView.getUint32(20, true);

    if (
      manifestUncompLen < 2 ||
      manifestUncompLen + binUncompLen > MAX_TLNDR_UNCOMPRESSED_BYTES ||
      TLNDR_V2_HEADER_BYTES + manifestCompLen + binCompLen > buffer.byteLength
    ) {
      throw new Error('TLNDR_PAYLOAD_SIZE_INVALID');
    }

    const mRaw = new Uint8Array(buffer, TLNDR_V2_HEADER_BYTES, manifestCompLen);
    const bRaw = new Uint8Array(buffer, TLNDR_V2_HEADER_BYTES + manifestCompLen, binCompLen);
    const mBytes = await decompressBlock(mRaw, manifestCompFlag, manifestUncompLen);
    const bBytes = binUncompLen > 0 ? await decompressBlock(bRaw, binCompFlag, binUncompLen) : new Uint8Array(0);
    if (mBytes.byteLength !== manifestUncompLen || bBytes.byteLength !== binUncompLen) {
      throw new Error('TLNDR_CORRUPT_PAYLOAD');
    }
    manifestJson = new TextDecoder().decode(mBytes);
    binaryPool = bBytes;
    totalUncompressedBytes = mBytes.byteLength + bBytes.byteLength;
  } else {
    // 100% backward compatible v1 single-stream container
    const compFlag = headerView.getUint16(6, true) as TlndrCompFlag;
    manifestCompFlag = compFlag;
    binCompFlag = compFlag;
    const expectedUncompressed = headerView.getUint32(8, true);
    if (expectedUncompressed < 8 || expectedUncompressed > MAX_TLNDR_UNCOMPRESSED_BYTES) {
      throw new Error('TLNDR_PAYLOAD_SIZE_INVALID');
    }
    const rawBody = new Uint8Array(buffer, 12);
    const payload = await decompressBlock(rawBody, compFlag, expectedUncompressed);
    if (payload.byteLength < 8 || payload.byteLength > MAX_TLNDR_UNCOMPRESSED_BYTES) {
      throw new Error('TLNDR_CORRUPT_PAYLOAD');
    }
    const pView = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
    const manifestLen = pView.getUint32(0, true);
    const binStart = align4(4 + manifestLen);
    if (manifestLen < 2 || binStart > payload.byteLength) {
      throw new Error('TLNDR_CORRUPT_MANIFEST');
    }
    manifestJson = new TextDecoder().decode(payload.subarray(4, 4 + manifestLen));
    binaryPool = payload.subarray(binStart);
    totalUncompressedBytes = payload.byteLength;
  }

  const manifest = JSON.parse(manifestJson) as TlndrManifest;
  if (!manifest || manifest.format !== 'threelender-tlndr' || !Array.isArray(manifest.objects)) {
    throw new Error('TLNDR_INVALID_MANIFEST');
  }

  const binLen = binaryPool.byteLength;
  const readSlice = (offset: number, byteLength: number): Uint8Array => {
    if (offset < 0 || byteLength < 0 || offset + byteLength > binLen) {
      throw new Error('TLNDR_BUFFER_OUT_OF_BOUNDS');
    }
    return binaryPool.subarray(offset, offset + byteLength);
  };

  // Reconstruct media assets lazily (cached by index)
  const assetCache = new Map<number, string>();
  const getAssetDataUrl = (idx: number | undefined): string | undefined => {
    if (typeof idx !== 'number' || idx < 0 || idx >= manifest.assets.length) return undefined;
    const cached = assetCache.get(idx);
    if (cached !== undefined) return cached;
    const desc = manifest.assets[idx];
    const slice = readSlice(desc.byteOffset, desc.byteLength);
    const dataUrl = binaryToDataUrl(slice, desc.mime);
    assetCache.set(idx, dataUrl);
    return dataUrl;
  };

  // Reconstruct geometry pool once per unique geometry
  const geoPool: CustomGeometryData[] = manifest.geometries.map((gd) => {
    let positions: number[];
    if (gd.posQuant) {
      const { min, scale, bits } = gd.posQuant;
      if (bits === 8) {
        const posSlice = readSlice(gd.posOffset, gd.vertCount * 3);
        positions = new Array<number>(gd.vertCount * 3);
        for (let axis = 0; axis < 3; axis++) {
          let prev = 0;
          for (let i = 0; i < gd.vertCount; i++) {
            const q = (prev + posSlice[axis * gd.vertCount + i]) & 0xff;
            prev = q;
            positions[i * 3 + axis] = min[axis] + (q / 255) * scale[axis];
          }
        }
      } else {
        const posSlice = readSlice(gd.posOffset, gd.vertCount * 3 * 2);
        const qPos =
          gd.posEnc === 'delta16-soa'
            ? decodeDelta16SoA(posSlice, gd.vertCount)
            : new Uint16Array(
                posSlice.buffer.slice(posSlice.byteOffset, posSlice.byteOffset + posSlice.byteLength)
              );
        const denom = bits === 10 ? 1023 : bits === 12 ? 4095 : 65535;
        positions = new Array<number>(gd.vertCount * 3);
        for (let i = 0; i < gd.vertCount; i++) {
          positions[i * 3] = min[0] + (qPos[i * 3] / denom) * scale[0];
          positions[i * 3 + 1] = min[1] + (qPos[i * 3 + 1] / denom) * scale[1];
          positions[i * 3 + 2] = min[2] + (qPos[i * 3 + 2] / denom) * scale[2];
        }
      }
    } else {
      const posSlice = readSlice(gd.posOffset, gd.vertCount * 3 * 4);
      const fPos = new Float32Array(
        posSlice.buffer.slice(posSlice.byteOffset, posSlice.byteOffset + posSlice.byteLength)
      );
      positions = Array.from(fPos);
    }

    let normals: number[] | undefined;
    if (gd.normOffset >= 0) {
      if (gd.normEnc === 'f32') {
        const nSlice = readSlice(gd.normOffset, gd.vertCount * 3 * 4);
        const fNorm = new Float32Array(
          nSlice.buffer.slice(nSlice.byteOffset, nSlice.byteOffset + nSlice.byteLength)
        );
        normals = Array.from(fNorm);
      } else {
        const nSlice = readSlice(gd.normOffset, gd.vertCount * 3);
        const iNorm = new Int8Array(nSlice.buffer, nSlice.byteOffset, nSlice.byteLength);
        normals = new Array<number>(iNorm.length);
        for (let i = 0; i < iNorm.length; i++) normals[i] = iNorm[i] / 127;
      }
    }

    let uvs: number[] | undefined;
    if (gd.uvOffset >= 0) {
      const uSlice = readSlice(gd.uvOffset, gd.vertCount * 2 * 4);
      const fUv = new Float32Array(
        uSlice.buffer.slice(uSlice.byteOffset, uSlice.byteOffset + uSlice.byteLength)
      );
      uvs = Array.from(fUv);
    }

    let colors: number[] | undefined;
    if (gd.colOffset >= 0) {
      if (gd.colEnc === 'palette' && typeof gd.colPaletteCount === 'number') {
        const palByteLen = gd.colPaletteCount * 3 + gd.vertCount;
        const cSlice = readSlice(gd.colOffset, palByteLen);
        const expanded = decodeColorPalette(cSlice, gd.vertCount, gd.colPaletteCount);
        colors = new Array<number>(expanded.length);
        for (let i = 0; i < expanded.length; i++) colors[i] = expanded[i] / 255;
      } else {
        const cSlice = readSlice(gd.colOffset, gd.vertCount * 3);
        colors = new Array<number>(cSlice.length);
        for (let i = 0; i < cSlice.length; i++) colors[i] = cSlice[i] / 255;
      }
    }

    let indices: number[] | undefined;
    if (gd.idxOffset >= 0 && gd.idxCount > 0) {
      if (gd.idxEnc === 'delta-varint') {
        const iSlice =
          typeof gd.idxByteLength === 'number'
            ? readSlice(gd.idxOffset, gd.idxByteLength)
            : binaryPool.subarray(gd.idxOffset);
        indices = decodeIndexDeltaVarint(iSlice, gd.idxCount);
      } else if (gd.idxType === 2) {
        const iSlice = readSlice(gd.idxOffset, gd.idxCount * 4);
        const u32 = new Uint32Array(
          iSlice.buffer.slice(iSlice.byteOffset, iSlice.byteOffset + iSlice.byteLength)
        );
        indices = Array.from(u32);
      } else if (gd.idxType === 1) {
        const iSlice = readSlice(gd.idxOffset, gd.idxCount * 2);
        const u16 = new Uint16Array(
          iSlice.buffer.slice(iSlice.byteOffset, iSlice.byteOffset + iSlice.byteLength)
        );
        indices = Array.from(u16);
      }
    }

    if (!normals && gd.recomputeNormals) {
      const tmp = deserializeGeometryData({ positions, indices });
      tmp.computeVertexNormals();
      const nAttr = tmp.getAttribute('normal');
      if (nAttr) {
        normals = Array.from(nAttr.array as Float32Array);
      }
      tmp.dispose();
    }

    return {
      positions,
      ...(normals ? { normals } : {}),
      ...(uvs ? { uvs } : {}),
      ...(colors ? { colors } : {}),
      ...(indices ? { indices } : {}),
    };
  });

  const { skyAssetIndex, ...worldRest } = manifest.world;
  const restoredSkyUrl = getAssetDataUrl(skyAssetIndex);
  const world: WorldSettings = {
    ...createDefaultWorld(),
    ...worldRest,
    ...(restoredSkyUrl ? { skyImageDataUrl: restoredSkyUrl } : {}),
  };

  const objects: SceneObjectData[] = manifest.objects.map((mo) => {
    const { geoIndex, matIndex, material, kfOffset, kfCount, kfByteLength, kfEnc, boxParts, ...objRest } = mo;
    const matEntry: TlndrMaterialEntry | undefined =
      typeof matIndex === 'number' &&
      Array.isArray(manifest.materials) &&
      matIndex >= 0 &&
      matIndex < manifest.materials.length
        ? manifest.materials[matIndex]
        : material;
    const { mapAssetIndex, normalMapAssetIndex, ...matRest } = matEntry ?? {};
    const geoRef =
      typeof geoIndex === 'number' && geoIndex >= 0 && geoIndex < geoPool.length
        ? geoPool[geoIndex]
        : undefined;
    const mapUrl = getAssetDataUrl(mapAssetIndex);
    const normUrl = getAssetDataUrl(normalMapAssetIndex);
    const restoredKeyframes =
      typeof kfOffset === 'number' &&
      typeof kfCount === 'number' &&
      typeof kfByteLength === 'number' &&
      kfCount > 0
        ? decodeKeyframesBinary(readSlice(kfOffset, kfByteLength), kfCount, kfEnc === 'f16')
        : (objRest.keyframes ?? []);
    const restoredGeo =
      Array.isArray(boxParts) && boxParts.length > 0
        ? reconstructWithBoxParts(boxParts, geoRef)
        : geoRef
        ? {
            positions: [...geoRef.positions],
            ...(geoRef.normals ? { normals: [...geoRef.normals] } : {}),
            ...(geoRef.uvs ? { uvs: [...geoRef.uvs] } : {}),
            ...(geoRef.colors ? { colors: [...geoRef.colors] } : {}),
            ...(geoRef.indices ? { indices: [...geoRef.indices] } : {}),
          }
        : undefined;
    return {
      ...objRest,
      rotation: objRest.rotation ?? [0, 0, 0],
      scale: objRest.scale ?? [1, 1, 1],
      visible: objRest.visible ?? true,
      locked: objRest.locked ?? false,
      modifiers: objRest.modifiers ?? [],
      keyframes: restoredKeyframes,
      material: {
        ...(matRest as MaterialConfig),
        ...(mapUrl ? { mapDataUrl: mapUrl } : {}),
        ...(normUrl ? { normalMapDataUrl: normUrl } : {}),
      },
      ...(restoredGeo ? { customGeometry: restoredGeo } : {}),
    };
  });

  const restoredAudioTracks: SceneAudioTrack[] = [];
  if (Array.isArray(manifest.audioTracks)) {
    for (const tr of manifest.audioTracks) {
      const dataUrl = getAssetDataUrl(tr.assetIndex);
      if (dataUrl) {
        const { assetIndex: _idx, ...rest } = tr;
        restoredAudioTracks.push({ ...rest, dataUrl });
      }
    }
  }

  let restoredSourceScript: string | undefined;
  if (
    typeof manifest.sourceScriptAssetIndex === 'number' &&
    manifest.sourceScriptAssetIndex >= 0 &&
    manifest.sourceScriptAssetIndex < manifest.assets.length
  ) {
    const sDesc = manifest.assets[manifest.sourceScriptAssetIndex];
    const sSlice = readSlice(sDesc.byteOffset, sDesc.byteLength);
    restoredSourceScript = new TextDecoder().decode(sSlice);
  }

  const doc: SceneDocument = {
    version: manifest.version || SCENE_SCHEMA_VERSION,
    name: manifest.name || 'Threelender Scene',
    objects,
    ...(manifest.groups && manifest.groups.length > 0 ? { groups: manifest.groups } : {}),
    lights: Array.isArray(manifest.lights) && manifest.lights.length > 0
      ? manifest.lights
      : createDefaultLights(),
    world,
    startFrame: typeof manifest.startFrame === 'number' ? manifest.startFrame : 1,
    endFrame: typeof manifest.endFrame === 'number' ? manifest.endFrame : 120,
    fps: typeof manifest.fps === 'number' ? manifest.fps : 24,
    ...(manifest.cameraKeyframes && manifest.cameraKeyframes.length > 0
      ? { cameraKeyframes: manifest.cameraKeyframes }
      : {}),
    ...(restoredAudioTracks.length > 0 ? { audioTracks: restoredAudioTracks } : {}),
    ...(restoredSourceScript
      ? { sourceScript: restoredSourceScript, sourceScriptName: manifest.sourceScriptName || 'scene.ts' }
      : {}),
  };

  return {
    doc,
    camera: manifest.camera,
    stats: {
      compressedBytes: buffer.byteLength,
      uncompressedBytes: totalUncompressedBytes,
      uniqueGeometries: manifest.geometries.length,
      uniqueAssets: manifest.assets.length,
      optimizationLevel: manifest.optLevel,
      formatVersion: version,
      manifestCompFlag,
      binCompFlag,
    },
  };
}
