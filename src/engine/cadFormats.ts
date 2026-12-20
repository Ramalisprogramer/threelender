import * as THREE from 'three';
import { TDSLoader } from 'three/examples/jsm/loaders/TDSLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { convertObject3DToSceneObjects, roundNum, sanitizeIdentifier } from './threejsConverter';
import { sanitizeFileStem } from '../i18n/outputFileName';
import type { MaterialConfig, SceneObjectData } from '../types/studio';

export type FormatCategory =
  | 'model'
  | 'cad'
  | 'material'
  | 'texture'
  | 'hdr'
  | 'proprietary'
  | 'archive'
  | 'project'
  | 'unknown';

export interface FormatCapability {
  ext: string;
  label: string;
  category: FormatCategory;
  importSupported: boolean;
  exportSupported: boolean;
  note?: string;
}

export const FORMAT_CAPABILITIES: FormatCapability[] = [
  { ext: '.glb', label: 'glTF Binary (GLB)', category: 'model', importSupported: true, exportSupported: true },
  { ext: '.gltf', label: 'glTF JSON', category: 'model', importSupported: true, exportSupported: false },
  { ext: '.obj', label: 'Wavefront OBJ', category: 'model', importSupported: true, exportSupported: true, note: '.mtl material faylı ilə birlikdə oxunur/yazılır' },
  { ext: '.mtl', label: 'Wavefront Material (MTL)', category: 'material', importSupported: true, exportSupported: true, note: 'OBJ materialları, Kd/Ks/Ke/Ns/d və map_Kd bağlantıları' },
  { ext: '.stl', label: 'STL (3D Çap)', category: 'model', importSupported: true, exportSupported: true },
  { ext: '.ply', label: 'PLY', category: 'model', importSupported: true, exportSupported: false },
  { ext: '.fbx', label: 'Autodesk FBX', category: 'model', importSupported: true, exportSupported: false },
  { ext: '.dae', label: 'COLLADA (DAE)', category: 'model', importSupported: true, exportSupported: false },
  { ext: '.3ds', label: 'Autodesk 3DS', category: 'model', importSupported: true, exportSupported: true, note: 'Mesh başına maks. 65,535 vertex/üçbucaq və 8.3 tekstura adı limiti' },
  { ext: '.dxf', label: 'AutoCAD DXF', category: 'cad', importSupported: true, exportSupported: true, note: 'LINE, LWPOLYLINE, POLYLINE, CIRCLE, ARC, ELLIPSE, SPLINE, 3DFACE, SOLID, POINT' },
  { ext: '.c4d', label: 'Cinema 4D (C4D)', category: 'proprietary', importSupported: false, exportSupported: false, note: 'Qapalı Maxon binar formatıdır — brauzerdə birbaşa oxuna/yazıla bilmir. GLB/FBX kimi çevirin.' },
  { ext: '.blend', label: 'Blender Layihəsi (.blend)', category: 'proprietary', importSupported: false, exportSupported: false, note: 'Blender-in binar layihə formatıdır — brauzerdə birbaşa oxuna bilmir. Blender-də GLB/GLTF formatına ixrac edin.' },
  { ext: '.psd', label: 'Photoshop PSD', category: 'texture', importSupported: true, exportSupported: false, note: 'Layer ağacı və görünən kompozisiya oxunub PNG teksturaya çevrilir' },
  { ext: '.png', label: 'PNG Tekstura', category: 'texture', importSupported: true, exportSupported: true },
  { ext: '.jpg', label: 'JPEG Tekstura', category: 'texture', importSupported: true, exportSupported: true },
  { ext: '.jpeg', label: 'JPEG Tekstura', category: 'texture', importSupported: true, exportSupported: true },
  { ext: '.webp', label: 'WebP Tekstura', category: 'texture', importSupported: true, exportSupported: false },
  { ext: '.tga', label: 'TGA Tekstura (Targa)', category: 'texture', importSupported: true, exportSupported: false, note: 'TGALoader vasitəsilə brauzerdə oxunur' },
  { ext: '.hdr', label: 'Radiance HDR (Environment)', category: 'hdr', importSupported: true, exportSupported: false, note: 'Equirectangular IBL mühit və işıqlandırma xəritəsi' },
  { ext: '.json', label: 'Threelender / Three.js JSON', category: 'project', importSupported: true, exportSupported: true },
  { ext: '.zip', label: 'ZIP Arxiv (3D Layihə)', category: 'archive', importSupported: true, exportSupported: true, note: 'Model, MTL materialları və teksturaları qovluq strukturu ilə birlikdə saxlayır' },
];

export function detectFormatCapability(filename: string): FormatCapability {
  const lower = filename.toLowerCase();
  const found = FORMAT_CAPABILITIES.find((c) => lower.endsWith(c.ext));
  if (found) return found;
  const dotIdx = lower.lastIndexOf('.');
  return {
    ext: dotIdx >= 0 ? lower.slice(dotIdx) : '',
    label: 'Naməlum format',
    category: 'unknown',
    importSupported: false,
    exportSupported: false,
    note: 'Bu format dəstəklənmir.',
  };
}

// ============================================================
// 1. AUTODESK 3DS (.3ds) — IMPORT (TDSLoader) & BINARY EXPORT
// ============================================================

export interface Import3DSResult {
  objects: SceneObjectData[];
  warnings: string[];
  materialCount: number;
}

export function parse3DSBuffer(
  buffer: ArrayBuffer,
  baseName: string,
  options: { textureUrlMap?: Map<string, string> } = {}
): Import3DSResult {
  const warnings: string[] = [];
  const manager = new THREE.LoadingManager();

  if (options.textureUrlMap && options.textureUrlMap.size > 0) {
    manager.setURLModifier((url) => {
      const fileOnly = url.split(/[\\/]/).pop()?.toLowerCase() ?? url.toLowerCase();
      return options.textureUrlMap!.get(fileOnly) ?? '';
    });
  } else {
    manager.setURLModifier((url) => {
      if (url && !url.startsWith('blob:') && !url.startsWith('data:')) {
        warnings.push(`3DS xarici tekstura faylı tapılmadı: ${url.split(/[\\/]/).pop()}`);
        return '';
      }
      return url;
    });
  }

  const loader = new TDSLoader(manager);
  const group = loader.parse(buffer, '');

  const matNames = new Set<string>();
  group.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = (child as THREE.Mesh).material;
      const list = Array.isArray(m) ? m : [m];
      for (const mat of list) {
        if (mat?.name) matNames.add(mat.name);
      }
    }
  });

  const objects = convertObject3DToSceneObjects(group, baseName);
  if (objects.length === 0) {
    warnings.push('3DS faylında heç bir etibarlı mesh tapılmadı.');
  } else {
    warnings.push('3DS formatı 65,535 vertex/üçbucaq limiti və sadə material modeli ilə məhduddur (PBR clearcoat/transmission saxlanılmır).');
  }

  return {
    objects,
    warnings: [...new Set(warnings)],
    materialCount: matNames.size,
  };
}

// Low-level binary writer for Autodesk 3DS chunk structure
function concatUint8(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.byteLength;
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
}

function makeChunk(id: number, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(6 + payload.byteLength);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, id, true);
  dv.setUint32(2, 6 + payload.byteLength, true);
  out.set(payload, 6);
  return out;
}

function encodeCString(str: string, maxLen = 64): Uint8Array {
  const clean = str.replace(/[^\x20-\x7E]/g, '_').slice(0, maxLen);
  const out = new Uint8Array(clean.length + 1);
  for (let i = 0; i < clean.length; i++) out[i] = clean.charCodeAt(i);
  out[clean.length] = 0;
  return out;
}

function encodeColor24(hex: number): Uint8Array {
  const c = new THREE.Color(hex);
  const payload = new Uint8Array([
    Math.round(c.r * 255),
    Math.round(c.g * 255),
    Math.round(c.b * 255),
  ]);
  return makeChunk(0x0011, payload);
}

function encodeIntPercent(val: number): Uint8Array {
  const p = new Uint8Array(2);
  new DataView(p.buffer).setInt16(0, Math.max(0, Math.min(100, Math.round(val))), true);
  return makeChunk(0x0030, p);
}

export interface Export3DSResult {
  buffer: ArrayBuffer;
  warnings: string[];
  meshCount: number;
  materialCount: number;
}

export function exportSceneTo3DSBuffer(root: THREE.Object3D): Export3DSResult {
  root.updateMatrixWorld(true);
  const warnings: string[] = [];
  const matChunks: Uint8Array[] = [];
  const objChunks: Uint8Array[] = [];
  const matMap = new Map<string, string>();
  let meshCount = 0;

  const ensureMaterial = (threeMat: THREE.Material | THREE.Material[] | undefined, idxHint: number): string => {
    const raw = Array.isArray(threeMat) ? threeMat[0] : threeMat;
    const m = raw as THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial | undefined;
    const colorHex = m?.color ? m.color.getHex() : 0xcbd2dc;
    const roughness = typeof m?.roughness === 'number' ? m.roughness : 0.45;
    const metalness = typeof m?.metalness === 'number' ? m.metalness : 0.1;
    const opacity = typeof m?.opacity === 'number' ? m.opacity : 1;
    const sig = `${colorHex}|${roughness.toFixed(2)}|${metalness.toFixed(2)}|${opacity.toFixed(2)}`;
    if (matMap.has(sig)) return matMap.get(sig)!;

    const name = sanitizeIdentifier(raw?.name || `mat_${idxHint}`, `mat_${idxHint}`).slice(0, 16);
    const uniqueName = [...matMap.values()].includes(name) ? `${name.slice(0, 12)}_${matMap.size}` : name;
    matMap.set(sig, uniqueName);

    const shininess = Math.round((1 - roughness) * 90);
    const transparency = Math.round((1 - opacity) * 100);
    const parts: Uint8Array[] = [
      makeChunk(0xa000, encodeCString(uniqueName, 16)),
      makeChunk(0xa010, encodeColor24(colorHex)),
      makeChunk(0xa020, encodeColor24(colorHex)),
      makeChunk(0xa030, encodeColor24(metalness > 0.4 ? colorHex : 0xffffff)),
      makeChunk(0xa040, encodeIntPercent(shininess)),
      makeChunk(0xa050, encodeIntPercent(transparency)),
    ];

    if (m?.map?.name) {
      const safeTex = m.map.name.split(/[\\/]/).pop()?.slice(0, 12) ?? 'tex.png';
      parts.push(makeChunk(0xa200, makeChunk(0xa300, encodeCString(safeTex, 12))));
    }

    matChunks.push(makeChunk(0xafff, concatUint8(parts)));
    return uniqueName;
  };

  root.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    const rawGeo = mesh.geometry;
    if (!rawGeo) return;
    const pos = rawGeo.getAttribute('position');
    if (!pos || pos.count < 3) return;

    const geo = rawGeo.index ? rawGeo.clone() : rawGeo.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    const nonIdx = geo.index ? geo.toNonIndexed() : geo;
    const pAttr = nonIdx.getAttribute('position');
    const uvAttr = nonIdx.getAttribute('uv');
    const totalTris = Math.floor(pAttr.count / 3);
    const maxTrisPerChunk = 21000; // <= 63,000 vertices (stays safely under uint16 65,535 limit)

    if (totalTris > maxTrisPerChunk) {
      warnings.push(
        `"${mesh.name || 'Mesh'}" 65,535 vertex limitini keçdi (${pAttr.count} nöqtə) — 3DS formatı üçün ilk ${maxTrisPerChunk} üçbucaq yazıldı.`
      );
    }

    const triCount = Math.min(totalTris, maxTrisPerChunk);
    const vertCount = triCount * 3;
    const matName = ensureMaterial(mesh.material, matMap.size + 1);
    const objName = sanitizeIdentifier(mesh.name || `obj_${meshCount + 1}`, `obj_${meshCount + 1}`).slice(0, 10);

    // Vertices chunk (0x4110)
    const vBuf = new Uint8Array(2 + vertCount * 12);
    const vDv = new DataView(vBuf.buffer);
    vDv.setUint16(0, vertCount, true);
    for (let i = 0; i < vertCount; i++) {
      vDv.setFloat32(2 + i * 12, pAttr.getX(i), true);
      vDv.setFloat32(6 + i * 12, pAttr.getY(i), true);
      vDv.setFloat32(10 + i * 12, pAttr.getZ(i), true);
    }

    // UVs chunk (0x4140)
    const uvBuf = new Uint8Array(2 + vertCount * 8);
    const uvDv = new DataView(uvBuf.buffer);
    uvDv.setUint16(0, vertCount, true);
    for (let i = 0; i < vertCount; i++) {
      uvDv.setFloat32(2 + i * 8, uvAttr ? uvAttr.getX(i) : 0, true);
      uvDv.setFloat32(6 + i * 8, uvAttr ? uvAttr.getY(i) : 0, true);
    }

    // Face Material Group (0x4130)
    const matNameBytes = encodeCString(matName, 16);
    const mGroupBuf = new Uint8Array(matNameBytes.byteLength + 2 + triCount * 2);
    mGroupBuf.set(matNameBytes, 0);
    const mgDv = new DataView(mGroupBuf.buffer);
    mgDv.setUint16(matNameBytes.byteLength, triCount, true);
    for (let t = 0; t < triCount; t++) {
      mgDv.setUint16(matNameBytes.byteLength + 2 + t * 2, t, true);
    }

    // Faces chunk (0x4120)
    const fBuf = new Uint8Array(2 + triCount * 8);
    const fDv = new DataView(fBuf.buffer);
    fDv.setUint16(0, triCount, true);
    for (let t = 0; t < triCount; t++) {
      fDv.setUint16(2 + t * 8, t * 3, true);
      fDv.setUint16(4 + t * 8, t * 3 + 1, true);
      fDv.setUint16(6 + t * 8, t * 3 + 2, true);
      fDv.setUint16(8 + t * 8, 0x0007, true);
    }

    const triMeshPayload = concatUint8([
      makeChunk(0x4110, vBuf),
      makeChunk(0x4140, uvBuf),
      makeChunk(0x4120, concatUint8([fBuf, makeChunk(0x4130, mGroupBuf)])),
    ]);

    const namedObjPayload = concatUint8([
      encodeCString(`${objName}_${meshCount}`.slice(0, 10), 10),
      makeChunk(0x4100, triMeshPayload),
    ]);
    objChunks.push(makeChunk(0x4000, namedObjPayload));
    meshCount += 1;

    if (nonIdx !== geo) nonIdx.dispose();
    geo.dispose();
  });

  const versionBytes = new Uint8Array(4);
  new DataView(versionBytes.buffer).setUint32(0, 3, true);
  const scaleBytes = new Uint8Array(4);
  new DataView(scaleBytes.buffer).setFloat32(0, 1.0, true);

  const editorChunk = makeChunk(
    0x3d3d,
    concatUint8([makeChunk(0x0100, scaleBytes), ...matChunks, ...objChunks])
  );
  const mainChunk = makeChunk(
    0x4d4d,
    concatUint8([makeChunk(0x0002, versionBytes), editorChunk])
  );

  return {
    buffer: mainChunk.buffer.slice(mainChunk.byteOffset, mainChunk.byteOffset + mainChunk.byteLength) as ArrayBuffer,
    warnings,
    meshCount,
    materialCount: matMap.size,
  };
}

// ============================================================
// 2. AUTOCAD DXF (.dxf) — ASCII PARSER & 3DFACE/LINE EXPORTER
// ============================================================

export interface DXFEntityStats {
  lines: number;
  lwPolylines: number;
  polylines: number;
  circles: number;
  arcs: number;
  ellipses: number;
  splines: number;
  faces3d: number;
  solids: number;
  points: number;
  unsupported: number;
}

export interface ImportDXFResult {
  objects: SceneObjectData[];
  entityStats: DXFEntityStats;
  warnings: string[];
}

interface DXFPair {
  code: number;
  value: string;
}

function readDXFPairs(text: string): DXFPair[] {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const pairs: DXFPair[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = parseInt(lines[i].trim(), 10);
    if (!Number.isFinite(code)) continue;
    pairs.push({ code, value: lines[i + 1].trim() });
  }
  return pairs;
}

function addRibbonSegment(
  target: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  halfWidth: number
): void {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 1e-6) return;
  dir.normalize();
  const up = Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const side = new THREE.Vector3().crossVectors(dir, up).normalize().multiplyScalar(halfWidth);
  const p0 = a.clone().add(side);
  const p1 = a.clone().sub(side);
  const p2 = b.clone().sub(side);
  const p3 = b.clone().add(side);
  target.push(
    p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z,
    p0.x, p0.y, p0.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z
  );
  // Add perpendicular cross-ribbon so 2D lines are visible from top AND side views
  const side2 = new THREE.Vector3().crossVectors(dir, side).normalize().multiplyScalar(halfWidth);
  const q0 = a.clone().add(side2);
  const q1 = a.clone().sub(side2);
  const q2 = b.clone().sub(side2);
  const q3 = b.clone().add(side2);
  target.push(
    q0.x, q0.y, q0.z, q1.x, q1.y, q1.z, q2.x, q2.y, q2.z,
    q0.x, q0.y, q0.z, q2.x, q2.y, q2.z, q3.x, q3.y, q3.z
  );
}

function addTri(target: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): void {
  target.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
}

function addFilledPolygonXY(target: number[], pts: THREE.Vector2[], z = 0): void {
  if (pts.length < 3) return;
  const tris = THREE.ShapeUtils.triangulateShape(pts, []);
  for (const [i0, i1, i2] of tris) {
    target.push(
      pts[i0].x, pts[i0].y, z,
      pts[i1].x, pts[i1].y, z,
      pts[i2].x, pts[i2].y, z
    );
  }
}

export function parseDXFText(text: string, baseName: string): ImportDXFResult {
  const pairs = readDXFPairs(text);
  const warnings: string[] = [];
  const stats: DXFEntityStats = {
    lines: 0,
    lwPolylines: 0,
    polylines: 0,
    circles: 0,
    arcs: 0,
    ellipses: 0,
    splines: 0,
    faces3d: 0,
    solids: 0,
    points: 0,
    unsupported: 0,
  };

  if (text.trimStart().startsWith('AutoCAD Binary DXF')) {
    return {
      objects: [],
      entityStats: stats,
      warnings: ['Binar DXF faylı aşkarlandı — ASCII DXF (R12/R2000/R2018) kimi saxlayıb idxal edin.'],
    };
  }

  const solidTris: number[] = [];
  const cadRibbonTris: number[] = [];
  const segments: [THREE.Vector3, THREE.Vector3][] = [];
  const pointPositions: THREE.Vector3[] = [];
  const closedLoops: { pts: THREE.Vector2[]; z: number }[] = [];

  // Extract only ENTITIES section if present; fallback to full file scan
  let inEntities = false;
  let hasSections = false;
  const entities: { type: string; pairs: DXFPair[] }[] = [];
  let current: { type: string; pairs: DXFPair[] } | null = null;

  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (p.code === 0 && p.value === 'SECTION') {
      hasSections = true;
      const next = pairs[i + 1];
      if (next?.code === 2 && next.value.toUpperCase() === 'ENTITIES') {
        inEntities = true;
        i += 1;
        continue;
      }
      inEntities = false;
      current = null;
      continue;
    }
    if (p.code === 0 && p.value === 'ENDSEC') {
      if (current) {
        entities.push(current);
        current = null;
      }
      inEntities = false;
      continue;
    }
    if (hasSections && !inEntities) continue;

    if (p.code === 0) {
      if (current) entities.push(current);
      current = { type: p.value.toUpperCase(), pairs: [] };
    } else if (current) {
      current.pairs.push(p);
    }
  }
  if (current) entities.push(current);

  const num = (v: string | undefined, fb = 0): number => {
    const n = parseFloat(v ?? '');
    return Number.isFinite(n) ? n : fb;
  };
  const firstOf = (list: DXFPair[], code: number): string | undefined =>
    list.find((x) => x.code === code)?.value;

  // Handle multi-record POLYLINE / VERTEX / SEQEND
  for (let i = 0; i < entities.length; i++) {
    const ent = entities[i];
    const ep = ent.pairs;

    if (ent.type === 'LINE') {
      stats.lines += 1;
      const a = new THREE.Vector3(num(firstOf(ep, 10)), num(firstOf(ep, 20)), num(firstOf(ep, 30)));
      const b = new THREE.Vector3(num(firstOf(ep, 11)), num(firstOf(ep, 21)), num(firstOf(ep, 31)));
      segments.push([a, b]);
    } else if (ent.type === 'LWPOLYLINE') {
      stats.lwPolylines += 1;
      const flags = parseInt(firstOf(ep, 70) ?? '0', 10);
      const closed = (flags & 1) === 1;
      const elev = num(firstOf(ep, 38), 0);
      const pts: THREE.Vector2[] = [];
      let curX: number | null = null;
      for (const pair of ep) {
        if (pair.code === 10) curX = num(pair.value);
        else if (pair.code === 20 && curX !== null) {
          pts.push(new THREE.Vector2(curX, num(pair.value)));
          curX = null;
        }
      }
      for (let k = 0; k + 1 < pts.length; k++) {
        segments.push([
          new THREE.Vector3(pts[k].x, pts[k].y, elev),
          new THREE.Vector3(pts[k + 1].x, pts[k + 1].y, elev),
        ]);
      }
      if (closed && pts.length >= 2) {
        segments.push([
          new THREE.Vector3(pts[pts.length - 1].x, pts[pts.length - 1].y, elev),
          new THREE.Vector3(pts[0].x, pts[0].y, elev),
        ]);
        if (pts.length >= 3) closedLoops.push({ pts, z: elev });
      }
    } else if (ent.type === 'POLYLINE') {
      stats.polylines += 1;
      const flags = parseInt(firstOf(ep, 70) ?? '0', 10);
      const closed = (flags & 1) === 1;
      const verts: THREE.Vector3[] = [];
      let j = i + 1;
      while (j < entities.length && entities[j].type !== 'SEQEND') {
        if (entities[j].type === 'VERTEX') {
          const vp = entities[j].pairs;
          verts.push(new THREE.Vector3(num(firstOf(vp, 10)), num(firstOf(vp, 20)), num(firstOf(vp, 30))));
        }
        j += 1;
      }
      i = j;
      for (let k = 0; k + 1 < verts.length; k++) segments.push([verts[k], verts[k + 1]]);
      if (closed && verts.length >= 2) segments.push([verts[verts.length - 1], verts[0]]);
    } else if (ent.type === 'CIRCLE') {
      stats.circles += 1;
      const cx = num(firstOf(ep, 10));
      const cy = num(firstOf(ep, 20));
      const cz = num(firstOf(ep, 30));
      const r = Math.max(0.001, num(firstOf(ep, 40), 1));
      const segs = 40;
      const loop: THREE.Vector2[] = [];
      for (let k = 0; k < segs; k++) {
        const a0 = (k / segs) * Math.PI * 2;
        const a1 = ((k + 1) / segs) * Math.PI * 2;
        const p0 = new THREE.Vector3(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cz);
        const p1 = new THREE.Vector3(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, cz);
        segments.push([p0, p1]);
        loop.push(new THREE.Vector2(p0.x, p0.y));
      }
      closedLoops.push({ pts: loop, z: cz });
    } else if (ent.type === 'ARC') {
      stats.arcs += 1;
      const cx = num(firstOf(ep, 10));
      const cy = num(firstOf(ep, 20));
      const cz = num(firstOf(ep, 30));
      const r = Math.max(0.001, num(firstOf(ep, 40), 1));
      const aStart = (num(firstOf(ep, 50), 0) * Math.PI) / 180;
      let aEnd = (num(firstOf(ep, 51), 360) * Math.PI) / 180;
      if (aEnd <= aStart) aEnd += Math.PI * 2;
      const segs = Math.max(8, Math.round(((aEnd - aStart) / (Math.PI * 2)) * 40));
      for (let k = 0; k < segs; k++) {
        const a0 = aStart + ((aEnd - aStart) * k) / segs;
        const a1 = aStart + ((aEnd - aStart) * (k + 1)) / segs;
        segments.push([
          new THREE.Vector3(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cz),
          new THREE.Vector3(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, cz),
        ]);
      }
    } else if (ent.type === 'ELLIPSE') {
      stats.ellipses += 1;
      const cx = num(firstOf(ep, 10));
      const cy = num(firstOf(ep, 20));
      const cz = num(firstOf(ep, 30));
      const mx = num(firstOf(ep, 11), 1);
      const my = num(firstOf(ep, 21), 0);
      const mz = num(firstOf(ep, 31), 0);
      const ratio = Math.max(0.01, num(firstOf(ep, 40), 0.5));
      const tStart = num(firstOf(ep, 41), 0);
      const tEnd = num(firstOf(ep, 42), Math.PI * 2);
      const major = new THREE.Vector3(mx, my, mz);
      const minor = new THREE.Vector3(-my, mx, mz).normalize().multiplyScalar(major.length() * ratio);
      const segs = 36;
      for (let k = 0; k < segs; k++) {
        const a0 = tStart + ((tEnd - tStart) * k) / segs;
        const a1 = tStart + ((tEnd - tStart) * (k + 1)) / segs;
        const p0 = new THREE.Vector3(cx, cy, cz)
          .addScaledVector(major, Math.cos(a0))
          .addScaledVector(minor, Math.sin(a0));
        const p1 = new THREE.Vector3(cx, cy, cz)
          .addScaledVector(major, Math.cos(a1))
          .addScaledVector(minor, Math.sin(a1));
        segments.push([p0, p1]);
      }
    } else if (ent.type === 'SPLINE') {
      stats.splines += 1;
      const ctrl: THREE.Vector3[] = [];
      let cx: number | null = null;
      let cy: number | null = null;
      for (const pair of ep) {
        if (pair.code === 10) cx = num(pair.value);
        else if (pair.code === 20) cy = num(pair.value);
        else if (pair.code === 30 && cx !== null && cy !== null) {
          ctrl.push(new THREE.Vector3(cx, cy, num(pair.value)));
          cx = null;
          cy = null;
        }
      }
      if (ctrl.length >= 2) {
        const curve = new THREE.CatmullRomCurve3(ctrl);
        const sampled = curve.getPoints(Math.max(16, ctrl.length * 6));
        for (let k = 0; k + 1 < sampled.length; k++) segments.push([sampled[k], sampled[k + 1]]);
      }
    } else if (ent.type === '3DFACE' || ent.type === 'SOLID') {
      if (ent.type === '3DFACE') stats.faces3d += 1;
      else stats.solids += 1;
      const p0 = new THREE.Vector3(num(firstOf(ep, 10)), num(firstOf(ep, 20)), num(firstOf(ep, 30)));
      const p1 = new THREE.Vector3(num(firstOf(ep, 11)), num(firstOf(ep, 21)), num(firstOf(ep, 31)));
      const p2 = new THREE.Vector3(num(firstOf(ep, 12)), num(firstOf(ep, 22)), num(firstOf(ep, 32)));
      const p3 = new THREE.Vector3(num(firstOf(ep, 13), p2.x), num(firstOf(ep, 23), p2.y), num(firstOf(ep, 33), p2.z));
      addTri(solidTris, p0, p1, p2);
      if (p3.distanceToSquared(p2) > 1e-8) {
        addTri(solidTris, p0, p2, p3);
      }
    } else if (ent.type === 'POINT') {
      stats.points += 1;
      pointPositions.push(new THREE.Vector3(num(firstOf(ep, 10)), num(firstOf(ep, 20)), num(firstOf(ep, 30))));
    } else if (ent.type !== 'VERTEX' && ent.type !== 'SEQEND') {
      stats.unsupported += 1;
    }
  }

  // Estimate model scale for crisp 2D CAD ribbon thickness
  const bbox = new THREE.Box3();
  for (const [a, b] of segments) {
    bbox.expandByPoint(a);
    bbox.expandByPoint(b);
  }
  for (let i = 0; i + 2 < solidTris.length; i += 3) {
    bbox.expandByPoint(new THREE.Vector3(solidTris[i], solidTris[i + 1], solidTris[i + 2]));
  }
  for (const pt of pointPositions) bbox.expandByPoint(pt);

  const diag = bbox.isEmpty() ? 2 : Math.max(bbox.getSize(new THREE.Vector3()).length(), 0.1);
  const halfWidth = Math.max(diag * 0.006, 0.004);

  for (const [a, b] of segments) {
    addRibbonSegment(cadRibbonTris, a, b, halfWidth);
  }

  // Small diamond markers for DXF POINT entities
  for (const pt of pointPositions) {
    const s = halfWidth * 2.5;
    const x1 = new THREE.Vector3(pt.x + s, pt.y, pt.z);
    const x2 = new THREE.Vector3(pt.x - s, pt.y, pt.z);
    const y1 = new THREE.Vector3(pt.x, pt.y + s, pt.z);
    const y2 = new THREE.Vector3(pt.x, pt.y - s, pt.z);
    addTri(cadRibbonTris, x1, y1, x2);
    addTri(cadRibbonTris, x2, y2, x1);
  }

  // Fill closed planar loops into thin solid surfaces if there are no native 3DFACEs
  if (closedLoops.length > 0 && solidTris.length === 0) {
    for (const loop of closedLoops) {
      addFilledPolygonXY(solidTris, loop.pts, loop.z);
    }
  }

  const root = new THREE.Group();
  root.name = baseName;

  if (solidTris.length >= 9) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(solidTris, 3));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(
      g,
      new THREE.MeshStandardMaterial({
        color: '#a3b3c9',
        roughness: 0.45,
        metalness: 0.15,
        side: THREE.DoubleSide,
      })
    );
    mesh.name = `${baseName}_3D`;
    root.add(mesh);
  }

  if (cadRibbonTris.length >= 9) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(cadRibbonTris, 3));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(
      g,
      new THREE.MeshStandardMaterial({
        color: '#e87a2e',
        roughness: 0.35,
        metalness: 0.25,
        side: THREE.DoubleSide,
      })
    );
    mesh.name = `${baseName}_CAD`;
    root.add(mesh);
  }

  if (stats.unsupported > 0) {
    warnings.push(`${stats.unsupported} dəstəklənməyən DXF elementi (məs. HATCH/DIMENSION/TEXT) ötürüldü.`);
  }
  if (root.children.length === 0) {
    warnings.push('DXF faylında göstərilə bilən həndəsə tapılmadı.');
  }

  return {
    objects: convertObject3DToSceneObjects(root, baseName),
    entityStats: stats,
    warnings,
  };
}

export function exportSceneToDXFText(root: THREE.Object3D): string {
  root.updateMatrixWorld(true);
  const lines: string[] = [
    '0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1015', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
  ];

  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();

  root.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    const geo = mesh.geometry;
    if (!geo) return;
    const pos = geo.getAttribute('position');
    if (!pos) return;
    const idx = geo.getIndex();
    const layer = sanitizeIdentifier(mesh.name || 'LAYER_0', 'LAYER_0').toUpperCase();
    const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);

    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      v0.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld);
      v1.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld);
      v2.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);

      lines.push(
        '0', '3DFACE',
        '8', layer,
        '10', String(roundNum(v0.x, 4)), '20', String(roundNum(v0.y, 4)), '30', String(roundNum(v0.z, 4)),
        '11', String(roundNum(v1.x, 4)), '21', String(roundNum(v1.y, 4)), '31', String(roundNum(v1.z, 4)),
        '12', String(roundNum(v2.x, 4)), '22', String(roundNum(v2.y, 4)), '32', String(roundNum(v2.z, 4)),
        '13', String(roundNum(v2.x, 4)), '23', String(roundNum(v2.y, 4)), '33', String(roundNum(v2.z, 4))
      );
    }
  });

  lines.push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\n') + '\n';
}

// ============================================================
// 3. WAVEFRONT MTL (.mtl) — PARSER, OBJ PAIRING & EXPORT
// ============================================================

export interface ParsedMTLMaterial {
  name: string;
  color: string;
  specular: string;
  emissive: string;
  roughness: number;
  metalness: number;
  opacity: number;
  mapKd?: string;
  mapBump?: string;
  mapAlpha?: string;
  mapEmissive?: string;
  illum?: number;
}

function rgbTripletToHex(parts: string[]): string {
  const r = THREE.MathUtils.clamp(parseFloat(parts[0] ?? '0.8') || 0, 0, 1);
  const g = THREE.MathUtils.clamp(parseFloat(parts[1] ?? '0.8') || 0, 0, 1);
  const b = THREE.MathUtils.clamp(parseFloat(parts[2] ?? '0.8') || 0, 0, 1);
  return `#${new THREE.Color(r, g, b).getHexString()}`;
}

export function parseMTLText(text: string): Map<string, ParsedMTLMaterial> {
  const map = new Map<string, ParsedMTLMaterial>();
  let cur: ParsedMTLMaterial | null = null;

  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    const key = parts[0].toLowerCase();
    const rest = parts.slice(1);

    if (key === 'newmtl') {
      const name = rest.join(' ').trim() || `mat_${map.size + 1}`;
      cur = {
        name,
        color: '#cbd2dc',
        specular: '#222222',
        emissive: '#000000',
        roughness: 0.48,
        metalness: 0.08,
        opacity: 1,
      };
      map.set(name, cur);
      continue;
    }
    if (!cur) continue;

    if (key === 'kd' && rest.length >= 3) {
      cur.color = rgbTripletToHex(rest);
    } else if (key === 'ks' && rest.length >= 3) {
      cur.specular = rgbTripletToHex(rest);
      const specAvg = (parseFloat(rest[0]) + parseFloat(rest[1]) + parseFloat(rest[2])) / 3;
      if (Number.isFinite(specAvg) && specAvg > 0.5) {
        cur.metalness = roundNum(THREE.MathUtils.clamp((specAvg - 0.3) * 1.1, 0, 1), 3);
      }
    } else if (key === 'ke' && rest.length >= 3) {
      cur.emissive = rgbTripletToHex(rest);
    } else if (key === 'ns' && rest.length >= 1) {
      const ns = Math.max(0, Math.min(1000, parseFloat(rest[0]) || 0));
      cur.roughness = roundNum(THREE.MathUtils.clamp(1 - Math.sqrt(ns / 250), 0.05, 1), 3);
    } else if (key === 'd' && rest.length >= 1) {
      cur.opacity = roundNum(THREE.MathUtils.clamp(parseFloat(rest[0]) || 1, 0.05, 1), 3);
    } else if (key === 'tr' && rest.length >= 1) {
      cur.opacity = roundNum(THREE.MathUtils.clamp(1 - (parseFloat(rest[0]) || 0), 0.05, 1), 3);
    } else if (key === 'illum' && rest.length >= 1) {
      cur.illum = parseInt(rest[0], 10);
    } else if (key === 'map_kd' && rest.length >= 1) {
      cur.mapKd = rest.join(' ');
    } else if ((key === 'map_bump' || key === 'bump') && rest.length >= 1) {
      cur.mapBump = rest[rest.length - 1];
    } else if (key === 'map_d' && rest.length >= 1) {
      cur.mapAlpha = rest.join(' ');
    } else if (key === 'map_ke' && rest.length >= 1) {
      cur.mapEmissive = rest.join(' ');
    }
  }

  return map;
}

export function applyParsedMTLToObjects(
  objects: SceneObjectData[],
  objText: string,
  mtlText: string
): { objects: SceneObjectData[]; matchedCount: number; textureRefs: string[] } {
  const mtlMap = parseMTLText(mtlText);
  const textureRefs: string[] = [];
  mtlMap.forEach((m) => {
    if (m.mapKd) textureRefs.push(m.mapKd);
    if (m.mapBump) textureRefs.push(m.mapBump);
    if (m.mapAlpha) textureRefs.push(m.mapAlpha);
  });

  // Re-parse OBJ to map object/mesh names -> usemtl names (including split multi-material groups)
  const objMatNames = new Map<string, string>();
  const loader = new OBJLoader();
  const group = loader.parse(objText);
  let i = 0;
  group.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      const key = m.name?.trim() || `mesh_${i}`;
      mats.forEach((mat, mi) => {
        if (!mat?.name) return;
        if (mi === 0) objMatNames.set(key, mat.name);
        objMatNames.set(`${key} (${mat.name})`, mat.name);
        objMatNames.set(`${key}_${mi + 1}`, mat.name);
      });
      i += 1;
    }
  });

  let matchedCount = 0;
  const updated = objects.map((obj, idx) => {
    const mtlName =
      objMatNames.get(obj.name) ??
      objMatNames.get(`mesh_${idx}`) ??
      (() => {
        const match = obj.name.match(/\(([^)]+)\)$/);
        return match && mtlMap.has(match[1]) ? match[1] : undefined;
      })();
    const parsed = (mtlName ? mtlMap.get(mtlName) : undefined) ?? (mtlMap.size === 1 ? [...mtlMap.values()][0] : undefined);
    if (!parsed) return obj;
    matchedCount += 1;
    const mat: MaterialConfig = {
      ...obj.material,
      color: parsed.color,
      roughness: parsed.roughness,
      metalness: parsed.metalness,
      emissive: parsed.emissive,
      emissiveIntensity: parsed.emissive !== '#000000' ? 0.6 : 0,
      opacity: parsed.opacity,
      mapName: parsed.mapKd,
      mapFlipY: true,
    };
    return { ...obj, material: mat };
  });

  return { objects: updated, matchedCount, textureRefs: [...new Set(textureRefs)] };
}

export function exportSceneToOBJAndMTL(
  root: THREE.Object3D,
  baseName: string
): { objText: string; mtlText: string; objFilename: string; mtlFilename: string } {
  root.updateMatrixWorld(true);
  const safeBase = sanitizeFileStem(baseName, 'threelender-scene');
  const mtlFilename = `${safeBase}.mtl`;
  const objFilename = `${safeBase}.obj`;

  const mtlLines: string[] = [
    '# Threelender — Wavefront Material Library (.mtl)',
    '',
  ];
  const matNameByObj = new Map<string, string>();
  const usedMatNames = new Set<string>();

  root.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const m = rawMat as THREE.MeshStandardMaterial | undefined;
    const nameBase = sanitizeIdentifier(mesh.name || 'material', 'material');
    let matName = `mat_${nameBase}`;
    let c = 1;
    while (usedMatNames.has(matName)) matName = `mat_${nameBase}_${c++}`;
    usedMatNames.add(matName);
    matNameByObj.set(mesh.uuid, matName);
    mesh.material = (rawMat ?? new THREE.MeshStandardMaterial()).clone();
    mesh.material.name = matName;

    const col = m?.color ?? new THREE.Color('#cbd2dc');
    const em = m?.emissive ?? new THREE.Color('#000000');
    const rough = typeof m?.roughness === 'number' ? m.roughness : 0.45;
    const metal = typeof m?.metalness === 'number' ? m.metalness : 0.1;
    const opacity = typeof m?.opacity === 'number' ? m.opacity : 1;
    const ns = roundNum(Math.pow(1 - THREE.MathUtils.clamp(rough, 0, 0.99), 2) * 250, 2);
    const ks = roundNum(0.2 + metal * 0.75, 3);

    mtlLines.push(`newmtl ${matName}`);
    mtlLines.push(`Kd ${roundNum(col.r, 4)} ${roundNum(col.g, 4)} ${roundNum(col.b, 4)}`);
    mtlLines.push(`Ks ${ks} ${ks} ${ks}`);
    mtlLines.push(`Ka 0.05 0.05 0.05`);
    if (em.r + em.g + em.b > 0.001) {
      mtlLines.push(`Ke ${roundNum(em.r, 4)} ${roundNum(em.g, 4)} ${roundNum(em.b, 4)}`);
    }
    mtlLines.push(`Ns ${ns}`);
    mtlLines.push(`d ${roundNum(opacity, 3)}`);
    mtlLines.push(`illum ${opacity < 0.99 ? 4 : 2}`);
    if (m?.map?.name) mtlLines.push(`map_Kd ${m.map.name}`);
    mtlLines.push('');
  });

  const exporter = new OBJExporter();
  const rawObj = exporter.parse(root);
  const objLines = [`# Threelender — Wavefront OBJ`, `mtllib ${mtlFilename}`];
  let objCursor = -1;
  const meshMatList: string[] = [];
  root.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) meshMatList.push(matNameByObj.get(c.uuid) ?? 'mat_default');
  });
  for (const line of rawObj.split('\n')) {
    objLines.push(line);
    if (line.startsWith('o ')) {
      objCursor += 1;
      const mn = meshMatList[objCursor];
      if (mn) objLines.push(`usemtl ${mn}`);
    }
  }

  return {
    objText: objLines.join('\n') + '\n',
    mtlText: mtlLines.join('\n'),
    objFilename,
    mtlFilename,
  };
}

// ============================================================
// 4. CINEMA 4D (.c4d) — HONEST BINARY INSPECTOR & CONVERSION GUIDE
// ============================================================

export interface C4DInspectionReport {
  filename: string;
  sizeBytes: number;
  isValidSignature: boolean;
  detectedHeader: string;
  importSupported: false;
  exportSupported: false;
  reason: string;
  conversionSteps: string[];
}

export function inspectC4DFile(buffer: ArrayBuffer, filename: string): C4DInspectionReport {
  const bytes = new Uint8Array(buffer.slice(0, Math.min(32, buffer.byteLength)));
  const ascii = Array.from(bytes)
    .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.'))
    .join('');

  const isC4D =
    ascii.includes('C4D') ||
    ascii.includes('FC4D') ||
    ascii.startsWith('C4DC') ||
    ascii.startsWith('C4D5') ||
    ascii.startsWith('C4D6') ||
    (bytes[0] === 0x50 && bytes[1] === 0x4b);

  return {
    filename,
    sizeBytes: buffer.byteLength,
    isValidSignature: isC4D,
    detectedHeader: ascii.slice(0, 12) || '—',
    importSupported: false,
    exportSupported: false,
    reason:
      'Cinema 4D (.c4d) Maxon-un qapalı binar formatıdır. Açıq JavaScript/brauzer decoder-i və exporter-i mövcud deyil (rəsmi Cineware C++ SDK tələb edir). Saxta dəstək əvəzinə çevirmə bələdçisi təqdim olunur.',
    conversionSteps: [
      'MacBook Pro / Windows-da Cinema 4D proqramında faylı açın.',
      'File → Export → glTF 2.0 (.glb / .gltf) seçin (PBR materiallar, teksturalar və animasiyalar ən dəqiq bu formada qorunur).',
      'Alternativ olaraq File → Export → FBX (*.fbx) və ya COLLADA (.dae) seçə bilərsiniz.',
      'Əldə edilən .glb / .fbx faylını birbaşa Threelender pəncərəsinə sürükləyib atın.',
    ],
  };
}
