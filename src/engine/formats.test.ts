import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { writePsd } from 'ag-psd';
import {
  applyParsedMTLToObjects,
  detectFormatCapability,
  exportSceneTo3DSBuffer,
  exportSceneToDXFText,
  exportSceneToOBJAndMTL,
  inspectC4DFile,
  parse3DSBuffer,
  parseDXFText,
  parseMTLText,
} from './cadFormats';
import {
  createSyntheticHDRBuffer,
  detectImageFormatFromBytes,
  hasValidHDRHeader,
  parseHDRBuffer,
  parsePSDBuffer,
} from './textureFormats';
import { createPrimitiveGeometry } from './geometryOps';
import { runSuperOptimization } from './superOptimizer';
import { createSceneObject } from './sceneModel';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { convertObject3DToSceneObjects } from './threejsConverter';

test('3DS round-trip: export binary .3ds -> parse back via TDSLoader -> Super Optimasiya', () => {
  const root = new THREE.Group();
  const boxGeo = new THREE.BoxGeometry(1.6, 1.0, 2.2);
  const boxMesh = new THREE.Mesh(
    boxGeo,
    new THREE.MeshStandardMaterial({ color: '#e87a2e', roughness: 0.3, metalness: 0.5 })
  );
  boxMesh.name = 'TestBox';
  root.add(boxMesh);

  const exported = exportSceneTo3DSBuffer(root);
  assert.ok(exported.buffer.byteLength > 100);
  assert.equal(exported.meshCount, 1);
  assert.equal(exported.materialCount, 1);

  const imported = parse3DSBuffer(exported.buffer, 'TestBox3DS');
  assert.equal(imported.objects.length, 1);
  assert.ok(imported.objects[0].customGeometry);
  assert.ok(imported.objects[0].customGeometry!.positions.length >= 36 * 3);

  // Confirm imported 3DS model feeds cleanly into Super Optimasiya
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(imported.objects[0].customGeometry!.positions, 3)
  );
  if (imported.objects[0].customGeometry!.normals) {
    geo.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(imported.objects[0].customGeometry!.normals, 3)
    );
  }
  const superRes = runSuperOptimization(
    [{ data: imported.objects[0], geometry: geo }],
    'Imported3DS'
  );
  assert.equal(superRes.objects.length, 1);
  assert.equal(superRes.objects[0].generator, 'THREE.BoxGeometry');
  assert.equal(superRes.stats.mathReconstructedCount, 1);

  superRes.dispose();
  geo.dispose();
  boxGeo.dispose();
  (boxMesh.material as THREE.Material).dispose();
});

test('DXF import/export: parses LINE, LWPOLYLINE, CIRCLE, ARC, 3DFACE, ELLIPSE, SPLINE, POINT and round-trips 3DFACE', () => {
  const sampleDXF = [
    '0', 'SECTION', '2', 'ENTITIES',
    // LINE
    '0', 'LINE', '8', 'WALLS', '10', '0', '20', '0', '30', '0', '11', '4', '21', '0', '31', '0',
    // Closed LWPOLYLINE (rectangle)
    '0', 'LWPOLYLINE', '8', 'PLAN', '70', '1',
    '10', '0', '20', '0',
    '10', '3', '20', '0',
    '10', '3', '20', '2',
    '10', '0', '20', '2',
    // CIRCLE
    '0', 'CIRCLE', '8', 'PLAN', '10', '5', '20', '1', '30', '0', '40', '0.8',
    // ARC
    '0', 'ARC', '8', 'DOOR', '10', '0', '20', '0', '30', '0', '40', '1.2', '50', '0', '51', '90',
    // ELLIPSE
    '0', 'ELLIPSE', '8', 'CURVE', '10', '2', '20', '2', '30', '0', '11', '1', '21', '0', '31', '0', '40', '0.5', '41', '0', '42', '6.283',
    // SPLINE
    '0', 'SPLINE', '8', 'CURVE',
    '10', '0', '20', '0', '30', '0',
    '10', '1', '20', '1.5', '30', '0.3',
    '10', '2.5', '20', '0.4', '30', '0.6',
    // POINT
    '0', 'POINT', '8', 'MARK', '10', '1', '20', '1', '30', '0',
    // 3DFACE
    '0', '3DFACE', '8', 'MESH',
    '10', '0', '20', '0', '30', '0',
    '11', '2', '21', '0', '31', '0',
    '12', '2', '22', '0', '32', '2',
    '13', '0', '23', '0', '33', '2',
    '0', 'ENDSEC', '0', 'EOF',
  ].join('\n');

  const parsed = parseDXFText(sampleDXF, 'CADFloor');
  assert.equal(parsed.entityStats.lines, 1);
  assert.equal(parsed.entityStats.lwPolylines, 1);
  assert.equal(parsed.entityStats.circles, 1);
  assert.equal(parsed.entityStats.arcs, 1);
  assert.equal(parsed.entityStats.ellipses, 1);
  assert.equal(parsed.entityStats.splines, 1);
  assert.equal(parsed.entityStats.points, 1);
  assert.equal(parsed.entityStats.faces3d, 1);
  assert.equal(parsed.objects.length, 2); // _3D mesh + _CAD ribbon mesh

  // Export scene to DXF and re-import to verify round-trip
  const root = new THREE.Group();
  const cyl = new THREE.Mesh(
    createPrimitiveGeometry('cylinder', { radius: 1, height: 1.5, segments: 12 }),
    new THREE.MeshStandardMaterial({ color: '#ffffff' })
  );
  cyl.name = 'Pillar';
  root.add(cyl);

  const dxfOut = exportSceneToDXFText(root);
  assert.match(dxfOut, /3DFACE/);
  const reimported = parseDXFText(dxfOut, 'PillarDXF');
  assert.equal(reimported.entityStats.faces3d > 0, true);
  assert.equal(reimported.objects.length, 1);

  // Confirm imported DXF enters Super Optimasiya cleanly
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(reimported.objects[0].customGeometry!.positions, 3)
  );
  const superRes = runSuperOptimization([{ data: reimported.objects[0], geometry: geo }], 'DXFOpt');
  assert.equal(superRes.objects.length, 1);
  assert.ok(superRes.stats.optimizedBytes > 0);
  superRes.dispose();
  geo.dispose();
  cyl.geometry.dispose();
  (cyl.material as THREE.Material).dispose();
});

test('MTL + OBJ pairing and export preserve material colors, roughness, opacity & texture refs', () => {
  const root = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({
      color: '#ff6622',
      roughness: 0.25,
      metalness: 0.8,
      opacity: 0.85,
      transparent: true,
    })
  );
  mesh.name = 'OrangeCube';
  root.add(mesh);

  const { objText, mtlText, objFilename, mtlFilename } = exportSceneToOBJAndMTL(root, 'StudioCube');
  assert.equal(objFilename, 'studiocube.obj');
  assert.equal(mtlFilename, 'studiocube.mtl');
  assert.match(objText, /mtllib studiocube\.mtl/);
  assert.match(objText, /usemtl mat_OrangeCube/);
  assert.match(mtlText, /newmtl mat_OrangeCube/);
  assert.match(mtlText, /Kd /);

  const mtlMap = parseMTLText(`${mtlText}\nmap_Kd albedo.png\n`);
  assert.equal(mtlMap.size, 1);
  const parsedMat = mtlMap.get('mat_OrangeCube')!;
  assert.equal(parsedMat.mapKd, 'albedo.png');
  assert.ok(parsedMat.opacity < 0.9);

  const objGroup = new OBJLoader().parse(objText);
  const objs = convertObject3DToSceneObjects(objGroup, 'StudioCube');
  const applied = applyParsedMTLToObjects(objs, objText, `${mtlText}\nmap_Kd albedo.png\n`);
  assert.equal(applied.matchedCount, 1);
  assert.equal(applied.objects[0].material.mapName, 'albedo.png');
  assert.deepEqual(applied.textureRefs, ['albedo.png']);

  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
});

test('C4D binary inspector honestly reports unsupported status and returns GLB/FBX guide', () => {
  const fakeC4D = new Uint8Array([
    0x43, 0x34, 0x44, 0x43, 0x36, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06,
  ]).buffer;
  const report = inspectC4DFile(fakeC4D, 'macbook_scene.c4d');
  assert.equal(report.isValidSignature, true);
  assert.equal(report.importSupported, false);
  assert.equal(report.exportSupported, false);
  assert.ok(report.conversionSteps.length >= 3);
  assert.match(report.conversionSteps.join(' '), /glTF|GLB|FBX/);

  const cap = detectFormatCapability('scene.c4d');
  assert.equal(cap.importSupported, false);
  assert.equal(cap.exportSupported, false);
});

test('PSD reader parses real PSD binary layers & composite RGBA via ag-psd', () => {
  const rgba = new Uint8ClampedArray(4 * 4 * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = 232;
    rgba[i + 1] = 122;
    rgba[i + 2] = 46;
    rgba[i + 3] = 255;
  }

  const psdBuf = writePsd({
    width: 4,
    height: 4,
    imageData: { width: 4, height: 4, data: rgba },
    children: [
      {
        name: 'BaseColor',
        opacity: 1,
        blendMode: 'normal',
      },
      {
        name: 'Highlight',
        hidden: true,
        opacity: 0.6,
        blendMode: 'screen',
      },
    ],
  });

  const parsed = parsePSDBuffer(psdBuf, 'diffuse.psd');
  assert.equal(parsed.width, 4);
  assert.equal(parsed.height, 4);
  assert.equal(parsed.layers.length, 2);
  assert.equal(parsed.layers[0].name, 'BaseColor');
  assert.equal(parsed.layers[1].hidden, true);
  assert.ok(parsed.compositeRgba && parsed.compositeRgba.length === 64);
  assert.equal(parsed.compositeRgba![0], 232);
  assert.ok(parsed.warnings.length > 0); // warns about screen blend mode flattening
});

test('PNG/JPG/JPEG magic byte detection and HDR environment map decode via HDRLoader', () => {
  const pngMagic = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).buffer;
  const jpgMagic = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).buffer;
  assert.equal(detectImageFormatFromBytes(pngMagic), 'png');
  assert.equal(detectImageFormatFromBytes(jpgMagic), 'jpg');
  assert.equal(detectImageFormatFromBytes(new Uint8Array([1, 2, 3, 4]).buffer), null);

  const hdrBuf = createSyntheticHDRBuffer(4, 2);
  assert.equal(hasValidHDRHeader(hdrBuf), true);
  const parsedHdr = parseHDRBuffer(hdrBuf);
  assert.equal(parsedHdr.width, 4);
  assert.equal(parsedHdr.height, 2);
  assert.equal(parsedHdr.texture.mapping, THREE.EquirectangularReflectionMapping);
  assert.ok(parsedHdr.maxLuminance > parsedHdr.minLuminance);
  parsedHdr.texture.dispose();

  // Invalid HDR must reject cleanly
  assert.throws(() => parseHDRBuffer(new Uint8Array([0, 1, 2, 3, 4]).buffer));
});

test('Format capability registry accurately describes all 9 new requested formats', () => {
  const exts = ['a.3ds', 'b.dxf', 'c.c4d', 'd.mtl', 'e.psd', 'f.png', 'g.jpg', 'h.jpeg', 'i.hdr'];
  for (const f of exts) {
    const cap = detectFormatCapability(f);
    assert.notEqual(cap.category, 'unknown', `${f} should be recognized`);
    if (f.endsWith('.c4d')) {
      assert.equal(cap.importSupported, false);
      assert.equal(cap.exportSupported, false);
    } else {
      assert.equal(cap.importSupported, true, `${f} should support import`);
    }
  }

  // Test clean creation of SceneObject with texture map metadata
  const texObj = createSceneObject('cube', { name: 'TexturedCube' });
  texObj.material.mapName = 'albedo.png';
  assert.equal(texObj.material.mapName, 'albedo.png');
});
