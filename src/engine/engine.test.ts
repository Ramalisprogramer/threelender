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
  getPrimitiveBottomOffset,
  insetFaces,
  moveVertexCluster,
  subdivideGeometry,
} from './geometryOps';
import {
  cloneSceneDocument,
  computeRangeSelection,
  createDefaultModifier,
  createDefaultScene,
  createObjectGroup,
  createPresetScene,
  createSceneObject,
  deleteObjectGroup,
  deserializeScene,
  duplicateObject,
  getGroupMemberObjectIds,
  getOutermostWhollySelectedGroupIds,
  HistoryManager,
  moveKeyframeToFrame,
  pruneEmptyGroups,
  renameObjectGroup,
  sampleCameraAtFrame,
  sampleObjectTransformAtFrame,
  serializeScene,
  setGroupVisibility,
  toggleGroupCollapsed,
  ungroupObjects,
  upsertCameraKeyframe,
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
import {
  applyExtractedKeyframes,
  extractKeyframesFromSource,
  prepareThreeJsTypeScript,
} from './tsImporter';
import { resolveSkyPreset, SKY_PRESETS } from './skyAndNeon';
import { decodeTlndr, encodeTlndr, isTlndrBuffer } from './tlndrFormat';
import { runSuperOptimization } from './superOptimizer';
import type { PrimitiveKind } from '../types/studio';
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

test('sampleObjectTransformAtFrame uses quaternion slerp on Euler-flipped group rotations', () => {
  const scene = createPresetScene('cube');
  const objA = scene.objects[0];
  const objB = duplicateObject(objA);

  // objA has unflipped Euler [0, 2.5, 0]; objB has Three.js equivalent flipped Euler
  const qTarget = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 2.5, 0, 'XYZ'));
  const eFlipped = new THREE.Euler().setFromQuaternion(qTarget, 'XYZ');

  objA.keyframes = upsertKeyframe([], 1, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'linear');
  objA.keyframes = upsertKeyframe(objA.keyframes, 21, [0, 0, 0], [0, 2.5, 0], [1, 1, 1], 'linear');

  objB.keyframes = upsertKeyframe([], 1, [2, 0, 0], [0, 0, 0], [1, 1, 1], 'linear');
  objB.keyframes = upsertKeyframe(
    objB.keyframes,
    21,
    [2, 0, 0],
    [eFlipped.x, eFlipped.y, eFlipped.z],
    [1, 1, 1],
    'linear'
  );

  // At midpoint (frame 11), both objects must have the exact same orientation quaternion
  const sA = sampleObjectTransformAtFrame(objA, 11);
  const sB = sampleObjectTransformAtFrame(objB, 11);
  const qA = new THREE.Quaternion().setFromEuler(new THREE.Euler(...sA.rotation, 'XYZ'));
  const qB = new THREE.Quaternion().setFromEuler(new THREE.Euler(...sB.rotation, 'XYZ'));
  assert.ok(qA.angleTo(qB) < 1e-5);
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

test('HistoryManager coalesces rapid edits with same key while keeping strict LIFO order', () => {
  const history = new HistoryManager<string>(10);

  // Action A: discrete edit (initial -> A)
  history.push('init');
  // Action B: continuous slider drag on roughness (A -> B1 -> B2 -> B3)
  history.push('A', { coalesceKey: 'mat:cube:roughness', now: 1000, windowMs: 800 });
  history.push('B1', { coalesceKey: 'mat:cube:roughness', now: 1100, windowMs: 800 });
  history.push('B2', { coalesceKey: 'mat:cube:roughness', now: 1200, windowMs: 800 });
  // Action C: discrete edit breaks coalescing (B3 -> C)
  history.push('B3');
  // Action D: another slider drag on the same property starts a NEW undo step (C -> D1 -> D2)
  history.push('C', { coalesceKey: 'mat:cube:roughness', now: 1300, windowMs: 800 });
  history.push('D1', { coalesceKey: 'mat:cube:roughness', now: 1400, windowMs: 800 });

  // Strict LIFO undo: D2 -> C -> B3 -> A -> init
  assert.equal(history.undo('D2'), 'C');
  assert.equal(history.undo('C'), 'B3');
  assert.equal(history.undo('B3'), 'A');
  assert.equal(history.undo('A'), 'init');
  assert.equal(history.undo('init'), null);

  // Redo forward strictly in order
  assert.equal(history.redo('init'), 'A');
  assert.equal(history.redo('A'), 'B3');
  assert.equal(history.redo('B3'), 'C');
  assert.equal(history.redo('C'), 'D2');

  // After window expires, same key creates a separate step
  history.push('D2', { coalesceKey: 'mat:cube:roughness', now: 2000, windowMs: 500 });
  history.push('E1', { coalesceKey: 'mat:cube:roughness', now: 2600, windowMs: 500 });
  assert.equal(history.undo('E2'), 'E1');
  assert.equal(history.undo('E1'), 'D2');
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
  assert.match(jsCode, /export function createAnimationClip\(/);
  assert.match(jsCode, /export const animationFps =/);

  const tsCode = generateThreeJsCode([{ data: obj, geometry: geo }], {
    format: 'ts',
    includeLightsAndWorld: false,
    includeKeyframes: false,
    sceneName: 'Vaza',
  });
  assert.match(tsCode, /export function createVaza\(\): THREE\.Group/);
  assert.ok(!tsCode.includes('keyframesData'));
  assert.ok(!tsCode.includes('createAnimationClip'));

  geo.dispose();
});

test('generateThreeJsJSON round-trips through THREE.ObjectLoader with baked AnimationClip', async () => {
  const { buildSceneAnimationClip } = await import('./animationExport');
  const scene = createPresetScene('cube');
  const obj = scene.objects[0];
  obj.keyframes = upsertKeyframe([], 1, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'easeOutElastic');
  obj.keyframes = upsertKeyframe(obj.keyframes, 25, [5, 0, 0], [0, Math.PI / 2, 0], [2, 2, 2]);
  const geo = createPrimitiveGeometry(obj.kind);

  const clip = buildSceneAnimationClip([obj], 24);
  assert.ok(clip);
  assert.equal(clip.tracks.length, 3);
  assert.ok(Math.abs(clip.duration - 1.0) < 1e-3);

  const jsonText = generateThreeJsJSON([{ data: obj, geometry: geo }], 'CubeTest', {
    includeLightsAndWorld: true,
    includeKeyframes: true,
    fps: 24,
    lights: scene.lights,
    world: scene.world,
  });
  const parsed = JSON.parse(jsonText) as Record<string, unknown>;
  assert.equal(isThreeJsObjectJson(parsed), true);
  assert.ok(Array.isArray(parsed.animations) && parsed.animations.length === 1);

  const loader = new THREE.ObjectLoader();
  const loaded = loader.parse(parsed);
  let meshCount = 0;
  loaded.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) meshCount += 1;
  });
  assert.equal(meshCount, 1);
  assert.equal(loaded.animations.length, 1);
  assert.equal(loaded.animations[0].tracks.length, 3);

  const noAnimJson = JSON.parse(
    generateThreeJsJSON([{ data: obj, geometry: geo }], 'CubeStatic', {
      includeKeyframes: false,
    })
  ) as Record<string, unknown>;
  assert.equal(noAnimJson.animations, undefined);

  geo.dispose();
});

test('regular generateThreeJsCode and generateThreeJsJSON preserve camera, cameraKeyframes, and fps', () => {
  const scene = createPresetScene('cube');
  const obj = scene.objects[0];
  obj.keyframes = upsertKeyframe([], 1, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'linear');
  obj.keyframes = upsertKeyframe(obj.keyframes, 25, [4, 0, 0], [0, 0, 0], [1, 1, 1], 'linear');
  const geo = createPrimitiveGeometry(obj.kind);
  const cam = { position: [2, 3, 9] as [number, number, number], target: [0, 0.5, 0] as [number, number, number], fov: 40 };
  const camKfs = [
    { frame: 1, position: [2, 3, 9] as [number, number, number], target: [0, 0.5, 0] as [number, number, number], fov: 40, easing: 'linear' as const },
    { frame: 25, position: [8, 4, 2] as [number, number, number], target: [1, 0.5, 0] as [number, number, number], fov: 55, easing: 'linear' as const },
  ];

  const jsCode = generateThreeJsCode([{ data: obj, geometry: geo }], {
    format: 'js',
    includeLightsAndWorld: true,
    includeKeyframes: true,
    sceneName: 'CamRegular',
    lights: scene.lights,
    world: scene.world,
    fps: 30,
    camera: cam,
    cameraKeyframes: camKfs,
  });
  assert.match(jsCode, /export const animationFps = 30;/);
  assert.match(jsCode, /export const cameraConfig/);
  assert.match(jsCode, /export function createCamera\(/);
  assert.match(jsCode, /export const cameraKeyframesData/);
  assert.match(jsCode, /export function sampleCameraAtFrame\(/);
  assert.match(jsCode, /export function createAnimationClip\(/);
  assert.match(jsCode, /export const keyframesData =/);

  const jsonText = generateThreeJsJSON([{ data: obj, geometry: geo }], 'CamRegular', {
    includeLightsAndWorld: true,
    includeKeyframes: true,
    fps: 30,
    lights: scene.lights,
    world: scene.world,
    camera: cam,
    cameraKeyframes: camKfs,
  });
  const parsed = JSON.parse(jsonText) as Record<string, unknown>;
  const loader = new THREE.ObjectLoader();
  const loaded = loader.parse(parsed);
  const loadedCam = loaded.getObjectByName('Threelender_Camera');
  assert.ok(loadedCam instanceof THREE.PerspectiveCamera);
  assert.equal(loadedCam.fov, 40);
  assert.equal(loaded.animations[0].tracks.length, 5); // 3 object + 2 camera (pos + quat)
  const meta = (loaded.userData as { threelender?: { fps: number; cameraKeyframes: unknown[] } }).threelender;
  assert.equal(meta?.fps, 30);
  assert.equal(meta?.cameraKeyframes.length, 2);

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
  assert.equal(isSupportedImportFile('character.ts'), true);
  assert.equal(isSupportedImportFile('MODEL.TS'), true);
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

test('camera keyframes support upsert, easing interpolation, FOV blending, and serialization roundtrip', () => {
  assert.equal(sampleCameraAtFrame([], 1), null);
  let kfs = upsertCameraKeyframe([], 1, [0, 2, 10], [0, 1, 0], 40, 'linear');
  kfs = upsertCameraKeyframe(kfs, 101, [10, 4, 0], [2, 1, 0], 60);
  assert.equal(kfs.length, 2);

  // Update existing keyframe at frame 1 without duplicating it, preserving easing
  kfs = upsertCameraKeyframe(kfs, 1, [0, 2, 8], [0, 1, 0], 40);
  assert.equal(kfs.length, 2);
  assert.equal(kfs[0].easing, 'linear');
  assert.deepEqual(kfs[0].position, [0, 2, 8]);

  // Midpoint interpolation (linear)
  const mid = sampleCameraAtFrame(kfs, 51)!;
  assert.ok(Math.abs(mid.position[0] - 5) < 1e-6);
  assert.ok(Math.abs(mid.position[1] - 3) < 1e-6);
  assert.ok(Math.abs(mid.position[2] - 4) < 1e-6);
  assert.ok(Math.abs(mid.target[0] - 1) < 1e-6);
  assert.ok(Math.abs(mid.fov - 50) < 1e-6);

  // Clamp outside range
  assert.deepEqual(sampleCameraAtFrame(kfs, -5)?.position, [0, 2, 8]);
  assert.deepEqual(sampleCameraAtFrame(kfs, 250)?.position, [10, 4, 0]);

  // Step hold easing
  kfs = upsertCameraKeyframe(kfs, 1, [0, 2, 8], [0, 1, 0], 40, 'step');
  assert.deepEqual(sampleCameraAtFrame(kfs, 51)?.position, [0, 2, 8]);

  // Roundtrip through serializeScene / deserializeScene
  const doc = createDefaultScene();
  doc.cameraKeyframes = kfs;
  const restored = deserializeScene(serializeScene(doc));
  assert.ok(restored?.cameraKeyframes && restored.cameraKeyframes.length === 2);
  assert.equal(restored!.cameraKeyframes![0].easing, 'step');
  assert.deepEqual(restored!.cameraKeyframes![1].position, [10, 4, 0]);
});

test('moveKeyframeToFrame reorders keyframes, preserves easing, and cleanly replaces collisions', () => {
  let kfs = upsertKeyframe([], 1, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'easeOutBounce');
  kfs = upsertKeyframe(kfs, 40, [4, 0, 0], [0, 0, 0], [1, 1, 1], 'linear');
  kfs = upsertKeyframe(kfs, 80, [8, 0, 0], [0, 0, 0], [1, 1, 1]);

  // Move middle keyframe past the end -> re-sorted, easing preserved
  const moved = moveKeyframeToFrame(kfs, 40, 100);
  assert.deepEqual(moved.map((k) => k.frame), [1, 80, 100]);
  assert.equal(moved[2].easing, 'linear');
  assert.deepEqual(moved[2].position, [4, 0, 0]);

  // Move onto an occupied frame -> replaces cleanly without duplicates
  const collided = moveKeyframeToFrame(moved, 1, 80);
  assert.deepEqual(collided.map((k) => k.frame), [80, 100]);
  assert.equal(collided[0].easing, 'easeOutBounce');
  assert.deepEqual(collided[0].position, [0, 0, 0]);
});

test('prepareThreeJsTypeScript round-trips exported .ts modules with keyframes and strips custom TS syntax', () => {
  // 1. Round-trip Threelender-generated .ts module with keyframes
  const doc = createDefaultScene();
  doc.objects[0].name = 'HeroCube';
  doc.objects[0].keyframes = upsertKeyframe(
    upsertKeyframe([], 1, [0, 0, 0], [0, 0, 0], [1, 1, 1], 'linear'),
    30,
    [2, 1, 0],
    [0, Math.PI / 2, 0],
    [1.2, 1.2, 1.2],
    'easeInOutCubic'
  );
  const geo = createPrimitiveGeometry(doc.objects[0].kind);
  const tsCode = generateThreeJsCode(
    [{ data: doc.objects[0], geometry: geo }],
    {
      format: 'ts',
      includeLightsAndWorld: false,
      includeKeyframes: true,
      sceneName: 'HeroScene',
      fps: doc.fps,
    }
  );
  geo.dispose();

  const prepared = prepareThreeJsTypeScript(tsCode);
  assert.ok(prepared.entryFunction && prepared.entryFunction.startsWith('create'));
  assert.equal(prepared.keyframes.length, 1);
  assert.equal(prepared.keyframes[0].name, 'HeroCube');
  assert.equal(prepared.keyframes[0].keyframes.length, 2);

  // Execute the stripped JS directly with THREE to verify zero syntax/runtime errors
  const runner = new Function('THREE', prepared.code) as (t: typeof THREE) => THREE.Object3D;
  const root = runner(THREE);
  assert.ok(root instanceof THREE.Group);

  const importedObjs = convertCodeShapeToSceneObjects(root, 'HeroScene', { normalizeSize: false });
  disposeObject3DTree(root);
  assert.ok(importedObjs.length >= 1);
  const animated = applyExtractedKeyframes(importedObjs, prepared.keyframes);
  assert.equal(animated[0].keyframes.length, 2);
  assert.equal(animated[0].keyframes[1].easing, 'easeInOutCubic');
  assert.deepEqual(animated[0].keyframes[1].position, [2, 1, 0]);

  // 2. Custom user-authored TypeScript script with interfaces, types, generics, `as`, `satisfies`, and `!`
  const customTs = `
import * as THREE from 'three';

export interface PartSpec {
  size: number;
  color: string;
}

type VectorTuple = [number, number, number];

const defaultPos: VectorTuple = [0, 1, 0] satisfies VectorTuple;

export function buildCustomTower(scale: number = 1): THREE.Group {
  const grp: THREE.Group = new THREE.Group();
  const mats = new Map<string, THREE.MeshStandardMaterial>();
  mats.set('base', new THREE.MeshStandardMaterial({ color: '#e87a2e' }));
  const spec: PartSpec = { size: 1.5 * scale, color: '#e87a2e' };
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(spec.size, spec.size, spec.size),
    mats.get('base')!
  ) as THREE.Mesh;
  mesh.name = 'TowerBox';
  mesh.position.set(defaultPos[0], defaultPos[1], defaultPos[2]);
  grp.add(mesh);
  return grp;
}
`;
  const customPrepared = prepareThreeJsTypeScript(customTs);
  assert.equal(customPrepared.entryFunction, 'buildCustomTower');
  assert.equal(extractKeyframesFromSource(customTs).length, 0);
  const customRoot = (new Function('THREE', customPrepared.code) as (t: typeof THREE) => THREE.Group)(THREE);
  assert.ok(customRoot instanceof THREE.Group);
  assert.equal(customRoot.children.length, 1);
  assert.equal(customRoot.children[0].name, 'TowerBox');
  disposeObject3DTree(customRoot);

  // 3. Sandbox iframe HTML includes InstancedMesh expansion, handle unwrapping, and texture serialization
  const srcdoc = buildSandboxIframeSrcDoc();
  assert.ok(srcdoc.includes('isInstancedMesh'));
  assert.ok(srcdoc.includes('getMatrixAt'));
  assert.ok(srcdoc.includes('OffscreenCanvas'));
  assert.ok(srcdoc.includes('mapTexId'));
  assert.ok(srcdoc.includes('rootGroup'));
});

test('prepareThreeJsTypeScript imports complex standalone portable .ts module (bakuCorridorModel.portable)', () => {
  const portablePath = 'public/assets/aistudio/bakuCorridorModel.portable_c3f7756e.ts';
  if (!fs.existsSync(portablePath)) return;

  const src = fs.readFileSync(portablePath, 'utf8');
  const prepared = prepareThreeJsTypeScript(src);
  assert.equal(prepared.entryFunction, 'createBakuCorridorModel');

  const handle = (
    new Function('THREE', 'document', prepared.code) as (
      t: typeof THREE,
      d: undefined
    ) => { group: THREE.Group; dispose: () => void }
  )(THREE, undefined);

  assert.ok(handle && handle.group instanceof THREE.Group);

  const imported = convertCodeShapeToSceneObjects(handle.group, 'bakuCorridor', {
    normalizeSize: false,
    maxSeparateMeshes: 128,
  });
  handle.dispose();

  assert.ok(imported.length > 0);
  assert.ok(imported.length <= 128);
});

test('object grouping helpers manage lifecycle, visibility, pruning, and serialization roundtrip', () => {
  let doc = createDefaultScene();
  const [objA, objB, objC] = doc.objects;

  // Create group with two objects
  const created = createObjectGroup(doc, [objA.id, objB.id], 'Hero Set');
  assert.ok(created.groupId);
  const gid = created.groupId!;
  doc = created.doc;
  assert.equal(doc.groups?.length, 1);
  assert.equal(doc.groups![0].name, 'Hero Set');
  assert.equal(doc.objects.find((o) => o.id === objA.id)?.groupId, gid);
  assert.equal(doc.objects.find((o) => o.id === objB.id)?.groupId, gid);
  assert.equal(doc.objects.find((o) => o.id === objC.id)?.groupId, undefined);

  // Toggle collapse & rename
  doc = toggleGroupCollapsed(doc, gid);
  assert.equal(doc.groups![0].collapsed, true);
  doc = renameObjectGroup(doc, gid, 'Main Props');
  assert.equal(doc.groups![0].name, 'Main Props');

  // Toggle visibility
  doc = setGroupVisibility(doc, gid, false);
  assert.equal(doc.objects.find((o) => o.id === objA.id)?.visible, false);
  assert.equal(doc.objects.find((o) => o.id === objB.id)?.visible, false);
  doc = setGroupVisibility(doc, gid); // some hidden -> shows all
  assert.equal(doc.objects.find((o) => o.id === objA.id)?.visible, true);

  // Serialize/deserialize round-trip preserves groups & cleans dangling groupId
  const raw = JSON.parse(serializeScene(doc));
  raw.objects.push({ ...createSceneObject('cube', { id: 'orphan_1', name: 'Orphan', groupId: 'missing_grp' }) });
  const restored = deserializeScene(JSON.stringify(raw));
  assert.ok(restored);
  assert.equal(restored!.groups?.length, 1);
  assert.equal(restored!.groups![0].name, 'Main Props');
  assert.equal(restored!.objects.find((o) => o.id === 'orphan_1')?.groupId, undefined);

  // Ungroup single member keeps group; ungrouping last member prunes empty group
  let ungrouped = ungroupObjects(doc, [objA.id]);
  assert.equal(ungrouped.groups?.length, 1);
  assert.equal(ungrouped.objects.find((o) => o.id === objA.id)?.groupId, undefined);
  ungrouped = ungroupObjects(ungrouped, [objB.id]);
  assert.equal(ungrouped.groups, undefined);

  // pruneEmptyGroups directly
  const emptyGrpDoc = { ...doc, objects: doc.objects.filter((o) => o.groupId !== gid) };
  assert.equal(pruneEmptyGroups(emptyGrpDoc).groups, undefined);

  // deleteObjectGroup removes group and member objects
  const countBefore = doc.objects.length;
  const deleted = deleteObjectGroup(doc, gid);
  assert.equal(deleted.groups, undefined);
  assert.equal(deleted.objects.length, countBefore - 2);
});

test('computeRangeSelection selects inclusive range forward, backward, and additively', () => {
  const ordered = Array.from({ length: 22 }, (_, i) => `obj_${i + 1}`);

  // Forward: click 1, Shift+click 22 -> selects 1..22 inclusive
  const fwd = computeRangeSelection(ordered, 'obj_1', 'obj_22', ['obj_1'], false);
  assert.equal(fwd.length, 22);
  assert.deepEqual(fwd, ordered);

  // Backward: click 22, Shift+click 1 -> selects 1..22 inclusive
  const bwd = computeRangeSelection(ordered, 'obj_22', 'obj_1', ['obj_22'], false);
  assert.deepEqual(bwd, ordered);

  // Sub-range: 4..9
  const sub = computeRangeSelection(ordered, 'obj_4', 'obj_9', ['obj_4'], false);
  assert.deepEqual(sub, ['obj_4', 'obj_5', 'obj_6', 'obj_7', 'obj_8', 'obj_9']);

  // Additive (Ctrl+Shift): unions range with existing selection
  const union = computeRangeSelection(ordered, 'obj_5', 'obj_7', ['obj_1', 'obj_20'], true);
  assert.deepEqual(union, ['obj_1', 'obj_20', 'obj_5', 'obj_6', 'obj_7']);

  // Missing anchor falls back cleanly to target
  assert.deepEqual(computeRangeSelection(ordered, null, 'obj_3', [], false), ['obj_3']);
});

test('nested groups support grouping groups, recursive visibility/members/delete, one-level ungroup, and cycle-safe deserialize', () => {
  let doc = createDefaultScene();
  const a1 = createSceneObject('cube', { id: 'ng_a1', name: 'A1' });
  const a2 = createSceneObject('cube', { id: 'ng_a2', name: 'A2' });
  const b1 = createSceneObject('cube', { id: 'ng_b1', name: 'B1' });
  const b2 = createSceneObject('cube', { id: 'ng_b2', name: 'B2' });
  const loose = createSceneObject('cube', { id: 'ng_loose', name: 'Loose' });
  doc = { ...doc, objects: [...doc.objects, a1, a2, b1, b2, loose] };

  // Create Group A and Group B
  const gA = createObjectGroup(doc, [a1.id, a2.id], 'Group A');
  assert.ok(gA.groupId);
  const gB = createObjectGroup(gA.doc, [b1.id, b2.id], 'Group B');
  assert.ok(gB.groupId);

  // Group Group A + Group B + Loose together -> creates parent Group Root preserving A and B intact!
  const outerIds = getOutermostWhollySelectedGroupIds(gB.doc, [a1.id, a2.id, b1.id, b2.id, loose.id]);
  assert.deepEqual(outerIds.sort(), [gA.groupId!, gB.groupId!].sort());
  const gRoot = createObjectGroup(gB.doc, [a1.id, a2.id, b1.id, b2.id, loose.id], 'Root Group');
  assert.ok(gRoot.groupId);

  const grpAObj = gRoot.doc.groups!.find((g) => g.id === gA.groupId)!;
  const grpBObj = gRoot.doc.groups!.find((g) => g.id === gB.groupId)!;
  assert.equal(grpAObj.parentGroupId, gRoot.groupId);
  assert.equal(grpBObj.parentGroupId, gRoot.groupId);
  assert.equal(gRoot.doc.objects.find((o) => o.id === a1.id)?.groupId, gA.groupId);
  assert.equal(gRoot.doc.objects.find((o) => o.id === loose.id)?.groupId, gRoot.groupId);

  // Recursive member lookup
  const rootMembers = getGroupMemberObjectIds(gRoot.doc, gRoot.groupId!);
  assert.equal(rootMembers.length, 5);

  // Recursive visibility toggle
  const hidden = setGroupVisibility(gRoot.doc, gRoot.groupId!, false);
  for (const id of rootMembers) {
    assert.equal(hidden.objects.find((o) => o.id === id)?.visible, false);
  }
  const shown = setGroupVisibility(hidden, gRoot.groupId!, true);
  for (const id of rootMembers) {
    assert.equal(shown.objects.find((o) => o.id === id)?.visible, true);
  }

  // Round-trip serialization preserves parentGroupId
  const roundTripped = deserializeScene(serializeScene(shown));
  assert.ok(roundTripped);
  assert.equal(roundTripped!.groups!.find((g) => g.id === gA.groupId)?.parentGroupId, gRoot.groupId);

  // Cyclic parentGroupId is sanitized cleanly on deserialize
  const cyclic = {
    ...shown,
    groups: [
      { id: 'c1', name: 'C1', parentGroupId: 'c2' },
      { id: 'c2', name: 'C2', parentGroupId: 'c1' },
    ],
  };
  const fixedCyclic = deserializeScene(JSON.stringify(cyclic));
  assert.ok(fixedCyclic);
  assert.equal(fixedCyclic!.groups!.find((g) => g.id === 'c1')?.parentGroupId, undefined);
  assert.equal(fixedCyclic!.groups!.find((g) => g.id === 'c2')?.parentGroupId, undefined);

  // Wrapping full Group A keeps Group A intact under a new group positioned inside Root Group
  const wrappedA = createObjectGroup(shown, [a1.id, a2.id], 'Wrap A');
  assert.ok(wrappedA.groupId);
  assert.equal(wrappedA.doc.groups!.find((g) => g.id === wrappedA.groupId)?.parentGroupId, gRoot.groupId);
  assert.equal(wrappedA.doc.groups!.find((g) => g.id === gA.groupId)?.parentGroupId, wrappedA.groupId);

  // Grouping a partial subset inside a group nests the new subgroup directly inside that group
  const a3 = { ...createSceneObject('cube', { id: 'ng_a3', name: 'A3' }), groupId: gA.groupId! };
  const withA3 = { ...shown, objects: [...shown.objects, a3] };
  const sub = createObjectGroup(withA3, [a1.id, a2.id], 'Sub A');
  assert.ok(sub.groupId);
  assert.equal(sub.doc.groups!.find((g) => g.id === sub.groupId)?.parentGroupId, gA.groupId);

  // Ungrouping Root Group by selection unwraps ONLY one level (keeps Group A & Group B intact)
  const unwrapped = ungroupObjects(shown, [a1.id, a2.id, b1.id, b2.id, loose.id]);
  assert.equal(unwrapped.groups!.some((g) => g.id === gRoot.groupId), false);
  assert.equal(unwrapped.groups!.find((g) => g.id === gA.groupId)?.parentGroupId, undefined);
  assert.equal(unwrapped.groups!.find((g) => g.id === gB.groupId)?.parentGroupId, undefined);
  assert.equal(unwrapped.objects.find((o) => o.id === loose.id)?.groupId, undefined);

  // Deleting Root Group deletes nested child groups and all contained objects recursively
  const countBefore = shown.objects.length;
  const deleted = deleteObjectGroup(shown, gRoot.groupId!);
  assert.equal(deleted.groups, undefined);
  assert.equal(deleted.objects.length, countBefore - 5);
});

test('universal geometric primitives generate valid geometry and bottom offsets', () => {
  const newKinds: PrimitiveKind[] = [
    'pyramid',
    'prism',
    'octahedron',
    'dodecahedron',
    'wedge',
    'tube',
    'hemisphere',
    'ring',
  ];
  for (const kind of newKinds) {
    const geo = createPrimitiveGeometry(kind);
    const stats = getMeshStats(geo);
    assert.ok(stats.vertices >= 6, `${kind} should have vertices`);
    assert.ok(stats.triangles >= 4, `${kind} should have triangles`);
    const offset = getPrimitiveBottomOffset(kind);
    assert.ok(Number.isFinite(offset) && offset >= 0, `${kind} bottom offset should be >= 0`);
    geo.dispose();
  }
});

test('universal sky presets, legacy alias resolution, and per-object neon serialization round-trip', () => {
  const keys = Object.keys(SKY_PRESETS);
  assert.deepEqual(
    keys.sort(),
    ['clear_day', 'cyber_dusk', 'deep_space', 'golden_sunset', 'overcast', 'starry_night'].sort()
  );
  assert.equal(resolveSkyPreset('blacksite'), 'starry_night');
  assert.equal(resolveSkyPreset('cyberpunk'), 'cyber_dusk');
  assert.equal(resolveSkyPreset('sunset'), 'golden_sunset');
  assert.equal(resolveSkyPreset('daylight'), 'clear_day');
  assert.equal(resolveSkyPreset('overcast'), 'overcast');

  const doc = createDefaultScene();
  doc.world = {
    ...doc.world,
    skyEnabled: true,
    skyMode: 'custom_image',
    skyPreset: 'custom_image',
    skyRotation: 135,
    skyBrightness: 1.25,
    skyImageName: 'custom_panorama.jpg',
    skyImageDataUrl: 'data:image/jpeg;base64,AAAA',
  };
  const neonObj = createSceneObject('pyramid', {
    id: 'neon_pyramid',
    name: 'Neon Pyramid',
    material: {
      ...createSceneObject('pyramid').material,
      glowMode: 'neon',
      emissive: '#00e5ff',
      emissiveIntensity: 3.6,
      emitLight: true,
      emitLightIntensity: 24,
      emitLightDistance: 16,
    },
  });
  doc.objects.push(neonObj);

  const restored = deserializeScene(serializeScene(doc));
  assert.ok(restored);
  assert.equal(restored!.world.skyMode, 'custom_image');
  assert.equal(restored!.world.skyRotation, 135);
  assert.equal(restored!.world.skyBrightness, 1.25);
  assert.equal(restored!.world.skyImageName, 'custom_panorama.jpg');

  const restoredNeon = restored!.objects.find((o) => o.id === 'neon_pyramid');
  assert.ok(restoredNeon);
  assert.equal(restoredNeon!.kind, 'pyramid');
  assert.equal(restoredNeon!.material.glowMode, 'neon');
  assert.equal(restoredNeon!.material.emitLight, true);
  assert.equal(restoredNeon!.material.emitLightIntensity, 24);
  assert.equal(restoredNeon!.material.emitLightDistance, 16);
});

test('prepareThreeJsTypeScript imports .super.ts exports cleanly without calling createCamera', () => {
  const superTs = `
import * as THREE from 'three';
export const animationFps = 60;
export const cameraConfig: { position: [number, number, number]; target: [number, number, number]; fov: number } = { position: [5, 4, 5], target: [0, 1, 0], fov: 45 };
export function createCamera(aspect: number = 16 / 9): THREE.PerspectiveCamera {
  return new THREE.PerspectiveCamera(cameraConfig.fov, aspect, 0.1, 1000);
}
export const cameraKeyframesData: { frame: number; position: [number, number, number]; target: [number, number, number]; fov: number; easing?: string }[] = [
  {"frame":1,"position":[-10,8,10],"target":[0,1,0],"fov":46,"easing":"easeInOutCubic"},
  {"frame":600,"position":[10,8,10],"target":[0,1,0],"fov":42,"easing":"easeInOutQuad"}
];
export function createSuperVanguard_Demo(): THREE.Scene {
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  const flash = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#ffaa00', emissive: '#ff8800', emissiveIntensity: 2.5 }));
  flash.name = 'MuzzleFlash_1';
  flash.position.set(1.5, 2.0, -3.0);
  flash.rotation.set(0.2, 0.5, -0.1);
  flash.scale.set(0.001, 0.001, 0.001);
  flash.castShadow = false;
  root.add(flash);
  scene.add(root);
  return scene;
}
export function sampleCameraAtFrame(frame: number) { return null; }
export function createAnimationClip() { return null; }
export const keyframesData = [
  {
    "name":"MuzzleFlash_1",
    "keyframes":[
      {"frame":1,"position":[1.5,2.0,-3.0],"rotation":[0.2,0.5,-0.1],"scale":[0.001,0.001,0.001],"easing":"easeOutQuad"},
      {"frame":30,"position":[1.5,2.0,-3.0],"rotation":[0.2,0.5,-0.1],"scale":[1,1,1],"easing":"easeInOutQuad"}
    ]
  }
];
`;
  const prepared = prepareThreeJsTypeScript(superTs);
  assert.equal(prepared.entryFunction, 'createSuperVanguard_Demo');
  assert.equal(prepared.fps, 60);
  assert.equal(prepared.cameraKeyframes.length, 2);
  assert.equal(prepared.cameraKeyframes[1].frame, 600);
  assert.equal(prepared.keyframes.length, 1);
  assert.equal(prepared.keyframes[0].keyframes[0].easing, 'easeOutQuad');

  const exec = executeThreeJsShapeCode(prepared.code);
  assert.equal(exec.ok, true, exec.error);
  assert.ok(exec.root);
  const objs = convertCodeShapeToSceneObjects(exec.root!, 'VanguardDemo', {
    normalizeSize: false,
    maxSeparateMeshes: 512,
    preserveTransforms: true,
  });
  disposeObject3DTree(exec.root!);
  const withKfs = applyExtractedKeyframes(objs, prepared.keyframes);
  assert.equal(withKfs.length, 1);
  assert.equal(withKfs[0].name, 'MuzzleFlash_1');
  assert.deepEqual(withKfs[0].scale, [0.001, 0.001, 0.001]);
  assert.equal(withKfs[0].castShadow, false);
  assert.equal(withKfs[0].keyframes.length, 2);
});

test('default objects keep neon disabled and world bloom starts off', () => {
  const doc = createDefaultScene();
  assert.equal(doc.world.bloomEnabled, false);
  const cube = createSceneObject('cube');
  assert.equal(cube.material.glowMode, 'none');
  assert.equal(cube.material.emitLight, false);
  assert.equal(cube.material.emissiveIntensity, 0);
});

test('skybox & custom skybox round-trip through Three.js .ts, .super.ts, and .three.json without importing sky dome mesh', () => {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  // Add vertex colors to also verify vertex color preservation in .super.ts!
  const pos = geo.getAttribute('position');
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    cols[i * 3] = 0.1;
    cols[i * 3 + 1] = 0.7;
    cols[i * 3 + 2] = 0.9;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));

  const obj = createSceneObject('cube', {
    id: 'vc_cube',
    name: 'ColoredOperatorPart',
    material: { ...createSceneObject('cube').material, color: '#ffffff' },
  });
  const world = {
    ...createDefaultScene().world,
    skyEnabled: true,
    skyMode: 'custom_image' as const,
    skyPreset: 'custom_image' as const,
    skyRotation: 90,
    skyBrightness: 1.2,
    skyImageName: 'nebula.png',
    skyImageDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  };

  // 1) Regular Three.js .ts export + re-import
  const tsCode = generateThreeJsCode([{ data: obj, geometry: geo }], {
    format: 'ts',
    includeLightsAndWorld: true,
    includeKeyframes: true,
    sceneName: 'SkyScene',
    world,
    lights: createDefaultScene().lights,
  });
  assert.ok(tsCode.includes('export const skyConfig'));
  assert.ok(tsCode.includes('__threelender_sky_dome__'));
  const prepTs = prepareThreeJsTypeScript(tsCode);
  assert.equal(prepTs.skyPatch?.skyMode, 'custom_image');
  assert.equal(prepTs.skyPatch?.skyImageName, 'nebula.png');
  assert.equal(prepTs.skyPatch?.skyRotation, 90);

  // 2) Super Optimasiya .super.ts preserves BOTH vertex colors AND custom skybox
  const superRes = runSuperOptimization([{ data: obj, geometry: geo }], 'SkySuper', {
    enableQuantizedMesh: true,
    enableCompactCode: true,
    lights: createDefaultScene().lights,
    world,
  });
  assert.ok(superRes.tsCode.includes('export const skyConfig'));
  assert.ok(superRes.tsCode.includes('vertexColors:true'));
  const prepSuper = prepareThreeJsTypeScript(superRes.tsCode);
  assert.equal(prepSuper.skyPatch?.skyImageName, 'nebula.png');
  const execSuper = executeThreeJsShapeCode(prepSuper.code);
  assert.equal(execSuper.ok, true, execSuper.error);
  const reimported = convertCodeShapeToSceneObjects(execSuper.root!, 'SkySuper', {
    normalizeSize: false,
    preserveTransforms: true,
  });
  disposeObject3DTree(execSuper.root!);
  // Must import ONLY the 1 cube (skipping __threelender_sky_dome__) and preserve vertex colors!
  assert.equal(reimported.length, 1);
  assert.equal(reimported[0].name, 'ColoredOperatorPart');
  assert.ok(reimported[0].customGeometry?.colors && reimported[0].customGeometry.colors.length > 0);

  // 3) Native Three.js JSON stores sky metadata
  const threeJsonStr = generateThreeJsJSON([{ data: obj, geometry: geo }], 'SkyJson', {
    includeLightsAndWorld: true,
    world,
    lights: createDefaultScene().lights,
  });
  const parsedJson = JSON.parse(threeJsonStr);
  assert.equal(parsedJson.object?.userData?.threelender?.sky?.skyImageName, 'nebula.png');
  geo.dispose();
});

test('.tlndr native binary format round-trips full scene losslessly with deduplication, custom skybox, vertex colors, and high compression', async () => {
  const baseDoc = createDefaultScene();
  const sharedGeo = {
    positions: Array.from({ length: 300 }, (_, i) => Number((Math.sin(i * 0.37) * 1.5).toFixed(4))),
    normals: Array.from({ length: 300 }, (_, i) => (i % 3 === 1 ? 1 : 0)),
    colors: Array.from({ length: 300 }, (_, i) => (i % 3 === 0 ? 0.1 : i % 3 === 1 ? 0.6 : 0.9)),
    indices: Array.from({ length: 99 }, (_, i) => i),
  };
  const customSkyUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  const o1 = createSceneObject('imported', {
    id: 'tl_op_1',
    name: 'Operator_1',
    customGeometry: sharedGeo,
    material: {
      ...createSceneObject('cube').material,
      glowMode: 'neon',
      emissive: '#00e5ff',
      emissiveIntensity: 1.8,
      emitLight: true,
      emitLightIntensity: 2.5,
      emitLightDistance: 6.5,
    },
    keyframes: [
      { frame: 1, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], easing: 'easeInOutCubic' },
      { frame: 600, position: [5, 2, -3], rotation: [0, 1.5, 0], scale: [1, 1, 1], easing: 'custom', bezier: [0.2, 0.8, 0.4, 1.0] },
    ],
  });
  const o2 = createSceneObject('imported', {
    id: 'tl_op_2',
    name: 'Operator_2',
    position: [4, 0, 0],
    customGeometry: sharedGeo,
  });

  const doc = {
    ...baseDoc,
    name: 'Vanguard Full Binary Test',
    fps: 60,
    startFrame: 1,
    endFrame: 600,
    objects: [o1, o2],
    groups: [{ id: 'grp_alpha', name: 'Alpha Squad' }],
    cameraKeyframes: [
      { frame: 1, position: [-10, 8, 10] as [number, number, number], target: [0, 1, 0] as [number, number, number], fov: 46, easing: 'easeInOutCubic' as const },
      { frame: 600, position: [10, 8, 10] as [number, number, number], target: [0, 1, 0] as [number, number, number], fov: 42 },
    ],
    world: {
      ...baseDoc.world,
      skyEnabled: true,
      skyMode: 'custom_image' as const,
      skyPreset: 'custom_image' as const,
      skyRotation: 145,
      skyBrightness: 1.15,
      skyImageName: 'custom_sky.png',
      skyImageDataUrl: customSkyUrl,
      bloomEnabled: true,
      bloomStrength: 0.28,
    },
  };
  doc.objects[0].groupId = 'grp_alpha';
  doc.objects[1].groupId = 'grp_alpha';

  const camSnap = { position: [12, 7, 14] as [number, number, number], target: [0, 1.5, 0] as [number, number, number], fov: 44 };
  const rawJsonLen = Buffer.byteLength(serializeScene(doc), 'utf8');
  const encoded = await encodeTlndr(doc, camSnap);

  assert.equal(isTlndrBuffer(encoded.buffer), true);
  assert.equal(encoded.stats.uniqueGeometries, 1, 'identical custom geometries should deduplicate to 1');
  assert.equal(encoded.stats.dedupedGeometries, 1);
  assert.equal(encoded.stats.uniqueAssets, 1);
  assert.ok(encoded.stats.compressedBytes < rawJsonLen, `expected .tlndr (${encoded.stats.compressedBytes}B) < JSON (${rawJsonLen}B)`);

  const decoded = await decodeTlndr(encoded.buffer);
  assert.equal(decoded.doc.name, 'Vanguard Full Binary Test');
  assert.equal(decoded.doc.fps, 60);
  assert.equal(decoded.doc.endFrame, 600);
  assert.equal(decoded.doc.groups?.length, 1);
  assert.equal(decoded.doc.cameraKeyframes?.length, 2);
  assert.deepEqual(decoded.camera, camSnap);
  assert.equal(decoded.doc.world.skyEnabled, true);
  assert.equal(decoded.doc.world.skyMode, 'custom_image');
  assert.equal(decoded.doc.world.skyRotation, 145);
  assert.equal(decoded.doc.world.skyImageName, 'custom_sky.png');
  assert.equal(decoded.doc.world.skyImageDataUrl, customSkyUrl);

  const d1 = decoded.doc.objects[0];
  assert.equal(d1.material.glowMode, 'neon');
  assert.equal(d1.material.emitLight, true);
  assert.equal(d1.keyframes[1].easing, 'custom');
  assert.deepEqual(d1.keyframes[1].bezier, [0.2, 0.8, 0.4, 1.0]);
  assert.equal(d1.customGeometry?.colors?.length, 300);
  assert.ok(Math.abs(d1.customGeometry!.colors![1] - 0.6) < 0.01);
  assert.ok(Math.abs(d1.customGeometry!.positions[5] - sharedGeo.positions[5]) < 1e-4);
});

test('.tlndr optimization levels (lossless -> balanced -> maximum -> super) preserve skybox & vertex colors and shrink baked primitives', async () => {
  const baseDoc = createDefaultScene();
  const bakedBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const pos = bakedBoxGeo.getAttribute('position');
  const norm = bakedBoxGeo.getAttribute('normal');
  const rawCube = {
    positions: Array.from(pos.array),
    normals: Array.from(norm.array),
    uvs: new Array(pos.count * 2).fill(0),
    indices: bakedBoxGeo.getIndex() ? Array.from(bakedBoxGeo.getIndex()!.array) : undefined,
  };
  bakedBoxGeo.dispose();

  const coloredSphere = new THREE.SphereGeometry(0.6, 16, 12);
  const sPos = coloredSphere.getAttribute('position');
  const sNorm = coloredSphere.getAttribute('normal');
  const sCols = Array.from({ length: sPos.count * 3 }, (_, i) => (i % 3 === 2 ? 0.9 : 0.15));
  const rawColored = {
    positions: Array.from(sPos.array),
    normals: Array.from(sNorm.array),
    colors: sCols,
    indices: coloredSphere.getIndex() ? Array.from(coloredSphere.getIndex()!.array) : undefined,
  };
  coloredSphere.dispose();

  const doc = {
    ...baseDoc,
    name: 'TlndrLevels',
    objects: [
      createSceneObject('cube', { id: 'baked_cube', name: 'BakedCube', customGeometry: rawCube }),
      createSceneObject('imported', { id: 'col_sphere', name: 'ColoredSphere', customGeometry: rawColored }),
    ],
    world: {
      ...baseDoc.world,
      skyEnabled: true,
      skyMode: 'preset' as const,
      skyPreset: 'starry_night' as const,
    },
  };

  const rLossless = await encodeTlndr(doc, undefined, { optimizationLevel: 'lossless' });
  const rBalanced = await encodeTlndr(doc, undefined, { optimizationLevel: 'balanced' });
  const rMaximum = await encodeTlndr(doc, undefined, { optimizationLevel: 'maximum' });
  const rSuper = await encodeTlndr(doc, undefined, { optimizationLevel: 'super' });

  assert.equal(rBalanced.stats.parametricRestored, 1);
  assert.equal(rMaximum.stats.quantizedGeometries, 1);
  assert.equal(rSuper.stats.quantizedGeometries, 1);
  assert.ok(rBalanced.stats.compressedBytes < rLossless.stats.compressedBytes);
  assert.ok(rSuper.stats.compressedBytes <= rBalanced.stats.compressedBytes);

  const decSuper = await decodeTlndr(rSuper.buffer);
  assert.equal(decSuper.stats.optimizationLevel, 'super');
  assert.equal(decSuper.doc.world.skyPreset, 'starry_night');
  const dCube = decSuper.doc.objects.find((o) => o.id === 'baked_cube');
  const dCol = decSuper.doc.objects.find((o) => o.id === 'col_sphere');
  assert.equal(dCube?.customGeometry, undefined);
  assert.ok(
    dCol?.customGeometry?.colors &&
      dCol.customGeometry.colors.length > 0 &&
      dCol.customGeometry.colors.length === dCol.customGeometry.positions.length &&
      dCol.customGeometry.colors.length <= sCols.length
  );
  assert.ok(Math.abs(dCol!.customGeometry!.colors![2] - 0.9) < 0.01);
});
