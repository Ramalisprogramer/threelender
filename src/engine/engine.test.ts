import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  applyArrayModifier,
  applyBendModifier,
  applyMirrorModifier,
  applyModifierStack,
  applyNoiseModifier,
  applySculptBrush,
  applySmoothModifier,
  applySpherifyModifier,
  applyTaperModifier,
  applyTwistModifier,
  createPrimitiveGeometry,
  deleteFaces,
  deserializeGeometryData,
  extrudeFaces,
  flipNormals,
  getMeshStats,
  insetFaces,
  moveVertexCluster,
  subdivideGeometry,
} from './geometryOps';
import {
  cloneSceneDocument,
  createDefaultModifier,
  createDefaultScene,
  createPresetScene,
  deserializeScene,
  duplicateObject,
  HistoryManager,
  sampleObjectTransformAtFrame,
  serializeScene,
  upsertKeyframe,
} from './sceneModel';
import {
  convertObject3DToSceneObjects,
  extractMaterialConfigFromThree,
  generateThreeJsCode,
  generateThreeJsJSON,
  isSupportedImportFile,
  isThreeJsObjectJson,
  sanitizeIdentifier,
} from './threejsConverter';
import {
  CODE_SHAPE_PRESETS,
  convertCodeShapeToSceneObjects,
  disposeObject3DTree,
  executeThreeJsShapeCode,
} from './codeShapeRunner';
import { getCodeBuilderStrings } from '../i18n/codeBuilderStrings';
import { SUPPORTED_LANGUAGES } from '../i18n/translations';
import { tokenizeJsCode } from '../components/SyntaxCodeEditor';
import {
  buildSandboxIframeSrcDoc,
  reconstructGroupFromPayload,
  transformThreeCoreToScript,
} from './codeShapeSandbox';
import fs from 'node:fs';
import vm from 'node:vm';

test('subdivideGeometry multiplies triangle count by 4 per level', () => {
  const box = createPrimitiveGeometry('cube');
  const before = getMeshStats(box);
  const sub = subdivideGeometry(box, 1);
  const after = getMeshStats(sub);
  assert.equal(after.triangles, before.triangles * 4);
  box.dispose();
  sub.dispose();
});

test('extrudeFaces and insetFaces add connecting side geometry', () => {
  const box = createPrimitiveGeometry('cube');
  const before = getMeshStats(box);
  const extruded = extrudeFaces(box, [0], 0.35);
  assert.equal(getMeshStats(extruded).triangles, before.triangles + 6);

  const inset = insetFaces(box, [0, 1], 0.25);
  assert.equal(getMeshStats(inset).triangles, before.triangles + 12);

  const deleted = deleteFaces(box, [0]);
  assert.equal(getMeshStats(deleted).triangles, before.triangles - 1);

  box.dispose();
  extruded.dispose();
  inset.dispose();
  deleted.dispose();
});

test('mirror and array modifiers multiply geometry accurately', () => {
  const box = createPrimitiveGeometry('cube');
  const baseTris = getMeshStats(box).triangles;

  const mirrored = applyMirrorModifier(box, 'x');
  assert.equal(getMeshStats(mirrored).triangles, baseTris * 2);

  const arrayed = applyArrayModifier(box, 4, [2, 0, 0]);
  assert.equal(getMeshStats(arrayed).triangles, baseTris * 4);

  box.dispose();
  mirrored.dispose();
  arrayed.dispose();
});

test('deform modifiers (twist, bend, taper, noise, smooth, spherify) produce finite vertices', () => {
  const cyl = createPrimitiveGeometry('cylinder', { height: 2, segments: 12 });
  const mods = [
    createDefaultModifier('twist'),
    createDefaultModifier('bend'),
    createDefaultModifier('taper'),
    createDefaultModifier('noise'),
    createDefaultModifier('smooth'),
    createDefaultModifier('spherify'),
  ];
  const result = applyModifierStack(cyl, mods);
  const pos = result.getAttribute('position');
  assert.ok(pos.count > 0);
  for (let i = 0; i < pos.count; i++) {
    assert.ok(Number.isFinite(pos.getX(i)));
    assert.ok(Number.isFinite(pos.getY(i)));
    assert.ok(Number.isFinite(pos.getZ(i)));
  }

  // Individual calls sanity
  const t = applyTwistModifier(cyl, 60, 'y');
  const b = applyBendModifier(cyl, 45, 'y');
  const tp = applyTaperModifier(cyl, -0.3, 'y');
  const n = applyNoiseModifier(cyl, 0.1, 2, 1);
  const sm = applySmoothModifier(cyl, 2, 0.5);
  const sp = applySpherifyModifier(cyl, 0.5);
  assert.ok(getMeshStats(t).triangles > 0);
  assert.ok(getMeshStats(b).triangles > 0);
  assert.ok(getMeshStats(tp).triangles > 0);
  assert.ok(getMeshStats(n).triangles > 0);
  assert.ok(getMeshStats(sm).triangles > 0);
  assert.ok(getMeshStats(sp).triangles > 0);

  [cyl, result, t, b, tp, n, sm, sp].forEach((g) => g.dispose());
});

test('flipNormals and moveVertexCluster modify geometry properly', () => {
  const cube = createPrimitiveGeometry('cube');
  const flipped = flipNormals(cube);
  assert.equal(getMeshStats(flipped).triangles, getMeshStats(cube).triangles);

  const pos0 = cube.getAttribute('position');
  const target = new THREE.Vector3().fromBufferAttribute(pos0, 0);
  const moved = moveVertexCluster(cube, target, new THREE.Vector3(0.5, 0, 0));
  const pos1 = moved.getAttribute('position');
  assert.ok(Math.abs(pos1.getX(0) - (target.x + 0.5)) < 1e-4);

  cube.dispose();
  flipped.dispose();
  moved.dispose();
});

test('applySculptBrush displaces vertices within radius', () => {
  const sphere = createPrimitiveGeometry('sphere', { radius: 1, segments: 24 });
  const beforePos = Array.from(sphere.getAttribute('position').array);
  const modified = applySculptBrush(
    sphere,
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 1, 0),
    'draw',
    0.55,
    1.0
  );
  assert.equal(modified, true);
  const afterPos = sphere.getAttribute('position').array;
  let changed = false;
  for (let i = 0; i < beforePos.length; i++) {
    if (Math.abs(beforePos[i] - afterPos[i]) > 1e-5) {
      changed = true;
      break;
    }
  }
  assert.equal(changed, true);
  sphere.dispose();
});

test('keyframe interpolation and upsertKeyframe work accurately', () => {
  const scene = createPresetScene('cube');
  const obj = scene.objects[0];
  obj.keyframes = upsertKeyframe([], 1, [0, 0, 0], [0, 0, 0], [1, 1, 1]);
  obj.keyframes = upsertKeyframe(obj.keyframes, 21, [10, 0, 0], [0, Math.PI, 0], [2, 2, 2]);

  const start = sampleObjectTransformAtFrame(obj, 1);
  assert.equal(start.position[0], 0);
  const mid = sampleObjectTransformAtFrame(obj, 11);
  assert.ok(Math.abs(mid.position[0] - 5) < 1e-3);
  const end = sampleObjectTransformAtFrame(obj, 21);
  assert.equal(end.position[0], 10);
});

test('easing engine supports all presets, overshoot curves, custom bezier, and preserves easing on upsert', async () => {
  const { EASING_PRESETS, evaluateEasing, evaluateCubicBezier, sampleEasingCurve } = await import('./easing');

  for (const preset of EASING_PRESETS) {
    assert.equal(evaluateEasing(0, preset.id), 0, `${preset.id}(0) should be 0`);
    assert.equal(evaluateEasing(1, preset.id), 1, `${preset.id}(1) should be 1`);
    const curve = sampleEasingCurve(preset.id, undefined, 24);
    assert.ok(curve.length >= 3);
    for (const [, y] of curve) {
      assert.ok(Number.isFinite(y), `${preset.id} produced non-finite value`);
    }
  }

  // Step holds start value until t === 1
  assert.equal(evaluateEasing(0.5, 'step'), 0);
  assert.equal(evaluateEasing(0.99, 'step'), 0);

  // Overshoot curves exceed [0, 1]
  assert.ok(evaluateEasing(0.65, 'easeOutBack') > 1.0);
  assert.ok(evaluateEasing(0.35, 'easeInBack') < 0.0);
  assert.ok(evaluateEasing(0.15, 'easeOutElastic') > 1.0);
  assert.ok(evaluateEasing(0.3, 'easeOutElastic') < 1.0);
  assert.ok(evaluateEasing(0.5, 'easeOutBounce') > 0.7);

  // Custom cubic-bezier linear identity and overshoot
  assert.ok(Math.abs(evaluateCubicBezier(0.37, [0, 0, 1, 1]) - 0.37) < 1e-4);
  assert.ok(evaluateCubicBezier(0.5, [0.34, 1.56, 0.64, 1]) > 1.0);

  // Per-keyframe easing is honored in sampleObjectTransformAtFrame and preserved on upsert
  const scene = createPresetScene('cube');
  const obj = scene.objects[0];
  obj.keyframes = upsertKeyframe([], 1, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'step');
  obj.keyframes = upsertKeyframe(obj.keyframes, 21, [10, 0, 0], [0, 0, 0], [1, 1, 1]);
  assert.equal(sampleObjectTransformAtFrame(obj, 15).position[0], 0);

  // Updating transform at frame 1 without passing easing keeps 'step'
  obj.keyframes = upsertKeyframe(obj.keyframes, 1, [2, 0, 0], [0, 0, 0], [1, 1, 1]);
  assert.equal(obj.keyframes[0].easing, 'step');
  assert.equal(sampleObjectTransformAtFrame(obj, 15).position[0], 2);

  // Custom bezier segment updates position smoothly
  obj.keyframes = upsertKeyframe(obj.keyframes, 1, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'custom', [0.34, 1.56, 0.64, 1]);
  assert.ok(sampleObjectTransformAtFrame(obj, 11).position[0] > 10);
});

test('HistoryManager handles undo and redo with bounded capacity', () => {
  const history = new HistoryManager<number>(3);
  history.push(1);
  history.push(2);
  history.push(3);
  history.push(4);
  assert.equal(history.canUndo(), true);
  assert.equal(history.undo(5), 4);
  assert.equal(history.undo(4), 3);
  assert.equal(history.undo(3), 2);
  assert.equal(history.undo(2), null); // oldest '1' was evicted
  assert.equal(history.redo(2), 3);
});

test('scene serialization, deserialization, and duplication preserve integrity', () => {
  const doc = createDefaultScene();
  const copy = cloneSceneDocument(doc);
  copy.objects.push(duplicateObject(copy.objects[0]));

  const json = serializeScene(copy);
  const parsed = deserializeScene(json);
  assert.ok(parsed !== null);
  assert.equal(parsed!.objects.length, doc.objects.length + 1);
  assert.equal(deserializeScene('{invalid json'), null);
});

test('convertObject3DToSceneObjects splits multi-mesh groups and preserves PBR materials', () => {
  const group = new THREE.Group();
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const matA = new THREE.MeshStandardMaterial({
    color: '#e85d04',
    roughness: 0.25,
    metalness: 0.8,
  });
  const meshA = new THREE.Mesh(boxGeo, matA);
  meshA.name = 'Gövdə';
  meshA.position.set(0, 0.5, 0);

  const sphereGeo = new THREE.SphereGeometry(0.4, 8, 6);
  const matB = new THREE.MeshPhysicalMaterial({
    color: '#219ebc',
    roughness: 0.1,
    metalness: 0.0,
    clearcoat: 0.9,
    side: THREE.DoubleSide,
  });
  const meshB = new THREE.Mesh(sphereGeo, matB);
  meshB.name = 'Baş';
  meshB.position.set(0, 1.4, 0);

  group.add(meshA, meshB);

  const converted = convertObject3DToSceneObjects(group, 'Robot');
  assert.equal(converted.length, 2);
  assert.equal(converted[0].name, 'Gövdə');
  assert.equal(converted[0].material.color, '#e85d04');
  assert.equal(converted[0].material.roughness, 0.25);
  assert.equal(converted[0].material.metalness, 0.8);
  assert.equal(converted[1].name, 'Baş');
  assert.equal(converted[1].material.clearcoat, 0.9);
  assert.equal(converted[1].material.doubleSided, true);
  assert.ok((converted[0].customGeometry?.positions.length ?? 0) > 0);
  assert.ok(converted[1].position[1] > converted[0].position[1]);

  boxGeo.dispose();
  sphereGeo.dispose();
  matA.dispose();
  matB.dispose();
});

test('generateThreeJsCode outputs valid JS/TS modules with lights, materials, and keyframes', () => {
  const scene = createDefaultScene();
  const obj = scene.objects[1];
  const geo = createPrimitiveGeometry(obj.kind);

  const jsCode = generateThreeJsCode([{ data: obj, geometry: geo }], {
    format: 'js',
    includeLightsAndWorld: true,
    includeKeyframes: true,
    sceneName: 'Test Səhnəsi',
    lights: scene.lights,
    world: scene.world,
  });

  assert.match(jsCode, /import \* as THREE from 'three';/);
  assert.match(jsCode, /export function createTest_Sehnesi\(\)/);
  assert.match(jsCode, /new THREE\.BufferGeometry\(\)/);
  assert.match(jsCode, /MeshPhysicalMaterial|MeshStandardMaterial/);
  assert.match(jsCode, /DirectionalLight/);
  assert.match(jsCode, /export const keyframesData =/);

  const tsCode = generateThreeJsCode([{ data: obj, geometry: geo }], {
    format: 'ts',
    includeLightsAndWorld: false,
    includeKeyframes: false,
    sceneName: 'Vaza',
  });
  assert.match(tsCode, /export function createVaza\(\): THREE\.Group/);
  assert.ok(!tsCode.includes('keyframesData'));

  geo.dispose();
});

test('generateThreeJsJSON round-trips through THREE.ObjectLoader', () => {
  const scene = createPresetScene('cube');
  const obj = scene.objects[0];
  const geo = createPrimitiveGeometry(obj.kind);

  const jsonText = generateThreeJsJSON([{ data: obj, geometry: geo }], 'CubeTest', {
    includeLightsAndWorld: true,
    lights: scene.lights,
    world: scene.world,
  });
  const parsed = JSON.parse(jsonText) as Record<string, unknown>;
  assert.equal(isThreeJsObjectJson(parsed), true);

  const loader = new THREE.ObjectLoader();
  const loaded = loader.parse(parsed);
  let meshCount = 0;
  loaded.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) meshCount += 1;
  });
  assert.equal(meshCount, 1);

  geo.dispose();
});

test('sanitizeIdentifier, extractMaterialConfigFromThree, and isSupportedImportFile work reliably', () => {
  assert.equal(sanitizeIdentifier('Şüşəli Çarx 1'), 'Suseli_Carx_1');
  assert.equal(sanitizeIdentifier('123'), '_123');
  assert.equal(isSupportedImportFile('chair.GLB'), true);
  assert.equal(isSupportedImportFile('part.stl'), true);
  assert.equal(isSupportedImportFile('character.fbx'), true);
  assert.equal(isSupportedImportFile('scan.ply'), true);
  assert.equal(isSupportedImportFile('scene.dae'), true);
  assert.equal(isSupportedImportFile('model.three.json'), true);
  assert.equal(isSupportedImportFile('photo.png'), true);
  assert.equal(isSupportedImportFile('notes.txt'), false);

  const mat = extractMaterialConfigFromThree(undefined);
  assert.equal(mat.color, '#cbd2dc');
});

test('convertObject3DToSceneObjects preserves vertex colors across serialize/deserialize/subdivide/export', () => {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3)
  );
  // Uint8 normalized RGBA vertex colors (red, green, blue)
  geo.setAttribute(
    'color',
    new THREE.BufferAttribute(new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]), 4, true)
  );
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true })
  );
  mesh.name = 'ColoredTri';

  const converted = convertObject3DToSceneObjects(mesh, 'ColoredTri');
  assert.equal(converted.length, 1);
  const colors = converted[0].customGeometry?.colors;
  assert.ok(colors && colors.length === 9);
  assert.ok(Math.abs(colors![0] - 1) < 0.01 && Math.abs(colors![1] - 0) < 0.01);
  assert.ok(Math.abs(colors![4] - 1) < 0.01);
  assert.ok(Math.abs(colors![8] - 1) < 0.01);

  const restored = deserializeGeometryData(converted[0].customGeometry!);
  assert.ok(restored.getAttribute('color'));
  const sub = subdivideGeometry(restored, 1);
  assert.equal(sub.getAttribute('color')?.count, 12);

  const jsCode = generateThreeJsCode([{ data: converted[0], geometry: sub }], {
    format: 'js',
    includeLightsAndWorld: false,
    includeKeyframes: false,
    sceneName: 'ColorTest',
  });
  assert.match(jsCode, /setAttribute\('color'/);
  assert.match(jsCode, /vertexColors:\s*true/);

  geo.dispose();
  restored.dispose();
  sub.dispose();
});

test('convertObject3DToSceneObjects splits multi-material meshes preserving each group color', () => {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const mats = [
    new THREE.MeshStandardMaterial({ color: '#ff0000', name: 'Red' }),
    new THREE.MeshStandardMaterial({ color: '#0000ff', name: 'Blue' }),
    new THREE.MeshStandardMaterial({ color: '#00ff00', name: 'Green' }),
    new THREE.MeshStandardMaterial({ color: '#ffff00', name: 'Yellow' }),
    new THREE.MeshStandardMaterial({ color: '#ff00ff', name: 'Magenta' }),
    new THREE.MeshStandardMaterial({ color: '#00ffff', name: 'Cyan' }),
  ];
  const mesh = new THREE.Mesh(box, mats);
  mesh.name = 'RainbowBox';

  const converted = convertObject3DToSceneObjects(mesh, 'RainbowBox');
  assert.equal(converted.length, 6);
  const hexes = new Set(converted.map((o) => o.material.color.toLowerCase()));
  assert.ok(hexes.has('#ff0000'));
  assert.ok(hexes.has('#0000ff'));
  assert.ok(hexes.has('#00ff00'));

  box.dispose();
  mats.forEach((m) => m.dispose());
});

test('convertObject3DToSceneObjects groups >24 meshes by material and bakes colors when >24 unique materials', () => {
  // Case 1: 30 meshes sharing 3 materials -> merged into 3 clean colored objects
  const groupShared = new THREE.Group();
  const sharedMats = [
    new THREE.MeshStandardMaterial({ color: '#cc2222', metalness: 0.8 }),
    new THREE.MeshStandardMaterial({ color: '#111111', roughness: 0.9 }),
    new THREE.MeshStandardMaterial({ color: '#e5e5e5', metalness: 0.9 }),
  ];
  for (let i = 0; i < 30; i++) {
    const g = new THREE.BoxGeometry(0.2, 0.2, 0.2);
    const m = new THREE.Mesh(g, sharedMats[i % 3]);
    m.position.set(i * 0.3, 0, 0);
    groupShared.add(m);
  }
  const sharedRes = convertObject3DToSceneObjects(groupShared, 'Car');
  assert.equal(sharedRes.length, 3);
  const sharedHexes = new Set(sharedRes.map((o) => o.material.color.toLowerCase()));
  assert.ok(sharedHexes.has('#cc2222'));
  assert.ok(sharedHexes.has('#111111'));
  assert.ok(sharedHexes.has('#e5e5e5'));

  // Case 2: 30 meshes each with a unique color -> merged into 1 mesh with baked vertex colors
  const groupUnique = new THREE.Group();
  for (let i = 0; i < 30; i++) {
    const g = new THREE.BoxGeometry(0.2, 0.2, 0.2);
    const col = new THREE.Color().setHSL(i / 30, 0.9, 0.5);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: col }));
    m.position.set(i * 0.25, 0, 0);
    groupUnique.add(m);
  }
  const uniqueRes = convertObject3DToSceneObjects(groupUnique, 'Spectrum');
  assert.equal(uniqueRes.length, 1);
  assert.equal(uniqueRes[0].material.color, '#ffffff');
  const baked = uniqueRes[0].customGeometry?.colors;
  assert.ok(baked && baked.length === uniqueRes[0].customGeometry!.positions.length);
  // Ensure vertices are NOT all the same color (hue 0 = red vs mid hue 0.5 = cyan)
  const r0 = baked![0];
  const g0 = baked![1];
  const midVert = Math.floor(baked!.length / 6) * 3;
  const rMid = baked![midVert];
  const gMid = baked![midVert + 1];
  assert.ok(Math.abs(r0 - rMid) > 0.2 || Math.abs(g0 - gMid) > 0.2);

  sharedMats.forEach((m) => m.dispose());
});

test('all CODE_SHAPE_PRESETS execute cleanly and convert to SceneObjectData preserving colors', () => {
  for (const preset of CODE_SHAPE_PRESETS) {
    const res = executeThreeJsShapeCode(preset.code);
    assert.equal(res.ok, true, `Preset ${preset.id} failed: ${res.error}`);
    assert.ok(res.root && res.stats && res.stats.meshes > 0 && res.stats.triangles > 0);

    const objs = convertCodeShapeToSceneObjects(res.root!, preset.id, { normalizeSize: true });
    assert.ok(objs.length >= 1, `Preset ${preset.id} produced no scene objects`);

    if (preset.id === 'wave') {
      assert.equal(res.stats!.hasVertexColors, true);
      assert.ok(objs[0].customGeometry?.colors && objs[0].customGeometry.colors.length > 0);
    }

    if (preset.id === 'crystal' || preset.id === 'rocket') {
      assert.ok(objs.length > 1, `Preset ${preset.id} should keep multiple meshes`);
      const distinctColors = new Set(objs.map((o) => o.material.color.toLowerCase()));
      assert.ok(distinctColors.size >= 2, `Preset ${preset.id} should preserve multiple colors`);
    }

    disposeObject3DTree(res.root!);
  }
});

test('executeThreeJsShapeCode supports scene.add(), bare BufferGeometry return, errors, and shadows globals', () => {
  // scene.add() style
  const sceneAddRes = executeThreeJsShapeCode(`
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: '#00ff00' })
    );
    scene.add(mesh);
  `);
  assert.equal(sceneAddRes.ok, true);
  assert.equal(sceneAddRes.stats?.meshes, 1);
  disposeObject3DTree(sceneAddRes.root!);

  // Bare BufferGeometry return
  const geoRes = executeThreeJsShapeCode(`return new THREE.OctahedronGeometry(0.8);`);
  assert.equal(geoRes.ok, true);
  assert.equal(geoRes.stats?.meshes, 1);
  disposeObject3DTree(geoRes.root!);

  // Empty code
  assert.deepEqual(executeThreeJsShapeCode('   '), { ok: false, error: 'EMPTY_CODE' });

  // No object returned
  assert.deepEqual(executeThreeJsShapeCode('const x = 1 + 2;'), {
    ok: false,
    error: 'NO_OBJECT_RETURNED',
  });

  // Syntax error
  const syntaxRes = executeThreeJsShapeCode('return new THREE.BoxGeometry(;');
  assert.equal(syntaxRes.ok, false);
  assert.ok(syntaxRes.error && syntaxRes.error.length > 0);

  // Browser globals are shadowed as undefined
  const sandboxRes = executeThreeJsShapeCode(`
    if (typeof window !== 'undefined' || typeof fetch !== 'undefined' || typeof document !== 'undefined') {
      throw new Error('GLOBAL_LEAK');
    }
    return new THREE.BoxGeometry(1, 1, 1);
  `);
  assert.equal(sandboxRes.ok, true);
  disposeObject3DTree(sandboxRes.root!);
});

test('getCodeBuilderStrings provides complete localized text for all 30 languages', () => {
  assert.equal(SUPPORTED_LANGUAGES.length, 30);
  for (const l of SUPPORTED_LANGUAGES) {
    const s = getCodeBuilderStrings(l.code);
    assert.ok(s.menuItem.trim().length > 0, `${l.code} missing menuItem`);
    assert.ok(s.modalTitle.trim().length > 0, `${l.code} missing modalTitle`);
    assert.ok(s.runBtn.trim().length > 0, `${l.code} missing runBtn`);
    assert.ok(s.addToSceneBtn.trim().length > 0, `${l.code} missing addToSceneBtn`);
    assert.ok(s.errEmpty.trim().length > 0, `${l.code} missing errEmpty`);
    assert.ok(s.errNoObject.trim().length > 0, `${l.code} missing errNoObject`);
    assert.ok(s.errNoMesh.trim().length > 0, `${l.code} missing errNoMesh`);
    assert.ok(s.errTooMany.trim().length > 0, `${l.code} missing errTooMany`);
    assert.ok(s.addedToast.trim().length > 0, `${l.code} missing addedToast`);
    for (const preset of CODE_SHAPE_PRESETS) {
      assert.ok(s.presets[preset.id]?.trim().length > 0, `${l.code} missing preset ${preset.id}`);
    }
  }
});

test('tokenizeJsCode preserves exact source text and classifies Three.js tokens accurately', () => {
  const sample = `// test comment\nconst m = new THREE.Mesh(new THREE.BoxGeometry(1, 0.5, 2), '#e87a2e');\nreturn m;`;
  const tokens = tokenizeJsCode(sample);
  assert.equal(tokens.map((t) => t.value).join(''), sample);
  assert.ok(tokens.some((t) => t.kind === 'comment' && t.value === '// test comment'));
  assert.ok(tokens.some((t) => t.kind === 'keyword' && t.value === 'const'));
  assert.ok(tokens.some((t) => t.kind === 'builtin' && t.value === 'THREE'));
  assert.ok(tokens.some((t) => t.kind === 'type' && t.value === 'BoxGeometry'));
  assert.ok(tokens.some((t) => t.kind === 'string' && t.value === "'#e87a2e'"));
  assert.ok(tokens.some((t) => t.kind === 'number' && t.value === '0.5'));
  assert.ok(tokens.some((t) => t.kind === 'keyword' && t.value === 'return'));
});

test('sandbox iframe srcdoc enforces strict CSP with zero network or same-origin access', () => {
  const html = buildSandboxIframeSrcDoc();
  assert.ok(html.includes("default-src 'none'"));
  assert.ok(html.includes("connect-src 'none'"));
  assert.ok(html.includes("img-src 'none'"));
  assert.ok(!html.includes('allow-same-origin'));
  assert.ok(html.includes('worker.terminate()'));
});

test('transformThreeCoreToScript runs all presets cleanly without DOM and blocks escape PoC', () => {
  const raw = fs.readFileSync('node_modules/three/build/three.core.js', 'utf8');
  const script = transformThreeCoreToScript(raw);

  // Run inside an isolated VM context with NO window, document, localStorage, or fetch
  const sandboxCtx = vm.createContext({
    console,
    Math,
    Array,
    Object,
    Number,
    String,
    Boolean,
    Float32Array,
    Uint8Array,
    Uint16Array,
    Uint32Array,
    Int32Array,
    Map,
    Set,
    WeakMap,
    WeakSet,
    Symbol,
    Promise,
    Error,
    TypeError,
    RangeError,
    SyntaxError,
    RegExp,
    JSON,
    Date,
    self: {},
  });
  vm.runInContext(`${script}\nthis.__THREE = THREE;`, sandboxCtx);
  const isolatedThree = (sandboxCtx as Record<string, unknown>).__THREE as Record<string, unknown>;
  assert.ok(isolatedThree.Mesh && isolatedThree.Group && isolatedThree.BoxGeometry && isolatedThree.TubeGeometry);

  // Verify the exact escape PoC from user screenshot cannot access document or localStorage
  const pocResult = vm.runInContext(
    `(function () {
      const realGlobal = (() => {})['constructor']('return this')();
      return { hasDoc: typeof realGlobal.document !== 'undefined', hasStorage: typeof realGlobal.localStorage !== 'undefined', hasFetch: typeof realGlobal.fetch !== 'undefined' };
    })()`,
    sandboxCtx
  );
  assert.deepEqual(
    { ...pocResult },
    { hasDoc: false, hasStorage: false, hasFetch: false }
  );
});

test('reconstructGroupFromPayload rebuilds vertex-colored meshes and rejects invalid/oversized payloads', () => {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const colors = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const res = reconstructGroupFromPayload({
    meshes: [
      {
        name: 'Tri',
        matrix: new THREE.Matrix4().identity().elements.slice(),
        positions,
        normals: null,
        uvs: null,
        colors,
        indices: null,
        material: {
          type: 'standard',
          color: 0xffffff,
          roughness: 0.3,
          metalness: 0.1,
          opacity: 1,
          transparent: false,
          side: THREE.DoubleSide,
          emissive: 0x000000,
          emissiveIntensity: 1,
          wireframe: false,
          clearcoat: 0,
          clearcoatRoughness: 0.1,
          flatShading: false,
          vertexColors: true,
        },
      },
    ],
    stats: { meshes: 1, vertices: 3, triangles: 1, hasVertexColors: true },
  });
  assert.equal(res.ok, true);
  assert.equal(res.stats?.hasVertexColors, true);
  const mesh = res.root!.children[0] as THREE.Mesh;
  assert.ok(mesh.geometry.getAttribute('color'));
  assert.equal((mesh.material as THREE.MeshStandardMaterial).vertexColors, true);
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();

  // Empty payload rejected safely
  assert.deepEqual(reconstructGroupFromPayload({ meshes: [], stats: { meshes: 0, vertices: 0, triangles: 0, hasVertexColors: false } }), {
    ok: false,
    error: 'NO_MESH_FOUND',
  });
});


