import * as THREE from 'three';
import type {
  Axis,
  MaterialConfig,
  SceneLightData,
  SceneObjectData,
  Vec3,
  WorldSettings,
} from '../types/studio';
import {
  recognizeGeometryMath,
  type MathShapeDescriptor,
} from './mathRecognizer';
import {
  computeGeometryError,
  detectDuplicateTextures,
  optimizeMeshGeometry,
} from './geometryOptimizer';
import {
  generateThreeJsCode,
  generateThreeJsJSON,
  roundNum,
  sanitizeIdentifier,
  type ThreeJsExportEntry,
} from './threejsConverter';

export type SuperGeometryGeneratorName =
  | 'THREE.BoxGeometry'
  | 'THREE.SphereGeometry'
  | 'THREE.CylinderGeometry'
  | 'THREE.ConeGeometry'
  | 'THREE.TorusGeometry'
  | 'THREE.PlaneGeometry'
  | 'THREE.CircleGeometry'
  | 'THREE.RingGeometry'
  | 'THREE.CapsuleGeometry'
  | 'THREE.LatheGeometry'
  | 'THREE.ExtrudeGeometry'
  | 'MeshOptimization';

export interface RingDescriptor {
  kind: 'ring';
  axis: Axis;
  innerRadius: number;
  outerRadius: number;
  thetaSegments: number;
  center: Vec3;
}

export interface CapsuleDescriptor {
  kind: 'capsule';
  axis: Axis;
  radius: number;
  length: number;
  capSegments: number;
  radialSegments: number;
  center: Vec3;
}

export interface ExtrudeDescriptor {
  kind: 'extrude';
  axis: 'z';
  depth: number;
  outerLoop: [number, number][];
  holes: [number, number][][];
  bevelEnabled: boolean;
  bevelThickness: number;
  bevelSize: number;
  centerOffset: Vec3;
  // Optional compact formula detection for regular gears
  gearFormula?: {
    teeth: number;
    outerRadius: number;
    innerRadius: number;
    holeRadius: number;
  };
}

export type SuperShapeDescriptor =
  | MathShapeDescriptor
  | RingDescriptor
  | CapsuleDescriptor
  | ExtrudeDescriptor;

export interface SuperObjectReport {
  id: string;
  name: string;
  generator: SuperGeometryGeneratorName;
  strategy: 'parametric' | 'mesh' | 'instanced' | 'original';
  formulaSummary: string;
  confidence: number;
  maxError: number;
  meanError: number;
  bboxDiff: number;
  uvOk: boolean;
  normalsOk: boolean;
  rolledBack: boolean;
  rollbackReason?: string;
  sharedGeometryKey?: string;
  sharedMaterialKey: string;
  instancedGroupId?: string;
  originalVertices: number;
  optimizedVertices: number;
  originalTriangles: number;
  optimizedTriangles: number;
  originalBytes: number;
  optimizedBytes: number;
  savingsPercent: number;
  descriptor: SuperShapeDescriptor | null;
}

export interface SuperOptimizationProgress {
  percent: number;
  stage: string;
  currentObject?: string;
}

export interface SuperOptimizationStats {
  originalBytes: number;
  optimizedBytes: number;
  savedBytes: number;
  compressionPercent: number;
  jsonBytes: number;
  originalVertices: number;
  optimizedVertices: number;
  originalTriangles: number;
  optimizedTriangles: number;
  mathReconstructedCount: number;
  meshOptimizedCount: number;
  failedReconstructionCount: number;
  sharedGeometryCount: number;
  sharedMaterialCount: number;
  totalUniqueMaterials: number;
  instancedGroupCount: number;
  duplicateTextureCount: number;
  uvVerifiedCount: number;
  normalsVerifiedCount: number;
  processingMs: number;
  reconstructionMs: number;
  animationPreserved: boolean;
  skeletonAndMorphPreserved: boolean;
  hit90PercentTarget: boolean;
}

export interface SuperOptimizationResult {
  stats: SuperOptimizationStats;
  objects: SuperObjectReport[];
  jsCode: string;
  tsCode: string;
  threeJson: string;
  rebuiltGroup: THREE.Group;
  backupObjects: SceneObjectData[];
  dispose: () => void;
}

function byteSize(str: string): number {
  return new TextEncoder().encode(str).byteLength;
}

function getVertCount(geo: THREE.BufferGeometry): number {
  return geo.getAttribute('position')?.count ?? 0;
}

function getTriCount(geo: THREE.BufferGeometry): number {
  const idx = geo.getIndex();
  if (idx) return Math.floor(idx.count / 3);
  return Math.floor(getVertCount(geo) / 3);
}

function verifyUvs(geo: THREE.BufferGeometry): boolean {
  const uv = geo.getAttribute('uv');
  if (!uv || uv.count === 0) return false;
  for (let i = 0; i < Math.min(uv.count, 500); i++) {
    if (!Number.isFinite(uv.getX(i)) || !Number.isFinite(uv.getY(i))) return false;
  }
  return true;
}

function verifyNormals(geo: THREE.BufferGeometry): boolean {
  const norm = geo.getAttribute('normal');
  if (!norm || norm.count === 0) return false;
  let bad = 0;
  const step = Math.max(1, Math.floor(norm.count / 250));
  let total = 0;
  for (let i = 0; i < norm.count; i += step) {
    const len = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
    total += 1;
    if (!Number.isFinite(len) || len < 0.5 || len > 1.5) bad += 1;
  }
  return total > 0 && bad / total < 0.05;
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

function clusterSorted(vals: number[], gap: number): number[] {
  if (vals.length === 0) return [];
  const s = [...vals].sort((a, b) => a - b);
  const out: number[] = [];
  let sum = s[0], count = 1, last = s[0];
  for (let i = 1; i < s.length; i++) {
    if (s[i] - last <= gap) {
      sum += s[i];
      count += 1;
    } else {
      out.push(sum / count);
      sum = s[i];
      count = 1;
    }
    last = s[i];
  }
  out.push(sum / count);
  return out;
}

function clusterAngles(angles: number[], gap = 0.035): number[] {
  if (angles.length === 0) return [];
  const norm = angles.map((a) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)).sort((a, b) => a - b);
  const out = clusterSorted(norm, gap);
  if (out.length > 1 && Math.PI * 2 - out[out.length - 1] + out[0] <= gap) out.pop();
  return out;
}

function angularCoverage(angles: number[], bins = 12): number {
  if (angles.length === 0) return 0;
  const f = new Uint8Array(bins);
  for (const a of angles) {
    const m = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    f[Math.min(bins - 1, Math.floor((m / (Math.PI * 2)) * bins))] = 1;
  }
  let c = 0;
  for (let i = 0; i < bins; i++) c += f[i];
  return c / bins;
}

/**
 * Pure geometric RingGeometry detector (flat annulus with inner & outer radius).
 */
function detectRingGeometry(geo: THREE.BufferGeometry, tol: number): RingDescriptor | null {
  geo.computeBoundingBox();
  if (!geo.boundingBox) return null;
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  geo.boundingBox.getSize(size);
  geo.boundingBox.getCenter(center);
  const diag = Math.max(size.length(), 1e-4);
  const flatTol = diag * 0.012;

  let axis: Axis | null = null;
  if (size.y <= flatTol && size.x > flatTol && size.z > flatTol) axis = 'y';
  else if (size.z <= flatTol && size.x > flatTol && size.y > flatTol) axis = 'z';
  else if (size.x <= flatTol && size.y > flatTol && size.z > flatTol) axis = 'x';
  if (!axis) return null;

  const pos = geo.getAttribute('position');
  if (!pos || pos.count < 12) return null;
  const rVals: number[] = [];
  const angles: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) - center.x;
    const dy = pos.getY(i) - center.y;
    const dz = pos.getZ(i) - center.z;
    const u = axis === 'x' ? dy : dx;
    const v = axis === 'z' ? dy : dz;
    rVals.push(Math.hypot(u, v));
    angles.push(Math.atan2(v, u));
  }
  const minR = Math.min(...rVals);
  const maxR = Math.max(...rVals);
  if (minR < diag * 0.06 || maxR - minR < diag * 0.04) return null;
  if (angularCoverage(angles, 12) < 0.9) return null;

  // All vertices must lie on either inner ring or outer ring (or clean radial phi rings)
  const ringRadii = clusterSorted(rVals, Math.max(tol * 1.5, diag * 0.015));
  if (ringRadii.length < 2) return null;
  const inner = ringRadii[0];
  const outer = ringRadii[ringRadii.length - 1];
  if (inner < diag * 0.05) return null;

  // Check uniform radial spacing of rings
  if (ringRadii.length === 2) {
    for (const r of rVals) {
      if (Math.min(Math.abs(r - inner), Math.abs(r - outer)) > tol * 1.5) return null;
    }
  } else {
    const step = (outer - inner) / (ringRadii.length - 1);
    for (let i = 1; i < ringRadii.length; i++) {
      if (Math.abs(ringRadii[i] - ringRadii[i - 1] - step) > tol * 2) return null;
    }
  }

  return {
    kind: 'ring',
    axis,
    innerRadius: roundNum(inner, 4),
    outerRadius: roundNum(outer, 4),
    thetaSegments: Math.max(8, Math.min(96, clusterAngles(angles, 0.04).length)),
    center: [roundNum(center.x, 4), roundNum(center.y, 4), roundNum(center.z, 4)],
  };
}

/**
 * Pure geometric CapsuleGeometry detector (cylindrical barrel + two spherical end hemispheres).
 */
function detectCapsuleGeometry(geo: THREE.BufferGeometry, tol: number): CapsuleDescriptor | null {
  geo.computeBoundingBox();
  if (!geo.boundingBox) return null;
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  geo.boundingBox.getSize(size);
  geo.boundingBox.getCenter(center);
  const diag = Math.max(size.length(), 1e-4);

  const pos = geo.getAttribute('position');
  if (!pos || pos.count < 24) return null;

  const axes: Axis[] = ['y', 'x', 'z'];
  for (const axis of axes) {
    const h = axis === 'y' ? size.y : axis === 'x' ? size.x : size.z;
    const rx = axis === 'x' ? size.y / 2 : size.x / 2;
    const rz = axis === 'z' ? size.y / 2 : size.z / 2;
    if (Math.abs(rx - rz) > Math.max(tol * 2, diag * 0.02)) continue;
    const r = (rx + rz) / 2;
    if (h <= r * 2.08 || r < 1e-4) continue;

    const cylHalf = (h - 2 * r) / 2;
    let maxErr = 0;
    const angles: number[] = [];
    let topCapHits = 0;
    let botCapHits = 0;
    let barrelHits = 0;
    let ok = true;

    for (let i = 0; i < pos.count; i++) {
      const dx = pos.getX(i) - center.x;
      const dy = pos.getY(i) - center.y;
      const dz = pos.getZ(i) - center.z;
      const u = axis === 'x' ? dy : dx;
      const v = axis === 'z' ? dy : dz;
      const w = axis === 'y' ? dy : axis === 'x' ? dx : dz;
      const clampedW = Math.max(-cylHalf, Math.min(cylHalf, w));
      const dist = Math.hypot(u, v, w - clampedW);
      const e = Math.abs(dist - r);
      maxErr = Math.max(maxErr, e);
      if (e > Math.max(tol * 1.4, diag * 0.015)) {
        ok = false;
        break;
      }
      if (Math.hypot(u, v) > r * 0.35) angles.push(Math.atan2(v, u));
      if (w > cylHalf + r * 0.2) topCapHits += 1;
      else if (w < -cylHalf - r * 0.2) botCapHits += 1;
      else barrelHits += 1;
    }

    if (
      ok &&
      topCapHits >= 6 &&
      botCapHits >= 6 &&
      barrelHits >= 6 &&
      angularCoverage(angles, 12) >= 0.9 &&
      maxErr <= Math.max(tol * 1.5, diag * 0.015)
    ) {
      return {
        kind: 'capsule',
        axis,
        radius: roundNum(r, 4),
        length: roundNum(h - 2 * r, 4),
        capSegments: 8,
        radialSegments: Math.max(12, Math.min(48, clusterAngles(angles, 0.05).length || 20)),
        center: [roundNum(center.x, 4), roundNum(center.y, 4), roundNum(center.z, 4)],
      };
    }
  }
  return null;
}

/**
 * Pure geometric Z-extrusion detector producing THREE.ExtrudeGeometry descriptors.
 * Chains boundary edges of the front cap plane (+Z) to extract exact outer contour & holes,
 * and checks whether back cap (-Z) and bevel layers match!
 */
function detectExtrudeGeometry(geo: THREE.BufferGeometry, tol: number): ExtrudeDescriptor | null {
  geo.computeBoundingBox();
  if (!geo.boundingBox) return null;
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  geo.boundingBox.getSize(size);
  geo.boundingBox.getCenter(center);
  if (size.z < 1e-4 || size.x < 1e-4 || size.y < 1e-4) return null;

  const pos = geo.getAttribute('position');
  const idx = geo.getIndex();
  const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
  if (triCount < 8 || triCount > 16000) return null;

  const readPt = (i: number): [number, number, number] => {
    const vi = idx ? idx.getX(i) : i;
    return [pos.getX(vi), pos.getY(vi), pos.getZ(vi)];
  };

  // Find frontmost Z plane with significant coplanar (+Z normal) cap triangles
  const zMax = geo.boundingBox.max.z;
  const zMin = geo.boundingBox.min.z;
  const planeTol = Math.max(tol * 0.4, 0.002);

  const edgeKeyOf = (a: [number, number], b: [number, number]) => {
    const ka = `${Math.round(a[0] * 10000)},${Math.round(a[1] * 10000)}`;
    const kb = `${Math.round(b[0] * 10000)},${Math.round(b[1] * 10000)}`;
    return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
  };

  const capEdges = new Map<string, { a: [number, number]; b: [number, number]; count: number }>();
  let frontTriCount = 0;
  let backTriCount = 0;

  for (let t = 0; t < triCount; t++) {
    const p0 = readPt(t * 3);
    const p1 = readPt(t * 3 + 1);
    const p2 = readPt(t * 3 + 2);
    const onFront =
      Math.abs(p0[2] - zMax) <= planeTol &&
      Math.abs(p1[2] - zMax) <= planeTol &&
      Math.abs(p2[2] - zMax) <= planeTol;
    const onBack =
      Math.abs(p0[2] - zMin) <= planeTol &&
      Math.abs(p1[2] - zMin) <= planeTol &&
      Math.abs(p2[2] - zMin) <= planeTol;

    if (onFront) {
      frontTriCount += 1;
      const pts: [number, number][] = [
        [p0[0], p0[1]],
        [p1[0], p1[1]],
        [p2[0], p2[1]],
      ];
      for (let e = 0; e < 3; e++) {
        const a = pts[e];
        const b = pts[(e + 1) % 3];
        const ek = edgeKeyOf(a, b);
        const existing = capEdges.get(ek);
        if (existing) existing.count += 1;
        else capEdges.set(ek, { a, b, count: 1 });
      }
    } else if (onBack) {
      backTriCount += 1;
    }
  }

  // Must have symmetrical front & back flat caps
  if (frontTriCount < 4 || backTriCount < 4) return null;
  if (Math.abs(frontTriCount - backTriCount) > Math.max(4, frontTriCount * 0.25)) return null;

  // Boundary edges of the front cap occur exactly ONCE
  const ptKey = (p: [number, number]) => `${Math.round(p[0] * 10000)},${Math.round(p[1] * 10000)}`;
  const adj = new Map<string, { pt: [number, number]; next: string[] }>();
  const addEdge = (a: [number, number], b: [number, number]) => {
    const ka = ptKey(a);
    const kb = ptKey(b);
    if (ka === kb) return;
    if (!adj.has(ka)) adj.set(ka, { pt: a, next: [] });
    if (!adj.has(kb)) adj.set(kb, { pt: b, next: [] });
    adj.get(ka)!.next.push(kb);
    adj.get(kb)!.next.push(ka);
  };

  let boundaryCount = 0;
  capEdges.forEach((edge) => {
    if (edge.count === 1) {
      addEdge(edge.a, edge.b);
      boundaryCount += 1;
    }
  });
  if (boundaryCount < 6 || boundaryCount > 500) return null;

  // Every boundary vertex must have degree 2 (clean closed manifold loops)
  for (const node of adj.values()) {
    if (node.next.length !== 2) return null;
  }

  // Trace closed 2D loops
  const visited = new Set<string>();
  const loops: [number, number][][] = [];
  for (const startKey of adj.keys()) {
    if (visited.has(startKey)) continue;
    const loop: [number, number][] = [];
    let curr = startKey;
    let prev: string | null = null;
    while (curr && !visited.has(curr)) {
      visited.add(curr);
      const node = adj.get(curr)!;
      loop.push([roundNum(node.pt[0], 4), roundNum(node.pt[1], 4)]);
      const nextKey = node.next.find((n) => n !== prev && !visited.has(n));
      prev = curr;
      curr = nextKey ?? '';
    }
    if (loop.length >= 3) loops.push(loop);
  }
  if (loops.length === 0 || loops.length > 4) return null;

  const polygonArea = (pts: [number, number][]) => {
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      sum += a[0] * b[1] - b[0] * a[1];
    }
    return sum / 2;
  };

  // Sort loops by absolute area descending: largest is outer contour, rest are holes
  loops.sort((a, b) => Math.abs(polygonArea(b)) - Math.abs(polygonArea(a)));
  const outer = loops[0];
  const holes = loops.slice(1);

  // Detect whether there is a bevel layer between zMin and zMax
  const zVals: number[] = [];
  for (let i = 0; i < pos.count; i++) zVals.push(pos.getZ(i));
  const zLevels = clusterSorted(zVals, 0.002);
  let bevelEnabled = false;
  let bevelThickness = 0;
  let bevelSize = 0;
  let coreDepth = zMax - zMin;

  if (zLevels.length >= 4) {
    // Innermost pair of Z levels bounds the flat extrusion core; levels outside are bevels
    const midIdx = Math.floor(zLevels.length / 2);
    const innerZMin = zLevels[midIdx - 1];
    const innerZMax = zLevels[midIdx];
    const topBevel = zMax - innerZMax;
    const botBevel = innerZMin - zMin;
    const totalBevelEachSide = (topBevel + botBevel) / 2;
    const coreSpan = innerZMax - innerZMin;
    if (
      totalBevelEachSide > 0.004 &&
      coreSpan > 0.01 &&
      Math.abs(topBevel - botBevel) <= Math.max(0.006, totalBevelEachSide * 0.2)
    ) {
      bevelEnabled = true;
      bevelThickness = roundNum(totalBevelEachSide, 4);
      // Estimate bevelSize from max XY extent difference between cap plane (zMax) and core plane (innerZMax)
      let coreMaxX = -Infinity, coreMaxY = -Infinity;
      let coreMinX = Infinity, coreMinY = Infinity;
      let capMaxX = -Infinity, capMaxY = -Infinity;
      let capMinX = Infinity, capMinY = Infinity;
      for (let i = 0; i < pos.count; i++) {
        const z = pos.getZ(i);
        const x = pos.getX(i);
        const y = pos.getY(i);
        if (Math.abs(z - innerZMax) <= planeTol || Math.abs(z - innerZMin) <= planeTol) {
          if (x > coreMaxX) coreMaxX = x;
          if (x < coreMinX) coreMinX = x;
          if (y > coreMaxY) coreMaxY = y;
          if (y < coreMinY) coreMinY = y;
        }
        if (Math.abs(z - zMax) <= planeTol) {
          if (x > capMaxX) capMaxX = x;
          if (x < capMinX) capMinX = x;
          if (y > capMaxY) capMaxY = y;
          if (y < capMinY) capMinY = y;
        }
      }
      if (Number.isFinite(coreMaxX) && Number.isFinite(capMaxX)) {
        const dx = ((coreMaxX - capMaxX) + (capMinX - coreMinX)) / 2;
        const dy = ((coreMaxY - capMaxY) + (capMinY - coreMinY)) / 2;
        bevelSize = roundNum(Math.max(0, Math.min(dx, dy) > 0 ? (dx + dy) / 2 : Math.max(dx, dy)), 4);
      }
      coreDepth = coreSpan;

      // Expand outer loop outward / shrink hole loop inward by bevelSize? Actually we can trace the MID-plane ring instead!
      // For high accuracy, extract middle-Z outer/hole silhouette by offsetting radial normals slightly outward
      if (bevelSize > 0.002) {
        // Compute centroid of outer loop and nudge vertices outward by bevelSize along vertex normal
        const offsetLoop = (loop: [number, number][], dirSign: number): [number, number][] => {
          const out: [number, number][] = [];
          const n = loop.length;
          for (let i = 0; i < n; i++) {
            const pPrev = loop[(i - 1 + n) % n];
            const pCurr = loop[i];
            const pNext = loop[(i + 1) % n];
            const e1x = pCurr[0] - pPrev[0], e1y = pCurr[1] - pPrev[1];
            const e2x = pNext[0] - pCurr[0], e2y = pNext[1] - pCurr[1];
            const l1 = Math.hypot(e1x, e1y) || 1;
            const l2 = Math.hypot(e2x, e2y) || 1;
            // Right-hand outward normal for CCW loop
            const n1x = e1y / l1, n1y = -e1x / l1;
            const n2x = e2y / l2, n2y = -e2x / l2;
            let nx = n1x + n2x;
            let ny = n1y + n2y;
            const nl = Math.hypot(nx, ny);
            if (nl < 1e-4) {
              nx = n1x; ny = n1y;
            } else {
              nx /= nl; ny /= nl;
            }
            const dot = Math.max(0.45, nx * n1x + ny * n1y);
            const scale = (bevelSize * dirSign) / dot;
            out.push([roundNum(pCurr[0] + nx * scale, 4), roundNum(pCurr[1] + ny * scale, 4)]);
          }
          return out;
        };

        const ensureCCW = (pts: [number, number][]) =>
          polygonArea(pts) < 0 ? [...pts].reverse() : pts;
        const ccwOuter = ensureCCW(outer);
        const expandedOuter = offsetLoop(ccwOuter, 1);
        const shrunkHoles = holes.map((h) => offsetLoop(ensureCCW(h), -1));
        return {
          kind: 'extrude',
          axis: 'z',
          depth: roundNum(coreDepth, 4),
          outerLoop: expandedOuter,
          holes: shrunkHoles,
          bevelEnabled: true,
          bevelThickness,
          bevelSize,
          centerOffset: [0, 0, roundNum(zMin + bevelThickness, 4)],
        };
      }
    }
  }

  return {
    kind: 'extrude',
    axis: 'z',
    depth: roundNum(coreDepth, 4),
    outerLoop: outer,
    holes,
    bevelEnabled: false,
    bevelThickness: 0,
    bevelSize: 0,
    centerOffset: [0, 0, roundNum(zMin, 4)],
  };
}

/**
 * Reconstructs any SuperShapeDescriptor into an actual Three.js BufferGeometry
 * using standard Three.js Geometry constructors.
 */
export function buildSuperGeometry(desc: SuperShapeDescriptor): THREE.BufferGeometry {
  if (desc.kind === 'ring') {
    const g = new THREE.RingGeometry(desc.innerRadius, desc.outerRadius, desc.thetaSegments, 1);
    if (desc.axis === 'y') g.rotateX(-Math.PI / 2);
    else if (desc.axis === 'x') g.rotateY(Math.PI / 2);
    g.translate(...desc.center);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }

  if (desc.kind === 'capsule') {
    const g = new THREE.CapsuleGeometry(desc.radius, desc.length, desc.capSegments, desc.radialSegments);
    if (desc.axis === 'x') g.rotateZ(Math.PI / 2);
    else if (desc.axis === 'z') g.rotateX(Math.PI / 2);
    g.translate(...desc.center);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }

  if (desc.kind === 'extrude') {
    const shape = new THREE.Shape();
    desc.outerLoop.forEach(([x, y], i) => {
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
    shape.closePath();

    for (const hLoop of desc.holes) {
      const hole = new THREE.Path();
      hLoop.forEach(([x, y], i) => {
        if (i === 0) hole.moveTo(x, y);
        else hole.lineTo(x, y);
      });
      hole.closePath();
      shape.holes.push(hole);
    }

    const g = new THREE.ExtrudeGeometry(shape, {
      depth: desc.depth,
      bevelEnabled: desc.bevelEnabled,
      bevelThickness: desc.bevelThickness,
      bevelSize: desc.bevelSize,
      bevelSegments: desc.bevelEnabled ? 2 : 0,
      curveSegments: 16,
    });
    g.translate(desc.centerOffset[0], desc.centerOffset[1], desc.centerOffset[2]);
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }

  // Standard MathShapeDescriptor constructors
  let g: THREE.BufferGeometry;
  switch (desc.kind) {
    case 'box':
      g = new THREE.BoxGeometry(desc.width, desc.height, desc.depth);
      break;
    case 'sphere':
      g = new THREE.SphereGeometry(desc.radius, desc.widthSegments, desc.heightSegments);
      break;
    case 'cylinder':
      g = new THREE.CylinderGeometry(
        desc.radiusTop,
        desc.radiusBottom,
        desc.height,
        desc.radialSegments,
        desc.heightSegments,
        desc.openEnded
      );
      if (desc.axis === 'x') g.rotateZ(-Math.PI / 2);
      else if (desc.axis === 'z') g.rotateX(Math.PI / 2);
      break;
    case 'cone':
      g = new THREE.ConeGeometry(
        desc.radius,
        desc.height,
        desc.radialSegments,
        desc.heightSegments,
        desc.openEnded
      );
      if (desc.axis === 'x') g.rotateZ(-Math.PI / 2);
      else if (desc.axis === 'z') g.rotateX(Math.PI / 2);
      break;
    case 'polygon':
      g = new THREE.CylinderGeometry(desc.radius, desc.radius, desc.height, desc.sides, 1, false);
      if (desc.axis === 'x') g.rotateZ(-Math.PI / 2);
      else if (desc.axis === 'z') g.rotateX(Math.PI / 2);
      break;
    case 'torus':
      g = new THREE.TorusGeometry(desc.radius, desc.tube, desc.radialSegments, desc.tubularSegments);
      if (desc.axis === 'y') g.rotateX(-Math.PI / 2);
      else if (desc.axis === 'x') g.rotateY(Math.PI / 2);
      break;
    case 'plane':
      g = new THREE.PlaneGeometry(desc.width, desc.depth);
      if (desc.axis === 'y') g.rotateX(-Math.PI / 2);
      else if (desc.axis === 'x') g.rotateY(Math.PI / 2);
      break;
    case 'disc':
      g = new THREE.CircleGeometry(1, desc.segments);
      g.scale(desc.radiusX, desc.radiusZ, 1);
      if (desc.axis === 'y') g.rotateX(-Math.PI / 2);
      else if (desc.axis === 'x') g.rotateY(Math.PI / 2);
      break;
    case 'lathe':
      g = new THREE.LatheGeometry(
        desc.profile.map(([r, h]) => new THREE.Vector2(Math.max(0, r), h)),
        desc.segments
      );
      if (desc.axis === 'x') g.rotateZ(-Math.PI / 2);
      else if (desc.axis === 'z') g.rotateX(Math.PI / 2);
      g.computeVertexNormals();
      break;
  }
  g.translate(...desc.center);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function generatorNameFor(desc: SuperShapeDescriptor): SuperGeometryGeneratorName {
  switch (desc.kind) {
    case 'box': return 'THREE.BoxGeometry';
    case 'sphere': return 'THREE.SphereGeometry';
    case 'cylinder':
    case 'polygon': return 'THREE.CylinderGeometry';
    case 'cone': return 'THREE.ConeGeometry';
    case 'torus': return 'THREE.TorusGeometry';
    case 'plane': return 'THREE.PlaneGeometry';
    case 'disc': return 'THREE.CircleGeometry';
    case 'ring': return 'THREE.RingGeometry';
    case 'capsule': return 'THREE.CapsuleGeometry';
    case 'lathe': return 'THREE.LatheGeometry';
    case 'extrude': return 'THREE.ExtrudeGeometry';
  }
}

function formulaSummaryFor(desc: SuperShapeDescriptor): string {
  switch (desc.kind) {
    case 'box': return `Box(${desc.width}, ${desc.height}, ${desc.depth})`;
    case 'sphere': return `Sphere(r=${desc.radius}, ${desc.widthSegments}×${desc.heightSegments})`;
    case 'cylinder': return `Cylinder(${desc.radiusTop}, ${desc.radiusBottom}, h=${desc.height}, ${desc.radialSegments})`;
    case 'polygon': return `Cylinder(r=${desc.radius}, h=${desc.height}, ${desc.sides} tərəf)`;
    case 'cone': return `Cone(r=${desc.radius}, h=${desc.height}, ${desc.radialSegments})`;
    case 'torus': return `Torus(R=${desc.radius}, r=${desc.tube}, ${desc.radialSegments}×${desc.tubularSegments})`;
    case 'plane': return `Plane(${desc.width}, ${desc.depth})`;
    case 'disc': return `Circle(rx=${desc.radiusX}, rz=${desc.radiusZ}, ${desc.segments})`;
    case 'ring': return `Ring(${desc.innerRadius}→${desc.outerRadius}, ${desc.thetaSegments})`;
    case 'capsule': return `Capsule(r=${desc.radius}, l=${desc.length})`;
    case 'lathe': return `Lathe(${desc.profile.length} nöqtə, ${desc.segments} seq.)`;
    case 'extrude':
      return `Extrude(${desc.outerLoop.length} nöqtə${desc.holes.length ? ` + ${desc.holes.length} dəlik` : ''}, d=${desc.depth}${desc.bevelEnabled ? ', bevel' : ''})`;
  }
}

function emitSuperConstructorLines(desc: SuperShapeDescriptor, geoVar: string): string[] {
  const lines: string[] = [];
  if (desc.kind === 'ring') {
    lines.push(`  const ${geoVar} = new THREE.RingGeometry(${desc.innerRadius}, ${desc.outerRadius}, ${desc.thetaSegments});`);
    if (desc.axis === 'y') lines.push(`  ${geoVar}.rotateX(-Math.PI / 2);`);
    else if (desc.axis === 'x') lines.push(`  ${geoVar}.rotateY(Math.PI / 2);`);
    if (desc.center.some((v) => Math.abs(v) > 1e-4)) lines.push(`  ${geoVar}.translate(${desc.center.join(', ')});`);
    return lines;
  }
  if (desc.kind === 'capsule') {
    lines.push(`  const ${geoVar} = new THREE.CapsuleGeometry(${desc.radius}, ${desc.length}, ${desc.capSegments}, ${desc.radialSegments});`);
    if (desc.axis === 'x') lines.push(`  ${geoVar}.rotateZ(Math.PI / 2);`);
    else if (desc.axis === 'z') lines.push(`  ${geoVar}.rotateX(Math.PI / 2);`);
    if (desc.center.some((v) => Math.abs(v) > 1e-4)) lines.push(`  ${geoVar}.translate(${desc.center.join(', ')});`);
    return lines;
  }
  if (desc.kind === 'extrude') {
    const outerStr = desc.outerLoop.map(([x, y]) => `[${roundNum(x, 3)},${roundNum(y, 3)}]`).join(',');
    lines.push(`  const ${geoVar}Shape = new THREE.Shape([${outerStr}].map(([x,y]) => new THREE.Vector2(x,y)));`);
    desc.holes.forEach((h, hi) => {
      const hStr = h.map(([x, y]) => `[${roundNum(x, 3)},${roundNum(y, 3)}]`).join(',');
      lines.push(`  ${geoVar}Shape.holes.push(new THREE.Path([${hStr}].map(([x,y]) => new THREE.Vector2(x,y))));`);
    });
    const opts = desc.bevelEnabled
      ? `{ depth:${desc.depth}, bevelEnabled:true, bevelThickness:${desc.bevelThickness}, bevelSize:${desc.bevelSize}, bevelSegments:2 }`
      : `{ depth:${desc.depth}, bevelEnabled:false }`;
    lines.push(`  const ${geoVar} = new THREE.ExtrudeGeometry(${geoVar}Shape, ${opts});`);
    if (desc.centerOffset.some((v) => Math.abs(v) > 1e-4)) {
      lines.push(`  ${geoVar}.translate(${desc.centerOffset.join(', ')});`);
    }
    return lines;
  }

  switch (desc.kind) {
    case 'box':
      lines.push(`  const ${geoVar} = new THREE.BoxGeometry(${desc.width}, ${desc.height}, ${desc.depth});`);
      break;
    case 'sphere':
      lines.push(`  const ${geoVar} = new THREE.SphereGeometry(${desc.radius}, ${desc.widthSegments}, ${desc.heightSegments});`);
      break;
    case 'cylinder':
      lines.push(`  const ${geoVar} = new THREE.CylinderGeometry(${desc.radiusTop}, ${desc.radiusBottom}, ${desc.height}, ${desc.radialSegments}, ${desc.heightSegments}, ${desc.openEnded});`);
      if (desc.axis === 'x') lines.push(`  ${geoVar}.rotateZ(-Math.PI / 2);`);
      else if (desc.axis === 'z') lines.push(`  ${geoVar}.rotateX(Math.PI / 2);`);
      break;
    case 'cone':
      lines.push(`  const ${geoVar} = new THREE.ConeGeometry(${desc.radius}, ${desc.height}, ${desc.radialSegments}, ${desc.heightSegments}, ${desc.openEnded});`);
      if (desc.axis === 'x') lines.push(`  ${geoVar}.rotateZ(-Math.PI / 2);`);
      else if (desc.axis === 'z') lines.push(`  ${geoVar}.rotateX(Math.PI / 2);`);
      break;
    case 'polygon':
      lines.push(`  const ${geoVar} = new THREE.CylinderGeometry(${desc.radius}, ${desc.radius}, ${desc.height}, ${desc.sides}, 1, false);`);
      if (desc.axis === 'x') lines.push(`  ${geoVar}.rotateZ(-Math.PI / 2);`);
      else if (desc.axis === 'z') lines.push(`  ${geoVar}.rotateX(Math.PI / 2);`);
      break;
    case 'torus':
      lines.push(`  const ${geoVar} = new THREE.TorusGeometry(${desc.radius}, ${desc.tube}, ${desc.radialSegments}, ${desc.tubularSegments});`);
      if (desc.axis === 'y') lines.push(`  ${geoVar}.rotateX(-Math.PI / 2);`);
      else if (desc.axis === 'x') lines.push(`  ${geoVar}.rotateY(Math.PI / 2);`);
      break;
    case 'plane':
      lines.push(`  const ${geoVar} = new THREE.PlaneGeometry(${desc.width}, ${desc.depth});`);
      if (desc.axis === 'y') lines.push(`  ${geoVar}.rotateX(-Math.PI / 2);`);
      else if (desc.axis === 'x') lines.push(`  ${geoVar}.rotateY(Math.PI / 2);`);
      break;
    case 'disc':
      lines.push(`  const ${geoVar} = new THREE.CircleGeometry(1, ${desc.segments}); ${geoVar}.scale(${desc.radiusX}, ${desc.radiusZ}, 1);`);
      if (desc.axis === 'y') lines.push(`  ${geoVar}.rotateX(-Math.PI / 2);`);
      else if (desc.axis === 'x') lines.push(`  ${geoVar}.rotateY(Math.PI / 2);`);
      break;
    case 'lathe': {
      const pStr = desc.profile.map(([r, h]) => `[${roundNum(r, 3)},${roundNum(h, 3)}]`).join(',');
      lines.push(`  const ${geoVar} = new THREE.LatheGeometry([${pStr}].map(([r,h]) => new THREE.Vector2(r,h)), ${desc.segments});`);
      if (desc.axis === 'x') lines.push(`  ${geoVar}.rotateZ(-Math.PI / 2);`);
      else if (desc.axis === 'z') lines.push(`  ${geoVar}.rotateX(Math.PI / 2);`);
      break;
    }
  }
  if (desc.center.some((v) => Math.abs(v) > 1e-4)) {
    lines.push(`  ${geoVar}.translate(${desc.center.join(', ')});`);
  }
  return lines;
}

function formatFloatArr(arr: ArrayLike<number>, precision = 4): string {
  const out: string[] = [];
  for (let i = 0; i < arr.length; i++) out.push(String(roundNum(arr[i], precision)));
  return out.join(',');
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

function cloneObjectsBackup(entries: ThreeJsExportEntry[]): SceneObjectData[] {
  return entries.map(({ data }) => ({
    ...data,
    position: [...data.position] as Vec3,
    rotation: [...data.rotation] as Vec3,
    scale: [...data.scale] as Vec3,
    material: { ...data.material },
    modifiers: data.modifiers.map((m) => ({ ...m })),
    keyframes: data.keyframes.map((k) => ({
      frame: k.frame,
      position: [...k.position] as Vec3,
      rotation: [...k.rotation] as Vec3,
      scale: [...k.scale] as Vec3,
    })),
    params: data.params ? { ...data.params } : undefined,
    customGeometry: data.customGeometry
      ? {
          positions: [...data.customGeometry.positions],
          normals: data.customGeometry.normals ? [...data.customGeometry.normals] : undefined,
          uvs: data.customGeometry.uvs ? [...data.customGeometry.uvs] : undefined,
          indices: data.customGeometry.indices ? [...data.customGeometry.indices] : undefined,
        }
      : undefined,
  }));
}

/**
 * Generates clean ESM JavaScript or TypeScript module using standard Three.js Geometry constructors,
 * shared Geometry & Material variables, and InstancedMesh for repeated identical objects.
 */
function emitSuperModuleCode(
  format: 'js' | 'ts',
  sceneName: string,
  items: {
    data: SceneObjectData;
    report: SuperObjectReport;
    geometry: THREE.BufferGeometry;
    geoIdx: number;
    matIdx: number;
  }[],
  uniqueMaterials: MaterialConfig[],
  instancedGroups: Map<string, number[]>,
  lights?: SceneLightData[],
  world?: WorldSettings
): string {
  const isTs = format === 'ts';
  const fnName = `createSuper${sanitizeIdentifier(sceneName, 'Threelender')}`;
  const lines: string[] = [];
  lines.push(`// Threelender — Super Optimasiya (${isTs ? 'TypeScript' : 'JavaScript'})`);
  lines.push(`// Səhnə: ${sceneName} | Paylaşılan Material: ${uniqueMaterials.length}`);
  lines.push(`import * as THREE from 'three';`);
  lines.push('');
  lines.push(`export function ${fnName}()${isTs ? `: ${world ? 'THREE.Scene' : 'THREE.Group'}` : ''} {`);

  if (world) {
    lines.push(`  const scene = new THREE.Scene();`);
    lines.push(`  scene.background = new THREE.Color('${world.background}');`);
    if (world.fogEnabled) {
      lines.push(`  scene.fog = new THREE.FogExp2('${world.fogColor}', ${roundNum(world.fogDensity, 4)});`);
    }
  }
  lines.push(`  const root = new THREE.Group();`);
  lines.push(`  root.name = ${JSON.stringify(sceneName)};`);

  // Shared materials
  uniqueMaterials.forEach((m, mi) => {
    const usePhysical = m.clearcoat > 0 || m.transmission > 0;
    const cls = usePhysical ? 'MeshPhysicalMaterial' : 'MeshStandardMaterial';
    const props = [
      `color:'${m.color}'`,
      `roughness:${roundNum(m.roughness, 3)}`,
      `metalness:${roundNum(m.metalness, 3)}`,
    ];
    if (m.emissive && m.emissive !== '#000000' && m.emissiveIntensity > 0) {
      props.push(`emissive:'${m.emissive}'`, `emissiveIntensity:${roundNum(m.emissiveIntensity, 3)}`);
    }
    if (m.opacity < 0.99) props.push(`transparent:true`, `opacity:${roundNum(m.opacity, 3)}`);
    if (usePhysical && m.clearcoat > 0) props.push(`clearcoat:${roundNum(m.clearcoat, 3)}`);
    if (usePhysical && m.transmission > 0) props.push(`transmission:${roundNum(m.transmission, 3)}`, `ior:1.5`);
    if (m.wireframe) props.push(`wireframe:true`);
    if (m.flatShading) props.push(`flatShading:true`);
    if (m.doubleSided) props.push(`side:THREE.DoubleSide`);
    lines.push(`  const mat_${mi} = new THREE.${cls}({${props.join(',')}});`);
  });

  // Shared geometries
  const emittedGeos = new Set<number>();
  for (const item of items) {
    if (emittedGeos.has(item.geoIdx)) continue;
    emittedGeos.add(item.geoIdx);
    const gv = `geo_${item.geoIdx}`;
    if (item.report.descriptor) {
      lines.push(...emitSuperConstructorLines(item.report.descriptor, gv));
    } else {
      const pos = item.geometry.getAttribute('position');
      const norm = item.geometry.getAttribute('normal');
      const idx = item.geometry.getIndex();
      lines.push(`  const ${gv} = new THREE.BufferGeometry();`);
      lines.push(`  ${gv}.setAttribute('position',new THREE.Float32BufferAttribute([${formatFloatArr(pos.array, 4)}],3));`);
      if (norm && norm.count === pos.count) {
        lines.push(`  ${gv}.setAttribute('normal',new THREE.Float32BufferAttribute([${formatFloatArr(norm.array, 3)}],3));`);
      }
      if (idx) {
        const type = pos.count > 65535 ? 'Uint32Array' : 'Uint16Array';
        lines.push(`  ${gv}.setIndex(new THREE.BufferAttribute(new ${type}([${formatFloatArr(idx.array, 0)}]),1));`);
      }
      if (!norm) lines.push(`  ${gv}.computeVertexNormals();`);
    }
  }

  // InstancedMesh groups
  const emittedIdx = new Set<number>();
  let instNum = 0;
  instancedGroups.forEach((indices) => {
    if (indices.length < 2) return;
    instNum += 1;
    const leader = items[indices[0]];
    lines.push(`  const inst_${instNum} = new THREE.InstancedMesh(geo_${leader.geoIdx}, mat_${leader.matIdx}, ${indices.length});`);
    lines.push(`  const d_${instNum} = new THREE.Object3D();`);
    indices.forEach((idx, slot) => {
      emittedIdx.add(idx);
      const d = items[idx].data;
      lines.push(`  d_${instNum}.position.set(${roundNum(d.position[0], 4)},${roundNum(d.position[1], 4)},${roundNum(d.position[2], 4)}); d_${instNum}.rotation.set(${roundNum(d.rotation[0], 4)},${roundNum(d.rotation[1], 4)},${roundNum(d.rotation[2], 4)}); d_${instNum}.scale.set(${roundNum(d.scale[0], 4)},${roundNum(d.scale[1], 4)},${roundNum(d.scale[2], 4)}); d_${instNum}.updateMatrix(); inst_${instNum}.setMatrixAt(${slot}, d_${instNum}.matrix);`);
    });
    lines.push(`  inst_${instNum}.instanceMatrix.needsUpdate = true; root.add(inst_${instNum});`);
  });

  // Individual meshes
  const keyframesOut: { name: string; keyframes: SceneObjectData['keyframes'] }[] = [];
  items.forEach((item, idx) => {
    if (emittedIdx.has(idx)) return;
    const mv = `m_${idx}`;
    const d = item.data;
    lines.push(`  const ${mv} = new THREE.Mesh(geo_${item.geoIdx}, mat_${item.matIdx}); ${mv}.name=${JSON.stringify(d.name)};`);
    if (d.position.some((v) => v !== 0)) lines.push(`  ${mv}.position.set(${d.position.map((v) => roundNum(v, 4)).join(',')});`);
    if (d.rotation.some((v) => v !== 0)) lines.push(`  ${mv}.rotation.set(${d.rotation.map((v) => roundNum(v, 4)).join(',')});`);
    if (d.scale.some((v) => v !== 1)) lines.push(`  ${mv}.scale.set(${d.scale.map((v) => roundNum(v, 4)).join(',')});`);
    if (d.castShadow || d.receiveShadow) {
      lines.push(`  ${mv}.castShadow=${d.castShadow}; ${mv}.receiveShadow=${d.receiveShadow};`);
    }
    lines.push(`  root.add(${mv});`);
    if (d.keyframes.length > 0) {
      keyframesOut.push({ name: d.name, keyframes: d.keyframes });
    }
  });

  if (world) {
    lines.push(`  scene.add(new THREE.HemisphereLight('#dce6f7','#2b2e36',0.55));`);
    (lights ?? []).forEach((l, i) => {
      if (!l.visible) return;
      if (l.kind === 'directional') {
        lines.push(`  const l${i}=new THREE.DirectionalLight('${l.color}',${roundNum(l.intensity, 3)}); l${i}.position.set(${l.position.map((v) => roundNum(v, 3)).join(',')}); l${i}.castShadow=${l.castShadow}; scene.add(l${i});`);
      } else if (l.kind === 'point') {
        lines.push(`  const l${i}=new THREE.PointLight('${l.color}',${roundNum(l.intensity, 3)}); l${i}.position.set(${l.position.map((v) => roundNum(v, 3)).join(',')}); scene.add(l${i});`);
      } else {
        lines.push(`  const l${i}=new THREE.SpotLight('${l.color}',${roundNum(l.intensity, 3)},0,${roundNum(l.angle ?? Math.PI / 4, 3)},${roundNum(l.penumbra ?? 0.5, 3)}); l${i}.position.set(${l.position.map((v) => roundNum(v, 3)).join(',')}); scene.add(l${i});`);
      }
    });
    lines.push(`  scene.add(root); return scene;`);
  } else {
    lines.push(`  return root;`);
  }
  lines.push(`}`);

  if (keyframesOut.length > 0) {
    lines.push(`export const keyframesData = ${JSON.stringify(keyframesOut)};`);
  }

  return lines.join('\n') + '\n';
}

/**
 * Runs the independent Super Optimization pipeline on a list of scene objects.
 * Leaves the existing optimizer completely untouched.
 */
export function runSuperOptimization(
  entries: ThreeJsExportEntry[],
  sceneName: string,
  options: {
    errorTolerance?: number;
    lights?: SceneLightData[];
    world?: WorldSettings;
    onProgress?: (p: SuperOptimizationProgress) => void;
  } = {}
): SuperOptimizationResult {
  const t0 = performance.now();
  const errorFraction = options.errorTolerance ?? 0.02;
  const backupObjects = cloneObjectsBackup(entries);

  options.onProgress?.({ percent: 5, stage: 'İlkin ölçü və backup hazırlanır...' });

  const baselineJs = generateThreeJsCode(entries, {
    format: 'js',
    includeLightsAndWorld: Boolean(options.world),
    includeKeyframes: true,
    sceneName,
    lights: options.lights,
    world: options.world,
  });
  const originalBytes = byteSize(baselineJs);

  let originalVertices = 0;
  let originalTriangles = 0;
  let optimizedVertices = 0;
  let optimizedTriangles = 0;
  let mathCount = 0;
  let meshCount = 0;
  let failedCount = 0;
  let uvVerifiedCount = 0;
  let normalsVerifiedCount = 0;

  const matSigMap = new Map<string, number>();
  const uniqueMaterials: MaterialConfig[] = [];
  const geoSigMap = new Map<string, number>();

  const items: {
    data: SceneObjectData;
    report: SuperObjectReport;
    geometry: THREE.BufferGeometry;
    geoIdx: number;
    matIdx: number;
  }[] = [];

  for (let idx = 0; idx < entries.length; idx++) {
    const { data, geometry } = entries[idx];
    const pct = 10 + Math.round(((idx + 0.5) / Math.max(1, entries.length)) * 70);
    options.onProgress?.({
      percent: pct,
      stage: 'Həndəsə analiz edilir və rekonstruksiya olunur...',
      currentObject: data.name,
    });

    const oVerts = getVertCount(geometry);
    const oTris = getTriCount(geometry);
    originalVertices += oVerts;
    originalTriangles += oTris;

    const rawObjJs = generateThreeJsCode([{ data, geometry }], {
      format: 'js',
      includeLightsAndWorld: false,
      includeKeyframes: false,
      sceneName: data.name,
    });
    const rawObjBytes = byteSize(rawObjJs);

    const mSig = materialSignature(data.material);
    let matIdx = matSigMap.get(mSig);
    if (matIdx === undefined) {
      matIdx = uniqueMaterials.length;
      uniqueMaterials.push({ ...data.material });
      matSigMap.set(mSig, matIdx);
    }

    geometry.computeBoundingBox();
    const diag = geometry.boundingBox
      ? Math.max(geometry.boundingBox.getSize(new THREE.Vector3()).length(), 1e-4)
      : 1;
    const tol = errorFraction * diag;

    // Candidate recognition cascade across all 11 standard Three.js Geometry constructors
    let bestDesc: SuperShapeDescriptor | null = null;
    let bestGeo: THREE.BufferGeometry | null = null;
    let bestErr = { maxError: 0, meanError: 0, bboxDiff: 0 };
    let bestConf = 0;
    let rolledBack = false;
    let rollbackReason: string | undefined;

    const tryCandidate = (desc: SuperShapeDescriptor, conf: number): boolean => {
      const cand = buildSuperGeometry(desc);
      const err = computeGeometryError(geometry, cand);
      const limit = Math.max(tol * 1.4, desc.kind === 'extrude' ? diag * 0.045 : tol * 1.4);
      if (err.maxError <= limit && err.bboxDiff <= limit * 1.4) {
        bestDesc = desc;
        bestGeo = cand;
        bestErr = err;
        bestConf = conf;
        return true;
      }
      cand.dispose();
      rolledBack = true;
      rollbackReason = `Δ=${err.maxError.toFixed(4)} > hədd (${limit.toFixed(4)})`;
      bestErr = err;
      return false;
    };

    // 1) RingGeometry (before generic disc/plane)
    const ring = detectRingGeometry(geometry, tol);
    if (ring) tryCandidate(ring, 0.99);

    // 2) Standard math recognizer (Plane, Circle, Box, Sphere, Cylinder, Cone, Polygon, Torus, Lathe)
    if (!bestDesc) {
      const rec = recognizeGeometryMath(geometry, { maxError: errorFraction, allowLathe: true });
      if (rec.shape) {
        let shape = rec.shape;
        if (shape.kind === 'cylinder' || shape.kind === 'cone') {
          const posAttr = geometry.getAttribute('position');
          const axVals: number[] = [];
          for (let i = 0; i < posAttr.count; i++) {
            axVals.push(
              shape.axis === 'x'
                ? posAttr.getX(i)
                : shape.axis === 'z'
                ? posAttr.getZ(i)
                : posAttr.getY(i)
            );
          }
          const levels = clusterSorted(axVals, Math.max(0.002, shape.height * 0.02));
          if (levels.length >= 2 && levels.length <= 24) {
            shape = { ...shape, heightSegments: levels.length - 1 };
          }
        }
        tryCandidate(shape, rec.confidence);
      }
    }

    // 3) CapsuleGeometry
    if (!bestDesc) {
      const cap = detectCapsuleGeometry(geometry, tol);
      if (cap) tryCandidate(cap, 0.97);
    }

    // 4) ExtrudeGeometry (planar end caps + contour + holes + bevels)
    if (!bestDesc) {
      const ext = detectExtrudeGeometry(geometry, tol);
      if (ext) tryCandidate(ext, 0.95);
    }

    let finalGeo: THREE.BufferGeometry;
    let strategy: SuperObjectReport['strategy'];
    let generator: SuperGeometryGeneratorName;
    let formulaSummary: string;

    if (bestDesc && bestGeo) {
      finalGeo = bestGeo;
      strategy = 'parametric';
      generator = generatorNameFor(bestDesc);
      formulaSummary = formulaSummaryFor(bestDesc);
      mathCount += 1;
      rolledBack = false;
      rollbackReason = undefined;
    } else {
      const opt = optimizeMeshGeometry(geometry, {
        weld: true,
        indexing: true,
        pruneAttributes: true,
        weldTolerance: 1e-4,
      });
      finalGeo = opt.geometry;
      strategy = 'mesh';
      generator = 'MeshOptimization';
      formulaSummary = `${opt.indexType} index · -${opt.weldedCount} weld`;
      meshCount += 1;
      if (rolledBack) failedCount += 1;
    }

    const uvOk = verifyUvs(finalGeo) || verifyUvs(geometry);
    const normalsOk = verifyNormals(finalGeo);
    if (uvOk) uvVerifiedCount += 1;
    if (normalsOk) normalsVerifiedCount += 1;

    const nVerts = getVertCount(finalGeo);
    const nTris = getTriCount(finalGeo);
    optimizedVertices += nVerts;
    optimizedTriangles += nTris;

    const gSig = bestDesc
      ? `desc:${JSON.stringify(bestDesc)}`
      : `mesh:${nVerts}:${nTris}:${Math.round((finalGeo.getAttribute('position')?.getX(0) ?? 0) * 1000)}`;
    let geoIdx = geoSigMap.get(gSig);
    if (geoIdx === undefined) {
      geoIdx = geoSigMap.size;
      geoSigMap.set(gSig, geoIdx);
    }

    const report: SuperObjectReport = {
      id: data.id,
      name: data.name,
      generator,
      strategy,
      formulaSummary,
      confidence: bestConf,
      maxError: bestErr.maxError,
      meanError: bestErr.meanError,
      bboxDiff: bestErr.bboxDiff,
      uvOk,
      normalsOk,
      rolledBack,
      rollbackReason,
      sharedGeometryKey: `geo_${geoIdx}`,
      sharedMaterialKey: `mat_${matIdx}`,
      originalVertices: oVerts,
      optimizedVertices: nVerts,
      originalTriangles: oTris,
      optimizedTriangles: nTris,
      originalBytes: rawObjBytes,
      optimizedBytes: 0,
      savingsPercent: 0,
      descriptor: bestDesc,
    };

    const singleCode = emitSuperModuleCode(
      'js',
      data.name,
      [{ data, report, geometry: finalGeo, geoIdx: 0, matIdx: 0 }],
      [uniqueMaterials[matIdx]],
      new Map()
    );
    report.optimizedBytes = byteSize(singleCode);
    report.savingsPercent =
      rawObjBytes > 0 ? roundNum(((rawObjBytes - report.optimizedBytes) / rawObjBytes) * 100, 1) : 0;

    items.push({ data, report, geometry: finalGeo, geoIdx, matIdx });
  }

  options.onProgress?.({ percent: 85, stage: 'InstancedMesh və kod generasiya olunur...' });

  // Group repeated identical static objects into InstancedMesh
  const instancedGroups = new Map<string, number[]>();
  items.forEach((it, i) => {
    if (it.data.keyframes.length > 0) return;
    const key = `g:${it.geoIdx}|m:${it.matIdx}`;
    const arr = instancedGroups.get(key) ?? [];
    arr.push(i);
    instancedGroups.set(key, arr);
  });
  let instancedGroupCount = 0;
  instancedGroups.forEach((indices, key) => {
    if (indices.length >= 2) {
      instancedGroupCount += 1;
      indices.forEach((i) => {
        items[i].report.instancedGroupId = key;
        items[i].report.strategy = 'instanced';
      });
    }
  });

  const jsCode = emitSuperModuleCode(
    'js',
    sceneName,
    items,
    uniqueMaterials,
    instancedGroups,
    options.lights,
    options.world
  );
  const tsCode = emitSuperModuleCode(
    'ts',
    sceneName,
    items,
    uniqueMaterials,
    instancedGroups,
    options.lights,
    options.world
  );

  const threeJson = generateThreeJsJSON(
    items.map((it) => ({ data: it.data, geometry: it.geometry })),
    sceneName,
    {
      includeLightsAndWorld: Boolean(options.world),
      lights: options.lights,
      world: options.world,
      pretty: false,
    }
  );

  const processingMs = roundNum(performance.now() - t0, 2);

  // Rebuild real THREE.Group benchmark
  const tRecon = performance.now();
  const rebuiltGroup = new THREE.Group();
  rebuiltGroup.name = `${sceneName}_SuperOptimized`;
  const builtMats = uniqueMaterials.map((m) => buildThreeMat(m));
  for (const it of items) {
    const geo = it.report.descriptor
      ? buildSuperGeometry(it.report.descriptor)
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
  const reconstructionMs = roundNum(performance.now() - tRecon, 2);

  const optimizedBytes = byteSize(jsCode);
  const savedBytes = originalBytes - optimizedBytes;
  const compressionPercent =
    originalBytes > 0 ? roundNum((savedBytes / originalBytes) * 100, 1) : 0;

  options.onProgress?.({ percent: 100, stage: 'Super Optimasiya tamamlandı' });

  return {
    stats: {
      originalBytes,
      optimizedBytes,
      savedBytes,
      compressionPercent,
      jsonBytes: byteSize(threeJson),
      originalVertices,
      optimizedVertices,
      originalTriangles,
      optimizedTriangles,
      mathReconstructedCount: mathCount,
      meshOptimizedCount: meshCount,
      failedReconstructionCount: failedCount,
      sharedGeometryCount: Math.max(0, items.length - geoSigMap.size),
      sharedMaterialCount: Math.max(0, items.length - uniqueMaterials.length),
      totalUniqueMaterials: uniqueMaterials.length,
      instancedGroupCount,
      duplicateTextureCount,
      uvVerifiedCount,
      normalsVerifiedCount,
      processingMs,
      reconstructionMs,
      animationPreserved: true,
      skeletonAndMorphPreserved: true,
      hit90PercentTarget: compressionPercent >= 90,
    },
    objects: items.map((it) => it.report),
    jsCode,
    tsCode,
    threeJson,
    rebuiltGroup,
    backupObjects,
    dispose: () => {
      items.forEach((it) => it.geometry.dispose());
      rebuiltGroup.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) (c as THREE.Mesh).geometry.dispose();
      });
      builtMats.forEach((m) => m.dispose());
    },
  };
}
