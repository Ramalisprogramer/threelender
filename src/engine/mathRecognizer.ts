import * as THREE from 'three';
import type { Axis, Vec3 } from '../types/studio';

export type MathShapeKind =
  | 'plane'
  | 'disc'
  | 'box'
  | 'sphere'
  | 'cylinder'
  | 'cone'
  | 'torus'
  | 'polygon'
  | 'lathe';

export interface PlaneShape {
  kind: 'plane';
  axis: Axis;
  width: number;
  depth: number;
  center: Vec3;
}

export interface DiscShape {
  kind: 'disc';
  axis: Axis;
  radiusX: number;
  radiusZ: number;
  segments: number;
  center: Vec3;
}

export interface BoxShape {
  kind: 'box';
  width: number;
  height: number;
  depth: number;
  center: Vec3;
}

export interface SphereShape {
  kind: 'sphere';
  radius: number;
  widthSegments: number;
  heightSegments: number;
  center: Vec3;
}

export interface CylinderShape {
  kind: 'cylinder';
  axis: Axis;
  radiusTop: number;
  radiusBottom: number;
  height: number;
  radialSegments: number;
  heightSegments: number;
  openEnded: boolean;
  center: Vec3;
}

export interface ConeShape {
  kind: 'cone';
  axis: Axis;
  radius: number;
  height: number;
  radialSegments: number;
  heightSegments: number;
  openEnded: boolean;
  center: Vec3;
}

export interface TorusShape {
  kind: 'torus';
  axis: Axis;
  radius: number;
  tube: number;
  radialSegments: number;
  tubularSegments: number;
  center: Vec3;
}

export interface PolygonPlatformShape {
  kind: 'polygon';
  axis: Axis;
  sides: number;
  radius: number;
  height: number;
  center: Vec3;
}

export interface LatheShape {
  kind: 'lathe';
  axis: Axis;
  segments: number;
  profile: [number, number][]; // [radius, height]
  center: Vec3;
}

export type MathShapeDescriptor =
  | PlaneShape
  | DiscShape
  | BoxShape
  | SphereShape
  | CylinderShape
  | ConeShape
  | TorusShape
  | PolygonPlatformShape
  | LatheShape;

export interface MathRecognitionResult {
  shape: MathShapeDescriptor | null;
  confidence: number; // 0..1
  maxError: number;
  meanError: number;
  formulaLabel: string;
  shapeLabel: string;
  rejectedReason?: string;
}

export const MATH_SHAPE_LABELS: Record<MathShapeKind, string> = {
  plane: 'Müstəvi',
  disc: 'Dairə / Ellips',
  box: 'Kub / Prizma',
  sphere: 'Kürə',
  cylinder: 'Silindr (Platforma)',
  cone: 'Konus',
  torus: 'Torus (Halqa)',
  polygon: 'Çoxbucaqlı Platforma',
  lathe: 'Fırlanma Simmetriyası (Lathe)',
};

export function getShapeFormulaLabel(shape: MathShapeDescriptor): string {
  switch (shape.kind) {
    case 'plane':
      return `w=${shape.width}, d=${shape.depth}`;
    case 'disc':
      return shape.radiusX === shape.radiusZ
        ? `x = ${shape.radiusX}·cos(θ), z = ${shape.radiusX}·sin(θ)`
        : `x = ${shape.radiusX}·cos(θ), z = ${shape.radiusZ}·sin(θ)`;
    case 'box':
      return `${shape.width} × ${shape.height} × ${shape.depth}`;
    case 'sphere':
      return `r = ${shape.radius} (sferik koordinat)`;
    case 'cylinder':
      return shape.radiusTop === shape.radiusBottom
        ? `x = ${shape.radiusTop}·cos(θ), z = ${shape.radiusTop}·sin(θ), h=${shape.height}`
        : `r(t) = lerp(${shape.radiusBottom}, ${shape.radiusTop}, t), h=${shape.height}`;
    case 'cone':
      return `r(t) = ${shape.radius}·(1-t), h=${shape.height}`;
    case 'torus':
      return `R=${shape.radius}, r=${shape.tube}`;
    case 'polygon':
      return `${shape.sides}-bucaqlı, r=${shape.radius}, h=${shape.height}`;
    case 'lathe':
      return `Lathe(${shape.profile.length} nöqtə, ${shape.segments} seq.)`;
  }
}

function r4(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const v = Math.round(n * 10000) / 10000;
  return Object.is(v, -0) ? 0 : v;
}

function extractUniquePoints(geo: THREE.BufferGeometry, eps = 1e-4): THREE.Vector3[] {
  const pos = geo.getAttribute('position');
  if (!pos) return [];
  const scale = Math.max(1, Math.round(1 / eps));
  const seen = new Set<string>();
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k = `${Math.round(x * scale)},${Math.round(y * scale)},${Math.round(z * scale)}`;
    if (!seen.has(k)) {
      seen.add(k);
      pts.push(new THREE.Vector3(x, y, z));
    }
  }
  return pts;
}

/** Projects a 3D point into local (u, v, w) where w is along the chosen axis. */
function projectAxis(v: THREE.Vector3, c: THREE.Vector3, axis: Axis): [number, number, number] {
  const dx = v.x - c.x;
  const dy = v.y - c.y;
  const dz = v.z - c.z;
  if (axis === 'y') return [dx, dz, dy];
  if (axis === 'x') return [dy, dz, dx];
  return [dx, dy, dz];
}

function getAxisRotationForNormal(axis: Axis): THREE.Euler {
  if (axis === 'x') return new THREE.Euler(0, 0, -Math.PI / 2);
  if (axis === 'z') return new THREE.Euler(Math.PI / 2, 0, 0);
  return new THREE.Euler(0, 0, 0);
}

/** Counts distinct sorted numeric values separated by at least `gap`. */
function clusterSortedValues(vals: number[], gap: number): number[] {
  if (vals.length === 0) return [];
  const sorted = [...vals].sort((a, b) => a - b);
  const clusters: number[] = [];
  let sum = sorted[0];
  let count = 1;
  let last = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] - last <= gap) {
      sum += sorted[i];
      count += 1;
    } else {
      clusters.push(sum / count);
      sum = sorted[i];
      count = 1;
    }
    last = sorted[i];
  }
  clusters.push(sum / count);
  return clusters;
}

function clusterAngles(angles: number[], gapRad = 0.04): number[] {
  if (angles.length === 0) return [];
  const norm = angles
    .map((a) => {
      const m = a % (Math.PI * 2);
      return m < 0 ? m + Math.PI * 2 : m;
    })
    .sort((a, b) => a - b);

  const clusters = clusterSortedValues(norm, gapRad);
  if (
    clusters.length > 1 &&
    Math.PI * 2 - clusters[clusters.length - 1] + clusters[0] <= gapRad
  ) {
    clusters.pop();
  }
  return clusters;
}

function checkAngularCoverage(angles: number[], bins = 12): number {
  if (angles.length === 0) return 0;
  const filled = new Uint8Array(bins);
  for (const a of angles) {
    let m = a % (Math.PI * 2);
    if (m < 0) m += Math.PI * 2;
    const b = Math.min(bins - 1, Math.floor((m / (Math.PI * 2)) * bins));
    filled[b] = 1;
  }
  let count = 0;
  for (let i = 0; i < bins; i++) count += filled[i];
  return count / bins;
}

/**
 * Generates circular / polygonal prism vertices directly from trigonometric formulas:
 *   x = r * cos(theta), z = r * sin(theta)
 */
export function buildParametricCylinderGeometry(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  radialSegments: number,
  heightSegments = 1,
  openEnded = false
): THREE.BufferGeometry {
  const seg = Math.max(3, Math.round(radialSegments));
  const hSeg = Math.max(1, Math.round(heightSegments));
  const halfH = height / 2;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const slope = (radiusBottom - radiusTop) / Math.max(1e-6, height);

  // Side wall grid generated via x = r * cos(theta), z = r * sin(theta)
  for (let iy = 0; iy <= hSeg; iy++) {
    const v = iy / hSeg;
    const y = halfH - v * height;
    const r = radiusTop + (radiusBottom - radiusTop) * v;
    for (let ix = 0; ix <= seg; ix++) {
      const u = ix / seg;
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      // Match Three.js CylinderGeometry orientation (cos/sin)
      positions.push(r * sinT, y, r * cosT);
      const n = new THREE.Vector3(sinT, slope, cosT).normalize();
      normals.push(n.x, n.y, n.z);
      uvs.push(u, 1 - v);
    }
  }

  const stride = seg + 1;
  for (let iy = 0; iy < hSeg; iy++) {
    for (let ix = 0; ix < seg; ix++) {
      const a = iy * stride + ix;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      if (radiusTop > 1e-6 || iy > 0) {
        indices.push(a, b, d);
      }
      if (radiusBottom > 1e-6 || iy < hSeg - 1) {
        indices.push(b, c, d);
      }
    }
  }

  if (!openEnded) {
    // Top cap
    if (radiusTop > 1e-6) {
      const topCenterIdx = positions.length / 3;
      positions.push(0, halfH, 0);
      normals.push(0, 1, 0);
      uvs.push(0.5, 0.5);
      const ringStart = topCenterIdx + 1;
      for (let ix = 0; ix <= seg; ix++) {
        const theta = (ix / seg) * Math.PI * 2;
        const x = radiusTop * Math.sin(theta);
        const z = radiusTop * Math.cos(theta);
        positions.push(x, halfH, z);
        normals.push(0, 1, 0);
        uvs.push(0.5 + 0.5 * Math.sin(theta), 0.5 + 0.5 * Math.cos(theta));
      }
      for (let ix = 0; ix < seg; ix++) {
        indices.push(topCenterIdx, ringStart + ix, ringStart + ix + 1);
      }
    }
    // Bottom cap
    if (radiusBottom > 1e-6) {
      const botCenterIdx = positions.length / 3;
      positions.push(0, -halfH, 0);
      normals.push(0, -1, 0);
      uvs.push(0.5, 0.5);
      const ringStart = botCenterIdx + 1;
      for (let ix = 0; ix <= seg; ix++) {
        const theta = (ix / seg) * Math.PI * 2;
        const x = radiusBottom * Math.sin(theta);
        const z = radiusBottom * Math.cos(theta);
        positions.push(x, -halfH, z);
        normals.push(0, -1, 0);
        uvs.push(0.5 + 0.5 * Math.sin(theta), 0.5 - 0.5 * Math.cos(theta));
      }
      for (let ix = 0; ix < seg; ix++) {
        indices.push(botCenterIdx, ringStart + ix + 1, ringStart + ix);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Reconstructs a Three.js BufferGeometry directly from a MathShapeDescriptor.
 */
export function reconstructGeometryFromMath(shape: MathShapeDescriptor): THREE.BufferGeometry {
  let geo: THREE.BufferGeometry;

  switch (shape.kind) {
    case 'plane': {
      geo = new THREE.PlaneGeometry(shape.width, shape.depth, 1, 1);
      if (shape.axis === 'y') geo.rotateX(-Math.PI / 2);
      else if (shape.axis === 'x') geo.rotateY(Math.PI / 2);
      break;
    }
    case 'disc': {
      geo = new THREE.CircleGeometry(1, Math.max(8, shape.segments));
      geo.scale(shape.radiusX, shape.radiusZ, 1);
      if (shape.axis === 'y') geo.rotateX(-Math.PI / 2);
      else if (shape.axis === 'x') geo.rotateY(Math.PI / 2);
      break;
    }
    case 'box': {
      geo = new THREE.BoxGeometry(shape.width, shape.height, shape.depth, 1, 1, 1);
      break;
    }
    case 'sphere': {
      geo = new THREE.SphereGeometry(
        shape.radius,
        Math.max(8, shape.widthSegments),
        Math.max(6, shape.heightSegments)
      );
      break;
    }
    case 'cylinder': {
      geo = buildParametricCylinderGeometry(
        shape.radiusTop,
        shape.radiusBottom,
        shape.height,
        shape.radialSegments,
        shape.heightSegments,
        shape.openEnded
      );
      if (shape.axis !== 'y') {
        const rot = getAxisRotationForNormal(shape.axis);
        geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(rot));
      }
      break;
    }
    case 'cone': {
      geo = buildParametricCylinderGeometry(
        0,
        shape.radius,
        shape.height,
        shape.radialSegments,
        shape.heightSegments,
        shape.openEnded
      );
      if (shape.axis !== 'y') {
        const rot = getAxisRotationForNormal(shape.axis);
        geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(rot));
      }
      break;
    }
    case 'polygon': {
      geo = buildParametricCylinderGeometry(
        shape.radius,
        shape.radius,
        shape.height,
        shape.sides,
        1,
        false
      );
      if (shape.axis !== 'y') {
        const rot = getAxisRotationForNormal(shape.axis);
        geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(rot));
      }
      break;
    }
    case 'torus': {
      geo = new THREE.TorusGeometry(
        shape.radius,
        shape.tube,
        Math.max(8, shape.radialSegments),
        Math.max(12, shape.tubularSegments)
      );
      if (shape.axis === 'y') geo.rotateX(-Math.PI / 2);
      else if (shape.axis === 'x') geo.rotateY(Math.PI / 2);
      break;
    }
    case 'lathe': {
      const pts = shape.profile.map(([r, h]) => new THREE.Vector2(Math.max(0, r), h));
      geo = new THREE.LatheGeometry(pts, Math.max(8, shape.segments));
      if (shape.axis !== 'y') {
        const rot = getAxisRotationForNormal(shape.axis);
        geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(rot));
      }
      geo.computeVertexNormals();
      break;
    }
  }

  geo.translate(shape.center[0], shape.center[1], shape.center[2]);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Pure geometric recognition of mathematical 3D primitives and rotational symmetry.
 * Analyzes ONLY actual BufferGeometry vertex positions (never reads object.kind!).
 */
export function recognizeGeometryMath(
  geometry: THREE.BufferGeometry,
  options: { maxError?: number; allowLathe?: boolean } = {}
): MathRecognitionResult {
  const emptyResult = (reason: string): MathRecognitionResult => ({
    shape: null,
    confidence: 0,
    maxError: Infinity,
    meanError: Infinity,
    formulaLabel: '—',
    shapeLabel: 'Sərbəst Mesh',
    rejectedReason: reason,
  });

  const pos = geometry.getAttribute('position');
  if (!pos || pos.count < 3) return emptyResult('Kifayət qədər vertex yoxdur');

  const workBox = new THREE.Box3();
  geometry.computeBoundingBox();
  if (!geometry.boundingBox) return emptyResult('BoundingBox hesablana bilmədi');
  workBox.copy(geometry.boundingBox);

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  workBox.getSize(size);
  workBox.getCenter(center);

  const diag = Math.max(size.length(), 1e-4);
  const tol = Math.max(1e-4, (options.maxError ?? 0.012) * diag);
  const allowLathe = options.allowLathe ?? true;

  const uniquePts = extractUniquePoints(geometry, Math.min(1e-3, diag * 0.0005));
  if (uniquePts.length < 4) return emptyResult('Vertex sayı çox azdır');

  const cVec: Vec3 = [r4(center.x), r4(center.y), r4(center.z)];
  const axes: Axis[] = ['y', 'z', 'x'];

  // Helper to return a match
  const makeMatch = (shape: MathShapeDescriptor, maxErr: number, meanErr: number): MathRecognitionResult => {
    const conf = Math.max(0, Math.min(1, 1 - meanErr / Math.max(tol, 1e-6)));
    return {
      shape,
      confidence: r4(conf),
      maxError: r4(maxErr),
      meanError: r4(meanErr),
      formulaLabel: getShapeFormulaLabel(shape),
      shapeLabel: MATH_SHAPE_LABELS[shape.kind],
    };
  };

  // 1) FLAT SURFACES: Plane or Disc/Ellipse
  const flatThreshold = diag * 0.012;
  let flatAxis: Axis | null = null;
  if (size.y <= flatThreshold && size.x > flatThreshold && size.z > flatThreshold) flatAxis = 'y';
  else if (size.z <= flatThreshold && size.x > flatThreshold && size.y > flatThreshold) flatAxis = 'z';
  else if (size.x <= flatThreshold && size.y > flatThreshold && size.z > flatThreshold) flatAxis = 'x';

  if (flatAxis) {
    const rx = (flatAxis === 'x' ? size.y : size.x) / 2;
    const rz = (flatAxis === 'z' ? size.y : size.z) / 2;

    // Check elliptical disc fit
    let discMaxErr = 0;
    let discSumErr = 0;
    const angles: number[] = [];
    for (const p of uniquePts) {
      const [u, v] = projectAxis(p, center, flatAxis);
      const normR = Math.hypot(u / Math.max(1e-5, rx), v / Math.max(1e-5, rz));
      if (normR < 0.08) continue; // center vertex of CircleGeometry
      const err = Math.abs(normR - 1) * Math.max(rx, rz);
      discMaxErr = Math.max(discMaxErr, err);
      discSumErr += err;
      angles.push(Math.atan2(v, u));
    }
    const boundaryCount = angles.length;
    if (
      boundaryCount >= 8 &&
      discMaxErr <= tol &&
      checkAngularCoverage(angles, 12) >= 0.9
    ) {
      const segs = Math.max(8, Math.min(96, clusterAngles(angles).length));
      const shape: DiscShape = {
        kind: 'disc',
        axis: flatAxis,
        radiusX: r4(rx),
        radiusZ: r4(rz),
        segments: segs,
        center: cVec,
      };
      return makeMatch(shape, discMaxErr, discSumErr / Math.max(1, boundaryCount));
    }

    // Check rectangular plane fit (all vertices lie inside rectangle & all 4 corners hit)
    let hitCorners = 0;
    const corners: [number, number][] = [
      [-rx, -rz],
      [rx, -rz],
      [rx, rz],
      [-rx, rz],
    ];
    for (const [cx, cz] of corners) {
      if (
        uniquePts.some((p) => {
          const [u, v] = projectAxis(p, center, flatAxis!);
          return Math.hypot(u - cx, v - cz) <= tol * 1.5;
        })
      ) {
        hitCorners += 1;
      }
    }
    if (hitCorners === 4) {
      const shape: PlaneShape = {
        kind: 'plane',
        axis: flatAxis,
        width: r4(rx * 2),
        depth: r4(rz * 2),
        center: cVec,
      };
      return makeMatch(shape, 0, 0);
    }
  }

  // 2) BOX / RECTANGULAR PRISM (must hit all 8 corners + every vertex lies on one of the 6 faces)
  const hx = size.x / 2;
  const hy = size.y / 2;
  const hz = size.z / 2;
  if (hx > 1e-4 && hy > 1e-4 && hz > 1e-4) {
    let boxMaxErr = 0;
    let boxSumErr = 0;
    let boxOk = true;
    const faceHits = [0, 0, 0, 0, 0, 0];
    for (const p of uniquePts) {
      const dx = Math.abs(Math.abs(p.x - center.x) - hx);
      const dy = Math.abs(Math.abs(p.y - center.y) - hy);
      const dz = Math.abs(Math.abs(p.z - center.z) - hz);
      const d = Math.min(dx, dy, dz);
      boxMaxErr = Math.max(boxMaxErr, d);
      boxSumErr += d;
      if (d > tol) {
        boxOk = false;
        break;
      }
      if (dx <= tol) faceHits[p.x >= center.x ? 0 : 1] += 1;
      if (dy <= tol) faceHits[p.y >= center.y ? 2 : 3] += 1;
      if (dz <= tol) faceHits[p.z >= center.z ? 4 : 5] += 1;
    }
    if (boxOk && faceHits.every((c) => c >= 4)) {
      // Crucial: cylinders, gears, and arches never possess all 8 corners of their AABB
      let cornerHits = 0;
      const cornerTol = Math.max(tol * 1.6, diag * 0.015);
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const cx = center.x + sx * hx;
            const cy = center.y + sy * hy;
            const cz = center.z + sz * hz;
            if (
              uniquePts.some(
                (p) => Math.hypot(p.x - cx, p.y - cy, p.z - cz) <= cornerTol
              )
            ) {
              cornerHits += 1;
            }
          }
        }
      }
      if (cornerHits === 8) {
        const shape: BoxShape = {
          kind: 'box',
          width: r4(size.x),
          height: r4(size.y),
          depth: r4(size.z),
          center: cVec,
        };
        return makeMatch(shape, boxMaxErr, boxSumErr / uniquePts.length);
      }
    }
  }

  // 3) SPHERE (constant distance from center)
  {
    const radii = uniquePts.map((p) => p.distanceTo(center));
    const meanR = radii.reduce((a, b) => a + b, 0) / radii.length;
    if (meanR > 1e-4 && Math.max(hx, hy, hz) / Math.min(hx, hy, hz) < 1.06) {
      let maxErr = 0;
      let sumErr = 0;
      for (const r of radii) {
        const e = Math.abs(r - meanR);
        maxErr = Math.max(maxErr, e);
        sumErr += e;
      }
      if (maxErr <= tol && uniquePts.length >= 16) {
        const eqAngles: number[] = [];
        const ys: number[] = [];
        for (const p of uniquePts) {
          ys.push(p.y - center.y);
          const rho = Math.hypot(p.x - center.x, p.z - center.z);
          if (rho > meanR * 0.25) eqAngles.push(Math.atan2(p.z - center.z, p.x - center.x));
        }
        const widthSegs = Math.max(12, Math.min(64, clusterAngles(eqAngles, 0.02).length || 24));
        const heightSegs = Math.max(
          8,
          Math.min(48, Math.max(1, clusterSortedValues(ys, diag * 0.004).length - 1))
        );
        const shape: SphereShape = {
          kind: 'sphere',
          radius: r4(meanR),
          widthSegments: widthSegs,
          heightSegments: heightSegs,
          center: cVec,
        };
        return makeMatch(shape, maxErr, sumErr / uniquePts.length);
      }
    }
  }

  // 4) CYLINDER / CONE / POLYGONAL PLATFORM (axis-aligned check across y, z, x)
  for (const axis of axes) {
    const height = axis === 'y' ? size.y : axis === 'x' ? size.x : size.z;
    const halfH = height / 2;
    if (height < 1e-4) continue;

    const topRadii: number[] = [];
    const botRadii: number[] = [];
    const sideSamples: { r: number; t: number; angle: number; w: number }[] = [];
    let hasTopCenter = false;
    let hasBotCenter = false;
    let capInteriorOutlier = false;

    for (const p of uniquePts) {
      const [u, v, w] = projectAxis(p, center, axis);
      const r = Math.hypot(u, v);
      const angle = Math.atan2(v, u);
      const t = (w + halfH) / height; // 0 = bottom, 1 = top

      if (Math.abs(w - halfH) <= tol) {
        if (r <= tol * 1.2) hasTopCenter = true;
        else topRadii.push(r);
      } else if (Math.abs(w + halfH) <= tol) {
        if (r <= tol * 1.2) hasBotCenter = true;
        else botRadii.push(r);
      } else {
        sideSamples.push({ r, t, angle, w });
      }
    }

    if (topRadii.length < 3 && botRadii.length < 3 && sideSamples.length < 6) continue;

    const avgOf = (arr: number[]) =>
      arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;

    // Estimate rTop and rBottom from outer ring max (protects against bevels/rings)
    const rTopEst = topRadii.length > 0 ? Math.max(...topRadii) : hasTopCenter ? 0 : -1;
    const rBotEst = botRadii.length > 0 ? Math.max(...botRadii) : hasBotCenter ? 0 : -1;
    if (rTopEst < 0 && rBotEst < 0) continue;

    const rTop = rTopEst >= 0 ? rTopEst : rBotEst;
    const rBot = rBotEst >= 0 ? rBotEst : rTopEst;

    // Verify top/bot rim radii are uniform (ignore center points)
    let maxErr = 0;
    let sumErr = 0;
    let count = 0;

    for (const r of topRadii) {
      const e = Math.abs(r - rTop);
      if (e > tol) {
        capInteriorOutlier = true;
        break;
      }
      maxErr = Math.max(maxErr, e);
      sumErr += e;
      count += 1;
    }
    if (capInteriorOutlier) continue;

    for (const r of botRadii) {
      const e = Math.abs(r - rBot);
      if (e > tol) {
        capInteriorOutlier = true;
        break;
      }
      maxErr = Math.max(maxErr, e);
      sumErr += e;
      count += 1;
    }
    if (capInteriorOutlier) continue;

    const sideAngles: number[] = [];
    const sideHeights: number[] = [];
    let sideFailed = false;
    for (const s of sideSamples) {
      const expectedR = rBot + (rTop - rBot) * s.t;
      const e = Math.abs(s.r - expectedR);
      if (e > tol) {
        sideFailed = true;
        break;
      }
      maxErr = Math.max(maxErr, e);
      sumErr += e;
      count += 1;
      sideAngles.push(s.angle);
      sideHeights.push(s.w);
    }
    if (sideFailed || count === 0) continue;

    // Collect full angular ring
    const allRimAngles: number[] = [...sideAngles];
    for (const p of uniquePts) {
      const [u, v] = projectAxis(p, center, axis);
      if (Math.hypot(u, v) > tol * 1.5) allRimAngles.push(Math.atan2(v, u));
    }
    const coverage = checkAngularCoverage(allRimAngles, 10);
    const clusteredAngles = clusterAngles(allRimAngles, 0.035);
    const segs = clusteredAngles.length;

    if (segs < 3 || coverage < (segs <= 8 ? 0.5 : 0.88)) continue;

    const hLevels = clusterSortedValues([-halfH, ...sideHeights, halfH], height * 0.02);
    const heightSegs = Math.max(1, hLevels.length - 1);
    const openEnded = !hasTopCenter && !hasBotCenter && (rTop > tol || rBot > tol);

    // Check cone vs polygon vs cylinder
    const minR = Math.min(rTop, rBot);
    const maxR = Math.max(rTop, rBot);
    if (maxR < 1e-4) continue;

    const isCone = minR <= Math.max(tol, maxR * 0.02);
    if (isCone) {
      const shape: ConeShape = {
        kind: 'cone',
        axis,
        radius: r4(maxR),
        height: r4(height),
        radialSegments: Math.max(8, Math.min(96, segs)),
        heightSegments: heightSegs,
        openEnded,
        center: cVec,
      };
      return makeMatch(shape, maxErr, sumErr / count);
    }

    const rDiff = Math.abs(rTop - rBot);
    if (segs <= 10 && rDiff <= tol) {
      const shape: PolygonPlatformShape = {
        kind: 'polygon',
        axis,
        sides: segs,
        radius: r4(avgOf([rTop, rBot])),
        height: r4(height),
        center: cVec,
      };
      return makeMatch(shape, maxErr, sumErr / count);
    }

    const shape: CylinderShape = {
      kind: 'cylinder',
      axis,
      radiusTop: r4(rTop),
      radiusBottom: r4(rBot),
      height: r4(height),
      radialSegments: Math.max(8, Math.min(128, segs)),
      heightSegments: heightSegs,
      openEnded,
      center: cVec,
    };
    return makeMatch(shape, maxErr, sumErr / count);
  }

  // 5) TORUS (axis-aligned check across z, y, x)
  for (const axis of axes) {
    const rhos: number[] = [];
    const ws: number[] = [];
    const ringAngles: number[] = [];
    for (const p of uniquePts) {
      const [u, v, w] = projectAxis(p, center, axis);
      rhos.push(Math.hypot(u, v));
      ws.push(w);
      ringAngles.push(Math.atan2(v, u));
    }
    const minRho = Math.min(...rhos);
    const maxRho = Math.max(...rhos);
    const R = (minRho + maxRho) / 2;
    if (R < diag * 0.1 || maxRho - minRho < diag * 0.05) continue;

    // Check minor radius r = sqrt((rho - R)^2 + w^2)
    const minorRadii: number[] = [];
    const tubeAngles: number[] = [];
    for (let i = 0; i < rhos.length; i++) {
      const dr = rhos[i] - R;
      const dw = ws[i];
      minorRadii.push(Math.hypot(dr, dw));
      tubeAngles.push(Math.atan2(dw, dr));
    }
    const rMean = minorRadii.reduce((a, b) => a + b, 0) / minorRadii.length;
    if (rMean <= 1e-4 || rMean >= R * 0.98) continue;

    let maxErr = 0;
    let sumErr = 0;
    let ok = true;
    for (const mr of minorRadii) {
      const e = Math.abs(mr - rMean);
      maxErr = Math.max(maxErr, e);
      sumErr += e;
      if (e > tol) {
        ok = false;
        break;
      }
    }
    if (
      ok &&
      checkAngularCoverage(ringAngles, 12) >= 0.9 &&
      checkAngularCoverage(tubeAngles, 8) >= 0.85
    ) {
      const tubSegs = Math.max(12, Math.min(128, clusterAngles(ringAngles, 0.04).length));
      const radSegs = Math.max(8, Math.min(64, clusterAngles(tubeAngles, 0.05).length));
      const shape: TorusShape = {
        kind: 'torus',
        axis,
        radius: r4(R),
        tube: r4(rMean),
        radialSegments: radSegs,
        tubularSegments: tubSegs,
        center: cVec,
      };
      return makeMatch(shape, maxErr, sumErr / minorRadii.length);
    }
  }

  // 6) ROTATIONAL SYMMETRY / LATHE PROFILE (handles both solid & hollow vessels like vases)
  if (allowLathe && uniquePts.length >= 24) {
    for (const axis of axes) {
      const height = axis === 'y' ? size.y : axis === 'x' ? size.x : size.z;
      const wVals = uniquePts.map((p) => projectAxis(p, center, axis)[2]);
      const levels = clusterSortedValues(wVals, Math.max(1e-4, height * 0.008));
      if (levels.length < 4 || levels.length > 48) continue;

      const levelPts: { h: number; pts: { r: number; angle: number }[] }[] = levels.map((h) => ({
        h,
        pts: [],
      }));

      for (const p of uniquePts) {
        const [u, v, w] = projectAxis(p, center, axis);
        const r = Math.hypot(u, v);
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < levels.length; i++) {
          const d = Math.abs(w - levels[i]);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        levelPts[bestIdx].pts.push({ r, angle: Math.atan2(v, u) });
      }

      let latheOk = true;
      let maxErr = 0;
      let sumErr = 0;
      let count = 0;
      let segEstimate = 0;
      const outerProfile: [number, number][] = [];
      const innerProfile: [number, number][] = [];

      for (const lvl of levelPts) {
        if (lvl.pts.length === 0) continue;
        // Cluster concentric rings at this height (1 for solid, up to 2 for hollow vessel walls)
        const rVals = lvl.pts.map((pt) => pt.r);
        const ringCenters = clusterSortedValues(rVals, Math.max(tol * 2, height * 0.015));
        if (ringCenters.length > 2) {
          latheOk = false;
          break;
        }
        const rings: { rCenter: number; radii: number[]; angles: number[] }[] = ringCenters.map(
          (rc) => ({ rCenter: rc, radii: [], angles: [] })
        );
        for (const pt of lvl.pts) {
          let b = 0;
          let bd = Infinity;
          for (let i = 0; i < ringCenters.length; i++) {
            const d = Math.abs(pt.r - ringCenters[i]);
            if (d < bd) {
              bd = d;
              b = i;
            }
          }
          rings[b].radii.push(pt.r);
          if (pt.r > tol * 2) rings[b].angles.push(pt.angle);
        }

        // Validate every concentric ring is circular & full 360°
        for (const ring of rings) {
          const rMean = ring.radii.reduce((a, b) => a + b, 0) / ring.radii.length;
          if (rMean > tol * 2) {
            if (ring.angles.length < 8 || checkAngularCoverage(ring.angles, 10) < 0.85) {
              latheOk = false;
              break;
            }
            segEstimate = Math.max(segEstimate, clusterAngles(ring.angles, 0.05).length);
          }
          for (const rv of ring.radii) {
            const e = Math.abs(rv - rMean);
            if (e > tol) {
              latheOk = false;
              break;
            }
            maxErr = Math.max(maxErr, e);
            sumErr += e;
            count += 1;
          }
          if (!latheOk) break;
        }
        if (!latheOk) break;

        if (rings.length === 1) {
          const rm = rings[0].radii.reduce((a, b) => a + b, 0) / rings[0].radii.length;
          outerProfile.push([r4(rm), r4(lvl.h)]);
        } else {
          // Outer ring has larger radius, inner ring has smaller radius
          const r0 = rings[0].radii.reduce((a, b) => a + b, 0) / rings[0].radii.length;
          const r1 = rings[1].radii.reduce((a, b) => a + b, 0) / rings[1].radii.length;
          outerProfile.push([r4(Math.max(r0, r1)), r4(lvl.h)]);
          innerProfile.push([r4(Math.min(r0, r1)), r4(lvl.h)]);
        }
      }

      if (latheOk && outerProfile.length + innerProfile.length >= 4 && count > 0) {
        // Ascending outer wall, then descending inner wall if hollow
        const profile: [number, number][] = [
          ...outerProfile,
          ...innerProfile.reverse(),
        ];
        const shape: LatheShape = {
          kind: 'lathe',
          axis,
          segments: Math.max(12, Math.min(96, segEstimate || 32)),
          profile,
          center: cVec,
        };
        return makeMatch(shape, maxErr, sumErr / count);
      }
    }
  }

  return emptyResult('Həndəsə standart riyazi formaya uyğun gəlmir — təhlükəsiz mesh optimallaşdırması tətbiq edildi');
}

/**
 * Emits compact, readable, formula-based Three.js geometry generator lines for a recognized shape.
 */
export function emitMathGeneratorCode(shape: MathShapeDescriptor, geoVar: string): string[] {
  const lines: string[] = [];
  const cx = shape.center[0];
  const cy = shape.center[1];
  const cz = shape.center[2];
  const needsTranslate = Math.abs(cx) > 1e-4 || Math.abs(cy) > 1e-4 || Math.abs(cz) > 1e-4;

  switch (shape.kind) {
    case 'plane':
      lines.push(`  const ${geoVar} = new THREE.PlaneGeometry(${shape.width}, ${shape.depth}, 1, 1);`);
      if (shape.axis === 'y') lines.push(`  ${geoVar}.rotateX(-Math.PI / 2);`);
      else if (shape.axis === 'x') lines.push(`  ${geoVar}.rotateY(Math.PI / 2);`);
      break;
    case 'disc':
      lines.push(`  // Dairəvi / Elliptik formula: x = rX·cos(θ), z = rZ·sin(θ)`);
      lines.push(`  const ${geoVar} = new THREE.CircleGeometry(1, ${shape.segments});`);
      lines.push(`  ${geoVar}.scale(${shape.radiusX}, ${shape.radiusZ}, 1);`);
      if (shape.axis === 'y') lines.push(`  ${geoVar}.rotateX(-Math.PI / 2);`);
      else if (shape.axis === 'x') lines.push(`  ${geoVar}.rotateY(Math.PI / 2);`);
      break;
    case 'box':
      lines.push(`  const ${geoVar} = new THREE.BoxGeometry(${shape.width}, ${shape.height}, ${shape.depth});`);
      break;
    case 'sphere':
      lines.push(`  // Sferik formula: r = ${shape.radius}`);
      lines.push(`  const ${geoVar} = new THREE.SphereGeometry(${shape.radius}, ${shape.widthSegments}, ${shape.heightSegments});`);
      break;
    case 'cylinder':
      lines.push(`  // Riyazi dairəvi platforma / silindr: x = r·cos(θ), z = r·sin(θ)`);
      lines.push(
        `  const ${geoVar} = buildCircularPrism(${shape.radiusTop}, ${shape.radiusBottom}, ${shape.height}, ${shape.radialSegments}, ${shape.heightSegments}, ${shape.openEnded});`
      );
      if (shape.axis === 'x') lines.push(`  ${geoVar}.rotateZ(-Math.PI / 2);`);
      else if (shape.axis === 'z') lines.push(`  ${geoVar}.rotateX(Math.PI / 2);`);
      break;
    case 'cone':
      lines.push(`  // Konus: x = r(t)·cos(θ), z = r(t)·sin(θ)`);
      lines.push(
        `  const ${geoVar} = buildCircularPrism(0, ${shape.radius}, ${shape.height}, ${shape.radialSegments}, ${shape.heightSegments}, ${shape.openEnded});`
      );
      if (shape.axis === 'x') lines.push(`  ${geoVar}.rotateZ(-Math.PI / 2);`);
      else if (shape.axis === 'z') lines.push(`  ${geoVar}.rotateX(Math.PI / 2);`);
      break;
    case 'polygon':
      lines.push(`  // ${shape.sides}-bucaqlı platforma: x = ${shape.radius}·cos(θ), z = ${shape.radius}·sin(θ)`);
      lines.push(`  const ${geoVar} = buildCircularPrism(${shape.radius}, ${shape.radius}, ${shape.height}, ${shape.sides}, 1, false);`);
      if (shape.axis === 'x') lines.push(`  ${geoVar}.rotateZ(-Math.PI / 2);`);
      else if (shape.axis === 'z') lines.push(`  ${geoVar}.rotateX(Math.PI / 2);`);
      break;
    case 'torus':
      lines.push(`  // Torus: ((R + r·cos(φ))·cos(θ), (R + r·cos(φ))·sin(θ), r·sin(φ))`);
      lines.push(
        `  const ${geoVar} = new THREE.TorusGeometry(${shape.radius}, ${shape.tube}, ${shape.radialSegments}, ${shape.tubularSegments});`
      );
      if (shape.axis === 'y') lines.push(`  ${geoVar}.rotateX(-Math.PI / 2);`);
      else if (shape.axis === 'x') lines.push(`  ${geoVar}.rotateY(Math.PI / 2);`);
      break;
    case 'lathe': {
      const profileLiteral = shape.profile.map(([r, h]) => `[${r}, ${h}]`).join(', ');
      lines.push(`  // Fırlanma simmetriyalı profil (Lathe)`);
      lines.push(
        `  const ${geoVar} = new THREE.LatheGeometry([${profileLiteral}].map(([r, h]) => new THREE.Vector2(r, h)), ${shape.segments});`
      );
      if (shape.axis === 'x') lines.push(`  ${geoVar}.rotateZ(-Math.PI / 2);`);
      else if (shape.axis === 'z') lines.push(`  ${geoVar}.rotateX(Math.PI / 2);`);
      break;
    }
  }

  if (needsTranslate) {
    lines.push(`  ${geoVar}.translate(${cx}, ${cy}, ${cz});`);
  }
  return lines;
}

/** Shared JS/TS helper emitted once at the top of optimized code when any cylinder/cone/polygon exists. */
export function emitCircularPrismHelper(isTs: boolean): string[] {
  if (isTs) {
    return [
      `function buildCircularPrism(radiusTop: number, radiusBottom: number, height: number, radialSegments: number, heightSegments = 1, openEnded = false): THREE.BufferGeometry {`,
      `  const seg = Math.max(3, Math.round(radialSegments));`,
      `  const hSeg = Math.max(1, Math.round(heightSegments));`,
      `  const halfH = height / 2;`,
      `  const positions: number[] = [];`,
      `  const normals: number[] = [];`,
      `  const uvs: number[] = [];`,
      `  const indices: number[] = [];`,
      `  const slope = (radiusBottom - radiusTop) / Math.max(1e-6, height);`,
      `  for (let iy = 0; iy <= hSeg; iy++) {`,
      `    const v = iy / hSeg;`,
      `    const y = halfH - v * height;`,
      `    const r = radiusTop + (radiusBottom - radiusTop) * v;`,
      `    for (let ix = 0; ix <= seg; ix++) {`,
      `      const u = ix / seg;`,
      `      const theta = u * Math.PI * 2;`,
      `      const x = r * Math.cos(theta);`,
      `      const z = r * Math.sin(theta);`,
      `      positions.push(x, y, z);`,
      `      const nLen = Math.hypot(Math.cos(theta), slope, Math.sin(theta)) || 1;`,
      `      normals.push(Math.cos(theta) / nLen, slope / nLen, Math.sin(theta) / nLen);`,
      `      uvs.push(u, 1 - v);`,
      `    }`,
      `  }`,
      `  const stride = seg + 1;`,
      `  for (let iy = 0; iy < hSeg; iy++) {`,
      `    for (let ix = 0; ix < seg; ix++) {`,
      `      const a = iy * stride + ix, b = a + stride, c = b + 1, d = a + 1;`,
      `      if (radiusTop > 1e-6 || iy > 0) indices.push(a, d, b);`,
      `      if (radiusBottom > 1e-6 || iy < hSeg - 1) indices.push(b, d, c);`,
      `    }`,
      `  }`,
      `  if (!openEnded) {`,
      `    if (radiusTop > 1e-6) {`,
      `      const cIdx = positions.length / 3; positions.push(0, halfH, 0); normals.push(0, 1, 0); uvs.push(0.5, 0.5);`,
      `      for (let ix = 0; ix <= seg; ix++) { const th = (ix / seg) * Math.PI * 2; positions.push(radiusTop * Math.cos(th), halfH, radiusTop * Math.sin(th)); normals.push(0, 1, 0); uvs.push(0.5 + 0.5 * Math.cos(th), 0.5 + 0.5 * Math.sin(th)); }`,
      `      for (let ix = 0; ix < seg; ix++) indices.push(cIdx, cIdx + 1 + ix + 1, cIdx + 1 + ix);`,
      `    }`,
      `    if (radiusBottom > 1e-6) {`,
      `      const cIdx = positions.length / 3; positions.push(0, -halfH, 0); normals.push(0, -1, 0); uvs.push(0.5, 0.5);`,
      `      for (let ix = 0; ix <= seg; ix++) { const th = (ix / seg) * Math.PI * 2; positions.push(radiusBottom * Math.cos(th), -halfH, radiusBottom * Math.sin(th)); normals.push(0, -1, 0); uvs.push(0.5 + 0.5 * Math.cos(th), 0.5 - 0.5 * Math.sin(th)); }`,
      `      for (let ix = 0; ix < seg; ix++) indices.push(cIdx, cIdx + 1 + ix, cIdx + 1 + ix + 1);`,
      `    }`,
      `  }`,
      `  const geo = new THREE.BufferGeometry();`,
      `  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));`,
      `  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));`,
      `  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));`,
      `  geo.setIndex(indices);`,
      `  return geo;`,
      `}`,
      ``,
    ];
  }

  return [
    `function buildCircularPrism(radiusTop, radiusBottom, height, radialSegments, heightSegments = 1, openEnded = false) {`,
    `  const seg = Math.max(3, Math.round(radialSegments));`,
    `  const hSeg = Math.max(1, Math.round(heightSegments));`,
    `  const halfH = height / 2;`,
    `  const positions = [], normals = [], uvs = [], indices = [];`,
    `  const slope = (radiusBottom - radiusTop) / Math.max(1e-6, height);`,
    `  for (let iy = 0; iy <= hSeg; iy++) {`,
    `    const v = iy / hSeg, y = halfH - v * height, r = radiusTop + (radiusBottom - radiusTop) * v;`,
    `    for (let ix = 0; ix <= seg; ix++) {`,
    `      const u = ix / seg, theta = u * Math.PI * 2;`,
    `      const cosT = Math.cos(theta), sinT = Math.sin(theta);`,
    `      positions.push(r * cosT, y, r * sinT);`,
    `      const nLen = Math.hypot(cosT, slope, sinT) || 1;`,
    `      normals.push(cosT / nLen, slope / nLen, sinT / nLen);`,
    `      uvs.push(u, 1 - v);`,
    `    }`,
    `  }`,
    `  const stride = seg + 1;`,
    `  for (let iy = 0; iy < hSeg; iy++) {`,
    `    for (let ix = 0; ix < seg; ix++) {`,
    `      const a = iy * stride + ix, b = a + stride, c = b + 1, d = a + 1;`,
    `      if (radiusTop > 1e-6 || iy > 0) indices.push(a, d, b);`,
    `      if (radiusBottom > 1e-6 || iy < hSeg - 1) indices.push(b, d, c);`,
    `    }`,
    `  }`,
    `  if (!openEnded) {`,
    `    if (radiusTop > 1e-6) {`,
    `      const cIdx = positions.length / 3; positions.push(0, halfH, 0); normals.push(0, 1, 0); uvs.push(0.5, 0.5);`,
    `      for (let ix = 0; ix <= seg; ix++) { const th = (ix / seg) * Math.PI * 2; positions.push(radiusTop * Math.cos(th), halfH, radiusTop * Math.sin(th)); normals.push(0, 1, 0); uvs.push(0.5 + 0.5 * Math.cos(th), 0.5 + 0.5 * Math.sin(th)); }`,
    `      for (let ix = 0; ix < seg; ix++) indices.push(cIdx, cIdx + 1 + ix + 1, cIdx + 1 + ix);`,
    `    }`,
    `    if (radiusBottom > 1e-6) {`,
    `      const cIdx = positions.length / 3; positions.push(0, -halfH, 0); normals.push(0, -1, 0); uvs.push(0.5, 0.5);`,
    `      for (let ix = 0; ix <= seg; ix++) { const th = (ix / seg) * Math.PI * 2; positions.push(radiusBottom * Math.cos(th), -halfH, radiusBottom * Math.sin(th)); normals.push(0, -1, 0); uvs.push(0.5 + 0.5 * Math.cos(th), 0.5 - 0.5 * Math.sin(th)); }`,
    `      for (let ix = 0; ix < seg; ix++) indices.push(cIdx, cIdx + 1 + ix, cIdx + 1 + ix + 1);`,
    `    }`,
    `  }`,
    `  const geo = new THREE.BufferGeometry();`,
    `  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));`,
    `  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));`,
    `  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));`,
    `  geo.setIndex(indices);`,
    `  return geo;`,
    `}`,
    ``,
  ];
}
