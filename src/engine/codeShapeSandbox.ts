import * as THREE from 'three';
import { MAX_CODE_SHAPE_TRIANGLES, type CodeShapeStats } from './codeShapeRunner';

export const SANDBOX_EXECUTION_TIMEOUT_MS = 1200;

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
}

export interface SerializedCodeShapePayload {
  meshes: SerializedMeshPayload[];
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

  function serializeMat(mat, hasVertexColors) {
    var m = mat || {};
    var type = 'standard';
    if (m.isMeshPhysicalMaterial) type = 'physical';
    else if (m.isMeshBasicMaterial) type = 'basic';
    else if (m.isMeshLambertMaterial) type = 'lambert';
    else if (m.isMeshPhongMaterial) type = 'phong';

    var colorHex = m.color && typeof m.color.getHex === 'function' ? m.color.getHex() : (hasVertexColors ? 0xffffff : 0xe87a2e);
    var emissiveHex = m.emissive && typeof m.emissive.getHex === 'function' ? m.emissive.getHex() : 0x000000;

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
      vertexColors: Boolean(m.vertexColors) || (hasVertexColors && !m.isMeshBasicMaterial && m.vertexColors !== false)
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
      var runner = new Function(
        'THREE',
        'scene',
        'group',
        'return (function () {\\n"use strict";\\n' + code + '\\n})();'
      );
      var returned = runner(THREE, sceneGroup, helperGroup);
      var root = wrapReturned(returned, sceneGroup, helperGroup);
      if (!root) {
        self.postMessage({ type: 'RESULT', id: id, ok: false, error: 'NO_OBJECT_RETURNED' });
        return;
      }

      root.updateMatrixWorld(true);

      var meshes = [];
      var transferables = [];
      var totalVerts = 0;
      var totalTris = 0;
      var hasVertexColors = false;
      var abortedTooMany = false;

      root.traverse(function (child) {
        if (abortedTooMany || !child.isMesh || !child.geometry) return;
        var geo = child.geometry;
        var posAttr = geo.getAttribute('position');
        if (!posAttr || posAttr.count < 3) return;

        var matArr = Array.isArray(child.material) ? child.material : [child.material];
        var groups = geo.groups && geo.groups.length > 0 && Array.isArray(child.material)
          ? geo.groups
          : [{ start: 0, count: geo.getIndex() ? geo.getIndex().count : posAttr.count, materialIndex: 0 }];

        var matWorld = child.matrixWorld.elements.slice();

        for (var g = 0; g < groups.length; g++) {
          var grp = groups[g];
          var extracted = extractSubGeometry(geo, grp.start, grp.count);
          if (!extracted) continue;

          totalTris += extracted.triangles;
          if (totalTris > MAX_TRIS) {
            abortedTooMany = true;
            return;
          }
          totalVerts += extracted.vertices;
          if (extracted.colors) hasVertexColors = true;

          var chosenMat = matArr[grp.materialIndex || 0] || matArr[0];
          transferables.push(extracted.positions.buffer);
          if (extracted.normals) transferables.push(extracted.normals.buffer);
          if (extracted.uvs) transferables.push(extracted.uvs.buffer);
          if (extracted.colors) transferables.push(extracted.colors.buffer);
          if (extracted.indices) transferables.push(extracted.indices.buffer);

          meshes.push({
            name: typeof child.name === 'string' ? child.name.slice(0, 64) : '',
            matrix: matWorld,
            positions: extracted.positions,
            normals: extracted.normals,
            uvs: extracted.uvs,
            colors: extracted.colors,
            indices: extracted.indices,
            material: serializeMat(chosenMat, Boolean(extracted.colors))
          });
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
      var blob = new Blob([msg.workerScript + '\\n' + runnerBody], { type: 'text/javascript' });
      workerUrl = URL.createObjectURL(blob);
      ensureWorker();
      parent.postMessage({ type: 'READY' }, '*');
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
      activeTimer = setTimeout(function () {
        if (activeId === runId) {
          killWorker();
          parent.postMessage({ type: 'RESULT', id: runId, ok: false, error: 'TIMEOUT' }, '*');
        }
      }, ${timeoutMs});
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

  public ensureReady(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    if (this.ready && this.iframe) return Promise.resolve();
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = new Promise<void>((resolve, reject) => {
      void loadThreeCoreWorkerScript()
        .then((workerScript) => {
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
              this.readyPromise = null;
              reject(err);
              return;
            }
            if (!this.disposed) {
              this.ready = true;
            }
            resolve();
          };

          const onReadyMsg = (evt: MessageEvent) => {
            if (evt.source === iframe.contentWindow && evt.data?.type === 'READY') {
              finishReady();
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

  public async run(code: string): Promise<{ id: number; result: SandboxExecutionResult }> {
    const id = this.nextId++;
    this.latestIssuedId = id;

    // Fast path for empty code without bothering Worker
    if (!code.trim()) {
      return { id, result: { ok: false, error: 'EMPTY_CODE' } };
    }

    try {
      await this.ensureReady();
    } catch {
      return { id, result: { ok: false, error: 'SANDBOX_INIT_FAILED' } };
    }
    if (this.disposed || !this.iframe?.contentWindow) {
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
        resolve({ ok: false, error: 'TIMEOUT' });
      }, SANDBOX_EXECUTION_TIMEOUT_MS + 600);

      this.pending.set(id, { resolve, timer });
      this.iframe?.contentWindow?.postMessage({ type: 'RUN', id, code }, '*');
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
