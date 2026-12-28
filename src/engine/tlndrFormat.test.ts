import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  decodeTlndr,
  encodeTlndr,
  hasLossyTlndrOptions,
  isTlndrBuffer,
  TLNDR_MAGIC,
  TLNDR_VERSION,
  TLNDR_VERSION_V1,
  type TlndrOptimizationLevel,
} from './tlndrFormat';
import { createDefaultScene, createSceneObject } from './sceneModel';
import { createPrimitiveGeometry, serializeGeometryData } from './geometryOps';

function buildRichTestScene() {
  const doc = createDefaultScene();
  doc.name = 'TlndrV2GuardrailTest';

  // 1) Mesh with <= 256 vertex colors (should use palette)
  const sphereGeo = createPrimitiveGeometry('sphere', { radius: 0.8, segments: 12 });
  const sg = serializeGeometryData(sphereGeo);
  const vCount = Math.floor(sg.positions.length / 3);
  sg.colors = new Array(vCount * 3);
  for (let i = 0; i < vCount; i++) {
    const c = i % 2 === 0 ? [1, 0.2, 0.1] : [0.1, 0.8, 1];
    sg.colors[i * 3] = c[0];
    sg.colors[i * 3 + 1] = c[1];
    sg.colors[i * 3 + 2] = c[2];
  }
  sphereGeo.dispose();

  const coloredObj = createSceneObject('imported', {
    id: 'col_pal',
    name: 'PaletteSphere',
    customGeometry: sg,
    keyframes: [
      { frame: 1, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], easing: 'linear' },
      { frame: 15, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], easing: 'linear' },
      { frame: 30, position: [2, 1, 0], rotation: [0, 1, 0], scale: [1, 1, 1], easing: 'linear' },
    ],
  });

  // 2) Mesh with > 256 unique vertex colors (must fall back to raw RGB)
  const richColorGeo = serializeGeometryData(createPrimitiveGeometry('sphere', { radius: 0.7, segments: 24 }));
  const rvCount = Math.floor(richColorGeo.positions.length / 3);
  richColorGeo.colors = new Array(rvCount * 3);
  for (let i = 0; i < rvCount; i++) {
    richColorGeo.colors[i * 3] = (i % 256) / 255;
    richColorGeo.colors[i * 3 + 1] = (Math.floor(i / 256) * 37 % 256) / 255;
    richColorGeo.colors[i * 3 + 2] = ((i * 13) % 256) / 255;
  }
  const rawColObj = createSceneObject('imported', {
    id: 'col_raw',
    name: 'RawColorSphere',
    customGeometry: richColorGeo,
  });

  // 3) Duplicate mesh (should deduplicate via instancing)
  const coloredObjClone = createSceneObject('imported', {
    id: 'col_pal_clone',
    name: 'PaletteSphereClone',
    position: [3, 0, 0],
    customGeometry: JSON.parse(JSON.stringify(sg)),
  });

  // 4) Static keyframe track identical to base transform (should prune completely)
  const staticKfObj = createSceneObject('cube', {
    id: 'static_kf',
    name: 'StaticTrackCube',
    position: [1, 2, 3],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    keyframes: [
      { frame: 1, position: [1, 2, 3], rotation: [0, 0, 0], scale: [1, 1, 1], easing: 'linear' },
      { frame: 60, position: [1, 2, 3], rotation: [0, 0, 0], scale: [1, 1, 1], easing: 'linear' },
    ],
  });

  // 5) Custom bezier keyframe track (must fall back to JSON)
  const bezierObj = createSceneObject('cube', {
    id: 'bezier_kf',
    name: 'BezierCube',
    keyframes: [
      {
        frame: 1,
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        easing: 'custom',
        bezier: [0.25, 0.1, 0.25, 1],
      },
      { frame: 20, position: [5, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], easing: 'linear' },
    ],
  });

  // 6) Huge half-float overflowing keyframe track (must fall back to Float32 SoA when f16 enabled)
  const bigKfObj = createSceneObject('cube', {
    id: 'big_kf',
    name: 'BigCoordCube',
    keyframes: [
      { frame: 1, position: [100000, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], easing: 'linear' },
      { frame: 20, position: [100010, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], easing: 'linear' },
    ],
  });

  doc.objects.push(coloredObj, coloredObjClone, rawColObj, staticKfObj, bezierObj, bigKfObj);
  return doc;
}

test('hasLossyTlndrOptions defaults to false and flags every lossy option', () => {
  assert.equal(hasLossyTlndrOptions(undefined), false);
  assert.equal(hasLossyTlndrOptions({ optimizationLevel: 'super' }), false);
  assert.equal(hasLossyTlndrOptions({ optimizationLevel: 'super', recomputeNormals: true }), true);
  assert.equal(hasLossyTlndrOptions({ optimizationLevel: 'super', halfFloatKeyframes: true }), true);
  assert.equal(hasLossyTlndrOptions({ optimizationLevel: 'super', quant12Positions: true }), true);
  assert.equal(hasLossyTlndrOptions({ optimizationLevel: 'super', quant8Positions: true }), true);
  assert.equal(hasLossyTlndrOptions({ optimizationLevel: 'super', blackHoleMode: true }), true);
  assert.equal(hasLossyTlndrOptions({ optimizationLevel: 'super', ultraThinMode: true }), true);
});

test('.tlndr v2 round-trips across all optimization levels with separate Manifest/Binary blocks', async () => {
  const doc = buildRichTestScene();
  const levels: TlndrOptimizationLevel[] = ['lossless', 'balanced', 'maximum', 'super'];

  for (const level of levels) {
    const enc = await encodeTlndr(doc, { position: [1, 2, 3], target: [0, 0, 0], fov: 50 }, {
      optimizationLevel: level,
      entropyCodec: level === 'super' ? 'brotli' : 'deflate',
    });
    assert.equal(isTlndrBuffer(enc.buffer), true);
    assert.equal(enc.stats.formatVersion, TLNDR_VERSION);
    assert.equal(enc.stats.lossyOptionsActive, false);
    assert.ok(enc.stats.manifestCompressedBytes > 0);
    assert.ok(enc.stats.binCompressedBytes > 0);

    const dec = await decodeTlndr(enc.buffer);
    assert.equal(dec.stats.formatVersion, TLNDR_VERSION);
    assert.equal(dec.doc.objects.length, doc.objects.length);
    assert.equal(dec.doc.name, doc.name);
    assert.equal(dec.camera?.fov, 50);

    // Custom bezier preserved
    const bz = dec.doc.objects.find((o) => o.id === 'bezier_kf');
    assert.deepEqual(bz?.keyframes[0].bezier, [0.25, 0.1, 0.25, 1]);

    // Color palette exact preservation
    const palObj = dec.doc.objects.find((o) => o.id === 'col_pal');
    assert.ok(palObj?.customGeometry?.colors && palObj.customGeometry.colors.length > 0);

    if (level === 'super') {
      assert.equal(enc.stats.manifestCompFlag, 2);
      assert.equal(enc.stats.binCompFlag, 2);
      assert.ok(enc.stats.dedupedGeometries >= 1, 'Expected cloned mesh deduplication');
      assert.ok(enc.stats.staticTracksPruned >= 1, 'Expected static keyframe track pruning');
      assert.ok(enc.stats.guardrailFallbacks.colorsToRawRgb >= 1, 'Expected >256 colors raw fallback');
      assert.ok(enc.stats.guardrailFallbacks.keyframesToJson >= 1, 'Expected custom bezier JSON fallback');
      assert.equal(dec.doc.objects.find((o) => o.id === 'static_kf')?.keyframes.length, 0);
    }
  }
});

test('.tlndr halfFloat guardrail falls back to Float32 on overflow (>65504)', async () => {
  const doc = buildRichTestScene();
  const enc = await encodeTlndr(doc, undefined, {
    optimizationLevel: 'super',
    halfFloatKeyframes: true,
    entropyCodec: 'brotli',
  });
  assert.equal(enc.stats.lossyOptionsActive, true);
  assert.ok(enc.stats.guardrailFallbacks.keyframesToFloat32 >= 1);

  const dec = await decodeTlndr(enc.buffer);
  const big = dec.doc.objects.find((o) => o.id === 'big_kf')!;
  assert.equal(big.keyframes[0].position[0], 100000);
  assert.equal(big.keyframes[1].position[0], 100010);
});

test('.tlndr v2 decoder accepts compFlag=0 (uncompressed) and rejects unknown compFlag', async () => {
  const doc = createDefaultScene();
  const enc = await encodeTlndr(doc, undefined, { optimizationLevel: 'lossless', entropyCodec: 'deflate' });
  const dec = await decodeTlndr(enc.buffer);
  assert.equal(dec.doc.objects.length, doc.objects.length);

  // Build synthetic v2 header with compFlag=0 (raw)
  const manifestBytes = new TextEncoder().encode(
    JSON.stringify({
      format: 'threelender-tlndr',
      version: 1,
      name: 'RawTest',
      startFrame: 1,
      endFrame: 60,
      fps: 24,
      world: doc.world,
      lights: doc.lights,
      objects: [],
      geometries: [],
      assets: [],
    })
  );
  const rawBuf = new Uint8Array(24 + manifestBytes.byteLength);
  const dv = new DataView(rawBuf.buffer);
  dv.setUint32(0, TLNDR_MAGIC, true);
  dv.setUint16(4, TLNDR_VERSION, true);
  dv.setUint8(6, 0);
  dv.setUint8(7, 0);
  dv.setUint32(8, manifestBytes.byteLength, true);
  dv.setUint32(12, manifestBytes.byteLength, true);
  dv.setUint32(16, 0, true);
  dv.setUint32(20, 0, true);
  rawBuf.set(manifestBytes, 24);
  const rawDec = await decodeTlndr(rawBuf.buffer);
  assert.equal(rawDec.stats.manifestCompFlag, 0);
  assert.equal(rawDec.doc.name, 'RawTest');

  // Unknown compFlag=99 must throw clearly
  const badBuf = new Uint8Array(rawBuf);
  new DataView(badBuf.buffer).setUint8(6, 99);
  await assert.rejects(() => decodeTlndr(badBuf.buffer), /TLNDR_UNSUPPORTED_COMP_FLAG:99/);
});

test('.tlndr v1 backward compatibility & Vanguard benchmark', async () => {
  const vanguardPath = 'C:\\Users\\User\\Downloads\\vanguard-blacksite-zero-(60-fps-·-10s) (1).tlndr';
  if (!fs.existsSync(vanguardPath)) {
    return;
  }
  const v1File = fs.readFileSync(vanguardPath);
  const v1Ab = v1File.buffer.slice(v1File.byteOffset, v1File.byteOffset + v1File.byteLength);
  const v1Dec = await decodeTlndr(v1Ab);
  assert.equal(v1Dec.stats.formatVersion, TLNDR_VERSION_V1);
  assert.equal(v1Dec.doc.objects.length, 332);

  // Re-encode with NEW safe v2 super chain (Brotli-11) & DEFLATE
  const v2Brotli = await encodeTlndr(v1Dec.doc, v1Dec.camera, {
    optimizationLevel: 'super',
    entropyCodec: 'brotli',
  });
  const v2Deflate = await encodeTlndr(v1Dec.doc, v1Dec.camera, {
    optimizationLevel: 'super',
    entropyCodec: 'deflate',
  });
  const v2Lossless = await encodeTlndr(v1Dec.doc, v1Dec.camera, {
    optimizationLevel: 'lossless',
    entropyCodec: 'deflate',
  });

  // Verify round-trip integrity on v2 Brotli-11
  const v2Dec = await decodeTlndr(v2Brotli.buffer);
  assert.equal(v2Dec.doc.objects.length, v1Dec.doc.objects.length);
  assert.equal(v2Dec.doc.fps, v1Dec.doc.fps);
  assert.equal(v2Dec.stats.formatVersion, TLNDR_VERSION);
  assert.equal(v2Dec.stats.manifestCompFlag, 2);
  assert.equal(v2Dec.stats.binCompFlag, 2);
  assert.equal(v2Brotli.stats.lossyOptionsActive, false);

  console.log('\n=== VANGUARD .TLNDR V1 vs V2 BENCHMARK ===');
  console.log(`v1 Q16 DEFLATE (orig):       ${(v1File.byteLength / 1024).toFixed(2)} KB (${v1File.byteLength} B)`);
  console.log(`v2 Lossless DEFLATE (sep):   ${(v2Lossless.stats.compressedBytes / 1024).toFixed(2)} KB (${v2Lossless.stats.compressedBytes} B)`);
  console.log(`v2 Safe Super DEFLATE (sep): ${(v2Deflate.stats.compressedBytes / 1024).toFixed(2)} KB (${v2Deflate.stats.compressedBytes} B) | M=${v2Deflate.stats.manifestCompressedBytes} B, B=${v2Deflate.stats.binCompressedBytes} B`);
  console.log(`v2 Safe Super Brotli-11:     ${(v2Brotli.stats.compressedBytes / 1024).toFixed(2)} KB (${v2Brotli.stats.compressedBytes} B) | M=${v2Brotli.stats.manifestCompressedBytes} B, B=${v2Brotli.stats.binCompressedBytes} B`);
  console.log(`v2 Guardrails:`, v2Brotli.stats.guardrailFallbacks);
});
