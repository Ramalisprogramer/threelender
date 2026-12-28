import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createDefaultScene, createSceneObject } from './sceneModel';
import { createPrimitiveGeometry, applyModifierStack } from './geometryOps';
import {
  buildSuperGeometry,
  runSuperOptimization,
  type SuperOptimizationProgress,
} from './superOptimizer';
import type { ThreeJsExportEntry } from './threejsConverter';

test('Super Optimasiya — Studia Səhnəsi benchmark with real metrics & progress', () => {
  const scene = createDefaultScene();
  const entries: ThreeJsExportEntry[] = scene.objects.map((obj) => {
    const base = createPrimitiveGeometry(obj.kind, obj.params);
    const eff = applyModifierStack(base, obj.modifiers);
    base.dispose();
    return { data: obj, geometry: eff };
  });

  const progressEvents: SuperOptimizationProgress[] = [];
  const res = runSuperOptimization(entries, scene.name, {
    lights: scene.lights,
    world: scene.world,
    onProgress: (p) => progressEvents.push(p),
  });

  const s = res.stats;
  console.log('\n=== SUPER OPTİMİZASİYA — STUDIA SƏHNƏSİ ===');
  console.log(`İlkin JS:         ${(s.originalBytes / 1024).toFixed(2)} KB (${s.originalBytes} B)`);
  console.log(`Super JS:         ${(s.optimizedBytes / 1024).toFixed(2)} KB (${s.optimizedBytes} B)`);
  console.log(`Qənaət:           ${(s.savedBytes / 1024).toFixed(2)} KB (${s.compressionPercent}%)`);
  console.log(`Three.js JSON:    ${(s.jsonBytes / 1024).toFixed(2)} KB`);
  console.log(`Vertexlər:        ${s.originalVertices} -> ${s.optimizedVertices}`);
  console.log(`Üçbucaqlar:       ${s.originalTriangles} -> ${s.optimizedTriangles}`);
  console.log(`Riyazi: ${s.mathReconstructedCount} | Mesh: ${s.meshOptimizedCount} | Uğursuz: ${s.failedReconstructionCount}`);
  console.log(`Paylaşılan geo/mat: ${s.sharedGeometryCount}/${s.sharedMaterialCount} | Instanced: ${s.instancedGroupCount}`);
  console.log(`UV təsdiq: ${s.uvVerifiedCount}/${res.objects.length} | Normal təsdiq: ${s.normalsVerifiedCount}/${res.objects.length}`);
  console.log(`Emal: ${s.processingMs} ms | Rekonstruksiya: ${s.reconstructionMs} ms | Hədəf 90%+: ${s.hit90PercentTarget}`);
  for (const o of res.objects) {
    console.log(
      `  - ${o.name}: [${o.generator}] strategy=${o.strategy} "${o.formulaSummary}" conf=${o.confidence} err=${o.maxError.toFixed(4)} bbox=${o.bboxDiff.toFixed(4)} uv=${o.uvOk} norm=${o.normalsOk} rollback=${o.rolledBack}${o.rollbackReason ? ` (${o.rollbackReason})` : ''} bytes=${o.originalBytes}->${o.optimizedBytes} (${o.savingsPercent}%)`
    );
  }

  // Progress checks
  assert.ok(progressEvents.length >= 3);
  assert.equal(progressEvents[0].percent, 5);
  assert.equal(progressEvents[progressEvents.length - 1].percent, 100);

  // Backup integrity check (must be independent clone)
  assert.equal(res.backupObjects.length, scene.objects.length);
  assert.notEqual(res.backupObjects[0], scene.objects[0]);
  assert.notEqual(res.backupObjects[0].position, scene.objects[0].position);

  // Real byte reduction
  assert.ok(s.optimizedBytes < s.originalBytes);
  assert.ok(s.compressionPercent > 60, `Expected >60% compression, got ${s.compressionPercent}%`);
  assert.ok(s.mathReconstructedCount >= 4, `Expected >=4 parametric objects, got ${s.mathReconstructedCount}`);

  // All reconstructed objects must pass normal check
  assert.equal(s.normalsVerifiedCount, res.objects.length);
  assert.equal(s.animationPreserved, true);
  assert.equal(s.skeletonAndMorphPreserved, true);

  // Generated JS/TS modules must import Three.js and compile structurally
  assert.match(res.jsCode, /import \* as THREE from 'three';/);
  assert.match(res.tsCode, /: THREE\.Scene/);
  assert.ok(res.threeJson.length > 50);

  res.dispose();
  entries.forEach((e) => e.geometry.dispose());
});

test('Super Optimasiya recognizes all 11 standard THREE.*Geometry constructors', () => {
  const starShape = new THREE.Shape();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const r = i % 2 === 0 ? 1.0 : 0.6;
    if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  starShape.closePath();

  const cases: { name: string; geo: THREE.BufferGeometry; expected: string }[] = [
    { name: 'Box', geo: new THREE.BoxGeometry(1.5, 1.0, 2.0), expected: 'THREE.BoxGeometry' },
    { name: 'Sphere', geo: new THREE.SphereGeometry(0.9, 24, 16), expected: 'THREE.SphereGeometry' },
    { name: 'Cylinder', geo: new THREE.CylinderGeometry(0.7, 0.7, 1.4, 24), expected: 'THREE.CylinderGeometry' },
    { name: 'Cone', geo: new THREE.ConeGeometry(0.8, 1.5, 24), expected: 'THREE.ConeGeometry' },
    { name: 'Torus', geo: new THREE.TorusGeometry(0.8, 0.22, 14, 32), expected: 'THREE.TorusGeometry' },
    {
      name: 'Plane',
      geo: (() => {
        const g = new THREE.PlaneGeometry(3, 2);
        g.rotateX(-Math.PI / 2);
        return g;
      })(),
      expected: 'THREE.PlaneGeometry',
    },
    {
      name: 'Circle',
      geo: (() => {
        const g = new THREE.CircleGeometry(1.1, 24);
        g.rotateX(-Math.PI / 2);
        return g;
      })(),
      expected: 'THREE.CircleGeometry',
    },
    {
      name: 'Ring',
      geo: (() => {
        const g = new THREE.RingGeometry(0.5, 1.1, 28);
        g.rotateX(-Math.PI / 2);
        return g;
      })(),
      expected: 'THREE.RingGeometry',
    },
    {
      name: 'Capsule',
      geo: new THREE.CapsuleGeometry(0.4, 1.0, 8, 20),
      expected: 'THREE.CapsuleGeometry',
    },
    {
      name: 'Lathe',
      geo: createPrimitiveGeometry('vase'),
      expected: 'THREE.LatheGeometry',
    },
    {
      name: 'Extrude',
      geo: new THREE.ExtrudeGeometry(starShape, { depth: 0.4, bevelEnabled: false }),
      expected: 'THREE.ExtrudeGeometry',
    },
  ];

  const entries: ThreeJsExportEntry[] = cases.map((c, i) => ({
    data: createSceneObject('cube', { id: `c_${i}`, name: c.name, position: [i * 3, 0, 0] }),
    geometry: c.geo,
  }));

  const res = runSuperOptimization(entries, 'All11Shapes');

  for (const c of cases) {
    const rep = res.objects.find((o) => o.name === c.name);
    assert.ok(rep, `Missing report for ${c.name}`);
    assert.equal(
      rep!.generator,
      c.expected,
      `${c.name}: expected ${c.expected}, got ${rep!.generator} (rolledBack=${rep!.rolledBack}, reason=${rep!.rollbackReason})`
    );
    assert.equal(rep!.strategy, 'parametric', `${c.name} should be parametric`);
    assert.ok(rep!.descriptor, `${c.name} should have descriptor`);
    const rebuilt = buildSuperGeometry(rep!.descriptor!);
    assert.ok(rebuilt.getAttribute('position').count > 0);
    rebuilt.dispose();
  }

  assert.equal(res.stats.mathReconstructedCount, 11);
  assert.ok(res.stats.compressionPercent > 80, `Expected >80% compression for all 11 standard shapes, got ${res.stats.compressionPercent}%`);

  res.dispose();
  cases.forEach((c) => c.geo.dispose());
});

test('Super Optimasiya groups identical objects into InstancedMesh and shares Geometry/Material', () => {
  const mat = {
    color: '#3b82f6',
    roughness: 0.3,
    metalness: 0.6,
    emissive: '#000000',
    emissiveIntensity: 0,
    opacity: 1,
    clearcoat: 0,
    transmission: 0,
    wireframe: false,
    flatShading: false,
    doubleSided: false,
  };
  const entries: ThreeJsExportEntry[] = [0, 1, 2, 3].map((i) => {
    const data = createSceneObject('sphere', {
      id: `s_${i}`,
      name: `Sfer ${i + 1}`,
      position: [i * 2.5, 0, 0],
      material: mat,
    });
    return { data, geometry: new THREE.SphereGeometry(0.5, 20, 14) };
  });

  const res = runSuperOptimization(entries, 'InstancedTest');
  assert.equal(res.stats.instancedGroupCount, 1);
  assert.equal(res.stats.sharedGeometryCount, 3);
  assert.equal(res.stats.sharedMaterialCount, 3);
  assert.match(res.jsCode, /new THREE\.InstancedMesh/);
  assert.ok(res.objects.every((o) => o.strategy === 'instanced'));

  res.dispose();
  entries.forEach((e) => e.geometry.dispose());
});

test('Super Optimasiya safely falls back to MeshOptimization on complex monkey mesh', () => {
  const monkeyGeo = createPrimitiveGeometry('monkey');
  const data = createSceneObject('monkey', { id: 'mk_1', name: 'Meymun Baş' });

  const res = runSuperOptimization([{ data, geometry: monkeyGeo }], 'MonkeyFallback');
  const rep = res.objects[0];
  assert.equal(rep.generator, 'MeshOptimization');
  assert.equal(rep.strategy, 'mesh');
  assert.equal(rep.normalsOk, true);
  assert.equal(res.stats.meshOptimizedCount, 1);
  assert.equal(res.stats.mathReconstructedCount, 0);

  res.dispose();
  monkeyGeo.dispose();
});

test('Super Optimasiya recognizes all 5 new polyhedra & TorusKnot constructors', () => {
  const cases: { name: string; geo: THREE.BufferGeometry; expected: string }[] = [
    { name: 'Tetra', geo: new THREE.TetrahedronGeometry(0.9, 0), expected: 'THREE.TetrahedronGeometry' },
    { name: 'Octa', geo: new THREE.OctahedronGeometry(0.95, 0), expected: 'THREE.OctahedronGeometry' },
    { name: 'Dodeca', geo: new THREE.DodecahedronGeometry(0.85, 0), expected: 'THREE.DodecahedronGeometry' },
    { name: 'Icosa', geo: new THREE.IcosahedronGeometry(0.9, 0), expected: 'THREE.IcosahedronGeometry' },
    { name: 'TorusKnot', geo: new THREE.TorusKnotGeometry(0.75, 0.22, 64, 12, 2, 3), expected: 'THREE.TorusKnotGeometry' },
  ];

  const entries: ThreeJsExportEntry[] = cases.map((c, i) => ({
    data: createSceneObject('cube', { id: `np_${i}`, name: c.name, position: [i * 3, 0, 0] }),
    geometry: c.geo,
  }));

  const res = runSuperOptimization(entries, 'New5Shapes');
  for (const c of cases) {
    const rep = res.objects.find((o) => o.name === c.name);
    assert.ok(rep, `Missing report for ${c.name}`);
    assert.equal(
      rep!.generator,
      c.expected,
      `${c.name}: expected ${c.expected}, got ${rep!.generator} (rolledBack=${rep!.rolledBack}, reason=${rep!.rollbackReason})`
    );
    assert.equal(rep!.strategy, 'parametric');
    assert.ok(rep!.descriptor);
    const rebuilt = buildSuperGeometry(rep!.descriptor!);
    assert.ok(rebuilt.getAttribute('position').count > 0);
    rebuilt.dispose();
  }

  assert.equal(res.stats.polyhedraRecognizedCount, 4);
  assert.equal(res.stats.mathReconstructedCount, 5);
  res.dispose();
  cases.forEach((c) => c.geo.dispose());
});

test('Super Optimasiya handles multi-axis ExtrudeGeometry and RDP contour simplification', () => {
  const shape = new THREE.Shape();
  // Dense nearly-collinear edges along a rounded rectangle so RDP simplifies redundant points
  const pts: [number, number][] = [];
  for (let i = 0; i <= 12; i++) pts.push([-1 + (2 * i) / 12, -0.6]);
  for (let i = 1; i <= 12; i++) pts.push([1, -0.6 + (1.2 * i) / 12]);
  for (let i = 1; i <= 12; i++) pts.push([1 - (2 * i) / 12, 0.6]);
  for (let i = 1; i < 12; i++) pts.push([-1, 0.6 - (1.2 * i) / 12]);
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();

  const geoY = new THREE.ExtrudeGeometry(shape, { depth: 0.45, bevelEnabled: false });
  geoY.rotateX(-Math.PI / 2);

  const geoX = new THREE.ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false });
  geoX.rotateY(Math.PI / 2);

  const entries: ThreeJsExportEntry[] = [
    { data: createSceneObject('cube', { id: 'ex_y', name: 'ExtrudeY', position: [0, 0, 0] }), geometry: geoY },
    { data: createSceneObject('cube', { id: 'ex_x', name: 'ExtrudeX', position: [4, 0, 0] }), geometry: geoX },
  ];

  const res = runSuperOptimization(entries, 'MultiAxisExtrude', {
    enableContourSimplify: true,
    errorTolerance: 0.02,
  });

  for (const rep of res.objects) {
    assert.equal(rep.generator, 'THREE.ExtrudeGeometry', `${rep.name} should be ExtrudeGeometry, got ${rep.generator}`);
    assert.equal(rep.strategy, 'parametric');
    assert.ok((rep.contourPointsSaved ?? 0) > 0, `${rep.name} should simplify collinear contour points`);
  }
  assert.ok(res.stats.contourPointsSaved > 0);

  res.dispose();
  geoY.dispose();
  geoX.dispose();
});

test('Super Optimasiya strips degenerate and duplicate triangles on fallback meshes', () => {
  // Take monkey geometry and inject 1 degenerate triangle + 2 duplicate triangles
  const monkey = createPrimitiveGeometry('monkey').toNonIndexed();
  const pos = monkey.getAttribute('position') as THREE.BufferAttribute;
  const origArr = pos.array as Float32Array;
  const extraVerts = new Float32Array(origArr.length + 9 * 3);
  extraVerts.set(origArr, 0);
  // Degenerate zero-area triangle
  extraVerts.set([0, 0, 0, 0, 0, 0, 1, 0, 0], origArr.length);
  // Duplicate of first triangle
  extraVerts.set(origArr.subarray(0, 9), origArr.length + 9);
  // Duplicate of second triangle
  extraVerts.set(origArr.subarray(9, 18), origArr.length + 18);

  const dirty = new THREE.BufferGeometry();
  dirty.setAttribute('position', new THREE.BufferAttribute(extraVerts, 3));
  dirty.computeVertexNormals();

  const res = runSuperOptimization(
    [{ data: createSceneObject('monkey', { id: 'dirty_1', name: 'DirtyMonkey' }), geometry: dirty }],
    'DegenerateStrip'
  );

  assert.ok(
    res.stats.degenerateTrianglesRemoved >= 3,
    `Expected >=3 degenerate/duplicate triangles removed, got ${res.stats.degenerateTrianglesRemoved}`
  );
  assert.ok((res.objects[0].degenerateTrianglesRemoved ?? 0) >= 3);

  res.dispose();
  monkey.dispose();
  dirty.dispose();
});

test('Super Optimasiya emits valid Base64 quantized fallback mesh with working _dq decoder', () => {
  const monkeyGeo = createPrimitiveGeometry('monkey');
  const data = createSceneObject('monkey', { id: 'mk_q', name: 'MeymunQ' });

  const res = runSuperOptimization([{ data, geometry: monkeyGeo }], 'QuantizedTest', {
    enableQuantizedMesh: true,
    enableCompactCode: true,
  });

  const rep = res.objects[0];
  assert.equal(rep.quantizedBinary, true);
  assert.equal(res.stats.quantizedMeshCount, 1);
  assert.match(res.jsCode, /const _dq=\(/);
  assert.match(res.jsCode, /_dq\('/);

  // Extract and run the emitted _dq helper + its first invocation against real THREE
  const fnStart = res.jsCode.indexOf('const _dq=(');
  const callStart = res.jsCode.indexOf("_dq('", fnStart);
  assert.ok(fnStart >= 0 && callStart > fnStart);
  const callEnd = res.jsCode.indexOf(');', callStart);
  const fnEnd = res.jsCode.indexOf('\n', fnStart);
  const fnCode = res.jsCode.slice(fnStart, fnEnd);
  const callCode = res.jsCode.slice(callStart, callEnd + 1);

  const decoded = new Function('THREE', `${fnCode}; return ${callCode};`)(THREE) as THREE.BufferGeometry;
  const posAttr = decoded.getAttribute('position');
  const normAttr = decoded.getAttribute('normal');
  assert.ok(posAttr && posAttr.count > 0);
  assert.ok(normAttr && normAttr.count === posAttr.count);
  assert.ok(decoded.getIndex() && decoded.getIndex()!.count > 0);
  for (let i = 0; i < Math.min(30, posAttr.count); i++) {
    assert.ok(Number.isFinite(posAttr.getX(i)));
    assert.ok(Number.isFinite(posAttr.getY(i)));
    assert.ok(Number.isFinite(posAttr.getZ(i)));
  }

  // Also ensure compact emission is strictly smaller than pretty-printed mode
  const resPretty = runSuperOptimization([{ data, geometry: monkeyGeo }], 'QuantizedTest', {
    enableQuantizedMesh: true,
    enableCompactCode: false,
  });
  assert.ok(
    res.jsCode.length < resPretty.jsCode.length,
    `Compact JS (${res.jsCode.length}) should be smaller than pretty JS (${resPretty.jsCode.length})`
  );

  decoded.dispose();
  res.dispose();
  resPretty.dispose();
  monkeyGeo.dispose();
});

test('Super Optimasiya deduplicates identical freeform meshes via content hash and lowers draw calls', () => {
  const mat = {
    color: '#ef4444',
    roughness: 0.4,
    metalness: 0.2,
    emissive: '#000000',
    emissiveIntensity: 0,
    opacity: 1,
    clearcoat: 0,
    transmission: 0,
    wireframe: false,
    flatShading: false,
    doubleSided: false,
  };
  const g1 = createPrimitiveGeometry('monkey');
  const g2 = createPrimitiveGeometry('monkey');

  const entries: ThreeJsExportEntry[] = [
    { data: createSceneObject('monkey', { id: 'm1', name: 'M1', position: [0, 0, 0], material: mat }), geometry: g1 },
    { data: createSceneObject('monkey', { id: 'm2', name: 'M2', position: [4, 0, 0], material: mat }), geometry: g2 },
  ];

  const res = runSuperOptimization(entries, 'HashDedupTest');
  assert.equal(res.stats.drawCallsBefore, 2);
  assert.equal(res.stats.drawCallsAfter, 1);
  assert.equal(res.stats.instancedGroupCount, 1);
  assert.equal(res.stats.sharedGeometryCount, 1);

  res.dispose();
  g1.dispose();
  g2.dispose();
});

test('Super Optimasiya exports cameraConfig, cameraKeyframesData, sampleCameraAtFrame, fps, and rounded keyframes', () => {
  const geo = createPrimitiveGeometry('cube');
  const obj = createSceneObject('cube', {
    id: 'cam_anim_box',
    name: 'AnimBox',
    keyframes: [
      {
        frame: 1,
        position: [0.42000000000000004, 1.2000000000000002, 0.5454545454545454],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        easing: 'linear',
      },
      {
        frame: 25,
        position: [2.5, 1.2, 0],
        rotation: [0, Math.PI / 2, 0],
        scale: [1, 1, 1],
        easing: 'linear',
      },
    ],
  });

  const res = runSuperOptimization([{ data: obj, geometry: geo }], 'CamAnimScene', {
    world: {
      background: '#111827',
      environmentIntensity: 1,
      fogEnabled: false,
      fogColor: '#111827',
      fogDensity: 0.02,
      showGrid: true,
      showAxes: true,
      showLightHelpers: false,
      exposure: 1,
    },
    camera: {
      position: [4.123456, 3.987654, 8.5],
      target: [0.1, 0.2, 0.3],
      fov: 45.678,
    },
    cameraKeyframes: [
      {
        frame: 10,
        position: [0, 2, 10],
        target: [0, 0, 0],
        fov: 40,
        easing: 'linear',
      },
      {
        frame: 20,
        position: [10, 6, 0],
        target: [2, 1, 0],
        fov: 60,
        easing: 'step',
      },
      {
        frame: 30,
        position: [20, 6, 0],
        target: [2, 1, 0],
        fov: 60,
        easing: 'linear',
      },
    ],
    fps: 30,
  });

  for (const code of [res.jsCode, res.tsCode]) {
    assert.match(code, /export const animationFps = 30;/);
    assert.equal((code.match(/export const animationFps/g) ?? []).length, 1);
    assert.equal((code.match(/function _evalEase\(/g) ?? []).length, 1);
    assert.match(code, /export const cameraConfig/);
    assert.match(code, /export function createCamera\(/);
    assert.match(code, /export const cameraKeyframesData/);
    assert.match(code, /export function sampleCameraAtFrame\(/);
    assert.match(code, /export function createAnimationClip\(/);
    assert.match(code, /export const keyframesData/);

    // Float noise must be rounded cleanly
    assert.ok(!code.includes('0.42000000000000004'), 'Keyframe float noise should be rounded');
    assert.ok(!code.includes('1.2000000000000002'), 'Keyframe float noise should be rounded');
    assert.ok(code.includes('0.42') && code.includes('0.5455'), 'Expected 4-decimal rounded values');

    // Camera & animation functions must appear before large keyframesData array
    const camIdx = code.indexOf('export const cameraConfig');
    const clipFnIdx = code.indexOf('export function createAnimationClip');
    const kfDataIdx = code.indexOf('export const keyframesData');
    assert.ok(camIdx < clipFnIdx && clipFnIdx < kfDataIdx);
  }

  // Runtime execution check on emitted JS module
  const runtimeCode = res.jsCode
    .replace(/import \* as THREE from 'three';\s*/, '')
    .replace(/export /g, '')
    + '\nreturn { cameraConfig, createCamera, cameraKeyframesData, sampleCameraAtFrame, createAnimationClip, animationFps };';
  const mod = new Function('THREE', runtimeCode)(THREE) as {
    animationFps: number;
    cameraConfig: { position: [number, number, number]; target: [number, number, number]; fov: number };
    createCamera: (aspect?: number) => THREE.PerspectiveCamera;
    sampleCameraAtFrame: (frame: number) => { position: [number, number, number]; target: [number, number, number]; fov: number } | null;
    createAnimationClip: () => THREE.AnimationClip | null;
  };

  assert.equal(mod.animationFps, 30);
  assert.deepEqual(mod.cameraConfig, { position: [4.1235, 3.9877, 8.5], target: [0.1, 0.2, 0.3], fov: 45.68 });

  const cam = mod.createCamera(16 / 9);
  assert.ok(cam instanceof THREE.PerspectiveCamera);
  assert.equal(cam.fov, 45.68);
  assert.ok(Math.abs(cam.position.x - 4.1235) < 1e-4);

  // Clamping before first & after last
  assert.deepEqual(mod.sampleCameraAtFrame(0)?.position, [0, 2, 10]);
  assert.deepEqual(mod.sampleCameraAtFrame(50)?.position, [20, 6, 0]);
  // Linear midpoint between frame 10 and 20
  const mid = mod.sampleCameraAtFrame(15)!;
  assert.deepEqual(mid.position, [5, 4, 5]);
  assert.deepEqual(mid.target, [1, 0.5, 0]);
  assert.equal(mid.fov, 50);
  // Step hold between frame 20 and 30
  assert.deepEqual(mod.sampleCameraAtFrame(25)?.position, [10, 6, 0]);

  const clip = mod.createAnimationClip();
  assert.ok(clip && clip.tracks.length === 3);

  // Verify Super JSON preserves camera node, metadata, fps, and baked camera animation tracks
  const superJson = JSON.parse(res.threeJson) as {
    object: {
      userData?: { threelender?: { fps: number; camera: { fov: number }; cameraKeyframes: unknown[] } };
      children?: { name?: string; type?: string }[];
    };
    animations?: { tracks: { name: string }[] }[];
  };
  assert.equal(superJson.object.userData?.threelender?.fps, 30);
  assert.equal(superJson.object.userData?.threelender?.camera.fov, 45.68);
  assert.equal(superJson.object.userData?.threelender?.cameraKeyframes.length, 3);
  assert.ok(
    superJson.object.children?.some((c) => c.type === 'PerspectiveCamera' && c.name === 'Threelender_Camera')
  );
  assert.ok(superJson.animations?.[0].tracks.some((t) => t.name === 'Threelender_Camera.position'));
  assert.ok(superJson.animations?.[0].tracks.some((t) => t.name === 'Threelender_Camera.quaternion'));
  assert.ok(superJson.animations?.[0].tracks.some((t) => t.name === 'AnimBox.position'));

  // Static camera (no keyframes) should emit cameraConfig + createCamera without fake cameraKeyframesData
  const staticObj = createSceneObject('cube', { id: 'stat_box', name: 'StaticBox' });
  const resStatic = runSuperOptimization([{ data: staticObj, geometry: geo }], 'StaticCamScene', {
    camera: { position: [1, 2, 3], target: [0, 0, 0], fov: 50 },
  });
  assert.match(resStatic.jsCode, /export const cameraConfig/);
  assert.match(resStatic.jsCode, /export function createCamera\(/);
  assert.ok(!resStatic.jsCode.includes('cameraKeyframesData'));
  assert.ok(!resStatic.jsCode.includes('createAnimationClip'));

  res.dispose();
  resStatic.dispose();
  geo.dispose();
});


