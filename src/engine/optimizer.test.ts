import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createDefaultScene, createSceneObject } from './sceneModel';
import { createPrimitiveGeometry, applyModifierStack } from './geometryOps';
import {
  recognizeGeometryMath,
  reconstructGeometryFromMath,
} from './mathRecognizer';
import {
  optimizeMeshGeometry,
  optimizeScene,
  parseF3DBinary,
} from './geometryOptimizer';
import type { ThreeJsExportEntry } from './threejsConverter';

test('Studia Səhnəsi benchmark: recognizes circular podium & parametric shapes with massive byte reduction', () => {
  const scene = createDefaultScene();
  const entries: ThreeJsExportEntry[] = scene.objects.map((obj) => {
    const base = createPrimitiveGeometry(obj.kind, obj.params);
    const eff = applyModifierStack(base, obj.modifiers);
    base.dispose();
    return { data: obj, geometry: eff };
  });

  const result = optimizeScene(
    entries,
    scene.name,
    'balanced',
    undefined,
    scene.lights,
    scene.world
  );

  // Inspect exact real metrics
  const s = result.summary;
  console.log('\n=== STUDIA SƏHNƏSİ BENCHMARK ===');
  console.log(`İlkin JS:         ${(s.originalBytes / 1024).toFixed(2)} KB (${s.originalBytes} B)`);
  console.log(`Optimallaşmış JS: ${(s.optimizedBytes / 1024).toFixed(2)} KB (${s.optimizedBytes} B)`);
  console.log(`Qənaət:           ${(s.savedBytes / 1024).toFixed(2)} KB (${s.compressionPercent}%)`);
  console.log(`Compact Binary:   ${(s.binaryBytes / 1024).toFixed(2)} KB (.f3db)`);
  console.log(`Three.js JSON:    ${(s.jsonBytes / 1024).toFixed(2)} KB`);
  console.log(`Vertexlər:        ${s.originalVertices} -> ${s.optimizedVertices}`);
  console.log(`Üçbucaqlar:       ${s.originalTriangles} -> ${s.optimizedTriangles}`);
  console.log(`Riyazi: ${s.mathReconstructedCount} | Mesh: ${s.meshOptimizedCount} | Hibrid: ${s.hybridCount} | Rollback: ${s.rolledBackCount}`);
  console.log(`Emal: ${s.processingMs} ms | Yenidən qurulma: ${s.reconstructionMs} ms`);
  console.log('Obyektlər:');
  for (const o of result.objects) {
    console.log(
      `  - ${o.name}: [${o.detectedShape}] strategy=${o.strategy} formula="${o.formulaLabel}" conf=${o.confidence} err=${o.maxError} verts=${o.originalVertices}->${o.optimizedVertices} bytes=${o.originalBytes}->${o.optimizedBytes} (${o.savingsPercent}%)`
    );
  }

  // Studia Podiumu MUST be recognized mathematically as cylinder/circular platform
  const podium = result.objects.find((o) => o.name === 'Studia Podiumu');
  assert.ok(podium, 'Studia Podiumu report missing');
  assert.equal(podium!.strategy, 'mathematical');
  assert.equal(podium!.mathShape?.kind, 'cylinder');
  assert.ok(podium!.savingsPercent > 80, `Expected podium >80% reduction, got ${podium!.savingsPercent}%`);

  // Overall compression should be real & significant
  assert.ok(s.optimizedBytes < s.originalBytes);
  assert.ok(s.compressionPercent > 40, `Expected >40% total JS reduction, got ${s.compressionPercent}%`);
  assert.ok(s.mathReconstructedCount >= 3, `Expected >=3 mathematical objects, got ${s.mathReconstructedCount}`);

  // Verify F3DB binary format decodes cleanly
  const decoded = parseF3DBinary(result.binaryBuffer);
  assert.ok(decoded !== null);
  assert.equal(decoded!.manifest.format, 'F3DB');
  assert.equal(decoded!.manifest.objects.length, scene.objects.length);

  result.dispose();
  entries.forEach((e) => e.geometry.dispose());
});

test('mathRecognizer accurately detects plane, disc, box, sphere, cylinder, cone, torus, polygon, and lathe purely from vertices', () => {
  // Plane
  const planeGeo = new THREE.PlaneGeometry(4, 2, 2, 2);
  planeGeo.rotateX(-Math.PI / 2);
  assert.equal(recognizeGeometryMath(planeGeo).shape?.kind, 'plane');
  planeGeo.dispose();

  // Disc
  const discGeo = new THREE.CircleGeometry(1.5, 32);
  discGeo.rotateX(-Math.PI / 2);
  assert.equal(recognizeGeometryMath(discGeo).shape?.kind, 'disc');
  discGeo.dispose();

  // Box
  const boxGeo = new THREE.BoxGeometry(2, 1, 3, 2, 2, 2);
  assert.equal(recognizeGeometryMath(boxGeo).shape?.kind, 'box');
  boxGeo.dispose();

  // Sphere
  const sphereGeo = new THREE.SphereGeometry(0.8, 24, 16);
  assert.equal(recognizeGeometryMath(sphereGeo).shape?.kind, 'sphere');
  sphereGeo.dispose();

  // Cylinder
  const cylGeo = new THREE.CylinderGeometry(1.2, 1.2, 0.5, 36);
  assert.equal(recognizeGeometryMath(cylGeo).shape?.kind, 'cylinder');
  cylGeo.dispose();

  // Cone
  const coneGeo = new THREE.ConeGeometry(0.9, 1.6, 28);
  assert.equal(recognizeGeometryMath(coneGeo).shape?.kind, 'cone');
  coneGeo.dispose();

  // Polygonal platform (6 sides)
  const hexGeo = new THREE.CylinderGeometry(1.1, 1.1, 0.35, 6);
  assert.equal(recognizeGeometryMath(hexGeo).shape?.kind, 'polygon');
  hexGeo.dispose();

  // Torus
  const torusGeo = new THREE.TorusGeometry(0.9, 0.2, 16, 40);
  const torusRes = recognizeGeometryMath(torusGeo);
  assert.equal(torusRes.shape?.kind, 'torus');
  const rebuiltTorus = reconstructGeometryFromMath(torusRes.shape!);
  assert.ok(rebuiltTorus.getAttribute('position').count > 0);
  torusGeo.dispose();
  rebuiltTorus.dispose();

  // Lathe (vase profile)
  const vaseGeo = createPrimitiveGeometry('vase');
  const latheRes = recognizeGeometryMath(vaseGeo, { allowLathe: true, maxError: 0.015 });
  assert.equal(latheRes.shape?.kind, 'lathe');
  vaseGeo.dispose();
});

test('mathRecognizer rejects complex non-parametric shapes (gear, arch, monkey) safely', () => {
  for (const kind of ['gear', 'arch', 'monkey'] as const) {
    const geo = createPrimitiveGeometry(kind);
    const res = recognizeGeometryMath(geo, { maxError: 0.015, allowLathe: true });
    assert.equal(res.shape, null, `Expected ${kind} NOT to be falsely classified as ${res.shape?.kind}`);
    geo.dispose();
  }
});

test('optimizeMeshGeometry welds duplicate vertices and produces Uint16 indexed geometry', () => {
  const box = createPrimitiveGeometry('cube');
  const nonIdx = box.toNonIndexed();
  const rawVerts = nonIdx.getAttribute('position').count;
  const opt = optimizeMeshGeometry(nonIdx, { weld: true, indexing: true, pruneAttributes: true });
  assert.ok(opt.weldedCount > 0);
  assert.ok(opt.geometry.getAttribute('position').count < rawVerts);
  assert.equal(opt.indexed, true);
  assert.equal(opt.indexType, 'Uint16');
  box.dispose();
  nonIdx.dispose();
  opt.geometry.dispose();
});

test('optimizeScene groups repeated identical objects into InstancedMesh and deduplicates materials', () => {
  const sharedMat = {
    color: '#d4a34a',
    roughness: 0.25,
    metalness: 0.9,
    emissive: '#000000',
    emissiveIntensity: 0,
    opacity: 1,
    clearcoat: 0,
    transmission: 0,
    wireframe: false,
    flatShading: false,
    doubleSided: false,
  };
  const a = createSceneObject('cylinder', {
    id: 'p1',
    name: 'Sütun 1',
    position: [0, 1, 0],
    params: { radius: 0.3, height: 2, segments: 24 },
    material: sharedMat,
  });
  const b = createSceneObject('cylinder', {
    id: 'p2',
    name: 'Sütun 2',
    position: [3, 1, 0],
    params: { radius: 0.3, height: 2, segments: 24 },
    material: sharedMat,
  });
  const c = createSceneObject('cylinder', {
    id: 'p3',
    name: 'Sütun 3',
    position: [6, 1, 0],
    params: { radius: 0.3, height: 2, segments: 24 },
    material: sharedMat,
  });
  const geoA = createPrimitiveGeometry('cylinder', a.params);
  const geoB = createPrimitiveGeometry('cylinder', b.params);
  const geoC = createPrimitiveGeometry('cylinder', c.params);

  const res = optimizeScene(
    [
      { data: a, geometry: geoA },
      { data: b, geometry: geoB },
      { data: c, geometry: geoC },
    ],
    'Sütunlar',
    'balanced'
  );

  assert.equal(res.summary.instancedGroupCount, 1);
  assert.equal(res.summary.sharedMaterialCount, 2);
  assert.match(res.jsCode, /new THREE\.InstancedMesh/);

  res.dispose();
  geoA.dispose();
  geoB.dispose();
  geoC.dispose();
});
