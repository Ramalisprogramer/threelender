import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { AlertCircle, Code2, Play, Plus, X } from 'lucide-react';
import {
  CODE_SHAPE_PRESETS,
  convertCodeShapeToSceneObjects,
  disposeObject3DTree,
  type CodeShapePresetId,
  type CodeShapeStats,
} from '../engine/codeShapeRunner';
import { CodeShapeSandboxClient } from '../engine/codeShapeSandbox';
import { SyntaxCodeEditor } from './SyntaxCodeEditor';
import { useI18n } from '../i18n';
import { getCodeBuilderStrings } from '../i18n/codeBuilderStrings';
import type { SceneObjectData } from '../types/studio';

interface ThreeJsCodeModalProps {
  open: boolean;
  onAddObjects: (objects: SceneObjectData[], label: string) => void;
  onClose: () => void;
}

const TIMEOUT_MSG: Record<string, string> = {
  az: 'Kodun icra vaxtı aşılıb (sonsuz dövr və ya çox ağır hesablama). Dayandırıldı.',
  tr: 'Kod yürütme süresi aşıldı (sonsuz döngü veya çok ağır hesaplama). Durduruldu.',
  ru: 'Превышено время выполнения кода (бесконечный цикл или тяжёлый расчёт). Остановлено.',
  en: 'Execution timed out (possible infinite loop or heavy computation). Stopped safely.',
};

function mapCodeError(
  raw: string,
  cs: ReturnType<typeof getCodeBuilderStrings>,
  lang: string
): string {
  if (raw === 'EMPTY_CODE') return cs.errEmpty;
  if (raw === 'NO_OBJECT_RETURNED') return cs.errNoObject;
  if (raw === 'NO_MESH_FOUND') return cs.errNoMesh;
  if (raw === 'TIMEOUT') return TIMEOUT_MSG[lang] || TIMEOUT_MSG.en;
  if (raw.startsWith('TOO_MANY_TRIANGLES:')) {
    const count = Number(raw.split(':')[1] || 0);
    return count > 0 ? `${cs.errTooMany} (${count.toLocaleString()})` : cs.errTooMany;
  }
  return raw;
}

export const ThreeJsCodeModal: React.FC<ThreeJsCodeModalProps> = ({
  open,
  onAddObjects,
  onClose,
}) => {
  const { lang, t } = useI18n();
  const cs = getCodeBuilderStrings(lang);

  const [activePreset, setActivePreset] = useState<CodeShapePresetId | null>('spiral');
  const [code, setCode] = useState<string>(CODE_SHAPE_PRESETS[0].code);
  const [shapeName, setShapeName] = useState<string>(cs.presets.spiral);
  const [nameEditedManually, setNameEditedManually] = useState<boolean>(false);
  const [normalizeSize, setNormalizeSize] = useState<boolean>(true);
  const [livePreview, setLivePreview] = useState<boolean>(true);
  const [stats, setStats] = useState<CodeShapeStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const previewRootRef = useRef<THREE.Group | null>(null);
  const sandboxRef = useRef<CodeShapeSandboxClient | null>(null);

  const clearPreviewObject = useCallback(() => {
    const prev = previewRootRef.current;
    if (prev) {
      if (sceneRef.current) sceneRef.current.remove(prev);
      disposeObject3DTree(prev);
      previewRootRef.current = null;
    }
  }, []);

  const frameObject = useCallback((obj: THREE.Object3D) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;

    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) return;

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z, 0.5);
    const dist = maxDim * 1.9;
    camera.near = Math.max(0.01, maxDim * 0.01);
    camera.far = Math.max(100, maxDim * 40);
    camera.position.set(center.x + dist * 0.85, center.y + dist * 0.6, center.z + dist * 1.0);
    camera.updateProjectionMatrix();

    controls.target.copy(center);
    controls.update();
  }, []);

  const runCode = useCallback(
    (
      sourceCode: string,
      options: { preserveCamera?: boolean; keepPreviousOnError?: boolean } = {}
    ) => {
      const sandbox = sandboxRef.current;
      if (!sandbox) return;
      const { preserveCamera = false, keepPreviousOnError = false } = options;

      void sandbox.run(sourceCode).then(({ id, result }) => {
        // Drop outdated responses if the user already typed newer code or modal closed
        if (sandboxRef.current !== sandbox || id !== sandbox.getLatestIssuedId()) {
          if (result.root) disposeObject3DTree(result.root);
          return;
        }
        if (result.error === 'SUPERSEDED' || result.error === 'SANDBOX_DISPOSED') {
          return;
        }

        if (!result.ok || !result.root) {
          if (!keepPreviousOnError || result.error === 'EMPTY_CODE' || result.error === 'TIMEOUT') {
            clearPreviewObject();
            setStats(null);
            if (sceneRef.current && cameraRef.current) {
              rendererRef.current?.render(sceneRef.current, cameraRef.current);
            }
          }
          setError(result.error || 'EXECUTION_ERROR');
          return;
        }

        const hadPrev = Boolean(previewRootRef.current);
        clearPreviewObject();
        previewRootRef.current = result.root;
        if (sceneRef.current && cameraRef.current) {
          sceneRef.current.add(result.root);
          if (!preserveCamera || !hadPrev) {
            frameObject(result.root);
          }
          rendererRef.current?.render(sceneRef.current, cameraRef.current);
        }
        setStats(result.stats ?? null);
        setError(null);
      });
    },
    [clearPreviewObject, frameObject]
  );

  const handleCodeChange = useCallback(
    (nextCode: string) => {
      setCode(nextCode);

      // Keep activePreset pill and auto-filled name accurately synced with actual code
      const matched = CODE_SHAPE_PRESETS.find((p) => p.code === nextCode);
      setActivePreset(matched ? matched.id : null);
      if (!nameEditedManually) {
        setShapeName(matched ? cs.presets[matched.id] : cs.defaultName);
      }

      if (livePreview) {
        runCode(nextCode, { preserveCamera: true, keepPreviousOnError: true });
      }
    },
    [cs.defaultName, cs.presets, livePreview, nameEditedManually, runCode]
  );

  // Sync default shape name when language changes if user hasn't typed a custom name
  useEffect(() => {
    if (!nameEditedManually) {
      setShapeName(activePreset ? cs.presets[activePreset] : cs.defaultName);
    }
  }, [activePreset, cs.defaultName, cs.presets, nameEditedManually]);

  // Initialize / dispose isolated sandbox iframe + Three.js mini-preview
  useEffect(() => {
    if (!open) return;
    const container = viewportRef.current;
    if (!container) return;

    const sandbox = new CodeShapeSandboxClient();
    sandboxRef.current = sandbox;

    const width = Math.max(240, container.clientWidth);
    const height = Math.max(220, container.clientHeight);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0f1014');

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 200);
    camera.position.set(3.2, 2.4, 3.8);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;

    container.replaceChildren(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0.8, 0);
    controls.update();

    const grid = new THREE.GridHelper(10, 20, '#3a404c', '#20242c');
    scene.add(grid);

    const hemi = new THREE.HemisphereLight('#dce8ff', '#22252e', 1.15);
    scene.add(hemi);

    const key = new THREE.DirectionalLight('#ffffff', 1.6);
    key.position.set(5, 8, 6);
    scene.add(key);

    const rim = new THREE.DirectionalLight('#ffbe8a', 0.7);
    rim.position.set(-5, 4, -6);
    scene.add(rim);

    sceneRef.current = scene;
    cameraRef.current = camera;
    rendererRef.current = renderer;
    controlsRef.current = controls;

    // Clear stale error/stats on reopen and run initial code inside sandbox
    setError(null);
    runCode(code, { preserveCamera: false, keepPreviousOnError: false });

    let rafId = 0;
    const renderLoop = () => {
      rafId = window.requestAnimationFrame(renderLoop);
      controls.update();
      renderer.render(scene, camera);
    };
    renderLoop();

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(200, Math.floor(entry.contentRect.width));
      const h = Math.max(180, Math.floor(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      sandbox.dispose();
      if (sandboxRef.current === sandbox) {
        sandboxRef.current = null;
      }
      clearPreviewObject();
      // Properly dispose GridHelper GPU resources to prevent leak across modal open/close cycles
      grid.geometry.dispose();
      const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
      gridMats.forEach((m) => m.dispose());
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
      cameraRef.current = null;
      rendererRef.current = null;
      controlsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const handleSelectPreset = (presetId: CodeShapePresetId) => {
    const preset = CODE_SHAPE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePreset(presetId);
    setCode(preset.code);
    if (!nameEditedManually) {
      setShapeName(cs.presets[presetId]);
    }
    runCode(preset.code, { preserveCamera: false, keepPreviousOnError: false });
  };

  const handleAdd = () => {
    const root = previewRootRef.current;
    if (!root || error) return;
    const label = shapeName.trim() || cs.defaultName;
    const objects = convertCodeShapeToSceneObjects(root, label, { normalizeSize });
    if (objects.length === 0) {
      setError('NO_MESH_FOUND');
      return;
    }
    onAddObjects(objects, label);
  };

  const displayError = error ? mapCodeError(error, cs, lang) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={cs.modalTitle}
    >
      <div className="flex h-[92dvh] sm:h-[88vh] max-h-[760px] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-[#30343d] bg-[#1a1c20] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#30343d] bg-[#14161a] px-4 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Code2 className="h-4 w-4 shrink-0 text-[#e87a2e]" />
            <h2 className="truncate text-sm font-semibold text-[#eceef2]">{cs.modalTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="rounded p-1 text-[#9aa0ab] hover:bg-[#25282f] hover:text-[#eceef2] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Presets Bar */}
        <div className="flex flex-nowrap overflow-x-auto sm:flex-wrap studio-scroll items-center gap-1.5 border-b border-[#30343d] bg-[#181a1f] px-3 py-2 shrink-0">
          {CODE_SHAPE_PRESETS.map((preset) => {
            const active = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset.id)}
                className={`shrink-0 whitespace-nowrap rounded px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#e87a2e] text-[#111215]'
                    : 'border border-[#30343d] bg-[#1e2026] text-[#c2c7d0] hover:bg-[#282c34] hover:text-[#eceef2]'
                }`}
              >
                {cs.presets[preset.id]}
              </button>
            );
          })}
        </div>

        {/* Split Body: Code Editor & Live 3D Preview */}
        <div className="grid flex-1 min-h-0 grid-cols-1 md:grid-cols-2">
          {/* Syntax Highlighted Code Editor */}
          <div className="flex min-h-[200px] min-w-0 flex-col border-b border-[#30343d] md:border-b-0 md:border-r bg-[#14161a]">
            <SyntaxCodeEditor
              value={code}
              onChange={handleCodeChange}
              onRun={() => runCode(code, { preserveCamera: true, keepPreviousOnError: false })}
              ariaLabel="Three.js code editor"
            />
            <div className="flex items-center justify-between gap-2 border-t border-[#30343d] bg-[#181a1f] px-3 py-1.5 text-[11px] text-[#8d94a1]">
              <span className="truncate">{cs.hintShort}</span>
              <button
                type="button"
                aria-pressed={livePreview}
                onClick={() => {
                  const next = !livePreview;
                  setLivePreview(next);
                  if (next) {
                    runCode(code, { preserveCamera: true, keepPreviousOnError: true });
                  }
                }}
                className={`flex shrink-0 items-center gap-1.5 rounded border px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                  livePreview
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-[#30343d] bg-[#1e2026] text-[#8d94a1] hover:text-[#eceef2]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    livePreview ? 'bg-emerald-400 animate-pulse' : 'bg-[#6b7280]'
                  }`}
                />
                LIVE
              </button>
            </div>
          </div>

          {/* Live 3D Preview */}
          <div className="relative flex min-h-[220px] min-w-0 flex-col bg-[#0f1014]">
            <div
              ref={viewportRef}
              className={`flex-1 w-full h-full min-h-[220px] transition-opacity duration-150 ${
                displayError ? 'opacity-50' : 'opacity-100'
              }`}
            />

            {stats && !displayError && (
              <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5 rounded border border-[#30343d] bg-[#14161a]/85 px-2.5 py-1 text-[11px] text-[#d6dae1]">
                <span>{stats.meshes} mesh</span>
                <span className="opacity-40">·</span>
                <span>{stats.vertices.toLocaleString()} v</span>
                <span className="opacity-40">·</span>
                <span>{stats.triangles.toLocaleString()} tri</span>
                {stats.hasVertexColors && (
                  <>
                    <span className="opacity-40">·</span>
                    <span className="text-[#e87a2e]">RGB</span>
                  </>
                )}
              </div>
            )}

            {displayError && (
              <div className="absolute inset-x-3 bottom-3 flex items-start gap-2 rounded border border-red-500/40 bg-[#2a1417]/95 px-3 py-2 text-xs text-red-200 shadow-lg">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span className="break-words font-mono text-[11px] leading-4">{displayError}</span>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#30343d] bg-[#14161a] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <label className="flex items-center gap-2 text-xs text-[#c2c7d0]">
              <span>{cs.nameLabel}</span>
              <input
                type="text"
                value={shapeName}
                onChange={(e) => {
                  setShapeName(e.target.value);
                  setNameEditedManually(true);
                }}
                placeholder={cs.defaultName}
                className="w-40 rounded border border-[#30343d] bg-[#0f1014] px-2.5 py-1 text-xs text-[#eceef2] outline-none focus:border-[#e87a2e]"
              />
            </label>

            <label className="flex items-center gap-1.5 text-xs text-[#aeb4bf] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={normalizeSize}
                onChange={(e) => setNormalizeSize(e.target.checked)}
                className="accent-[#e87a2e]"
              />
              <span>{cs.normalizeLabel}</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => runCode(code, { preserveCamera: false, keepPreviousOnError: false })}
              className="flex items-center gap-1.5 rounded border border-[#3a404c] bg-[#22262e] px-3 py-1.5 text-xs font-medium text-[#eceef2] hover:bg-[#2c313b] cursor-pointer"
            >
              <Play className="h-3.5 w-3.5 text-[#e87a2e]" />
              {cs.runBtn}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-[#30343d] bg-transparent px-3 py-1.5 text-xs font-medium text-[#b8bec9] hover:bg-[#25282f] hover:text-[#eceef2] cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="button"
              onClick={handleAdd}
              disabled={!stats || Boolean(displayError)}
              className="flex items-center gap-1.5 rounded bg-[#e87a2e] px-3.5 py-1.5 text-xs font-semibold text-[#111215] hover:bg-[#f08b42] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              {cs.addToSceneBtn}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
