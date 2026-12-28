import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {
  Axis,
  CustomGeometryData,
  MeshStats,
  ModifierConfig,
  PrimitiveKind,
  SculptBrushType,
} from '../types/studio';

function ensureNonIndexed(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const work = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!work.getAttribute('normal')) {
    work.computeVertexNormals();
  }
  return work;
}

function getAxisCoord(v: THREE.Vector3, axis: Axis): number {
  return axis === 'x' ? v.x : axis === 'y' ? v.y : v.z;
}

function setAxisCoord(v: THREE.Vector3, axis: Axis, val: number): void {
  if (axis === 'x') v.x = val;
  else if (axis === 'y') v.y = val;
  else v.z = val;
}

/** Deterministic pseudo-noise helper (no external dependency). */
function hash3(x: number, y: number, z: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 19.19) * 43758.5453;
  return (n - Math.floor(n)) * 2 - 1;
}

function smoothNoise3(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const n000 = hash3(ix, iy, iz, seed);
  const n100 = hash3(ix + 1, iy, iz, seed);
  const n010 = hash3(ix, iy + 1, iz, seed);
  const n110 = hash3(ix + 1, iy + 1, iz, seed);
  const n001 = hash3(ix, iy, iz + 1, seed);
  const n101 = hash3(ix + 1, iy, iz + 1, seed);
  const n011 = hash3(ix, iy + 1, iz + 1, seed);
  const n111 = hash3(ix + 1, iy + 1, iz + 1, seed);

  const nx00 = lerp(n000, n100, ux);
  const nx10 = lerp(n010, n110, ux);
  const nx01 = lerp(n001, n101, ux);
  const nx11 = lerp(n011, n111, ux);
  const nxy0 = lerp(nx00, nx10, uy);
  const nxy1 = lerp(nx01, nx11, uy);
  return lerp(nxy0, nxy1, uz);
}

/**
 * Generates procedural 3D primitives & sculpted composite shapes.
 * Zero external files or 404 dependencies.
 */
export function createPrimitiveGeometry(
  kind: PrimitiveKind,
  params?: {
    radius?: number;
    height?: number;
    width?: number;
    depth?: number;
    segments?: number;
    tube?: number;
    teeth?: number;
  }
): THREE.BufferGeometry {
  const seg = params?.segments ?? 24;
  switch (kind) {
    case 'cube':
      return new THREE.BoxGeometry(
        params?.width ?? 1,
        params?.height ?? 1,
        params?.depth ?? 1,
        2,
        2,
        2
      );
    case 'sphere':
      return new THREE.SphereGeometry(params?.radius ?? 0.65, Math.max(16, seg), Math.max(12, Math.floor(seg * 0.75)));
    case 'cylinder':
      return new THREE.CylinderGeometry(
        params?.radius ?? 0.55,
        params?.radius ?? 0.55,
        params?.height ?? 1.2,
        Math.max(12, seg),
        2
      );
    case 'cone':
      return new THREE.ConeGeometry(params?.radius ?? 0.6, params?.height ?? 1.3, Math.max(12, seg), 2);
    case 'torus':
      return new THREE.TorusGeometry(params?.radius ?? 0.6, params?.tube ?? 0.2, 20, Math.max(24, seg * 2));
    case 'torusKnot':
      return new THREE.TorusKnotGeometry(params?.radius ?? 0.48, params?.tube ?? 0.14, 96, 16, 2, 3);
    case 'plane': {
      const geo = new THREE.PlaneGeometry(params?.width ?? 3, params?.depth ?? 3, 8, 8);
      geo.rotateX(-Math.PI / 2);
      return geo;
    }
    case 'capsule':
      return new THREE.CapsuleGeometry(params?.radius ?? 0.38, params?.height ?? 0.85, 8, 20);
    case 'icosahedron':
      return new THREE.IcosahedronGeometry(params?.radius ?? 0.7, 1);
    case 'pyramid': {
      const geo = new THREE.ConeGeometry(params?.radius ?? 0.72, params?.height ?? 1.2, 4, 2);
      geo.rotateY(Math.PI / 4);
      return geo;
    }
    case 'prism':
      return new THREE.CylinderGeometry(
        params?.radius ?? 0.64,
        params?.radius ?? 0.64,
        params?.height ?? 1.2,
        3,
        2
      );
    case 'octahedron':
      return new THREE.OctahedronGeometry(params?.radius ?? 0.72, 0);
    case 'dodecahedron':
      return new THREE.DodecahedronGeometry(params?.radius ?? 0.68, 0);
    case 'wedge': {
      const w = params?.width ?? 1.2;
      const h = params?.height ?? 0.9;
      const d = params?.depth ?? 1.0;
      const shape = new THREE.Shape();
      shape.moveTo(-w * 0.5, -h * 0.5);
      shape.lineTo(w * 0.5, -h * 0.5);
      shape.lineTo(w * 0.5, h * 0.5);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
      geo.translate(0, 0, -d * 0.5);
      geo.computeVertexNormals();
      return geo;
    }
    case 'tube': {
      const outerR = params?.radius ?? 0.58;
      const innerR = outerR * 0.65;
      const shape = new THREE.Shape();
      shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
      const hole = new THREE.Path();
      hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
      shape.holes.push(hole);
      const depth = params?.height ?? 1.2;
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: false,
        curveSegments: Math.max(20, seg),
      });
      geo.center();
      geo.rotateX(Math.PI / 2);
      geo.computeVertexNormals();
      return geo;
    }
    case 'hemisphere': {
      const r = params?.radius ?? 0.7;
      const dome = new THREE.SphereGeometry(r, Math.max(20, seg), 14, 0, Math.PI * 2, 0, Math.PI / 2);
      const cap = new THREE.CircleGeometry(r, Math.max(20, seg));
      cap.rotateX(Math.PI / 2);
      const parts = [dome, cap].map((g) => {
        const nonIdx = g.index ? g.toNonIndexed() : g;
        nonIdx.computeVertexNormals();
        if (!nonIdx.getAttribute('uv')) {
          const count = nonIdx.getAttribute('position').count;
          nonIdx.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
        }
        return nonIdx;
      });
      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      if (!merged) return dome;
      merged.computeVertexNormals();
      return merged;
    }
    case 'ring': {
      const outerR = params?.radius ?? 0.72;
      const innerR = outerR * 0.56;
      const shape = new THREE.Shape();
      shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
      const hole = new THREE.Path();
      hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
      shape.holes.push(hole);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.14,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
        bevelSegments: 2,
        curveSegments: Math.max(24, seg),
      });
      geo.center();
      geo.rotateX(Math.PI / 2);
      geo.computeVertexNormals();
      return geo;
    }
    case 'vase': {
      const pts: THREE.Vector2[] = [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.38, 0.0),
        new THREE.Vector2(0.45, 0.18),
        new THREE.Vector2(0.58, 0.48),
        new THREE.Vector2(0.54, 0.85),
        new THREE.Vector2(0.36, 1.22),
        new THREE.Vector2(0.24, 1.48),
        new THREE.Vector2(0.31, 1.72),
        new THREE.Vector2(0.27, 1.75),
        new THREE.Vector2(0.2, 1.5),
        new THREE.Vector2(0.0, 1.2),
      ];
      const geo = new THREE.LatheGeometry(pts, 40);
      geo.computeVertexNormals();
      return geo;
    }
    case 'gear': {
      const teeth = Math.max(6, params?.teeth ?? 10);
      const outerR = params?.radius ?? 0.72;
      const innerR = outerR * 0.76;
      const holeR = outerR * 0.28;
      const shape = new THREE.Shape();
      const step = (Math.PI * 2) / teeth;
      for (let i = 0; i < teeth; i++) {
        const a0 = i * step;
        const a1 = a0 + step * 0.22;
        const a2 = a0 + step * 0.35;
        const a3 = a0 + step * 0.65;
        const a4 = a0 + step * 0.78;
        if (i === 0) shape.moveTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
        else shape.lineTo(Math.cos(a0) * innerR, Math.sin(a0) * innerR);
        shape.lineTo(Math.cos(a1) * innerR, Math.sin(a1) * innerR);
        shape.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
        shape.lineTo(Math.cos(a3) * outerR, Math.sin(a3) * outerR);
        shape.lineTo(Math.cos(a4) * innerR, Math.sin(a4) * innerR);
      }
      shape.closePath();

      const hole = new THREE.Path();
      hole.absarc(0, 0, holeR, 0, Math.PI * 2, true);
      shape.holes.push(hole);

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: params?.depth ?? 0.24,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.025,
        bevelSegments: 2,
        curveSegments: 16,
      });
      geo.center();
      geo.computeVertexNormals();
      return geo;
    }
    case 'arch': {
      const shape = new THREE.Shape();
      shape.moveTo(-0.8, 0);
      shape.lineTo(-0.8, 1.15);
      shape.absarc(0, 1.15, 0.8, Math.PI, 0, true);
      shape.lineTo(0.8, 0);
      shape.lineTo(0.45, 0);
      shape.lineTo(0.45, 1.12);
      shape.absarc(0, 1.12, 0.45, 0, Math.PI, false);
      shape.lineTo(-0.45, 0);
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.36,
        bevelEnabled: true,
        bevelThickness: 0.035,
        bevelSize: 0.03,
        bevelSegments: 2,
        curveSegments: 24,
      });
      geo.translate(0, 0, -0.18);
      geo.computeVertexNormals();
      return geo;
    }
    case 'monkey': {
      // Sculpted stylized Blender-inspired bust head (cranium + ears + snout + brow)
      const head = new THREE.SphereGeometry(0.55, 24, 18);
      head.scale(1.0, 0.94, 0.92);
      head.translate(0, 0.56, 0);

      const snout = new THREE.SphereGeometry(0.28, 18, 14);
      snout.scale(1.18, 0.72, 0.95);
      snout.translate(0, 0.34, 0.42);

      const brow = new THREE.BoxGeometry(0.76, 0.16, 0.28, 3, 2, 2);
      brow.translate(0, 0.72, 0.4);

      const earL = new THREE.CylinderGeometry(0.22, 0.22, 0.09, 16);
      earL.rotateZ(Math.PI / 2);
      earL.translate(-0.56, 0.62, -0.05);

      const earR = new THREE.CylinderGeometry(0.22, 0.22, 0.09, 16);
      earR.rotateZ(Math.PI / 2);
      earR.translate(0.56, 0.62, -0.05);

      const chin = new THREE.SphereGeometry(0.22, 14, 12);
      chin.scale(1.1, 0.65, 0.8);
      chin.translate(0, 0.14, 0.28);

      const parts = [head, snout, brow, earL, earR, chin].map((g) => {
        const nonIdx = g.index ? g.toNonIndexed() : g;
        nonIdx.computeVertexNormals();
        if (!nonIdx.getAttribute('uv')) {
          const count = nonIdx.getAttribute('position').count;
          nonIdx.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
        }
        return nonIdx;
      });
      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      if (!merged) return head;
      merged.computeVertexNormals();
      return merged;
    }
    case 'imported':
    default:
      return new THREE.BoxGeometry(1, 1, 1, 2, 2, 2);
  }
}

export function getPrimitiveBottomOffset(kind: PrimitiveKind): number {
  const geo = createPrimitiveGeometry(kind);
  geo.computeBoundingBox();
  const minY = geo.boundingBox ? geo.boundingBox.min.y : -0.5;
  geo.dispose();
  return Math.max(0, -minY);
}

export function serializeGeometryData(geo: THREE.BufferGeometry): CustomGeometryData {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  const col = geo.getAttribute('color');
  const idx = geo.getIndex();
  let colors: number[] | undefined;
  if (col && pos && col.count === pos.count && col.itemSize >= 3) {
    colors = new Array<number>(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const r = col.getX(i);
      const g = col.getY(i);
      const b = col.getZ(i);
      colors[i * 3] = Number.isFinite(r) ? THREE.MathUtils.clamp(r, 0, 1) : 1;
      colors[i * 3 + 1] = Number.isFinite(g) ? THREE.MathUtils.clamp(g, 0, 1) : 1;
      colors[i * 3 + 2] = Number.isFinite(b) ? THREE.MathUtils.clamp(b, 0, 1) : 1;
    }
  }
  return {
    positions: Array.from(pos.array),
    normals: norm ? Array.from(norm.array) : undefined,
    uvs: uv ? Array.from(uv.array) : undefined,
    colors,
    indices: idx ? Array.from(idx.array) : undefined,
  };
}

export function deserializeGeometryData(data: CustomGeometryData): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
  if (data.normals && data.normals.length === data.positions.length) {
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3));
  }
  if (data.uvs && data.uvs.length === (data.positions.length / 3) * 2) {
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(data.uvs, 2));
  }
  if (data.colors && data.colors.length === data.positions.length) {
    geo.setAttribute('color', new THREE.Float32BufferAttribute(data.colors, 3));
  }
  if (data.indices && data.indices.length > 0) {
    geo.setIndex(data.indices);
  }
  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function getMeshStats(geo: THREE.BufferGeometry): MeshStats {
  const pos = geo.getAttribute('position');
  const idx = geo.getIndex();
  const vertexCount = pos ? pos.count : 0;
  const triangles = idx ? Math.floor(idx.count / 3) : Math.floor(vertexCount / 3);
  const edges = Math.floor(triangles * 1.5);
  return {
    vertices: vertexCount,
    triangles,
    edges,
  };
}

export function computeSmoothWeldedNormals(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute('position');
  if (!pos) return;
  geo.computeVertexNormals();
  const norm = geo.getAttribute('normal');
  const accum = new Map<string, [number, number, number]>();
  const keyOf = (x: number, y: number, z: number) =>
    `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;

  for (let i = 0; i < pos.count; i++) {
    const k = keyOf(pos.getX(i), pos.getY(i), pos.getZ(i));
    const entry = accum.get(k);
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);
    if (entry) {
      entry[0] += nx;
      entry[1] += ny;
      entry[2] += nz;
    } else {
      accum.set(k, [nx, ny, nz]);
    }
  }

  for (let i = 0; i < pos.count; i++) {
    const k = keyOf(pos.getX(i), pos.getY(i), pos.getZ(i));
    const entry = accum.get(k);
    if (!entry) continue;
    const len = Math.hypot(entry[0], entry[1], entry[2]);
    if (len > 1e-6) {
      norm.setXYZ(i, entry[0] / len, entry[1] / len, entry[2] / len);
    }
  }
  norm.needsUpdate = true;
}

/**
 * Splits every triangle into 4 smaller triangles (exact midpoint subdivision).
 */
export function subdivideGeometry(geo: THREE.BufferGeometry, levels = 1): THREE.BufferGeometry {
  let current = ensureNonIndexed(geo);
  const safeLevels = Math.max(1, Math.min(3, Math.round(levels)));

  for (let lvl = 0; lvl < safeLevels; lvl++) {
    const pos = current.getAttribute('position');
    const uv = current.getAttribute('uv');
    const col = current.getAttribute('color');
    const triCount = Math.floor(pos.count / 3);
    // Hard safety cap so software WebGL stays responsive
    if (triCount > 18000) break;

    const newPositions = new Float32Array(triCount * 4 * 9);
    const hasUv = Boolean(uv);
    const newUvs = hasUv ? new Float32Array(triCount * 4 * 6) : null;
    const hasCol = Boolean(col && col.itemSize >= 3);
    const newColors = hasCol ? new Float32Array(triCount * 4 * 9) : null;

    let pOut = 0;
    let uOut = 0;
    let cOut = 0;

    const ax = new THREE.Vector3();
    const bx = new THREE.Vector3();
    const cx = new THREE.Vector3();
    const ab = new THREE.Vector3();
    const bc = new THREE.Vector3();
    const ca = new THREE.Vector3();

    const pushTri = (v1: THREE.Vector3, v2: THREE.Vector3, v3: THREE.Vector3) => {
      newPositions[pOut++] = v1.x; newPositions[pOut++] = v1.y; newPositions[pOut++] = v1.z;
      newPositions[pOut++] = v2.x; newPositions[pOut++] = v2.y; newPositions[pOut++] = v2.z;
      newPositions[pOut++] = v3.x; newPositions[pOut++] = v3.y; newPositions[pOut++] = v3.z;
    };

    const pushUv = (
      u1: [number, number],
      u2: [number, number],
      u3: [number, number]
    ) => {
      if (!newUvs) return;
      newUvs[uOut++] = u1[0]; newUvs[uOut++] = u1[1];
      newUvs[uOut++] = u2[0]; newUvs[uOut++] = u2[1];
      newUvs[uOut++] = u3[0]; newUvs[uOut++] = u3[1];
    };

    const pushCol = (
      c1: [number, number, number],
      c2: [number, number, number],
      c3: [number, number, number]
    ) => {
      if (!newColors) return;
      newColors[cOut++] = c1[0]; newColors[cOut++] = c1[1]; newColors[cOut++] = c1[2];
      newColors[cOut++] = c2[0]; newColors[cOut++] = c2[1]; newColors[cOut++] = c2[2];
      newColors[cOut++] = c3[0]; newColors[cOut++] = c3[1]; newColors[cOut++] = c3[2];
    };

    for (let i = 0; i < triCount; i++) {
      const i0 = i * 3;
      const i1 = i0 + 1;
      const i2 = i0 + 2;
      ax.fromBufferAttribute(pos, i0);
      bx.fromBufferAttribute(pos, i1);
      cx.fromBufferAttribute(pos, i2);
      ab.addVectors(ax, bx).multiplyScalar(0.5);
      bc.addVectors(bx, cx).multiplyScalar(0.5);
      ca.addVectors(cx, ax).multiplyScalar(0.5);

      pushTri(ax, ab, ca);
      pushTri(ab, bx, bc);
      pushTri(ca, bc, cx);
      pushTri(ab, bc, ca);

      if (uv && newUvs) {
        const ua: [number, number] = [uv.getX(i0), uv.getY(i0)];
        const ub: [number, number] = [uv.getX(i1), uv.getY(i1)];
        const uc: [number, number] = [uv.getX(i2), uv.getY(i2)];
        const uab: [number, number] = [(ua[0] + ub[0]) * 0.5, (ua[1] + ub[1]) * 0.5];
        const ubc: [number, number] = [(ub[0] + uc[0]) * 0.5, (ub[1] + uc[1]) * 0.5];
        const uca: [number, number] = [(uc[0] + ua[0]) * 0.5, (uc[1] + ua[1]) * 0.5];
        pushUv(ua, uab, uca);
        pushUv(uab, ub, ubc);
        pushUv(uca, ubc, uc);
        pushUv(uab, ubc, uca);
      }

      if (col && newColors) {
        const caa: [number, number, number] = [col.getX(i0), col.getY(i0), col.getZ(i0)];
        const cbb: [number, number, number] = [col.getX(i1), col.getY(i1), col.getZ(i1)];
        const ccc: [number, number, number] = [col.getX(i2), col.getY(i2), col.getZ(i2)];
        const cab: [number, number, number] = [
          (caa[0] + cbb[0]) * 0.5,
          (caa[1] + cbb[1]) * 0.5,
          (caa[2] + cbb[2]) * 0.5,
        ];
        const cbc: [number, number, number] = [
          (cbb[0] + ccc[0]) * 0.5,
          (cbb[1] + ccc[1]) * 0.5,
          (cbb[2] + ccc[2]) * 0.5,
        ];
        const cca: [number, number, number] = [
          (ccc[0] + caa[0]) * 0.5,
          (ccc[1] + caa[1]) * 0.5,
          (ccc[2] + caa[2]) * 0.5,
        ];
        pushCol(caa, cab, cca);
        pushCol(cab, cbb, cbc);
        pushCol(cca, cbc, ccc);
        pushCol(cab, cbc, cca);
      }
    }

    const next = new THREE.BufferGeometry();
    next.setAttribute('position', new THREE.BufferAttribute(newPositions, 3));
    if (newUvs) {
      next.setAttribute('uv', new THREE.BufferAttribute(newUvs, 2));
    }
    if (newColors) {
      next.setAttribute('color', new THREE.BufferAttribute(newColors, 3));
    }
    computeSmoothWeldedNormals(next);
    current.dispose();
    current = next;
  }

  current.computeBoundingBox();
  current.computeBoundingSphere();
  return current;
}

/**
 * Laplacian smoothing across welded vertex positions so seams never tear.
 */
export function applySmoothModifier(
  geo: THREE.BufferGeometry,
  iterations = 2,
  factor = 0.5
): THREE.BufferGeometry {
  const work = ensureNonIndexed(geo);
  const pos = work.getAttribute('position');
  const triCount = Math.floor(pos.count / 3);
  const keyOf = (x: number, y: number, z: number) =>
    `${Math.round(x * 10000)},${Math.round(y * 10000)},${Math.round(z * 10000)}`;

  const safeIter = Math.max(1, Math.min(6, Math.round(iterations)));
  const clampedFactor = Math.max(0.05, Math.min(1, factor));

  for (let it = 0; it < safeIter; it++) {
    const accum = new Map<string, { sx: number; sy: number; sz: number; count: number; px: number; py: number; pz: number }>();

    const touch = (i: number, j: number) => {
      const ix = pos.getX(i), iy = pos.getY(i), iz = pos.getZ(i);
      const jx = pos.getX(j), jy = pos.getY(j), jz = pos.getZ(j);
      const k = keyOf(ix, iy, iz);
      let entry = accum.get(k);
      if (!entry) {
        entry = { sx: 0, sy: 0, sz: 0, count: 0, px: ix, py: iy, pz: iz };
        accum.set(k, entry);
      }
      entry.sx += jx;
      entry.sy += jy;
      entry.sz += jz;
      entry.count += 1;
    };

    for (let t = 0; t < triCount; t++) {
      const a = t * 3;
      const b = a + 1;
      const c = a + 2;
      touch(a, b); touch(a, c);
      touch(b, a); touch(b, c);
      touch(c, a); touch(c, b);
    }

    const updated = new Map<string, [number, number, number]>();
    accum.forEach((e, k) => {
      if (e.count === 0) return;
      const ax = e.sx / e.count;
      const ay = e.sy / e.count;
      const az = e.sz / e.count;
      updated.set(k, [
        e.px + (ax - e.px) * clampedFactor,
        e.py + (ay - e.py) * clampedFactor,
        e.pz + (az - e.pz) * clampedFactor,
      ]);
    });

    for (let i = 0; i < pos.count; i++) {
      const k = keyOf(pos.getX(i), pos.getY(i), pos.getZ(i));
      const np = updated.get(k);
      if (np) pos.setXYZ(i, np[0], np[1], np[2]);
    }
    pos.needsUpdate = true;
  }

  computeSmoothWeldedNormals(work);
  work.computeBoundingBox();
  work.computeBoundingSphere();
  return work;
}

export function applyTwistModifier(
  geo: THREE.BufferGeometry,
  angleDeg: number,
  axis: Axis = 'y'
): THREE.BufferGeometry {
  const work = geo.clone();
  work.computeBoundingBox();
  const box = work.boundingBox!;
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const span = Math.max(1e-4, getAxisCoord(size, axis));
  const rad = THREE.MathUtils.degToRad(angleDeg);

  const pos = work.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = (getAxisCoord(v, axis) - getAxisCoord(center, axis)) / span;
    const theta = t * rad;
    const c = Math.cos(theta);
    const s = Math.sin(theta);

    if (axis === 'y') {
      const x = v.x - center.x;
      const z = v.z - center.z;
      v.x = x * c - z * s + center.x;
      v.z = x * s + z * c + center.z;
    } else if (axis === 'x') {
      const y = v.y - center.y;
      const z = v.z - center.z;
      v.y = y * c - z * s + center.y;
      v.z = y * s + z * c + center.z;
    } else {
      const x = v.x - center.x;
      const y = v.y - center.y;
      v.x = x * c - y * s + center.x;
      v.y = x * s + y * c + center.y;
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  work.computeVertexNormals();
  work.computeBoundingBox();
  work.computeBoundingSphere();
  return work;
}

export function applyBendModifier(
  geo: THREE.BufferGeometry,
  angleDeg: number,
  axis: Axis = 'y'
): THREE.BufferGeometry {
  const work = geo.clone();
  if (Math.abs(angleDeg) < 0.01) return work;

  work.computeBoundingBox();
  const box = work.boundingBox!;
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const length = Math.max(1e-4, getAxisCoord(size, axis));
  const totalAngle = THREE.MathUtils.degToRad(angleDeg);
  const radius = length / totalAngle;

  const pos = work.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const localAlong = getAxisCoord(v, axis) - getAxisCoord(center, axis);
    const theta = localAlong / radius;
    const c = Math.cos(theta);
    const s = Math.sin(theta);

    if (axis === 'y') {
      const x = v.x - center.x;
      const r = radius - x;
      v.x = radius - c * r + center.x;
      v.y = s * r + center.y;
    } else if (axis === 'x') {
      const y = v.y - center.y;
      const r = radius - y;
      v.y = radius - c * r + center.y;
      v.x = s * r + center.x;
    } else {
      const x = v.x - center.x;
      const r = radius - x;
      v.x = radius - c * r + center.x;
      v.z = s * r + center.z;
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  work.computeVertexNormals();
  work.computeBoundingBox();
  work.computeBoundingSphere();
  return work;
}

export function applyTaperModifier(
  geo: THREE.BufferGeometry,
  factor: number,
  axis: Axis = 'y'
): THREE.BufferGeometry {
  const work = geo.clone();
  work.computeBoundingBox();
  const box = work.boundingBox!;
  const size = new THREE.Vector3();
  const minVal = getAxisCoord(box.min, axis);
  box.getSize(size);
  const span = Math.max(1e-4, getAxisCoord(size, axis));
  const center = new THREE.Vector3();
  box.getCenter(center);

  const pos = work.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = (getAxisCoord(v, axis) - minVal) / span;
    const scale = Math.max(0.08, 1 + factor * t);
    if (axis === 'y') {
      v.x = center.x + (v.x - center.x) * scale;
      v.z = center.z + (v.z - center.z) * scale;
    } else if (axis === 'x') {
      v.y = center.y + (v.y - center.y) * scale;
      v.z = center.z + (v.z - center.z) * scale;
    } else {
      v.x = center.x + (v.x - center.x) * scale;
      v.y = center.y + (v.y - center.y) * scale;
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  work.computeVertexNormals();
  work.computeBoundingBox();
  work.computeBoundingSphere();
  return work;
}

export function applyNoiseModifier(
  geo: THREE.BufferGeometry,
  amplitude = 0.14,
  frequency = 2.4,
  seed = 7
): THREE.BufferGeometry {
  const work = geo.clone();
  if (!work.getAttribute('normal')) work.computeVertexNormals();
  const pos = work.getAttribute('position');
  const norm = work.getAttribute('normal');
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(norm, i);
    const disp = smoothNoise3(v.x * frequency, v.y * frequency, v.z * frequency, seed) * amplitude;
    v.addScaledVector(n, disp);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  work.computeVertexNormals();
  work.computeBoundingBox();
  work.computeBoundingSphere();
  return work;
}

export function applySpherifyModifier(
  geo: THREE.BufferGeometry,
  factor = 0.6
): THREE.BufferGeometry {
  const work = geo.clone();
  work.computeBoundingSphere();
  const sphere = work.boundingSphere!;
  const center = sphere.center;
  const radius = Math.max(1e-4, sphere.radius * 0.85);
  const clamped = Math.max(0, Math.min(1, factor));

  const pos = work.getAttribute('position');
  const v = new THREE.Vector3();
  const dir = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    dir.subVectors(v, center);
    const len = dir.length();
    if (len < 1e-6) continue;
    dir.divideScalar(len);
    const targetLen = THREE.MathUtils.lerp(len, radius, clamped);
    v.copy(center).addScaledVector(dir, targetLen);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  work.computeVertexNormals();
  work.computeBoundingBox();
  work.computeBoundingSphere();
  return work;
}

export function applyMirrorModifier(
  geo: THREE.BufferGeometry,
  axis: Axis = 'x'
): THREE.BufferGeometry {
  const original = ensureNonIndexed(geo);
  const mirrored = original.clone();
  const pos = mirrored.getAttribute('position');
  for (let i = 0; i < pos.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(pos, i);
    const b = new THREE.Vector3().fromBufferAttribute(pos, i + 1);
    const c = new THREE.Vector3().fromBufferAttribute(pos, i + 2);
    setAxisCoord(a, axis, -getAxisCoord(a, axis));
    setAxisCoord(b, axis, -getAxisCoord(b, axis));
    setAxisCoord(c, axis, -getAxisCoord(c, axis));
    // Reverse triangle winding so outward normals remain valid
    pos.setXYZ(i, a.x, a.y, a.z);
    pos.setXYZ(i + 1, c.x, c.y, c.z);
    pos.setXYZ(i + 2, b.x, b.y, b.z);
  }
  pos.needsUpdate = true;
  mirrored.computeVertexNormals();

  // Translate original slightly away only if it crosses origin? Actually Blender mirrors across local origin!
  if (!original.getAttribute('uv')) {
    const count = original.getAttribute('position').count;
    original.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (!mirrored.getAttribute('uv')) {
    const count = mirrored.getAttribute('position').count;
    mirrored.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }

  const merged = mergeGeometries([original, mirrored], false);
  original.dispose();
  mirrored.dispose();
  if (!merged) return geo.clone();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

export function applyArrayModifier(
  geo: THREE.BufferGeometry,
  count = 3,
  offset: [number, number, number] = [1.8, 0, 0]
): THREE.BufferGeometry {
  const safeCount = Math.max(1, Math.min(12, Math.round(count)));
  const base = ensureNonIndexed(geo);
  if (!base.getAttribute('uv')) {
    base.setAttribute(
      'uv',
      new THREE.BufferAttribute(new Float32Array(base.getAttribute('position').count * 2), 2)
    );
  }
  const copies: THREE.BufferGeometry[] = [];
  for (let i = 0; i < safeCount; i++) {
    const copy = base.clone();
    copy.translate(offset[0] * i, offset[1] * i, offset[2] * i);
    copies.push(copy);
  }
  base.dispose();
  const merged = mergeGeometries(copies, false);
  copies.forEach((c) => c.dispose());
  if (!merged) return geo.clone();
  merged.computeVertexNormals();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/** Runs the full non-destructive modifier stack in order. */
export function applyModifierStack(
  baseGeo: THREE.BufferGeometry,
  modifiers: ModifierConfig[]
): THREE.BufferGeometry {
  let current = baseGeo.clone();
  for (const mod of modifiers) {
    if (!mod.enabled) continue;
    let next: THREE.BufferGeometry;
    switch (mod.type) {
      case 'subdivision':
        next = subdivideGeometry(current, mod.levels ?? 1);
        break;
      case 'smooth':
        next = applySmoothModifier(current, mod.iterations ?? 2, mod.factor ?? 0.5);
        break;
      case 'twist':
        next = applyTwistModifier(current, mod.angle ?? 90, mod.axis ?? 'y');
        break;
      case 'bend':
        next = applyBendModifier(current, mod.angle ?? 45, mod.axis ?? 'y');
        break;
      case 'taper':
        next = applyTaperModifier(current, mod.factor ?? -0.35, mod.axis ?? 'y');
        break;
      case 'noise':
        next = applyNoiseModifier(current, mod.amplitude ?? 0.14, mod.frequency ?? 2.4, mod.seed ?? 7);
        break;
      case 'mirror':
        next = applyMirrorModifier(current, mod.axis ?? 'x');
        break;
      case 'array':
        next = applyArrayModifier(current, mod.count ?? 3, mod.offset ?? [1.8, 0, 0]);
        break;
      case 'spherify':
        next = applySpherifyModifier(current, mod.factor ?? 0.6);
        break;
      default:
        next = current.clone();
    }
    current.dispose();
    current = next;
  }
  current.computeBoundingBox();
  current.computeBoundingSphere();
  return current;
}

/**
 * Edit Mode: Extrudes selected triangle faces along their outward normal with side walls.
 */
export function extrudeFaces(
  geo: THREE.BufferGeometry,
  faceIndices: number[],
  distance = 0.28
): THREE.BufferGeometry {
  const work = ensureNonIndexed(geo);
  const pos = work.getAttribute('position');
  const triCount = Math.floor(pos.count / 3);
  const selectedSet = new Set(faceIndices.filter((f) => f >= 0 && f < triCount));
  if (selectedSet.size === 0) return work;

  const outPositions: number[] = [];
  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    outPositions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i0 + 1);
    c.fromBufferAttribute(pos, i0 + 2);

    if (!selectedSet.has(t)) {
      pushTri(a, b, c);
      continue;
    }

    ab.subVectors(b, a);
    ac.subVectors(c, a);
    normal.crossVectors(ab, ac).normalize();

    const a2 = a.clone().addScaledVector(normal, distance);
    const b2 = b.clone().addScaledVector(normal, distance);
    const c2 = c.clone().addScaledVector(normal, distance);

    // Top extruded face
    pushTri(a2, b2, c2);
    // 3 connecting side quads (6 triangles)
    pushTri(a, b, b2);
    pushTri(a, b2, a2);
    pushTri(b, c, c2);
    pushTri(b, c2, b2);
    pushTri(c, a, a2);
    pushTri(c, a2, c2);
  }

  work.dispose();
  const next = new THREE.BufferGeometry();
  next.setAttribute('position', new THREE.Float32BufferAttribute(outPositions, 3));
  next.computeVertexNormals();
  next.computeBoundingBox();
  next.computeBoundingSphere();
  return next;
}

/**
 * Edit Mode: Insets selected triangle faces toward their centroid, connecting border rings.
 */
export function insetFaces(
  geo: THREE.BufferGeometry,
  faceIndices: number[],
  insetAmount = 0.25
): THREE.BufferGeometry {
  const work = ensureNonIndexed(geo);
  const pos = work.getAttribute('position');
  const triCount = Math.floor(pos.count / 3);
  const selectedSet = new Set(faceIndices.filter((f) => f >= 0 && f < triCount));
  if (selectedSet.size === 0) return work;

  const amount = Math.max(0.05, Math.min(0.85, insetAmount));
  const outPositions: number[] = [];
  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    outPositions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const center = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i0 + 1);
    c.fromBufferAttribute(pos, i0 + 2);

    if (!selectedSet.has(t)) {
      pushTri(a, b, c);
      continue;
    }

    center.copy(a).add(b).add(c).divideScalar(3);
    const a2 = a.clone().lerp(center, amount);
    const b2 = b.clone().lerp(center, amount);
    const c2 = c.clone().lerp(center, amount);

    pushTri(a2, b2, c2);
    pushTri(a, b, b2);
    pushTri(a, b2, a2);
    pushTri(b, c, c2);
    pushTri(b, c2, b2);
    pushTri(c, a, a2);
    pushTri(c, a2, c2);
  }

  work.dispose();
  const next = new THREE.BufferGeometry();
  next.setAttribute('position', new THREE.Float32BufferAttribute(outPositions, 3));
  next.computeVertexNormals();
  next.computeBoundingBox();
  next.computeBoundingSphere();
  return next;
}

/**
 * Edit Mode: Flips winding order & normals of all faces.
 */
export function flipNormals(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const work = ensureNonIndexed(geo);
  const pos = work.getAttribute('position');
  for (let i = 0; i < pos.count; i += 3) {
    const bx = pos.getX(i + 1), by = pos.getY(i + 1), bz = pos.getZ(i + 1);
    const cx = pos.getX(i + 2), cy = pos.getY(i + 2), cz = pos.getZ(i + 2);
    pos.setXYZ(i + 1, cx, cy, cz);
    pos.setXYZ(i + 2, bx, by, bz);
  }
  pos.needsUpdate = true;
  work.computeVertexNormals();
  return work;
}

/**
 * Edit Mode: Deletes selected faces from geometry.
 */
export function deleteFaces(
  geo: THREE.BufferGeometry,
  faceIndices: number[]
): THREE.BufferGeometry {
  const work = ensureNonIndexed(geo);
  const pos = work.getAttribute('position');
  const triCount = Math.floor(pos.count / 3);
  const delSet = new Set(faceIndices);
  const outPositions: number[] = [];

  for (let t = 0; t < triCount; t++) {
    if (delSet.has(t)) continue;
    const i0 = t * 3;
    for (let k = 0; k < 3; k++) {
      outPositions.push(pos.getX(i0 + k), pos.getY(i0 + k), pos.getZ(i0 + k));
    }
  }
  if (outPositions.length < 9) return work;

  work.dispose();
  const next = new THREE.BufferGeometry();
  next.setAttribute('position', new THREE.Float32BufferAttribute(outPositions, 3));
  next.computeVertexNormals();
  next.computeBoundingBox();
  next.computeBoundingSphere();
  return next;
}

/**
 * Edit Mode: Translates all vertices matching a given local position (seam-safe).
 */
export function moveVertexCluster(
  geo: THREE.BufferGeometry,
  target: THREE.Vector3,
  delta: THREE.Vector3,
  epsilon = 0.001
): THREE.BufferGeometry {
  const work = ensureNonIndexed(geo);
  const pos = work.getAttribute('position');
  const v = new THREE.Vector3();
  const epsSq = epsilon * epsilon;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    if (v.distanceToSquared(target) <= epsSq) {
      v.add(delta);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
  }
  pos.needsUpdate = true;
  work.computeVertexNormals();
  work.computeBoundingBox();
  work.computeBoundingSphere();
  return work;
}

/**
 * Sculpt Mode: Applies interactive brush deformation in mesh local space.
 * Returns true if any vertex was modified.
 */
export function applySculptBrush(
  geo: THREE.BufferGeometry,
  hitLocal: THREE.Vector3,
  normalLocal: THREE.Vector3,
  brush: SculptBrushType,
  radius: number,
  strength: number
): boolean {
  const pos = geo.getAttribute('position');
  if (!pos || radius <= 0) return false;

  const v = new THREE.Vector3();
  const rSq = radius * radius;
  const affected: number[] = [];
  const avg = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    if (v.distanceToSquared(hitLocal) <= rSq) {
      affected.push(i);
      avg.add(v);
    }
  }
  if (affected.length === 0) return false;
  avg.divideScalar(affected.length);

  const nNorm = normalLocal.clone().normalize();
  const effStrength = strength * 0.085;

  for (let k = 0; k < affected.length; k++) {
    const idx = affected[k];
    v.fromBufferAttribute(pos, idx);
    const dist = v.distanceTo(hitLocal);
    // Smooth cosine falloff
    const falloff = Math.pow(Math.cos((dist / radius) * Math.PI * 0.5), 2);
    const weight = falloff * effStrength;

    switch (brush) {
      case 'draw':
        v.addScaledVector(nNorm, weight);
        break;
      case 'inflate': {
        const vNorm = geo.getAttribute('normal')
          ? new THREE.Vector3().fromBufferAttribute(geo.getAttribute('normal'), idx).normalize()
          : nNorm;
        v.addScaledVector(vNorm, weight);
        break;
      }
      case 'smooth':
        v.lerp(avg, Math.min(0.65, falloff * strength * 0.35));
        break;
      case 'flatten': {
        const signed = v.clone().sub(hitLocal).dot(nNorm);
        v.addScaledVector(nNorm, -signed * Math.min(0.85, falloff * strength * 0.45));
        break;
      }
      case 'pinch': {
        const toCenter = hitLocal.clone().sub(v);
        v.addScaledVector(toCenter, Math.min(0.6, falloff * strength * 0.25));
        break;
      }
      case 'crease': {
        const toCenter = hitLocal.clone().sub(v);
        v.addScaledVector(toCenter, Math.min(0.4, falloff * strength * 0.16));
        v.addScaledVector(nNorm, -weight * 0.9);
        break;
      }
    }
    pos.setXYZ(idx, v.x, v.y, v.z);
  }

  pos.needsUpdate = true;
  computeSmoothWeldedNormals(geo);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return true;
}

/**
 * Computes the Y adjustment needed so the lowest vertex of a geometry sits at y = 0 in local space.
 */
export function computeGroundOffsetY(geo: THREE.BufferGeometry, scaleY = 1): number {
  geo.computeBoundingBox();
  if (!geo.boundingBox) return 0;
  return -geo.boundingBox.min.y * scaleY;
}

/**
 * Returns unique welded vertex positions (for Edit Mode vertex picking overlay).
 */
export function extractUniqueVertices(geo: THREE.BufferGeometry): THREE.Vector3[] {
  const pos = geo.getAttribute('position');
  const seen = new Set<string>();
  const result: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const key = `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(new THREE.Vector3(x, y, z));
    }
  }
  return result;
}
