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
