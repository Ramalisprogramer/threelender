import * as THREE from 'three';
import { MAX_CODE_SHAPE_TRIANGLES, type CodeShapeStats } from './codeShapeRunner';

export const SANDBOX_EXECUTION_TIMEOUT_MS = 1200;

export interface SerializedTexturePayload {
  id: number;
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  repeatX: number;
  repeatY: number;
  wrapS: number;
  wrapT: number;
  isSRGB: boolean;
  flipY: boolean;
}

export interface SerializedMaterialPayload {
  type: 'basic' | 'lambert' | 'phong' | 'physical' | 'standard';
  color: number;
  roughness: number;
  metalness: number;
  opacity: number;
  transparent: boolean;
  side: number;
  emissive: number;
  emissiveIntensity: number;
  wireframe: boolean;
  clearcoat: number;
  clearcoatRoughness: number;
  flatShading: boolean;
  vertexColors: boolean;
  mapTexId?: number | null;
  polygonOffset?: boolean;
  polygonOffsetFactor?: number;
  polygonOffsetUnits?: number;
  depthWrite?: boolean;
}

export interface SerializedMeshPayload {
  name: string;
  matrix: number[];
  positions: Float32Array;
  normals: Float32Array | null;
  uvs: Float32Array | null;
  colors: Float32Array | null;
  indices: Uint32Array | null;
  material: SerializedMaterialPayload;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export interface SerializedCodeShapePayload {
  meshes: SerializedMeshPayload[];
  textures?: SerializedTexturePayload[];
  stats: CodeShapeStats;
}

export interface SandboxExecutionResult {
  ok: boolean;
  root?: THREE.Group;
  stats?: CodeShapeStats;
  error?: string;
}

/**
 * Rewrites the single trailing ESM `export { ... };` in three.core.js into a
 * self-contained `const THREE = { ... };` namespace so it can run inside a
 * classic Web Worker without network requests or cross-blob ES imports.
 */
export function transformThreeCoreToScript(threeCoreSource: string): string {
  const exportMatch = threeCoreSource.match(/export\s*\{([\s\S]*?)\}\s*;?\s*$/);
  if (!exportMatch) {
    throw new Error('THREE_CORE_EXPORT_NOT_FOUND');
  }
  const body = threeCoreSource.slice(0, exportMatch.index);
  const mappedEntries = exportMatch[1]
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const parts = entry.split(/\s+as\s+/);
      if (parts.length === 2) {
        return `${parts[1].trim()}: ${parts[0].trim()}`;
      }
      return entry;
    })
    .join(', ');

  return `${body}\nconst THREE = { ${mappedEntries} };\n`;
}

const WORKER_RUNNER_BODY = `
(function () {
  var MAX_TRIS = ${MAX_CODE_SHAPE_TRIANGLES};

  // Defense-in-depth inside the isolated Worker (in addition to iframe sandbox + strict CSP)
  var blockedApis = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'indexedDB', 'caches'];
  for (var b = 0; b < blockedApis.length; b++) {
    try {
      Object.defineProperty(self, blockedApis[b], {
        value: undefined,
        writable: false,
        configurable: false
      });
    } catch (_) {}
  }

  function clampNum(v, fallback) {
    return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  }

  var MAX_TEXTURES = 64;
  var MAX_TEX_DIM = 512;

  function createSandboxDocumentShim() {
    if (typeof OffscreenCanvas === 'undefined') return undefined;
    return {
      createElement: function (tag) {
        if (String(tag || '').toLowerCase() === 'canvas') {
          var c = new OffscreenCanvas(256, 256);
          return c;
        }
        return null;
      }
    };
  }

  function extractTexturePayload(tex, texRegistry, texList, transferables) {
    if (!tex || !tex.image || typeof tex.uuid !== 'string') return null;
    if (Object.prototype.hasOwnProperty.call(texRegistry, tex.uuid)) {
      return texRegistry[tex.uuid];
    }
    if (texList.length >= MAX_TEXTURES) return null;
    try {
      var img = tex.image;
      var srcW = Number(img.width) || 0;
      var srcH = Number(img.height) || 0;
      if (srcW < 1 || srcH < 1) return null;
      var scale = Math.min(1, MAX_TEX_DIM / Math.max(srcW, srcH));
      var w = Math.max(1, Math.round(srcW * scale));
      var h = Math.max(1, Math.round(srcH * scale));
      var pixels = null;
      if (scale === 1 && typeof img.getContext === 'function') {
        var existingCtx = img.getContext('2d');
        if (existingCtx && typeof existingCtx.getImageData === 'function') {
          pixels = existingCtx.getImageData(0, 0, w, h).data;
        }
      }
      if (!pixels && typeof OffscreenCanvas !== 'undefined') {
        var tmp = new OffscreenCanvas(w, h);
        var tctx = tmp.getContext('2d');
        if (tctx) {
          tctx.drawImage(img, 0, 0, w, h);
          pixels = tctx.getImageData(0, 0, w, h).data;
        }
      }
      if (!pixels) return null;
      var copy = new Uint8ClampedArray(pixels);
      var id = texList.length;
      texRegistry[tex.uuid] = id;
      var isSRGB = tex.colorSpace === THREE.SRGBColorSpace || tex.colorSpace === 'srgb';
      texList.push({
        id: id,
        width: w,
        height: h,
        pixels: copy,
        repeatX: tex.repeat && Number.isFinite(tex.repeat.x) ? tex.repeat.x : 1,
        repeatY: tex.repeat && Number.isFinite(tex.repeat.y) ? tex.repeat.y : 1,
        wrapS: typeof tex.wrapS === 'number' ? tex.wrapS : THREE.RepeatWrapping,
        wrapT: typeof tex.wrapT === 'number' ? tex.wrapT : THREE.RepeatWrapping,
        isSRGB: Boolean(isSRGB),
        flipY: tex.flipY !== false
      });
      transferables.push(copy.buffer);
      return id;
    } catch (_) {
      return null;
    }
  }

  function serializeMat(mat, hasVertexColors, texRegistry, texList, transferables) {
    var m = mat || {};
    var type = 'standard';
    if (m.isMeshPhysicalMaterial) type = 'physical';
    else if (m.isMeshBasicMaterial) type = 'basic';
    else if (m.isMeshLambertMaterial) type = 'lambert';
    else if (m.isMeshPhongMaterial) type = 'phong';

    var colorHex = m.color && typeof m.color.getHex === 'function' ? m.color.getHex() : (hasVertexColors ? 0xffffff : 0xe87a2e);
    var emissiveHex = m.emissive && typeof m.emissive.getHex === 'function' ? m.emissive.getHex() : 0x000000;
    var mapTexId = m.map ? extractTexturePayload(m.map, texRegistry, texList, transferables) : null;

    return {
      type: type,
      color: colorHex,
      roughness: clampNum(m.roughness, 0.4),
      metalness: clampNum(m.metalness, 0.25),
      opacity: clampNum(m.opacity, 1),
      transparent: Boolean(m.transparent),
      side: typeof m.side === 'number' ? m.side : THREE.FrontSide,
      emissive: emissiveHex,
      emissiveIntensity: clampNum(m.emissiveIntensity, 1),
      wireframe: Boolean(m.wireframe),
      clearcoat: clampNum(m.clearcoat, 0),
      clearcoatRoughness: clampNum(m.clearcoatRoughness, 0.1),
      flatShading: Boolean(m.flatShading),
      vertexColors: Boolean(m.vertexColors) || (hasVertexColors && !m.isMeshBasicMaterial && m.vertexColors !== false),
      mapTexId: mapTexId,
      polygonOffset: Boolean(m.polygonOffset),
      polygonOffsetFactor: clampNum(m.polygonOffsetFactor, 0),
      polygonOffsetUnits: clampNum(m.polygonOffsetUnits, 0),
      depthWrite: m.depthWrite !== false
    };
  }

  function sliceAttribute(attr, startIdx, endIdx, itemSize) {
    if (!attr || !attr.array) return null;
    var out = new Float32Array((endIdx - startIdx) * itemSize);
    var src = attr.array;
    var stride = attr.itemSize || itemSize;
    for (var i = startIdx; i < endIdx; i++) {
      var dstOff = (i - startIdx) * itemSize;
      var srcOff = i * stride;
      for (var c = 0; c < itemSize; c++) {
        var val = src[srcOff + c];
        out[dstOff + c] = Number.isFinite(val) ? val : 0;
      }
    }
    return out;
  }

  function extractSubGeometry(geo, start, count) {
    var posAttr = geo.getAttribute('position');
    if (!posAttr || posAttr.count < 3) return null;
    var normAttr = geo.getAttribute('normal');
    var uvAttr = geo.getAttribute('uv');
    var colAttr = geo.getAttribute('color');
    var indexAttr = geo.getIndex();

    var hasIndex = Boolean(indexAttr);
    var totalCount = hasIndex ? indexAttr.count : posAttr.count;
    var gStart = Math.max(0, start);
    var gEnd = Math.min(totalCount, gStart + count);
    if (gEnd - gStart < 3) return null;

    var triCount = Math.floor((gEnd - gStart) / 3);
    var isFull = gStart === 0 && gEnd === totalCount;

    if (isFull) {
      var positions = new Float32Array(posAttr.count * 3);
      for (var i = 0; i < posAttr.count; i++) {
        positions[i * 3] = Number.isFinite(posAttr.getX(i)) ? posAttr.getX(i) : 0;
        positions[i * 3 + 1] = Number.isFinite(posAttr.getY(i)) ? posAttr.getY(i) : 0;
        positions[i * 3 + 2] = Number.isFinite(posAttr.getZ(i)) ? posAttr.getZ(i) : 0;
      }
      var normals = normAttr ? sliceAttribute(normAttr, 0, posAttr.count, 3) : null;
      var uvs = uvAttr ? sliceAttribute(uvAttr, 0, posAttr.count, 2) : null;
      var colors = colAttr ? sliceAttribute(colAttr, 0, posAttr.count, 3) : null;
      var indices = null;
      if (hasIndex) {
        indices = new Uint32Array(triCount * 3);
        for (var k = 0; k < triCount * 3; k++) {
          indices[k] = indexAttr.getX(k);
        }
      }
      return { positions: positions, normals: normals, uvs: uvs, colors: colors, indices: indices, vertices: posAttr.count, triangles: triCount };
    }

    var vCount = triCount * 3;
    var sPos = new Float32Array(vCount * 3);
    var sNorm = normAttr ? new Float32Array(vCount * 3) : null;
    var sUv = uvAttr ? new Float32Array(vCount * 2) : null;
    var sCol = colAttr ? new Float32Array(vCount * 3) : null;
    for (var t = 0; t < vCount; t++) {
      var srcIdx = hasIndex ? indexAttr.getX(gStart + t) : (gStart + t);
      sPos[t * 3] = Number.isFinite(posAttr.getX(srcIdx)) ? posAttr.getX(srcIdx) : 0;
      sPos[t * 3 + 1] = Number.isFinite(posAttr.getY(srcIdx)) ? posAttr.getY(srcIdx) : 0;
      sPos[t * 3 + 2] = Number.isFinite(posAttr.getZ(srcIdx)) ? posAttr.getZ(srcIdx) : 0;
      if (sNorm && normAttr) {
        sNorm[t * 3] = Number.isFinite(normAttr.getX(srcIdx)) ? normAttr.getX(srcIdx) : 0;
        sNorm[t * 3 + 1] = Number.isFinite(normAttr.getY(srcIdx)) ? normAttr.getY(srcIdx) : 1;
        sNorm[t * 3 + 2] = Number.isFinite(normAttr.getZ(srcIdx)) ? normAttr.getZ(srcIdx) : 0;
      }
      if (sUv && uvAttr) {
        sUv[t * 2] = Number.isFinite(uvAttr.getX(srcIdx)) ? uvAttr.getX(srcIdx) : 0;
        sUv[t * 2 + 1] = Number.isFinite(uvAttr.getY(srcIdx)) ? uvAttr.getY(srcIdx) : 0;
      }
      if (sCol && colAttr) {
        sCol[t * 3] = Number.isFinite(colAttr.getX(srcIdx)) ? colAttr.getX(srcIdx) : 1;
        sCol[t * 3 + 1] = Number.isFinite(colAttr.getY(srcIdx)) ? colAttr.getY(srcIdx) : 1;
        sCol[t * 3 + 2] = Number.isFinite(colAttr.getZ(srcIdx)) ? colAttr.getZ(srcIdx) : 1;
      }
    }
    return { positions: sPos, normals: sNorm, uvs: sUv, colors: sCol, indices: null, vertices: vCount, triangles: triCount };
  }

  function wrapReturned(returned, sceneGroup, helperGroup) {
    var root = new THREE.Group();
    function attach(val) {
      if (!val) return false;
      if (Array.isArray(val)) {
        var any = false;
        for (var i = 0; i < val.length; i++) {
          if (attach(val[i])) any = true;
        }
        return any;
      }
      if (val.isObject3D) {
        root.add(val);
        return true;
      }
      if (val.isBufferGeometry) {
        if (!val.getAttribute('normal')) val.computeVertexNormals();
        var hasColors = Boolean(val.getAttribute('color'));
        var mat = new THREE.MeshStandardMaterial({
          color: hasColors ? '#ffffff' : '#e87a2e',
          vertexColors: hasColors,
          roughness: 0.4,
          metalness: 0.25
        });
        root.add(new THREE.Mesh(val, mat));
        return true;
      }
      if (val && typeof val === 'object') {
        if (val.scene && val.scene.isObject3D) {
          root.add(val.scene);
          return true;
        }
        if (val.rootGroup && val.rootGroup.isObject3D) {
          root.add(val.rootGroup);
          return true;
        }
        if (val.group && val.group.isObject3D) {
          root.add(val.group);
          return true;
        }
        if (val.root && val.root.isObject3D) {
          root.add(val.root);
          return true;
        }
        if (val.object && val.object.isObject3D) {
          root.add(val.object);
          return true;
        }
        if (val.mesh && val.mesh.isObject3D) {
          root.add(val.mesh);
          return true;
        }
        if (val.model && typeof val.model === 'object') {
          if (val.model.group && val.model.group.isObject3D) {
            root.add(val.model.group);
            return true;
          }
          if (val.model.root && val.model.root.isObject3D) {
            root.add(val.model.root);
            return true;
          }
        }
      }
      return false;
    }
    if (attach(returned)) return root;
    while (sceneGroup.children.length > 0) root.add(sceneGroup.children[0]);
    while (helperGroup.children.length > 0) root.add(helperGroup.children[0]);
    return root.children.length > 0 ? root : null;
  }

  self.onmessage = function (evt) {
    var msg = evt.data;
    if (!msg || msg.type !== 'RUN') return;
    var id = msg.id;
    var code = typeof msg.code === 'string' ? msg.code.trim() : '';

    if (!code) {
      self.postMessage({ type: 'RESULT', id: id, ok: false, error: 'EMPTY_CODE' });
      return;
    }

    var sceneGroup = new THREE.Group();
    var helperGroup = new THREE.Group();

    try {
      var docShim = createSandboxDocumentShim();
      var runner = new Function(
        'THREE',
        'scene',
        'group',
        'document',
        'return (function () {\\n"use strict";\\n' + code + '\\n})();'
      );
      var returned = runner(THREE, sceneGroup, helperGroup, docShim);
      var root = wrapReturned(returned, sceneGroup, helperGroup);
      if (!root) {
        self.postMessage({ type: 'RESULT', id: id, ok: false, error: 'NO_OBJECT_RETURNED' });
        return;
      }

      root.updateMatrixWorld(true);

      var meshes = [];
      var texRegistry = Object.create(null);
      var texList = [];
      var transferables = [];
      var totalVerts = 0;
      var totalTris = 0;
      var hasVertexColors = false;
      var abortedTooMany = false;

      var tmpInstMat = new THREE.Matrix4();
      var tmpCombinedMat = new THREE.Matrix4();
      var tmpInstCol = new THREE.Color();

      root.traverse(function (child) {
        if (abortedTooMany || !child.isMesh || !child.geometry) return;
        if (child.name === '__threelender_sky_dome__') return;
        var geo = child.geometry;
        var posAttr = geo.getAttribute('position');
        if (!posAttr || posAttr.count < 3) return;

        var matArr = Array.isArray(child.material) ? child.material : [child.material];
        var groups = geo.groups && geo.groups.length > 0 && Array.isArray(child.material)
          ? geo.groups
          : [{ start: 0, count: geo.getIndex() ? geo.getIndex().count : posAttr.count, materialIndex: 0 }];

        var isInstanced = Boolean(child.isInstancedMesh && child.count > 0);
        var instanceCount = isInstanced ? Math.min(child.count, 500) : 1;
        var baseName = typeof child.name === 'string' ? child.name.slice(0, 64) : '';

        for (var g = 0; g < groups.length; g++) {
          var grp = groups[g];
          var extracted = extractSubGeometry(geo, grp.start, grp.count);
          if (!extracted) continue;

          var chosenMat = matArr[grp.materialIndex || 0] || matArr[0];
          var baseMatPayload = serializeMat(chosenMat, Boolean(extracted.colors), texRegistry, texList, transferables);

          for (var instIdx = 0; instIdx < instanceCount; instIdx++) {
            totalTris += extracted.triangles;
            if (totalTris > MAX_TRIS) {
              abortedTooMany = true;
              return;
            }
            totalVerts += extracted.vertices;
            if (extracted.colors) hasVertexColors = true;

            var matWorld;
            var itemMat = baseMatPayload;
            var itemName = baseName;

            if (isInstanced) {
              child.getMatrixAt(instIdx, tmpInstMat);
              tmpCombinedMat.multiplyMatrices(child.matrixWorld, tmpInstMat);
              matWorld = tmpCombinedMat.elements.slice();
              itemName = (baseName || 'Instance') + '_' + (instIdx + 1);
              if (child.instanceColor && typeof child.getColorAt === 'function') {
                child.getColorAt(instIdx, tmpInstCol);
                itemMat = Object.assign({}, baseMatPayload, { color: tmpInstCol.getHex() });
              }
            } else {
              matWorld = child.matrixWorld.elements.slice();
            }

            // Clone buffers for extra instances so transferables never alias the same ArrayBuffer
            var isFirstCopy = instIdx === 0;
            var posBuf = isFirstCopy ? extracted.positions : extracted.positions.slice();
            var normBuf = extracted.normals ? (isFirstCopy ? extracted.normals : extracted.normals.slice()) : null;
            var uvBuf = extracted.uvs ? (isFirstCopy ? extracted.uvs : extracted.uvs.slice()) : null;
            var colBuf = extracted.colors ? (isFirstCopy ? extracted.colors : extracted.colors.slice()) : null;
            var idxBuf = extracted.indices ? (isFirstCopy ? extracted.indices : extracted.indices.slice()) : null;

            transferables.push(posBuf.buffer);
            if (normBuf) transferables.push(normBuf.buffer);
            if (uvBuf) transferables.push(uvBuf.buffer);
            if (colBuf) transferables.push(colBuf.buffer);
            if (idxBuf) transferables.push(idxBuf.buffer);

            meshes.push({
              name: itemName.slice(0, 64),
              matrix: matWorld,
              positions: posBuf,
              normals: normBuf,
              uvs: uvBuf,
              colors: colBuf,
              indices: idxBuf,
              material: itemMat,
              castShadow: Boolean(child.castShadow),
              receiveShadow: child.receiveShadow !== false
            });
          }
        }
      });

      if (abortedTooMany) {
        self.postMessage({ type: 'RESULT', id: id, ok: false, error: 'TOO_MANY_TRIANGLES:' + totalTris });
        return;
      }
      if (meshes.length === 0) {
        self.postMessage({ type: 'RESULT', id: id, ok: false, error: 'NO_MESH_FOUND' });
        return;
      }

      self.postMessage(
        {
          type: 'RESULT',
          id: id,
          ok: true,
          payload: {
            meshes: meshes,
            textures: texList,
            stats: {
              meshes: meshes.length,
              vertices: totalVerts,
              triangles: totalTris,
              hasVertexColors: hasVertexColors
            }
          }
        },
        transferables
      );
    } catch (err) {
      var msgText = err && err.message ? String(err.message) : String(err || 'EXECUTION_ERROR');
      self.postMessage({ type: 'RESULT', id: id, ok: false, error: msgText });
    }
  };
})();
`;

/**
 * Generates the opaque-origin iframe srcdoc HTML with strict CSP.
 * Strictly NO allow-same-origin, NO network access, NO DOM access, NO popups.
 */
export function buildSandboxIframeSrcDoc(): string {
  const csp =
    "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; connect-src 'none'; img-src 'none'; style-src 'none'; font-src 'none'; frame-src 'none'; form-action 'none';";
  const runnerJson = JSON.stringify(WORKER_RUNNER_BODY).replace(/<\//g, '<\\/');
  const timeoutMs = SANDBOX_EXECUTION_TIMEOUT_MS;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="${csp}" />
</head>
<body>
<script>
(function () {
  var worker = null;
  var workerUrl = null;
  var runnerBody = ${runnerJson};
  var activeTimer = null;
  var activeId = null;

  function killWorker() {
    if (activeTimer !== null) {
      clearTimeout(activeTimer);
      activeTimer = null;
    }
    if (worker) {
      try { worker.terminate(); } catch (_) {}
      worker = null;
    }
    activeId = null;
  }

  function ensureWorker() {
    if (worker || !workerUrl) return worker;
    worker = new Worker(workerUrl);
    worker.onmessage = function (e) {
      var d = e.data;
      if (d && d.type === 'RESULT' && d.id === activeId) {
        if (activeTimer !== null) {
          clearTimeout(activeTimer);
          activeTimer = null;
        }
        activeId = null;
        parent.postMessage(d, '*');
      }
    };
    worker.onerror = function (err) {
      var failedId = activeId;
      killWorker();
      if (failedId !== null) {
        parent.postMessage({
          type: 'RESULT',
          id: failedId,
          ok: false,
          error: (err && err.message) ? String(err.message) : 'WORKER_ERROR'
        }, '*');
      }
    };
    return worker;
  }

  window.addEventListener('message', function (evt) {
    if (evt.source !== parent) return;
    var msg = evt.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'INIT' && typeof msg.workerScript === 'string') {
      killWorker();
      if (workerUrl) {
        try { URL.revokeObjectURL(workerUrl); } catch (_) {}
      }
      try {
        var blob = new Blob([msg.workerScript + '\\n' + runnerBody], { type: 'text/javascript' });
        workerUrl = URL.createObjectURL(blob);
        ensureWorker();
        parent.postMessage({ type: 'READY' }, '*');
      } catch (initErr) {
        parent.postMessage({ type: 'INIT_ERROR', error: String(initErr) }, '*');
      }
      return;
    }

    if (msg.type === 'RUN' && typeof msg.id === 'number') {
      if (!workerUrl) {
        parent.postMessage({ type: 'RESULT', id: msg.id, ok: false, error: 'SANDBOX_NOT_READY' }, '*');
        return;
      }
      // If a previous run is still busy, terminate it so live typing stays responsive
      if (activeId !== null) {
        killWorker();
      }
      var w = ensureWorker();
      activeId = msg.id;
      var runId = msg.id;
      var runTimeout = (typeof msg.timeoutMs === 'number' && msg.timeoutMs >= 500 && msg.timeoutMs <= 20000)
        ? msg.timeoutMs
        : ${timeoutMs};
      activeTimer = setTimeout(function () {
        if (activeId === runId) {
          killWorker();
          parent.postMessage({ type: 'RESULT', id: runId, ok: false, error: 'TIMEOUT' }, '*');
        }
      }, runTimeout);
      w.postMessage({ type: 'RUN', id: runId, code: String(msg.code || '') });
      return;
    }

    if (msg.type === 'DISPOSE') {
      killWorker();
      if (workerUrl) {
        try { URL.revokeObjectURL(workerUrl); } catch (_) {}
        workerUrl = null;
      }
    }
  });
})();
</script>
</body>
</html>`;
}

/**
 * Safely reconstructs a Three.js Group on the parent window solely from validated
 * numeric geometry arrays and whitelisted material primitives.
 */
export function reconstructGroupFromPayload(
  payload: SerializedCodeShapePayload
): SandboxExecutionResult {
  if (!payload || !Array.isArray(payload.meshes) || payload.meshes.length === 0) {
    return { ok: false, error: 'NO_MESH_FOUND' };
  }

  const root = new THREE.Group();
  let totalVerts = 0;
  let totalTris = 0;
  let hasVertexColors = false;

  // Rebuild deduplicated procedural CanvasTextures once on the host side
  const rebuiltTextures = new Map<number, THREE.CanvasTexture>();
  if (Array.isArray(payload.textures) && typeof document !== 'undefined') {
    for (const tp of payload.textures) {
      if (
        !tp ||
        typeof tp.id !== 'number' ||
        !(tp.pixels instanceof Uint8ClampedArray) ||
        tp.width < 1 ||
        tp.height < 1 ||
        tp.pixels.length !== tp.width * tp.height * 4
      ) {
        continue;
      }
      const canvas = document.createElement('canvas');
      canvas.width = tp.width;
      canvas.height = tp.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      const imgData = new ImageData(new Uint8ClampedArray(tp.pixels), tp.width, tp.height);
      ctx.putImageData(imgData, 0, 0);
      const tex = new THREE.CanvasTexture(canvas);
      if (tp.isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS =
        tp.wrapS === THREE.ClampToEdgeWrapping || tp.wrapS === THREE.MirroredRepeatWrapping
          ? tp.wrapS
          : THREE.RepeatWrapping;
      tex.wrapT =
        tp.wrapT === THREE.ClampToEdgeWrapping || tp.wrapT === THREE.MirroredRepeatWrapping
          ? tp.wrapT
          : THREE.RepeatWrapping;
      tex.repeat.set(
        Number.isFinite(tp.repeatX) ? tp.repeatX : 1,
        Number.isFinite(tp.repeatY) ? tp.repeatY : 1
      );
      tex.flipY = tp.flipY !== false;
      tex.needsUpdate = true;
      rebuiltTextures.set(tp.id, tex);
    }
  }

  for (const item of payload.meshes) {
    if (!(item.positions instanceof Float32Array) || item.positions.length < 9 || item.positions.length % 3 !== 0) {
      continue;
    }

    const vertCount = item.positions.length / 3;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(item.positions, 3));

    if (item.normals instanceof Float32Array && item.normals.length === item.positions.length) {
      geo.setAttribute('normal', new THREE.BufferAttribute(item.normals, 3));
    } else {
      geo.computeVertexNormals();
    }

    if (item.uvs instanceof Float32Array && item.uvs.length === vertCount * 2) {
      geo.setAttribute('uv', new THREE.BufferAttribute(item.uvs, 2));
    }

    let itemHasColor = false;
    if (item.colors instanceof Float32Array && item.colors.length === item.positions.length) {
      geo.setAttribute('color', new THREE.BufferAttribute(item.colors, 3));
      itemHasColor = true;
      hasVertexColors = true;
    }

    let triCount = Math.floor(vertCount / 3);
    if (item.indices instanceof Uint32Array && item.indices.length >= 3 && item.indices.length % 3 === 0) {
      geo.setIndex(new THREE.BufferAttribute(item.indices, 1));
      triCount = Math.floor(item.indices.length / 3);
    }

    totalTris += triCount;
    if (totalTris > MAX_CODE_SHAPE_TRIANGLES) {
      root.traverse((c) => {
        const m = c as THREE.Mesh;
        m.geometry?.dispose();
        if (m.material) {
          const arr = Array.isArray(m.material) ? m.material : [m.material];
          arr.forEach((x) => x.dispose());
        }
      });
      geo.dispose();
      return { ok: false, error: `TOO_MANY_TRIANGLES:${totalTris}` };
    }
    totalVerts += vertCount;

    const mc = item.material || {
      type: 'standard' as const,
      color: itemHasColor ? 0xffffff : 0xe87a2e,
      roughness: 0.4,
      metalness: 0.25,
      opacity: 1,
      transparent: false,
      side: THREE.FrontSide,
      emissive: 0x000000,
      emissiveIntensity: 1,
      wireframe: false,
      clearcoat: 0,
      clearcoatRoughness: 0.1,
      flatShading: false,
      vertexColors: itemHasColor,
    };

    const mappedTex =
      typeof mc.mapTexId === 'number' ? rebuiltTextures.get(mc.mapTexId) ?? null : null;

    const commonProps = {
      color: new THREE.Color(typeof mc.color === 'number' ? mc.color : 0xe87a2e),
      opacity: Math.max(0, Math.min(1, Number.isFinite(mc.opacity) ? mc.opacity : 1)),
      transparent: Boolean(mc.transparent),
      side:
        mc.side === THREE.DoubleSide || mc.side === THREE.BackSide
          ? mc.side
          : THREE.FrontSide,
      wireframe: Boolean(mc.wireframe),
      vertexColors: Boolean(mc.vertexColors) && itemHasColor,
      depthWrite: mc.depthWrite !== false,
      polygonOffset: Boolean(mc.polygonOffset),
      polygonOffsetFactor: Number.isFinite(mc.polygonOffsetFactor) ? mc.polygonOffsetFactor : 0,
      polygonOffsetUnits: Number.isFinite(mc.polygonOffsetUnits) ? mc.polygonOffsetUnits : 0,
      ...(mappedTex ? { map: mappedTex } : {}),
    };

    let mat: THREE.Material;
    if (mc.type === 'physical') {
      mat = new THREE.MeshPhysicalMaterial({
        ...commonProps,
        roughness: Math.max(0, Math.min(1, mc.roughness ?? 0.4)),
        metalness: Math.max(0, Math.min(1, mc.metalness ?? 0.25)),
        emissive: new THREE.Color(typeof mc.emissive === 'number' ? mc.emissive : 0x000000),
        emissiveIntensity: Math.max(0, Number.isFinite(mc.emissiveIntensity) ? mc.emissiveIntensity : 1),
        clearcoat: Math.max(0, Math.min(1, mc.clearcoat ?? 0)),
        clearcoatRoughness: Math.max(0, Math.min(1, mc.clearcoatRoughness ?? 0.1)),
        flatShading: Boolean(mc.flatShading),
      });
    } else if (mc.type === 'basic') {
      mat = new THREE.MeshBasicMaterial(commonProps);
    } else if (mc.type === 'lambert') {
      mat = new THREE.MeshLambertMaterial({
        ...commonProps,
        emissive: new THREE.Color(typeof mc.emissive === 'number' ? mc.emissive : 0x000000),
        emissiveIntensity: Math.max(0, Number.isFinite(mc.emissiveIntensity) ? mc.emissiveIntensity : 1),
        flatShading: Boolean(mc.flatShading),
      });
    } else if (mc.type === 'phong') {
      mat = new THREE.MeshPhongMaterial({
        ...commonProps,
        emissive: new THREE.Color(typeof mc.emissive === 'number' ? mc.emissive : 0x000000),
        emissiveIntensity: Math.max(0, Number.isFinite(mc.emissiveIntensity) ? mc.emissiveIntensity : 1),
        flatShading: Boolean(mc.flatShading),
      });
    } else {
      mat = new THREE.MeshStandardMaterial({
        ...commonProps,
        roughness: Math.max(0, Math.min(1, mc.roughness ?? 0.4)),
        metalness: Math.max(0, Math.min(1, mc.metalness ?? 0.25)),
        emissive: new THREE.Color(typeof mc.emissive === 'number' ? mc.emissive : 0x000000),
        emissiveIntensity: Math.max(0, Number.isFinite(mc.emissiveIntensity) ? mc.emissiveIntensity : 1),
        flatShading: Boolean(mc.flatShading),
      });
    }

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = item.castShadow !== false;
    mesh.receiveShadow = item.receiveShadow !== false;
    if (typeof item.name === 'string' && item.name) {
      mesh.name = item.name.slice(0, 64);
    }
    if (Array.isArray(item.matrix) && item.matrix.length === 16 && item.matrix.every(Number.isFinite)) {
      const m4 = new THREE.Matrix4().fromArray(item.matrix);
      m4.decompose(mesh.position, mesh.quaternion, mesh.scale);
    }
    root.add(mesh);
  }

  if (root.children.length === 0) {
    return { ok: false, error: 'NO_MESH_FOUND' };
  }

  return {
    ok: true,
    root,
    stats: {
      meshes: root.children.length,
      vertices: totalVerts,
      triangles: totalTris,
      hasVertexColors,
    },
  };
}

let cachedThreeScriptPromise: Promise<string> | null = null;

function loadThreeCoreWorkerScript(): Promise<string> {
  if (!cachedThreeScriptPromise) {
    cachedThreeScriptPromise = import('../../node_modules/three/build/three.core.js?raw').then(
      (mod) => transformThreeCoreToScript(mod.default)
    );
  }
  return cachedThreeScriptPromise;
}

/**
 * Manages a hidden opaque-origin sandboxed iframe + Web Worker for safely
 * executing user Three.js code with zero access to the parent DOM, storage,
 * cookies, or network.
 */
export class CodeShapeSandboxClient {
  private iframe: HTMLIFrameElement | null = null;
  private ready = false;
  private readyPromise: Promise<void> | null = null;
  private nextId = 1;
  private latestIssuedId = 0;
  private pending = new Map<
    number,
    { resolve: (res: SandboxExecutionResult) => void; timer: number }
  >();
  private disposed = false;

  private onMessage = (evt: MessageEvent) => {
    if (!this.iframe || evt.source !== this.iframe.contentWindow) return;
    const data = evt.data;
    if (!data || typeof data !== 'object') return;

    if (data.type === 'READY') {
      this.ready = true;
      return;
    }

    if (data.type === 'RESULT' && typeof data.id === 'number') {
      const entry = this.pending.get(data.id);
      if (!entry) return;
      window.clearTimeout(entry.timer);
      this.pending.delete(data.id);

      if (!data.ok || !data.payload) {
        entry.resolve({ ok: false, error: String(data.error || 'EXECUTION_ERROR') });
        return;
      }

      entry.resolve(reconstructGroupFromPayload(data.payload as SerializedCodeShapePayload));
    }
  };

  constructor() {
    window.addEventListener('message', this.onMessage);
  }

  public getLatestIssuedId(): number {
    return this.latestIssuedId;
  }

  private readyCleanup: (() => void) | null = null;
  private readyTimer: number | null = null;
  private directWorker: Worker | null = null;
  private directWorkerUrl: string | null = null;
  private workerScriptCache: string | null = null;

  private ensureDirectWorker(): Worker {
    if (this.directWorker) return this.directWorker;
    if (!this.workerScriptCache) {
      throw new Error('WORKER_SCRIPT_MISSING');
    }
    const blob = new Blob([`${this.workerScriptCache}\n${WORKER_RUNNER_BODY}`], {
      type: 'text/javascript',
    });
    this.directWorkerUrl = URL.createObjectURL(blob);
    const w = new Worker(this.directWorkerUrl);
    w.onmessage = (evt: MessageEvent) => {
      const data = evt.data;
      if (!data || typeof data !== 'object' || data.type !== 'RESULT') return;
      const entry = this.pending.get(data.id);
      if (!entry) return;
      window.clearTimeout(entry.timer);
      this.pending.delete(data.id);
      if (!data.ok || !data.payload) {
        entry.resolve({ ok: false, error: String(data.error || 'EXECUTION_ERROR') });
        return;
      }
      entry.resolve(reconstructGroupFromPayload(data.payload as SerializedCodeShapePayload));
    };
    w.onerror = (err) => {
      for (const [pendingId, entry] of this.pending.entries()) {
        window.clearTimeout(entry.timer);
        this.pending.delete(pendingId);
        entry.resolve({ ok: false, error: err?.message ? String(err.message) : 'WORKER_ERROR' });
      }
      this.killDirectWorker();
    };
    this.directWorker = w;
    return w;
  }

  private killDirectWorker(): void {
    if (this.directWorker) {
      try {
        this.directWorker.terminate();
      } catch {
        // ignore
      }
      this.directWorker = null;
    }
    if (this.directWorkerUrl) {
      try {
        URL.revokeObjectURL(this.directWorkerUrl);
      } catch {
        // ignore
      }
      this.directWorkerUrl = null;
    }
  }

  public ensureReady(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    if (this.ready && this.iframe) return Promise.resolve();
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = new Promise<void>((resolve, reject) => {
      void loadThreeCoreWorkerScript()
        .then((workerScript) => {
          this.workerScriptCache = workerScript;
          if (this.disposed) {
            resolve();
            return;
          }

          const iframe = document.createElement('iframe');
          iframe.setAttribute('sandbox', 'allow-scripts');
          iframe.setAttribute('aria-hidden', 'true');
          iframe.setAttribute('tabindex', '-1');
          iframe.style.display = 'none';
          iframe.srcdoc = buildSandboxIframeSrcDoc();

          const finishReady = (err?: Error) => {
            if (this.readyTimer !== null) {
              window.clearTimeout(this.readyTimer);
              this.readyTimer = null;
            }
            window.removeEventListener('message', onReadyMsg);
            iframe.removeEventListener('load', onLoad);
            this.readyCleanup = null;
            if (err && !this.disposed) {
              // Fall back to direct isolated Web Worker when iframe opaque-origin Worker is blocked (e.g. Tauri WebView2)
              try {
                this.ensureDirectWorker();
                this.ready = true;
                resolve();
                return;
              } catch {
                this.readyPromise = null;
                reject(err);
                return;
              }
            }
            if (!this.disposed) {
              this.ready = true;
            }
            resolve();
          };

          const onReadyMsg = (evt: MessageEvent) => {
            if (evt.source === iframe.contentWindow && evt.data?.type === 'READY') {
              finishReady();
            } else if (evt.source === iframe.contentWindow && evt.data?.type === 'INIT_ERROR') {
              finishReady(new Error(String(evt.data?.error || 'SANDBOX_INIT_ERROR')));
            }
          };

          const onLoad = () => {
            if (this.disposed) return;
            iframe.contentWindow?.postMessage({ type: 'INIT', workerScript }, '*');
          };

          this.readyCleanup = () => finishReady();
          this.readyTimer = window.setTimeout(() => {
            finishReady(new Error('SANDBOX_INIT_TIMEOUT'));
          }, 5000);

          window.addEventListener('message', onReadyMsg);
          iframe.addEventListener('load', onLoad);

          document.body.appendChild(iframe);
          this.iframe = iframe;
        })
        .catch((err) => {
          this.readyPromise = null;
          if (this.disposed) {
            resolve();
            return;
          }
          reject(err);
        });
    });

    return this.readyPromise;
  }

  public async run(
    code: string,
    options?: { timeoutMs?: number }
  ): Promise<{ id: number; result: SandboxExecutionResult }> {
    const id = this.nextId++;
    this.latestIssuedId = id;
    const timeoutMs =
      options?.timeoutMs && Number.isFinite(options.timeoutMs)
        ? Math.max(500, Math.min(20000, Math.round(options.timeoutMs)))
        : SANDBOX_EXECUTION_TIMEOUT_MS;

    // Fast path for empty code without bothering Worker
    if (!code.trim()) {
      return { id, result: { ok: false, error: 'EMPTY_CODE' } };
    }

    try {
      await this.ensureReady();
    } catch {
      return { id, result: { ok: false, error: 'SANDBOX_INIT_FAILED' } };
    }
    if (this.disposed || (!this.iframe?.contentWindow && !this.directWorker)) {
      return { id, result: { ok: false, error: 'SANDBOX_DISPOSED' } };
    }

    // Cancel superseded pending promises so UI never hangs
    for (const [oldId, entry] of this.pending.entries()) {
      if (oldId < id) {
        window.clearTimeout(entry.timer);
        this.pending.delete(oldId);
        entry.resolve({ ok: false, error: 'SUPERSEDED' });
      }
    }

    const result = await new Promise<SandboxExecutionResult>((resolve) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(id);
        if (this.directWorker) this.killDirectWorker();
        resolve({ ok: false, error: 'TIMEOUT' });
      }, timeoutMs + 600);

      this.pending.set(id, { resolve, timer });
      if (this.directWorker) {
        this.directWorker.postMessage({ type: 'RUN', id, code });
      } else {
        this.iframe?.contentWindow?.postMessage({ type: 'RUN', id, code, timeoutMs }, '*');
      }
    });

    return { id, result };
  }

  public dispose(): void {
    this.disposed = true;
    window.removeEventListener('message', this.onMessage);
    if (this.readyCleanup) {
      this.readyCleanup();
    } else if (this.readyTimer !== null) {
      window.clearTimeout(this.readyTimer);
      this.readyTimer = null;
    }
    for (const entry of this.pending.values()) {
      window.clearTimeout(entry.timer);
      entry.resolve({ ok: false, error: 'SANDBOX_DISPOSED' });
    }
    this.pending.clear();
    this.killDirectWorker();
    if (this.iframe) {
      try {
        this.iframe.contentWindow?.postMessage({ type: 'DISPOSE' }, '*');
      } catch {
        // ignore cross-origin cleanup error
      }
      this.iframe.remove();
      this.iframe = null;
    }
    this.ready = false;
    this.readyPromise = null;
  }
}
