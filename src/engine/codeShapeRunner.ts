import * as THREE from 'three';
import { convertObject3DToSceneObjects } from './threejsConverter';
import type { SceneObjectData } from '../types/studio';

export const MAX_CODE_SHAPE_TRIANGLES = 500_000;

export type CodeShapePresetId = 'spiral' | 'crystal' | 'chalice' | 'wave' | 'gear' | 'rocket';

export interface CodeShapePreset {
  id: CodeShapePresetId;
  code: string;
}

export const CODE_SHAPE_PRESETS: CodeShapePreset[] = [
  {
    id: 'spiral',
    code: `// Return a THREE.Mesh, THREE.Group, THREE.BufferGeometry,
// or add objects to \`group\` / \`scene\`.
const points = [];
for (let i = 0; i <= 120; i++) {
  const t = i / 120;
  const angle = t * Math.PI * 6;
  const radius = 0.75 * (1 - t * 0.45);
  points.push(new THREE.Vector3(Math.cos(angle) * radius, t * 2.1, Math.sin(angle) * radius));
}

const curve = new THREE.CatmullRomCurve3(points);
const geo = new THREE.TubeGeometry(curve, 160, 0.085, 16, false);
const mat = new THREE.MeshStandardMaterial({
  color: '#e87a2e',
  roughness: 0.28,
  metalness: 0.72,
});

return new THREE.Mesh(geo, mat);`,
  },
  {
    id: 'crystal',
    code: `const crystalGroup = new THREE.Group();
const palette = ['#48cae4', '#0096c7', '#90e0ef', '#56cfe1', '#72efdd'];

for (let i = 0; i < 7; i++) {
  const height = 0.9 + (i === 0 ? 1.15 : ((i * 37) % 10) * 0.1);
  const radius = i === 0 ? 0.34 : 0.16 + ((i * 19) % 5) * 0.025;
  const geo = new THREE.ConeGeometry(radius, height, 6);
  const mat = new THREE.MeshPhysicalMaterial({
    color: palette[i % palette.length],
    roughness: 0.12,
    metalness: 0.15,
    clearcoat: 1.0,
    opacity: 0.92,
    transparent: true,
  });
  const shard = new THREE.Mesh(geo, mat);
  if (i > 0) {
    const a = ((i - 1) / 6) * Math.PI * 2;
    shard.position.set(Math.cos(a) * 0.32, height * 0.38, Math.sin(a) * 0.32);
    shard.rotation.z = -Math.cos(a) * 0.32;
    shard.rotation.x = Math.sin(a) * 0.32;
  } else {
    shard.position.y = height * 0.5;
  }
  shard.name = 'Crystal_' + (i + 1);
  crystalGroup.add(shard);
}

return crystalGroup;`,
  },
  {
    id: 'chalice',
    code: `const profile = [
  new THREE.Vector2(0.0, 0.0),
  new THREE.Vector2(0.48, 0.0),
  new THREE.Vector2(0.44, 0.08),
  new THREE.Vector2(0.14, 0.18),
  new THREE.Vector2(0.09, 0.55),
  new THREE.Vector2(0.13, 0.78),
  new THREE.Vector2(0.46, 1.02),
  new THREE.Vector2(0.54, 1.48),
  new THREE.Vector2(0.49, 1.5),
  new THREE.Vector2(0.42, 1.08),
  new THREE.Vector2(0.0, 0.92),
];

const geo = new THREE.LatheGeometry(profile, 48);
const mat = new THREE.MeshPhysicalMaterial({
  color: '#f4b942',
  roughness: 0.18,
  metalness: 0.92,
  clearcoat: 0.4,
});

return new THREE.Mesh(geo, mat);`,
  },
  {
    id: 'wave',
    code: `// Custom BufferGeometry with vertex colors!
const geo = new THREE.PlaneGeometry(2.4, 2.4, 48, 48);
geo.rotateX(-Math.PI / 2);

const pos = geo.getAttribute('position');
const colors = new Float32Array(pos.count * 3);
const c = new THREE.Color();

for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i);
  const z = pos.getZ(i);
  const d = Math.hypot(x, z);
  const y = Math.sin(d * 5.0) * 0.28 * Math.exp(-d * 0.35);
  pos.setY(i, y + 0.35);

  const t = THREE.MathUtils.clamp((y + 0.28) / 0.56, 0, 1);
  c.setHSL(0.58 - t * 0.52, 0.85, 0.52);
  colors[i * 3] = c.r;
  colors[i * 3 + 1] = c.g;
  colors[i * 3 + 2] = c.b;
}

geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
geo.computeVertexNormals();

const mat = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  vertexColors: true,
  roughness: 0.35,
  metalness: 0.2,
  side: THREE.DoubleSide,
});

return new THREE.Mesh(geo, mat);`,
  },
  {
    id: 'gear',
    code: `const teeth = 12;
const innerR = 0.72;
const outerR = 0.98;
const shape = new THREE.Shape();

for (let i = 0; i < teeth; i++) {
  const a0 = (i / teeth) * Math.PI * 2;
  const step = (Math.PI * 2) / teeth;
  const pts = [
    [Math.cos(a0) * innerR, Math.sin(a0) * innerR],
    [Math.cos(a0 + step * 0.16) * outerR, Math.sin(a0 + step * 0.16) * outerR],
    [Math.cos(a0 + step * 0.44) * outerR, Math.sin(a0 + step * 0.44) * outerR],
    [Math.cos(a0 + step * 0.6) * innerR, Math.sin(a0 + step * 0.6) * innerR],
  ];
  pts.forEach(([x, y], idx) => {
    if (i === 0 && idx === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
}
shape.closePath();

const hole = new THREE.Path();
hole.absarc(0, 0, 0.32, 0, Math.PI * 2, true);
shape.holes.push(hole);

const geo = new THREE.ExtrudeGeometry(shape, {
  depth: 0.28,
  bevelEnabled: true,
  bevelThickness: 0.04,
  bevelSize: 0.03,
  bevelSegments: 3,
});
geo.center();

const mat = new THREE.MeshStandardMaterial({
  color: '#8f9bb0',
  roughness: 0.3,
  metalness: 0.88,
});

return new THREE.Mesh(geo, mat);`,
  },
  {
    id: 'rocket',
    code: `const rocket = new THREE.Group();

const bodyMat = new THREE.MeshStandardMaterial({ color: '#e6e8ec', roughness: 0.3, metalness: 0.4 });
const redMat = new THREE.MeshStandardMaterial({ color: '#e63946', roughness: 0.32, metalness: 0.35 });
const glassMat = new THREE.MeshPhysicalMaterial({ color: '#4cc9f0', roughness: 0.08, metalness: 0.1, clearcoat: 1 });

const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 1.35, 32), bodyMat);
body.position.y = 0.9;
body.name = 'Body';
rocket.add(body);

const nose = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.68, 32), redMat);
nose.position.y = 1.91;
nose.name = 'Nose';
rocket.add(nose);

const windowMesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 16), glassMat);
windowMesh.position.set(0, 1.15, 0.24);
windowMesh.name = 'Window';
rocket.add(windowMesh);

for (let i = 0; i < 3; i++) {
  const angle = (i / 3) * Math.PI * 2;
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.34), redMat);
  fin.position.set(Math.sin(angle) * 0.4, 0.32, Math.cos(angle) * 0.4);
  fin.rotation.y = angle;
  fin.name = 'Fin_' + (i + 1);
  rocket.add(fin);
}

return rocket;`,
  },
];

export interface CodeShapeStats {
  meshes: number;
  vertices: number;
  triangles: number;
  hasVertexColors: boolean;
}

export interface CodeShapeExecutionResult {
  ok: boolean;
  root?: THREE.Group;
  stats?: CodeShapeStats;
  error?: string;
}

export function disposeObject3DTree(root: THREE.Object3D): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
      disposedGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!disposedMats.has(m)) {
          disposedMats.add(m);
          m.dispose();
        }
      }
    }
  });
}

function wrapReturnedValue(
  returned: unknown,
  sceneGroup: THREE.Group,
  helperGroup: THREE.Group
): THREE.Group | null {
  const root = new THREE.Group();

  const attachAny = (val: unknown): boolean => {
    if (!val) return false;
    if (Array.isArray(val)) {
      let any = false;
      for (const item of val) {
        if (attachAny(item)) any = true;
      }
      return any;
    }
    if ((val as THREE.Object3D).isObject3D) {
      root.add(val as THREE.Object3D);
      return true;
    }
    if ((val as THREE.BufferGeometry).isBufferGeometry) {
      const geo = val as THREE.BufferGeometry;
      if (!geo.getAttribute('normal')) geo.computeVertexNormals();
      const hasColors = Boolean(geo.getAttribute('color'));
      const mat = new THREE.MeshStandardMaterial({
        color: hasColors ? '#ffffff' : '#e87a2e',
        vertexColors: hasColors,
        roughness: 0.4,
        metalness: 0.25,
      });
      root.add(new THREE.Mesh(geo, mat));
      return true;
    }
    return false;
  };

  if (attachAny(returned)) {
    return root;
  }

  // Fallback: collect objects added directly to `group` or `scene`
  while (sceneGroup.children.length > 0) {
    root.add(sceneGroup.children[0]);
  }
  while (helperGroup.children.length > 0) {
    root.add(helperGroup.children[0]);
  }

  return root.children.length > 0 ? root : null;
}

/**
 * Safely executes user-written Three.js JavaScript code with browser globals shadowed,
 * returning a validated THREE.Group ready for previewing or converting into SceneObjectData[].
 */
export function executeThreeJsShapeCode(code: string): CodeShapeExecutionResult {
  const trimmed = code.trim();
  if (!trimmed) {
    return { ok: false, error: 'EMPTY_CODE' };
  }

  const sceneGroup = new THREE.Group();
  const helperGroup = new THREE.Group();

  try {
    const fn = new Function(
      'THREE',
      'scene',
      'group',
      'window',
      'document',
      'fetch',
      'XMLHttpRequest',
      'localStorage',
      'sessionStorage',
      'indexedDB',
      'eval',
      'Function',
      'WebSocket',
      'globalThis',
      'self',
      `return (function () {\n"use strict";\n${trimmed}\n})();`
    );

    const returned = fn(
      THREE,
      sceneGroup,
      helperGroup,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined
    );

    const root = wrapReturnedValue(returned, sceneGroup, helperGroup);
    if (!root) {
      return { ok: false, error: 'NO_OBJECT_RETURNED' };
    }

    let meshes = 0;
    let vertices = 0;
    let triangles = 0;
    let hasVertexColors = false;

    root.traverse((child) => {
      if (!(child as THREE.Mesh).isMesh) return;
      const mesh = child as THREE.Mesh;
      const pos = mesh.geometry?.getAttribute('position');
      if (!pos || pos.count < 3) return;
      meshes += 1;
      vertices += pos.count;
      const idx = mesh.geometry.getIndex();
      triangles += idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
      if (mesh.geometry.getAttribute('color')) hasVertexColors = true;
    });

    if (meshes === 0) {
      disposeObject3DTree(root);
      return { ok: false, error: 'NO_MESH_FOUND' };
    }

    if (triangles > MAX_CODE_SHAPE_TRIANGLES) {
      disposeObject3DTree(root);
      return { ok: false, error: `TOO_MANY_TRIANGLES:${triangles}` };
    }

    return {
      ok: true,
      root,
      stats: { meshes, vertices, triangles, hasVertexColors },
    };
  } catch (err) {
    disposeObject3DTree(sceneGroup);
    disposeObject3DTree(helperGroup);
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg || 'EXECUTION_ERROR' };
  }
}

/**
 * Converts a successfully executed Three.js Group into editable Threelender SceneObjectData[].
 */
export function convertCodeShapeToSceneObjects(
  root: THREE.Group,
  baseName: string,
  options: { normalizeSize?: boolean; maxSeparateMeshes?: number; preserveTransforms?: boolean } = {}
): SceneObjectData[] {
  return convertObject3DToSceneObjects(root, baseName.trim() || 'ThreeJS_Shape', {
    normalizeSize: options.normalizeSize ?? true,
    maxSeparateMeshes: options.maxSeparateMeshes ?? 24,
    preserveTransforms: options.preserveTransforms ?? false,
  });
}
