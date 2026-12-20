import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import * as THREE from 'three';
import {
  analyzeZipArchive,
  exportSceneToZipBlob,
  importModelsFromZip,
  sanitizeArchivePath,
  ZipImportError,
} from './zipArchive';
import { createDefaultScene } from './sceneModel';
import { runSuperOptimization } from './superOptimizer';

// Minimal valid 1x1 PNG pixel (red)
const TINY_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

// Minimal valid 1x1 PNG pixel (normal blue #8080ff)
const TINY_NORMAL_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNgYPj/HwADAgH/l1sSfwAAAABJRU5ErkJggg==',
  'base64'
);

const SIMPLE_TRIANGLE_OBJ = (mtlName?: string) =>
  [
    '# Test OBJ',
    mtlName ? `mtllib ${mtlName}` : '',
    'o TestMesh',
    'v 0 0 0',
    'v 1 0 0',
    'v 0 1 0',
    'v 0 0 1',
    'vt 0 0',
    'vt 1 0',
    'vt 0 1',
    'vn 0 0 1',
    mtlName ? 'usemtl body_mat' : '',
    'f 1/1/1 2/2/1 3/3/1',
    'f 1/1/1 3/3/1 4/2/1',
    'f 1/1/1 4/2/1 2/3/1',
    'f 2/2/1 4/3/1 3/1/1',
  ]
    .filter(Boolean)
    .join('\n');

const SIMPLE_MTL = (diffusePath: string, bumpPath?: string) =>
  [
    'newmtl body_mat',
    'Kd 0.85 0.45 0.2',
    'Ks 0.5 0.5 0.5',
    'Ns 96',
    'd 1.0',
    `map_Kd ${diffusePath}`,
    bumpPath ? `map_Bump ${bumpPath}` : '',
  ]
    .filter(Boolean)
    .join('\n');

function buildMinimalGlbOrGltfBuffers(): {
  bin: Uint8Array;
  gltfJson: Record<string, unknown>;
  glbBuffer: Uint8Array;
} {
  // 1 triangle: 3 vertices (vec3 float32 = 36 bytes) + 3 indices (uint16 = 6 bytes + 2 pad = 8 bytes)
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const indices = new Uint16Array([0, 1, 2]);
  const bin = new Uint8Array(44);
  bin.set(new Uint8Array(positions.buffer), 0);
  bin.set(new Uint8Array(indices.buffer), 36);

  const gltfJson = {
    asset: { version: '2.0', generator: 'Threelender-Test' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'GltfTriangle' }],
    meshes: [
      {
        name: 'GltfTriangle',
        primitives: [
          {
            attributes: { POSITION: 0 },
            indices: 1,
            material: 0,
          },
        ],
      },
    ],
    materials: [
      {
        name: 'MatGltf',
        pbrMetallicRoughness: {
          baseColorFactor: [0.9, 0.5, 0.2, 1],
          metallicFactor: 0.2,
          roughnessFactor: 0.4,
        },
      },
    ],
    buffers: [{ uri: 'geom.bin', byteLength: 44 }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36, target: 34962 },
      { buffer: 0, byteOffset: 36, byteLength: 6, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 3,
        type: 'VEC3',
        max: [1, 1, 0],
        min: [0, 0, 0],
      },
      {
        bufferView: 1,
        componentType: 5123,
        count: 3,
        type: 'SCALAR',
        max: [2],
        min: [0],
      },
    ],
  };

  // Build valid binary GLB (magic + version + length + JSON chunk + BIN chunk)
  const glbJsonObj = structuredClone(gltfJson);
  glbJsonObj.buffers = [{ byteLength: 44 }] as typeof gltfJson.buffers;
  const jsonBytesRaw = new TextEncoder().encode(JSON.stringify(glbJsonObj));
  const jsonPad = (4 - (jsonBytesRaw.byteLength % 4)) % 4;
  const jsonChunkLen = jsonBytesRaw.byteLength + jsonPad;
  const totalLen = 12 + 8 + jsonChunkLen + 8 + bin.byteLength;
  const glb = new Uint8Array(totalLen);
  const dv = new DataView(glb.buffer);
  dv.setUint32(0, 0x46546c67, true); // 'glTF'
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalLen, true);
  dv.setUint32(12, jsonChunkLen, true);
  dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
  glb.set(jsonBytesRaw, 20);
  for (let i = 0; i < jsonPad; i++) glb[20 + jsonBytesRaw.byteLength + i] = 0x20;
  const binOff = 20 + jsonChunkLen;
  dv.setUint32(binOff, bin.byteLength, true);
  dv.setUint32(binOff + 4, 0x004e4942, true); // 'BIN\0'
  glb.set(bin, binOff + 8);

  return { bin, gltfJson, glbBuffer: glb };
}

function buildMinimalAsciiStl(): string {
  return [
    'solid tri',
    '  facet normal 0 0 1',
    '    outer loop',
    '      vertex 0 0 0',
    '      vertex 1 0 0',
    '      vertex 0 1 0',
    '    endloop',
    '  endfacet',
    'endsolid tri',
  ].join('\n');
}

// ------------------------------------------------------------------
// Scenario 1: OBJ + MTL + PNG (diffuse & normal map) ZIP
// ------------------------------------------------------------------
test('1. OBJ + MTL + PNG textures ZIP imports cleanly with materials, UVs, and normal map', async () => {
  const zip = new JSZip();
  zip.file('source/car.obj', SIMPLE_TRIANGLE_OBJ('car.mtl'));
  zip.file('source/car.mtl', SIMPLE_MTL('../textures/albedo.png', '../textures/normal.png'));
  zip.file('textures/albedo.png', TINY_PNG_BYTES);
  zip.file('textures/normal.png', TINY_NORMAL_PNG_BYTES);

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const analyzed = await analyzeZipArchive(bytes, { archiveName: 'car.zip' });

  assert.equal(analyzed.stats.modelCount, 1);
  assert.equal(analyzed.stats.supportedModelCount, 1);
  assert.equal(analyzed.stats.materialCount, 1);
  assert.equal(analyzed.stats.textureCount, 2);
  assert.equal(analyzed.stats.missingResourceCount, 0);
  assert.equal(analyzed.models[0].linkedMtlPaths[0], 'source/car.mtl');
  assert.deepEqual(
    analyzed.models[0].linkedTexturePaths.sort(),
    ['textures/albedo.png', 'textures/normal.png']
  );

  const res = await importModelsFromZip(analyzed, ['source/car.obj']);
  assert.equal(res.totalImportedObjects, 1);
  assert.equal(res.modelResults[0].status, 'imported');
  const obj = res.objects[0];
  assert.ok(obj.material.mapDataUrl?.startsWith('data:image/png;base64,'));
  assert.equal(obj.material.mapName, 'albedo.png');
  assert.ok(obj.material.normalMapDataUrl?.startsWith('data:image/png;base64,'));
  assert.equal(obj.material.normalMapName, 'normal.png');
  assert.ok(obj.customGeometry?.uvs && obj.customGeometry.uvs.length > 0);
  assert.equal(obj.archiveSource?.folderPath, 'source');

  // Verify imported ZIP model works smoothly with Super Optimasiya
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(obj.customGeometry!.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(obj.customGeometry!.normals!, 3));
  const superRes = runSuperOptimization([{ data: obj, geometry: geo }], 'ZipObj');
  assert.equal(superRes.objects.length, 1);
  superRes.dispose();
  geo.dispose();
});

// ------------------------------------------------------------------
// Scenario 2: GLTF + external .bin + external textures ZIP
// ------------------------------------------------------------------
test('2. GLTF + external .bin and textures ZIP resolves relative resources properly', async () => {
  const { bin, gltfJson } = buildMinimalGlbOrGltfBuffers();
  const gltfWithTex = structuredClone(gltfJson) as Record<string, unknown>;
  gltfWithTex.images = [{ uri: '../textures/diffuse.png', mimeType: 'image/png' }];

  const zip = new JSZip();
  zip.file('model/scene.gltf', JSON.stringify(gltfWithTex));
  zip.file('model/geom.bin', bin);
  zip.file('textures/diffuse.png', TINY_PNG_BYTES);

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const analyzed = await analyzeZipArchive(bytes, { archiveName: 'scene-gltf.zip' });

  assert.equal(analyzed.stats.supportedModelCount, 1);
  assert.equal(analyzed.stats.textureCount, 1);
  assert.equal(analyzed.stats.bufferCount, 1);
  assert.equal(analyzed.stats.missingResourceCount, 0);
  assert.deepEqual(analyzed.models[0].linkedBufferPaths, ['model/geom.bin']);
  assert.deepEqual(analyzed.models[0].linkedTexturePaths, ['textures/diffuse.png']);

  const res = await importModelsFromZip(analyzed, ['model/scene.gltf']);
  assert.equal(res.totalImportedObjects, 1);
  assert.equal(res.modelResults[0].status, 'imported');
  assert.ok(res.objects[0].material.mapDataUrl?.startsWith('data:image/png;base64,'));
});

// ------------------------------------------------------------------
// Scenario 3: GLB binary ZIP
// ------------------------------------------------------------------
test('3. GLB inside ZIP analyzes and imports cleanly', async () => {
  const { glbBuffer } = buildMinimalGlbOrGltfBuffers();
  const zip = new JSZip();
  zip.file('assets/helmet.glb', glbBuffer);

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const analyzed = await analyzeZipArchive(bytes, { archiveName: 'helmet.zip' });

  assert.equal(analyzed.stats.modelCount, 1);
  assert.equal(analyzed.stats.supportedModelCount, 1);
  assert.equal(analyzed.stats.missingResourceCount, 0);

  const res = await importModelsFromZip(analyzed, ['assets/helmet.glb']);
  assert.equal(res.totalImportedObjects, 1);
  assert.equal(res.modelResults[0].format, 'GLB');
  assert.equal(res.modelResults[0].status, 'imported');
});

// ------------------------------------------------------------------
// Scenario 4: Multiple models + multiple textures (selective import!)
// ------------------------------------------------------------------
test('4. Multiple models and textures ZIP supports selective model import', async () => {
  const zip = new JSZip();
  zip.file('models/a.obj', SIMPLE_TRIANGLE_OBJ());
  zip.file('models/b.stl', buildMinimalAsciiStl());
  zip.file('models/c.c4d', new Uint8Array([0x43, 0x34, 0x44, 0x36]));
  zip.file('textures/t1.png', TINY_PNG_BYTES);
  zip.file('textures/t2.png', TINY_NORMAL_PNG_BYTES);
  zip.file('textures/t3.webp', TINY_PNG_BYTES);

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const analyzed = await analyzeZipArchive(bytes, { archiveName: 'pack.zip' });

  assert.equal(analyzed.stats.modelCount, 3);
  assert.equal(analyzed.stats.supportedModelCount, 2);
  assert.equal(analyzed.stats.unsupportedModelCount, 1);
  assert.equal(analyzed.stats.textureCount, 3);

  // Import only ONE selected model + verify unsupported .c4d is never faked as imported
  const res = await importModelsFromZip(analyzed, ['models/b.stl', 'models/c.c4d']);
  assert.equal(res.totalImportedObjects, 1);
  assert.equal(res.skippedUnsupported.length, 1);
  assert.equal(res.skippedUnsupported[0], 'models/c.c4d');
  assert.equal(res.modelResults.find((r) => r.modelPath === 'models/c.c4d')?.status, 'unsupported');
});

// ------------------------------------------------------------------
// Scenario 5: Blender ZIP project (source/*.blend + textures/*)
// ------------------------------------------------------------------
test('5. Blender ZIP project structure is detected honestly with conversion guide', async () => {
  const zip = new JSZip();
  zip.file('free-porsche-911-carrera-4s/source/model.blend', new TextEncoder().encode('BLENDER-v305'));
  zip.file('free-porsche-911-carrera-4s/textures/NormalMap.png', TINY_NORMAL_PNG_BYTES);
  zip.file('free-porsche-911-carrera-4s/textures/shadow.png', TINY_PNG_BYTES);

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const analyzed = await analyzeZipArchive(bytes, { archiveName: 'free-porsche-911-carrera-4s.zip' });

  assert.equal(analyzed.blenderProject.detected, true);
  assert.equal(analyzed.blenderProject.hasSourceFolder, true);
  assert.equal(analyzed.blenderProject.hasTexturesFolder, true);
  assert.equal(analyzed.blenderProject.texturesInFolder.length, 2);
  assert.equal(analyzed.stats.modelCount, 1);
  assert.equal(analyzed.stats.supportedModelCount, 0);
  assert.equal(analyzed.stats.unsupportedModelCount, 1);
  assert.equal(analyzed.models[0].supported, false);
  assert.ok((analyzed.models[0].conversionGuide?.length ?? 0) >= 3);

  const res = await importModelsFromZip(analyzed, [analyzed.models[0].fullPath]);
  assert.equal(res.totalImportedObjects, 0);
  assert.equal(res.modelResults[0].status, 'unsupported');
});

// ------------------------------------------------------------------
// Scenario 6: Empty ZIP
// ------------------------------------------------------------------
test('6. Empty ZIP is rejected cleanly with EMPTY error code', async () => {
  const zip = new JSZip();
  const bytes = await zip.generateAsync({ type: 'uint8array' });

  await assert.rejects(
    () => analyzeZipArchive(bytes, { archiveName: 'empty.zip' }),
    (err: unknown) => err instanceof ZipImportError && err.code === 'EMPTY'
  );
});

// ------------------------------------------------------------------
// Scenario 7: Corrupted ZIP
// ------------------------------------------------------------------
test('7. Corrupted ZIP is rejected cleanly with CORRUPT error code', async () => {
  const garbage = new Uint8Array([0xde, 0xad, 0xbe, 0xef, 1, 2, 3, 4, 5, 6]);
  await assert.rejects(
    () => analyzeZipArchive(garbage, { archiveName: 'broken.zip' }),
    (err: unknown) => err instanceof ZipImportError && err.code === 'CORRUPT'
  );
});

// ------------------------------------------------------------------
// Scenario 8: Duplicate-named files in different folders
// ------------------------------------------------------------------
test('8. Duplicate-named files in different folders stay separated and never collide', async () => {
  const zip = new JSZip();
  zip.file('partA/model.obj', SIMPLE_TRIANGLE_OBJ('mat.mtl'));
  zip.file('partA/mat.mtl', SIMPLE_MTL('diffuse.png'));
  zip.file('partA/diffuse.png', TINY_PNG_BYTES);

  zip.file('partB/model.obj', SIMPLE_TRIANGLE_OBJ('mat.mtl'));
  zip.file('partB/mat.mtl', SIMPLE_MTL('diffuse.png'));
  zip.file('partB/diffuse.png', TINY_NORMAL_PNG_BYTES);

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const analyzed = await analyzeZipArchive(bytes, { archiveName: 'duplicates.zip' });

  assert.equal(analyzed.stats.modelCount, 2);
  assert.equal(analyzed.stats.duplicateNameCount, 3); // model.obj, mat.mtl, diffuse.png
  const modelA = analyzed.models.find((m) => m.fullPath === 'partA/model.obj')!;
  const modelB = analyzed.models.find((m) => m.fullPath === 'partB/model.obj')!;
  assert.deepEqual(modelA.linkedMtlPaths, ['partA/mat.mtl']);
  assert.deepEqual(modelA.linkedTexturePaths, ['partA/diffuse.png']);
  assert.deepEqual(modelB.linkedMtlPaths, ['partB/mat.mtl']);
  assert.deepEqual(modelB.linkedTexturePaths, ['partB/diffuse.png']);

  const res = await importModelsFromZip(analyzed, ['partA/model.obj', 'partB/model.obj']);
  assert.equal(res.totalImportedObjects, 2);
  // Ensure partA and partB received their OWN distinct texture bytes!
  assert.notEqual(res.objects[0].material.mapDataUrl, res.objects[1].material.mapDataUrl);
});

// ------------------------------------------------------------------
// Scenario 9: ZIP with missing textures / resources
// ------------------------------------------------------------------
test('9. ZIP with missing textures reports missing resources accurately', async () => {
  const zip = new JSZip();
  zip.file('scene/room.obj', SIMPLE_TRIANGLE_OBJ('room.mtl'));
  zip.file('scene/room.mtl', SIMPLE_MTL('missing_wall.png', 'missing_bump.png'));

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const analyzed = await analyzeZipArchive(bytes, { archiveName: 'missing.zip' });

  assert.equal(analyzed.stats.missingResourceCount, 2);
  assert.equal(analyzed.models[0].missingResources.length, 2);
  assert.ok(analyzed.missingResources.some((r) => r.rawRef === 'missing_wall.png'));
  assert.ok(analyzed.missingResources.some((r) => r.rawRef === 'missing_bump.png'));
});

// ------------------------------------------------------------------
// Scenario 10: Very large ZIP / ZIP bomb protection
// ------------------------------------------------------------------
test('10. Very large ZIP and ZIP bomb limits are enforced strictly', async () => {
  const zip = new JSZip();
  zip.file('huge.txt', 'A'.repeat(200_000));
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });

  // Archive size limit test
  await assert.rejects(
    () =>
      analyzeZipArchive(bytes, {
        archiveName: 'too-big.zip',
        limits: { maxArchiveBytes: 100 },
      }),
    (err: unknown) => err instanceof ZipImportError && err.code === 'TOO_LARGE'
  );

  // Uncompressed size limit test (ZIP bomb defense)
  await assert.rejects(
    () =>
      analyzeZipArchive(bytes, {
        archiveName: 'bomb.zip',
        limits: { maxUncompressedTotalBytes: 50_000 },
      }),
    (err: unknown) => err instanceof ZipImportError && err.code === 'ZIP_BOMB'
  );
});

// ------------------------------------------------------------------
// Extra: Security path traversal + dangerous executable ignore + Cancel + Export
// ------------------------------------------------------------------
test('Security: blocks path traversal (../), ignores scripts, supports cancellation, and exports ZIP', async () => {
  // Verify all traversal vectors rejected by sanitizeArchivePath
  assert.equal(sanitizeArchivePath('../etc/passwd').safePath, null);
  assert.equal(sanitizeArchivePath('..%2fetc%2fpasswd').safePath, null);
  assert.equal(sanitizeArchivePath('source/../../evil.obj').safePath, null);
  assert.equal(sanitizeArchivePath('/abs/path.obj').safePath, null);
  assert.equal(sanitizeArchivePath('C:\\Windows\\bad.exe').safePath, null);
  assert.equal(sanitizeArchivePath('bad\0.obj').safePath, null);
  assert.equal(sanitizeArchivePath('source/./model.obj').safePath, 'source/model.obj');

  // Script file flagged as security warning, URL-encoded traversal (..%2f) blocked by our sanitizer
  const zip = new JSZip();
  zip.file('ok/cube.obj', SIMPLE_TRIANGLE_OBJ());
  zip.file('ok/run.js', 'alert(1)');
  zip.file('..%2fescape.obj', SIMPLE_TRIANGLE_OBJ());
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const analyzed = await analyzeZipArchive(bytes, { archiveName: 'sec.zip' });
  assert.equal(analyzed.stats.modelCount, 1);
  assert.equal(analyzed.models[0].fullPath, 'ok/cube.obj');
  assert.ok(analyzed.securityWarnings.length >= 2);

  // AbortSignal cancellation
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(
    () => analyzeZipArchive(bytes, { archiveName: 'cancel.zip', signal: ac.signal }),
    (err: unknown) => err instanceof ZipImportError && err.code === 'CANCELLED'
  );

  // Export project to ZIP preserving folder structure
  const doc = createDefaultScene();
  doc.objects = doc.objects.slice(0, 1);
  doc.objects[0].material.mapDataUrl = `data:image/png;base64,${TINY_PNG_BYTES.toString('base64')}`;
  doc.objects[0].material.mapName = 'hero.png';
  doc.objects[0].archiveSource = {
    modelPath: 'custom_models/hero.obj',
    folderPath: 'custom_models',
    texturePaths: { diffuse: 'custom_tex/hero.png' },
  };
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: '#e87a2e' })
  );
  mesh.name = doc.objects[0].name;
  group.add(mesh);

  const exported = await exportSceneToZipBlob(group, doc, {
    format: 'obj-mtl',
    includeTextures: true,
    includeProjectJson: true,
    preserveFolderStructure: true,
    baseName: 'exported_test',
  });
  assert.ok(exported.sizeBytes > 100);
  assert.ok(exported.fileList.includes('custom_models/exported_test.obj'));
  assert.ok(exported.fileList.includes('custom_models/exported_test.mtl'));
  assert.ok(exported.fileList.includes('custom_tex/hero.png'));
  assert.ok(exported.fileList.includes('project.json'));
  assert.ok(exported.fileList.includes('manifest.json'));

  // Re-open exported ZIP to confirm valid structure & zero missing textures
  const rezipped = new Uint8Array(await exported.blob.arrayBuffer());
  const reAnalyzed = await analyzeZipArchive(rezipped, { archiveName: exported.fileName });
  assert.equal(reAnalyzed.stats.supportedModelCount, 1);
  assert.equal(reAnalyzed.stats.materialCount, 1);
  assert.equal(reAnalyzed.stats.textureCount, 1);
  assert.equal(reAnalyzed.stats.missingResourceCount, 0);

  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
});
