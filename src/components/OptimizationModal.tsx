import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FileCode2,
  Gauge,
  Package,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import type {
  OptimizationMode,
  OptimizationResult,
  OptimizationSettings,
  OptimizationStrategy,
} from '../engine/geometryOptimizer';
import type {
  SuperOptimizationProgress,
  SuperOptimizationResult,
} from '../engine/superOptimizer';
import { useI18n } from '../i18n';
import { localizeEntityName } from '../i18n/names';
import { localizeGeneratedCodeComments } from '../i18n/codeComments';
import {
  localizeEngineStage,
  localizeFormulaText,
  localizeRollbackReason,
  localizeShapeLabel,
} from '../i18n/engineStrings';

import { getOutputFileLabel } from '../i18n/outputFileName';
import { getTsImportStrings } from '../i18n/tsImportStrings';
import { getSuperOptStrings } from '../i18n/superOptStrings';

export interface SuperModalSettings {
  errorTolerance: number;
  enableQuantizedMesh: boolean;
  enableContourSimplify: boolean;
  enableCompactCode: boolean;
}

interface OptimizationModalProps {
  open: boolean;
  defaultFileName: string;
  mode: OptimizationMode;
  settings: OptimizationSettings;
  result: OptimizationResult | null;
  onChangeMode: (mode: OptimizationMode) => void;
  onUpdateSettings: (patch: Partial<OptimizationSettings>) => void;
  onExportJS: (fileNameStem?: string) => void;
  onExportTS: (fileNameStem?: string) => void;
  onExportJSON: (fileNameStem?: string) => void;
  onExportGLB: (fileNameStem?: string) => void;
  onExportOBJ: (fileNameStem?: string) => void;
  onExportOBJMTL: (fileNameStem?: string) => void;
  onExportSTL: (fileNameStem?: string) => void;
  onExport3DS: (fileNameStem?: string) => void;
  onExportDXF: (fileNameStem?: string) => void;
  onExportZip: (fileNameStem?: string) => void;
  onExportSceneJSON: (fileNameStem?: string) => void;
  onExportBinary: (fileNameStem?: string) => void;
  onCopyCode: (text: string) => void;
  onClose: () => void;
  // Independent Super Optimasiya mode props (does not affect existing modes)
  superActive: boolean;
  superRunning: boolean;
  superProgress: SuperOptimizationProgress | null;
  superResult: SuperOptimizationResult | null;
  superHasBackup: boolean;
  superApplied: boolean;
  superSettings?: SuperModalSettings;
  onUpdateSuperSettings?: (patch: Partial<SuperModalSettings>) => void;
  onSelectSuperMode: () => void;
  onRunSuperAgain: () => void;
  onApplySuperToScene: () => void;
  onRestoreSuperBackup: () => void;
  onExportSuperJS: (fileNameStem?: string) => void;
  onExportSuperTS: (fileNameStem?: string) => void;
  onExportSuperJSON: (fileNameStem?: string) => void;
  onExportSuperGLB: (fileNameStem?: string) => void;
}

function fmtKB(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

const PREVIEW_LIMIT = 40000;

export const OptimizationModal: React.FC<OptimizationModalProps> = ({
  open,
  defaultFileName,
  mode,
  settings,
  result,
  onChangeMode,
  onUpdateSettings,
  onExportJS,
  onExportTS,
  onExportJSON,
  onExportGLB,
  onExportOBJ,
  onExportOBJMTL,
  onExportSTL,
  onExport3DS,
  onExportDXF,
  onExportZip,
  onExportSceneJSON,
  onExportBinary,
  onCopyCode,
  onClose,
  superActive,
  superRunning,
  superProgress,
  superResult,
  superHasBackup,
  superApplied,
  superSettings,
  onUpdateSuperSettings,
  onSelectSuperMode,
  onRunSuperAgain,
  onApplySuperToScene,
  onRestoreSuperBackup,
  onExportSuperJS,
  onExportSuperTS,
  onExportSuperJSON,
  onExportSuperGLB,
}) => {
  const { lang, t } = useI18n();
  const tsStrings = getTsImportStrings(lang);
  const superStrings = getSuperOptStrings(lang);
  const [viewTab, setViewTab] = useState<'analysis' | 'code'>('analysis');
  const [codeTab, setCodeTab] = useState<'js' | 'ts' | 'json'>('js');
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    if (!open) {
      setCopied(false);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
    }
  }, [open]);

  React.useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);
  const [customName, setCustomName] = useState(defaultFileName);
  const [isEdited, setIsEdited] = useState(false);

  useEffect(() => {
    if (open && !isEdited) {
      setCustomName(defaultFileName);
    }
  }, [defaultFileName, open, isEdited]);

  useEffect(() => {
    if (!open) {
      setIsEdited(false);
    }
  }, [open]);

  const modeOptions: { id: OptimizationMode; label: string; desc: string }[] = [
    { id: 'lossless', label: t.optModeLossless, desc: t.optModeLosslessDesc },
    { id: 'mathematical', label: t.optModeMath, desc: t.optModeMathDesc },
    { id: 'balanced', label: t.optModeBalanced, desc: t.optModeBalancedDesc },
    { id: 'maximum', label: t.optModeMax, desc: t.optModeMaxDesc },
    { id: 'custom', label: t.optModeCustom, desc: t.optModeCustomDesc },
  ];

  const strategyLabels: Record<OptimizationStrategy, { text: string; cls: string }> = {
    mathematical: {
      text: t.optStratMath,
      cls: 'text-[#e87a2e] border-[#e87a2e]/40 bg-[#e87a2e]/10',
    },
    mesh: {
      text: t.optStratMesh,
      cls: 'text-[#8ab8ff] border-[#8ab8ff]/35 bg-[#8ab8ff]/10',
    },
    hybrid: {
      text: t.optStratHybrid,
      cls: 'text-[#58c47d] border-[#58c47d]/35 bg-[#58c47d]/10',
    },
    original: {
      text: t.optStratOriginal,
      cls: 'text-[#9aa0ab] border-[#404652] bg-[#252830]',
    },
  };

  const superStrategyLabels: Record<
    'parametric' | 'mesh' | 'instanced' | 'original',
    { text: string; cls: string }
  > = {
    parametric: {
      text: t.optStratParametric,
      cls: 'text-[#e87a2e] border-[#e87a2e]/40 bg-[#e87a2e]/10',
    },
    instanced: {
      text: t.optStratInstanced,
      cls: 'text-[#58c47d] border-[#58c47d]/35 bg-[#58c47d]/10',
    },
    mesh: {
      text: t.optStratMesh,
      cls: 'text-[#8ab8ff] border-[#8ab8ff]/35 bg-[#8ab8ff]/10',
    },
    original: {
      text: t.optStratOriginal,
      cls: 'text-[#9aa0ab] border-[#404652] bg-[#252830]',
    },
  };

  const activeCode = useMemo(() => {
    if (superActive) {
      if (!superResult) return '';
      if (codeTab === 'ts') return localizeGeneratedCodeComments(superResult.tsCode, lang);
      if (codeTab === 'json') return superResult.threeJson;
      return localizeGeneratedCodeComments(superResult.jsCode, lang);
    }
    if (!result) return '';
    if (codeTab === 'ts') return localizeGeneratedCodeComments(result.tsCode, lang);
    if (codeTab === 'json') return result.threeJson;
    return localizeGeneratedCodeComments(result.jsCode, lang);
  }, [codeTab, lang, result, superActive, superResult]);

  const previewText = useMemo(() => {
    if (activeCode.length <= PREVIEW_LIMIT) return activeCode;
    return `${activeCode.slice(0, PREVIEW_LIMIT)}\n\n// ... (${fmtKB(
      new Blob([activeCode]).size
    )} — ${t.optTruncatedHint})`;
  }, [activeCode, t.optTruncatedHint]);

  if (!open) return null;

  const s = result?.summary;
  const ss = superResult?.stats;
  const binaryPct =
    s && s.originalBytes > 0
      ? Math.round(((s.originalBytes - s.binaryBytes) / s.originalBytes) * 1000) / 10
      : 0;

  const handleCopy = () => {
    if (!activeCode) return;
    onCopyCode(activeCode);
    setCopied(true);
    if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copiedTimerRef.current = null;
    }, 1800);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.optTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-[#363b45] bg-[#1a1c20] shadow-2xl max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#30343d] px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <Gauge className="h-4 w-4 shrink-0 text-[#e87a2e]" />
            <h2 className="text-sm font-semibold text-[#eceef2] truncate">
              {t.optTitle}
            </h2>
          </div>
          <button
            type="button"
            aria-label={t.close}
            onClick={onClose}
            className="rounded p-1.5 text-[#9aa0ab] hover:bg-[#2a2e37] hover:text-[#eceef2] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Selector */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2c3038] bg-[#16181d] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex flex-wrap items-center gap-1 rounded border border-[#2f343e] bg-[#111215] p-0.5">
              {modeOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.desc}
                  onClick={() => onChangeMode(opt.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                    !superActive && mode === opt.id
                      ? 'bg-[#e87a2e] text-[#111215]'
                      : 'text-[#a6adb9] hover:text-[#eceef2]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              title={t.optSuperTooltip}
              onClick={onSelectSuperMode}
              className={`flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                superActive
                  ? 'border-[#58c47d] bg-[#58c47d] text-[#111215]'
                  : 'border-[#58c47d]/45 bg-[#58c47d]/10 text-[#58c47d] hover:bg-[#58c47d]/20'
              }`}
            >
              <Zap className="h-3 w-3" />
              {t.optSuperBtn}
            </button>
          </div>

          {/* Primary View Tabs */}
          <div className="flex items-center gap-1 rounded border border-[#2f343e] bg-[#111215] p-0.5">
            <button
              type="button"
              onClick={() => setViewTab('analysis')}
              className={`px-3 py-1 text-[11px] font-medium rounded-sm cursor-pointer ${
                viewTab === 'analysis'
                  ? 'bg-[#2f343e] text-[#eceef2]'
                  : 'text-[#8c93a0] hover:text-[#eceef2]'
              }`}
            >
              {t.optTabAnalysis}
            </button>
            <button
              type="button"
              onClick={() => setViewTab('code')}
              className={`px-3 py-1 text-[11px] font-medium rounded-sm cursor-pointer ${
                viewTab === 'code'
                  ? 'bg-[#2f343e] text-[#eceef2]'
                  : 'text-[#8c93a0] hover:text-[#eceef2]'
              }`}
            >
              {t.optTabCode}
            </button>
          </div>
        </div>

        {/* Custom Settings Bar (only shown in existing custom mode) */}
        {!superActive && mode === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 border-b border-[#2c3038] bg-[#15171c] px-4 py-3 text-[11px] text-[#c2c7d0]">
            <label className="flex flex-col gap-1">
              <div className="flex justify-between">
                <span>{t.optErrorTol}</span>
                <span className="font-mono text-[#e87a2e]">
                  {(settings.errorTolerance * 100).toFixed(1)}%
                </span>
              </div>
              <input
                type="range"
                min={0.001}
                max={0.08}
                step={0.001}
                value={settings.errorTolerance}
                onChange={(e) =>
                  onUpdateSettings({ errorTolerance: parseFloat(e.target.value) })
                }
                className="studio-slider"
              />
            </label>
            <label className="flex flex-col gap-1">
              <div className="flex justify-between">
                <span>{t.optFloatPrec}</span>
                <span className="font-mono text-[#e87a2e]">{settings.floatPrecision}</span>
              </div>
              <input
                type="range"
                min={2}
                max={6}
                step={1}
                value={settings.floatPrecision}
                onChange={(e) =>
                  onUpdateSettings({ floatPrecision: parseInt(e.target.value, 10) })
                }
                className="studio-slider"
              />
            </label>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 sm:col-span-2">
              {(
                [
                  ['enableMathRecon', t.optChkMathRecon],
                  ['enableLatheRecon', t.optChkLatheRecon],
                  ['enableVertexWeld', t.optChkVertexWeld],
                  ['enableIndexing', t.optChkIndexing],
                  ['enablePruneAttributes', t.optChkPruneAttrs],
                  ['enableMaterialDedupe', t.optChkMatDedupe],
                  ['enableInstancing', t.optChkInstancing],
                  ['enableQuantization', t.optChkQuantization],
                ] as [keyof OptimizationSettings, string][]
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(settings[key])}
                    onChange={(e) =>
                      onUpdateSettings({ [key]: e.target.checked } as Partial<OptimizationSettings>)
                    }
                    className="accent-[#e87a2e]"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Super Optimization Settings Strip */}
        {superActive && superSettings && onUpdateSuperSettings && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[#2c3038] bg-[#15171c] px-4 py-2 text-[11px] text-[#c2c7d0]">
            <label className="flex items-center gap-2 min-w-[200px]">
              <span className="whitespace-nowrap">{superStrings.tolerance}</span>
              <input
                type="range"
                min={0.002}
                max={0.06}
                step={0.002}
                value={superSettings.errorTolerance}
                onChange={(e) =>
                  onUpdateSuperSettings({ errorTolerance: parseFloat(e.target.value) })
                }
                className="studio-slider w-24"
              />
              <span className="font-mono text-[#58c47d] tabular-nums w-10 text-right">
                {(superSettings.errorTolerance * 100).toFixed(1)}%
              </span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={superSettings.enableQuantizedMesh}
                onChange={(e) =>
                  onUpdateSuperSettings({ enableQuantizedMesh: e.target.checked })
                }
                className="accent-[#58c47d]"
              />
              <span>{superStrings.quantizedMesh}</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={superSettings.enableContourSimplify}
                onChange={(e) =>
                  onUpdateSuperSettings({ enableContourSimplify: e.target.checked })
                }
                className="accent-[#58c47d]"
              />
              <span>{superStrings.contourSimplify}</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={superSettings.enableCompactCode}
                onChange={(e) =>
                  onUpdateSuperSettings({ enableCompactCode: e.target.checked })
                }
                className="accent-[#58c47d]"
              />
              <span>{superStrings.compactCode}</span>
            </label>
          </div>
        )}

        {/* Progress bar while Super Optimasiya runs */}
        {superActive && superRunning && (
          <div className="border-b border-[#2c3038] bg-[#14171c] px-4 py-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 text-[#58c47d] font-medium">
                <Sparkles className="h-3.5 w-3.5" />
                {localizeEngineStage(superProgress?.stage, lang) ?? t.optSuperStarting}
                {superProgress?.currentObject && (
                  <span className="text-[#9aa0ab] font-normal">
                    ({localizeEntityName(superProgress.currentObject, lang)})
                  </span>
                )}
              </span>
              <span className="font-mono text-[#eceef2] tabular-nums">
                {superProgress?.percent ?? 0}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#252932]">
              <div
                className="h-full rounded-full bg-[#58c47d] transition-all duration-150"
                style={{ width: `${superProgress?.percent ?? 0}%` }}
              />
            </div>
          </div>
        )}

        {/* Dedicated Super Optimasiya Statistics Strip */}
        {superActive && !superRunning && ss && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-[#2c3038] border-b border-[#2c3038]">
            <div className="bg-[#181a20] px-3 py-2">
              <div className="text-[10px] text-[#838a98]">{t.optStatOrigFile}</div>
              <div className="font-mono text-xs font-semibold text-[#eceef2] tabular-nums">
                {fmtKB(ss.originalBytes)}
              </div>
            </div>
            <div className="bg-[#181a20] px-3 py-2">
              <div className="text-[10px] text-[#838a98]">{t.optStatSuperSize}</div>
              <div className="font-mono text-xs font-semibold text-[#58c47d] tabular-nums">
                {fmtKB(ss.optimizedBytes)}{' '}
                <span className="text-[10px] font-normal">(-{ss.compressionPercent}%)</span>
              </div>
            </div>
            <div className="bg-[#181a20] px-3 py-2">
              <div className="text-[10px] text-[#838a98]">{t.optStatSavedSize}</div>
              <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-[#e87a2e] tabular-nums">
                <span>{fmtKB(ss.savedBytes)}</span>
                {ss.hit90PercentTarget && (
                  <span className="rounded bg-[#58c47d]/20 px-1 py-0.5 text-[9px] font-semibold text-[#58c47d]">
                    90%+
                  </span>
                )}
              </div>
            </div>
            <div className="bg-[#181a20] px-3 py-2">
              <div className="text-[10px] text-[#838a98]">{t.optStatReconReport}</div>
              <div className="text-[11px] font-medium text-[#d6dae1] tabular-nums">
                <span className="text-[#e87a2e]">{ss.mathReconstructedCount} {t.optStatMathShort}</span> ·{' '}
                <span className="text-[#8ab8ff]">{ss.meshOptimizedCount} {t.optStatMeshShort}</span> ·{' '}
                <span className={ss.failedReconstructionCount > 0 ? 'text-[#f4a261]' : 'text-[#838a98]'}>
                  {ss.failedReconstructionCount} {t.optStatFailed}
                </span>
              </div>
            </div>
            <div className="bg-[#181a20] px-3 py-2">
              <div className="text-[10px] text-[#838a98]">{t.optStatVertTri}</div>
              <div className="font-mono text-xs font-medium text-[#d6dae1] tabular-nums">
                {ss.originalVertices.toLocaleString()}→{ss.optimizedVertices.toLocaleString()}
              </div>
              <div className="font-mono text-[10px] text-[#838a98] tabular-nums">
                {ss.originalTriangles.toLocaleString()}→{ss.optimizedTriangles.toLocaleString()} {t.optStatTriShort}
              </div>
            </div>
            <div className="bg-[#181a20] px-3 py-2">
              <div className="text-[10px] text-[#838a98]">{t.optStatProcRecon}</div>
              <div className="font-mono text-xs font-medium text-[#d6dae1] tabular-nums">
                {ss.processingMs} ms / {ss.reconstructionMs} ms
              </div>
            </div>
          </div>
        )}

        {/* Real Benchmark Summary Strip (existing modes untouched) */}
        {!superActive && s && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-[#2c3038] border-b border-[#2c3038]">
            <div className="bg-[#181a20] px-3 py-2">
              <div className="text-[10px] text-[#838a98]">{t.optStatOrigJs}</div>
              <div className="font-mono text-xs font-semibold text-[#eceef2] tabular-nums">
                {fmtKB(s.originalBytes)}
              </div>
            </div>
            <div className="bg-[#181a20] px-3 py-2">
              <div className="text-[10px] text-[#838a98]">{t.optStatOptJs}</div>
              <div className="font-mono text-xs font-semibold text-[#58c47d] tabular-nums">
                {fmtKB(s.optimizedBytes)}{' '}
                <span className="text-[10px] font-normal">(-{s.compressionPercent}%)</span>
              </div>
            </div>
            <div className="bg-[#181a20] px-3 py-2">
              <div className="text-[10px] text-[#838a98]">{t.optStatBinary}</div>
              <div className="font-mono text-xs font-semibold text-[#e87a2e] tabular-nums">
                {fmtKB(s.binaryBytes)}{' '}
                <span className="text-[10px] font-normal">(-{binaryPct}%)</span>
              </div>
            </div>
            <div className="bg-[#181a20] px-3 py-2">
              <div className="text-[10px] text-[#838a98]">{t.optStatVertTri}</div>
              <div className="font-mono text-xs font-medium text-[#d6dae1] tabular-nums">
                {s.originalVertices.toLocaleString()}→{s.optimizedVertices.toLocaleString()}
              </div>
              <div className="font-mono text-[10px] text-[#838a98] tabular-nums">
                {s.originalTriangles.toLocaleString()}→{s.optimizedTriangles.toLocaleString()} {t.optStatTriShort}
              </div>
            </div>
            <div className="bg-[#181a20] px-3 py-2">
              <div className="text-[10px] text-[#838a98]">{t.optStatStrategyDist}</div>
              <div className="text-[11px] font-medium text-[#d6dae1] tabular-nums">
                <span className="text-[#e87a2e]">{s.mathReconstructedCount} {t.optStatMathShort}</span> ·{' '}
                <span className="text-[#8ab8ff]">{s.meshOptimizedCount} {t.optStatMeshShort}</span> ·{' '}
                <span className="text-[#58c47d]">{s.hybridCount} {t.optStatHybridShort}</span>
              </div>
            </div>
            <div className="bg-[#181a20] px-3 py-2">
              <div className="text-[10px] text-[#838a98]">{t.optStatProcRebuild}</div>
              <div className="font-mono text-xs font-medium text-[#d6dae1] tabular-nums">
                {s.processingMs} ms / {s.reconstructionMs} ms
              </div>
            </div>
          </div>
        )}

        {/* Main Content */}
        <div className="flex-1 min-h-[240px] overflow-auto bg-[#111215] studio-scroll">
          {superActive ? (
            superRunning ? (
              <div className="flex h-48 items-center justify-center text-xs text-[#9ea6b4]">
                {t.optSuperAnalyzing}
              </div>
            ) : !superResult ? (
              <div className="flex h-48 items-center justify-center text-xs text-[#7e8592]">
                {t.optEmptyAnalyze}
              </div>
            ) : viewTab === 'analysis' ? (
              <div className="flex flex-col">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 bg-[#181a20] text-[10px] uppercase tracking-wide text-[#838a98] border-b border-[#2c3038]">
                      <tr>
                        <th className="px-3 py-2 font-medium">{t.optColObject}</th>
                        <th className="px-3 py-2 font-medium">{t.optColGenerator}</th>
                        <th className="px-3 py-2 font-medium">{t.optColFormula}</th>
                        <th className="px-3 py-2 font-medium">{t.optColMethod}</th>
                        <th className="px-3 py-2 font-medium text-center">UV / Normal</th>
                        <th className="px-3 py-2 font-medium text-right">{t.optColAccuracy}</th>
                        <th className="px-3 py-2 font-medium text-right">{t.optColVertex}</th>
                        <th className="px-3 py-2 font-medium text-right">{t.optColSizeJs}</th>
                        <th className="px-3 py-2 font-medium text-right">{t.optColSavings}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#22252d]">
                      {superResult.objects.map((o) => {
                        const badge = superStrategyLabels[o.strategy];
                        const formula = localizeFormulaText(o.formulaSummary, lang);
                        return (
                          <tr key={o.id} className="hover:bg-[#191c22]">
                            <td className="px-3 py-2 font-medium text-[#eceef2] whitespace-nowrap">
                              {localizeEntityName(o.name, lang)}
                              {o.instancedGroupId && (
                                <span className="ml-1.5 text-[10px] font-normal text-[#58c47d]">
                                  (Instanced)
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px] text-[#e87a2e] whitespace-nowrap">
                              {o.generator}
                            </td>
                            <td
                              className="px-3 py-2 font-mono text-[10.5px] text-[#9ea6b4] max-w-[240px] truncate"
                              title={formula}
                            >
                              {formula}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <span
                                className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-medium ${badge.cls}`}
                              >
                                {badge.text}
                              </span>
                              {o.rolledBack && (
                                <span
                                  className="ml-1 text-[10px] text-[#f4a261]"
                                  title={localizeRollbackReason(o.rollbackReason, lang)}
                                >
                                  {t.optRolledBackTag}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-center font-mono text-[10.5px] whitespace-nowrap">
                              <span className={o.uvOk ? 'text-[#58c47d]' : 'text-[#838a98]'}>
                                {o.uvOk ? 'UV✓' : 'UV—'}
                              </span>{' '}
                              <span className={o.normalsOk ? 'text-[#58c47d]' : 'text-[#f4a261]'}>
                                {o.normalsOk ? 'N✓' : 'N!'}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-[11px] text-[#a6adb9] tabular-nums whitespace-nowrap">
                              {o.descriptor
                                ? `${Math.round(o.confidence * 100)}% · Δ${o.maxError.toFixed(4)}`
                                : o.rolledBack
                                ? `Δ${o.maxError.toFixed(4)}`
                                : 'Δ0'}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-[11px] text-[#a6adb9] tabular-nums whitespace-nowrap">
                              {o.originalVertices}→{o.optimizedVertices}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-[11px] text-[#c2c7d0] tabular-nums whitespace-nowrap">
                              {fmtKB(o.originalBytes)}→{fmtKB(o.optimizedBytes)}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                                o.savingsPercent > 0 ? 'text-[#58c47d]' : 'text-[#838a98]'
                              }`}
                            >
                              {o.savingsPercent > 0 ? `-${o.savingsPercent}%` : `${o.savingsPercent}%`}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {ss && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[#262a33] bg-[#14161b] px-4 py-2.5 text-[11px] text-[#9ea6b4]">
                    <span className="flex items-center gap-1 text-[#58c47d]">
                      <ShieldCheck className="h-3.5 w-3.5" /> {t.optBackupReady}
                    </span>
                    <span className="font-mono tabular-nums text-[#d6dae1]">
                      {superStrings.drawCalls}: {ss.drawCallsBefore}→{ss.drawCallsAfter}
                    </span>
                    <span>{t.optSharedGeo}: {ss.sharedGeometryCount}</span>
                    <span>{t.optSharedMat}: {ss.sharedMaterialCount} ({ss.totalUniqueMaterials} {t.optUnique})</span>
                    <span>{t.optInstancedGroups}: {ss.instancedGroupCount}</span>
                    {ss.polyhedraRecognizedCount > 0 && (
                      <span className="text-[#e87a2e]">
                        {superStrings.polyhedraLabel}: {ss.polyhedraRecognizedCount}
                      </span>
                    )}
                    {ss.contourPointsSaved > 0 && (
                      <span className="text-[#58c47d]">
                        {superStrings.contourPtsSaved}: -{ss.contourPointsSaved}
                      </span>
                    )}
                    {ss.degenerateTrianglesRemoved > 0 && (
                      <span className="text-[#8ab8ff]">
                        {superStrings.degenerateRemoved}: -{ss.degenerateTrianglesRemoved}
                      </span>
                    )}
                    {ss.quantizedMeshCount > 0 && (
                      <span className="text-[#8ab8ff]">
                        {superStrings.quantizedCount}: {ss.quantizedMeshCount}
                      </span>
                    )}
                    <span>{t.optDupTextures}: {ss.duplicateTextureCount}</span>
                    <span>UV: {ss.uvVerifiedCount}/{superResult.objects.length} · Normal: {ss.normalsVerifiedCount}/{superResult.objects.length}</span>
                    <span>{t.optAnimPreserved}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex h-full flex-col">
                <div className="flex items-center justify-between gap-2 border-b border-[#262a33] bg-[#15171c] px-4 py-2">
                  <div className="flex items-center gap-1">
                    {(
                      [
                        ['js', 'JavaScript (.js)'],
                        ['ts', 'TypeScript (.ts)'],
                        ['json', 'Three.js JSON'],
                      ] as ['js' | 'ts' | 'json', string][]
                    ).map(([tab, label]) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setCodeTab(tab)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-sm cursor-pointer ${
                          codeTab === tab
                            ? 'bg-[#58c47d] text-[#111215]'
                            : 'text-[#9aa0ab] hover:text-[#eceef2]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="flex items-center gap-1.5 rounded border border-[#3a3f4a] bg-[#23262d] px-2.5 py-1 text-[11px] font-medium text-[#eceef2] hover:bg-[#2d323b] cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3 w-3 text-[#58c47d]" /> {t.copied}
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" /> {t.optCopyCode}
                      </>
                    )}
                  </button>
                </div>
                <pre className="flex-1 overflow-auto p-4 font-mono text-[11px] leading-relaxed text-[#d2d7e0] whitespace-pre studio-scroll">
                  {previewText}
                </pre>
              </div>
            )
          ) : !result ? (
            <div className="flex h-48 items-center justify-center text-xs text-[#7e8592]">
              {t.optEmptyAnalyze}
            </div>
          ) : viewTab === 'analysis' ? (
            <div className="flex flex-col">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-[#181a20] text-[10px] uppercase tracking-wide text-[#838a98] border-b border-[#2c3038]">
                    <tr>
                      <th className="px-3 py-2 font-medium">{t.optColObject}</th>
                      <th className="px-3 py-2 font-medium">{t.optColShape}</th>
                      <th className="px-3 py-2 font-medium">{t.optColFormula}</th>
                      <th className="px-3 py-2 font-medium">{t.optColMethod}</th>
                      <th className="px-3 py-2 font-medium text-right">{t.optColAccuracy}</th>
                      <th className="px-3 py-2 font-medium text-right">{t.optColVertex}</th>
                      <th className="px-3 py-2 font-medium text-right">{t.optColSizeJs}</th>
                      <th className="px-3 py-2 font-medium text-right">{t.optColSavings}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#22252d]">
                    {result.objects.map((o) => {
                      const badge = strategyLabels[o.strategy];
                      const formula = localizeFormulaText(o.formulaLabel, lang);
                      return (
                        <tr key={o.id} className="hover:bg-[#191c22]">
                          <td className="px-3 py-2 font-medium text-[#eceef2] whitespace-nowrap">
                            {localizeEntityName(o.name, lang)}
                            {o.instancedGroupId && (
                              <span className="ml-1.5 text-[10px] font-normal text-[#58c47d]">
                                (Instanced)
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-[#c2c7d0] whitespace-nowrap">
                            {localizeShapeLabel(o.detectedShape, lang)}
                          </td>
                          <td className="px-3 py-2 font-mono text-[10.5px] text-[#9ea6b4] max-w-[260px] truncate" title={formula}>
                            {o.formulaLabel !== '—'
                              ? formula
                              : o.indexType !== 'none'
                              ? `${o.indexType} index · -${o.weldedVertices} weld`
                              : t.optStratOriginal}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span
                              className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-medium ${badge.cls}`}
                            >
                              {badge.text}
                            </span>
                            {o.rolledBack && (
                              <span
                                className="ml-1 text-[10px] text-[#f4a261]"
                                title={localizeRollbackReason(o.rollbackReason, lang)}
                              >
                                {t.optRolledBackTag}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-[11px] text-[#a6adb9] tabular-nums whitespace-nowrap">
                            {o.mathShape
                              ? `${Math.round(o.confidence * 100)}% · Δ${o.maxError}`
                              : o.rolledBack
                              ? `Δ${o.maxError}`
                              : 'Δ0'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-[11px] text-[#a6adb9] tabular-nums whitespace-nowrap">
                            {o.originalVertices}→{o.optimizedVertices}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-[11px] text-[#c2c7d0] tabular-nums whitespace-nowrap">
                            {fmtKB(o.originalBytes)}→{fmtKB(o.optimizedBytes)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                              o.savingsPercent > 0 ? 'text-[#58c47d]' : 'text-[#838a98]'
                            }`}
                          >
                            {o.savingsPercent > 0 ? `-${o.savingsPercent}%` : `${o.savingsPercent}%`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Quality & Scene Graph Checks */}
              {s && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[#262a33] bg-[#14161b] px-4 py-2.5 text-[11px] text-[#9ea6b4]">
                  <span className="flex items-center gap-1 text-[#58c47d]">
                    <ShieldCheck className="h-3.5 w-3.5" /> {t.optQualityCheckActive}
                  </span>
                  <span>{t.optSharedMat}: {s.sharedMaterialCount} ({s.totalMaterials} {t.optUnique})</span>
                  <span>{t.optInstancedGroups}: {s.instancedGroupCount}</span>
                  <span>{t.optDupTextures}: {s.duplicateTextureCount}</span>
                  <span>{t.optRollbackCount}: {s.rolledBackCount}</span>
                  <span>{t.optAnimHierarchyPreserved}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="flex h-full flex-col">
              <div className="flex items-center justify-between gap-2 border-b border-[#262a33] bg-[#15171c] px-4 py-2">
                <div className="flex items-center gap-1">
                  {(
                    [
                      ['js', 'JavaScript (.js)'],
                      ['ts', 'TypeScript (.ts)'],
                      ['json', 'Three.js JSON'],
                    ] as ['js' | 'ts' | 'json', string][]
                  ).map(([tab, label]) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setCodeTab(tab)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-sm cursor-pointer ${
                        codeTab === tab
                          ? 'bg-[#e87a2e] text-[#111215]'
                          : 'text-[#9aa0ab] hover:text-[#eceef2]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex items-center gap-1.5 rounded border border-[#3a3f4a] bg-[#23262d] px-2.5 py-1 text-[11px] font-medium text-[#eceef2] hover:bg-[#2d323b] cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-[#58c47d]" /> {t.copied}
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> {t.optCopyCode}
                    </>
                  )}
                </button>
              </div>
              <pre className="flex-1 overflow-auto p-4 font-mono text-[11px] leading-relaxed text-[#d2d7e0] whitespace-pre studio-scroll">
                {previewText}
              </pre>
            </div>
          )}
        </div>

        {/* Export Footer */}
        <div className="flex flex-col gap-2 border-t border-[#30343d] bg-[#16181d] px-4 py-2.5">
          {/* Row 1: Output filename + savings + Super actions */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="flex items-center gap-1.5 rounded border border-[#363b45] bg-[#111215] px-2 py-1 text-[11px]">
                <span className="text-[#8d94a2] whitespace-nowrap">{getOutputFileLabel(lang)}:</span>
                <input
                  type="text"
                  value={customName}
                  placeholder={defaultFileName}
                  onChange={(e) => {
                    setIsEdited(true);
                    setCustomName(e.target.value);
                  }}
                  className="w-36 bg-transparent font-mono text-[11px] text-[#eceef2] outline-none placeholder:text-[#5c6370]"
                />
              </label>
              <span className="text-[11px] text-[#8d94a2] font-mono">
                {superActive
                  ? ss
                    ? `${t.optSavingsLabel}: ${fmtKB(ss.savedBytes)} (${ss.compressionPercent}%) · ${superStrings.tsSize}: ${fmtKB(ss.tsBytes)} · JSON: ${fmtKB(ss.jsonBytes)}`
                    : '—'
                  : s
                  ? `${t.optSavingsLabel}: ${fmtKB(s.savedBytes)} (${s.compressionPercent}%) · JSON: ${fmtKB(s.jsonBytes)}`
                  : '—'}
              </span>
            </div>
            {superActive && (
              <div className="flex flex-wrap items-center gap-1.5">
                {superHasBackup && (
                  <button
                    type="button"
                    disabled={superRunning}
                    onClick={onRestoreSuperBackup}
                    className="flex items-center gap-1 rounded border border-[#f4a261]/50 bg-[#f4a261]/10 px-2.5 py-1.5 text-[11px] font-medium text-[#f4a261] hover:bg-[#f4a261]/20 disabled:opacity-40 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" /> {t.optRestoreOriginal}
                  </button>
                )}
                <button
                  type="button"
                  disabled={superRunning}
                  onClick={onRunSuperAgain}
                  className="flex items-center gap-1 rounded border border-[#3a3f4a] bg-[#23262d] px-2.5 py-1.5 text-[11px] font-medium text-[#eceef2] hover:bg-[#2e333d] disabled:opacity-40 cursor-pointer"
                >
                  <Sparkles className="h-3 w-3 text-[#58c47d]" /> {t.optAnalyzeAgain}
                </button>
                <button
                  type="button"
                  disabled={!superResult || superRunning}
                  onClick={onApplySuperToScene}
                  className={`flex items-center gap-1 rounded border px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-40 cursor-pointer ${
                    superApplied
                      ? 'border-[#58c47d]/50 bg-[#58c47d]/15 text-[#58c47d]'
                      : 'border-[#58c47d] bg-[#58c47d] text-[#111215] hover:bg-[#6bd18d]'
                  }`}
                >
                  <Check className="h-3 w-3" />
                  {superApplied ? t.optApplied : t.optApplyToScene}
                </button>
              </div>
            )}
          </div>

          {/* Row 2: All supported 3D Model formats + Code & Data formats */}
          {(() => {
            const exportDisabled = superActive ? !superResult || superRunning : !result;
            const btnClass =
              'flex items-center gap-1 rounded border border-[#3a3f4a] bg-[#23262d] px-2 py-1 text-[11px] font-medium text-[#eceef2] hover:bg-[#2e333d] disabled:opacity-40 cursor-pointer';
            return (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#262a32] pt-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#7c8494]">
                    {tsStrings.optExportModelsGroup}:
                  </span>
                  <button
                    type="button"
                    disabled={exportDisabled}
                    onClick={() => (superActive ? onExportSuperGLB(customName) : onExportGLB(customName))}
                    className={btnClass}
                  >
                    <Upload className="h-3 w-3 text-[#58c47d]" /> GLB
                  </button>
                  <button
                    type="button"
                    disabled={exportDisabled}
                    onClick={() => onExportOBJ(customName)}
                    className={btnClass}
                  >
                    <Upload className="h-3 w-3" /> OBJ
                  </button>
                  <button
                    type="button"
                    disabled={exportDisabled}
                    onClick={() => onExportOBJMTL(customName)}
                    className={btnClass}
                  >
                    <Upload className="h-3 w-3" /> OBJ+MTL
                  </button>
                  <button
                    type="button"
                    disabled={exportDisabled}
                    onClick={() => onExportSTL(customName)}
                    className={btnClass}
                  >
                    <Upload className="h-3 w-3" /> STL
                  </button>
                  <button
                    type="button"
                    disabled={exportDisabled}
                    onClick={() => onExport3DS(customName)}
                    className={btnClass}
                  >
                    <Upload className="h-3 w-3" /> 3DS
                  </button>
                  <button
                    type="button"
                    disabled={exportDisabled}
                    onClick={() => onExportDXF(customName)}
                    className={btnClass}
                  >
                    <Upload className="h-3 w-3" /> DXF
                  </button>
                  <button
                    type="button"
                    disabled={exportDisabled}
                    onClick={() => onExportZip(customName)}
                    className={btnClass}
                  >
                    <Package className="h-3 w-3 text-[#f4a261]" /> {tsStrings.optExportZip}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#7c8494]">
                    {tsStrings.optExportCodeGroup}:
                  </span>
                  <button
                    type="button"
                    disabled={exportDisabled}
                    onClick={() => (superActive ? onExportSuperJS(customName) : onExportJS(customName))}
                    className={btnClass}
                  >
                    <FileCode2 className="h-3 w-3 text-[#e87a2e]" /> JS
                  </button>
                  <button
                    type="button"
                    disabled={exportDisabled}
                    onClick={() => (superActive ? onExportSuperTS(customName) : onExportTS(customName))}
                    className={btnClass}
                  >
                    <FileCode2 className="h-3 w-3 text-[#8ab8ff]" /> TS
                  </button>
                  <button
                    type="button"
                    disabled={exportDisabled}
                    onClick={() => (superActive ? onExportSuperJSON(customName) : onExportJSON(customName))}
                    className={btnClass}
                  >
                    <Upload className="h-3 w-3" /> Three.js JSON
                  </button>
                  <button
                    type="button"
                    disabled={exportDisabled}
                    onClick={() => onExportSceneJSON(customName)}
                    className={btnClass}
                  >
                    <Upload className="h-3 w-3" /> {tsStrings.optExportSceneJson}
                  </button>
                  {!superActive && (
                    <button
                      type="button"
                      disabled={!result}
                      onClick={() => onExportBinary(customName)}
                      className="flex items-center gap-1.5 rounded bg-[#e87a2e] px-2.5 py-1 text-[11px] font-semibold text-[#111215] hover:bg-[#f28b42] disabled:opacity-40 cursor-pointer"
                    >
                      <Package className="h-3.5 w-3.5" /> Binary (.f3db)
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
};
