import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Code2, Copy, Upload, X } from 'lucide-react';
import type { ThreeJsOutputMode } from '../engine/threejsConverter';
import { useI18n } from '../i18n';
import { getLocalizedShortcuts } from '../i18n/engineStrings';
import { getOutputFileLabel, sanitizeFileStem } from '../i18n/outputFileName';

interface RenderModalProps {
  imageUrl: string | null;
  defaultFileName: string;
  onClose: () => void;
  onDownload: (fileNameStem?: string) => void;
}

export const RenderModal: React.FC<RenderModalProps> = ({
  imageUrl,
  defaultFileName,
  onClose,
  onDownload,
}) => {
  const { lang, t } = useI18n();
  const [customName, setCustomName] = useState(defaultFileName);
  const [isEdited, setIsEdited] = useState(false);

  useEffect(() => {
    if (imageUrl && !isEdited) {
      setCustomName(defaultFileName);
    }
  }, [defaultFileName, imageUrl, isEdited]);

  useEffect(() => {
    if (!imageUrl) {
      setIsEdited(false);
    }
  }, [imageUrl]);

  if (!imageUrl) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.renderOutputTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#363b45] bg-[#1a1c20] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#30343d] px-4 py-3">
          <h2 className="text-sm font-semibold text-[#eceef2]">{t.renderOutputTitle}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 rounded border border-[#363b45] bg-[#121418] px-2 py-1 text-[11px]">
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
              <span className="font-mono text-[#7e8592]">.png</span>
            </label>
            <button
              type="button"
              onClick={() => onDownload(customName)}
              className="flex items-center gap-1.5 rounded bg-[#e87a2e] px-3 py-1.5 text-xs font-semibold text-[#111215] hover:bg-[#f28b42] cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" /> {t.downloadPng}
            </button>
            <button
              type="button"
              aria-label={t.close}
              onClick={onClose}
              className="rounded p-1.5 text-[#9aa0ab] hover:bg-[#2a2e37] hover:text-[#eceef2] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="flex items-center justify-center bg-[#111215] p-4 max-h-[75vh] overflow-auto">
          <img
            src={imageUrl}
            alt={t.renderImgAlt}
            className="max-h-[68vh] w-auto rounded border border-[#2d3139] object-contain"
          />
        </div>
      </div>
    </div>
  );
};

interface ThreeJSExportModalProps {
  open: boolean;
  hasSelection: boolean;
  selectedName: string | null;
  defaultFileName: string;
  outputMode: ThreeJsOutputMode;
  scope: 'scene' | 'selected';
  includeLightsAndWorld: boolean;
  includeKeyframes: boolean;
  useMathOptimize: boolean;
  optimizedSavingsPct?: number;
  content: string;
  stats: { meshes: number; vertices: number; triangles: number };
  onChangeMode: (mode: ThreeJsOutputMode) => void;
  onChangeScope: (scope: 'scene' | 'selected') => void;
  onToggleLightsAndWorld: (val: boolean) => void;
  onToggleKeyframes: (val: boolean) => void;
  onToggleMathOptimize: (val: boolean) => void;
  onDownload: (fileNameStem?: string) => void;
  onCopySuccess: () => void;
  onClose: () => void;
}

const PREVIEW_CHAR_LIMIT = 40000;

export const ThreeJSExportModal: React.FC<ThreeJSExportModalProps> = ({
  open,
  hasSelection,
  selectedName,
  defaultFileName,
  outputMode,
  scope,
  includeLightsAndWorld,
  includeKeyframes,
  useMathOptimize,
  optimizedSavingsPct,
  content,
  stats,
  onChangeMode,
  onChangeScope,
  onToggleLightsAndWorld,
  onToggleKeyframes,
  onToggleMathOptimize,
  onDownload,
  onCopySuccess,
  onClose,
}) => {
  const { lang, t } = useI18n();
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);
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
      setCopied(false);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const sizeKb = useMemo(() => (new Blob([content]).size / 1024).toFixed(1), [content]);
  const isTruncated = content.length > PREVIEW_CHAR_LIMIT;
  const previewText = isTruncated
    ? `${content.slice(0, PREVIEW_CHAR_LIMIT)}\n\n// ... (${sizeKb} KB — ${t.optTruncatedHint})`
    : content;

  if (!open) return null;

  const markCopied = () => {
    setCopied(true);
    onCopySuccess();
    if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copiedTimerRef.current = null;
    }, 1800);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      markCopied();
    } catch {
      const ta = document.createElement('textarea');
      ta.value = content;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      try {
        ta.select();
        if (document.execCommand('copy')) {
          markCopied();
        }
      } catch {
        // clipboard unavailable
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  const extLabel = outputMode === 'ts' ? '.ts' : outputMode === 'json' ? '.three.json' : '.js';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.threeExportTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#363b45] bg-[#1a1c20] shadow-2xl max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#30343d] px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <Code2 className="h-4 w-4 shrink-0 text-[#e87a2e]" />
            <h2 className="text-sm font-semibold text-[#eceef2] truncate">
              {t.threeExportTitle}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopy()}
              disabled={!content}
              className="flex items-center gap-1.5 rounded border border-[#3c424e] bg-[#252932] px-3 py-1.5 text-xs font-medium text-[#eceef2] hover:bg-[#313642] disabled:opacity-50 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#58c47d]" /> {t.copied}
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> {t.copy}
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => onDownload(customName)}
              disabled={!content}
              className="flex items-center gap-1.5 rounded bg-[#e87a2e] px-3 py-1.5 text-xs font-semibold text-[#111215] hover:bg-[#f28b42] disabled:opacity-50 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" /> {t.download} ({extLabel})
            </button>
            <button
              type="button"
              aria-label={t.close}
              onClick={onClose}
              className="rounded p-1.5 text-[#9aa0ab] hover:bg-[#2a2e37] hover:text-[#eceef2] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2c3038] bg-[#16181d] px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {/* Format Tabs */}
            <div className="flex items-center gap-0.5 rounded border border-[#2f343e] bg-[#111215] p-0.5">
              {(
                [
                  ['js', 'JavaScript (.js)'],
                  ['ts', 'TypeScript (.ts)'],
                  ['json', 'ObjectLoader (.json)'],
                ] as [ThreeJsOutputMode, string][]
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeMode(m)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                    outputMode === m
                      ? 'bg-[#e87a2e] text-[#111215]'
                      : 'text-[#a6adb9] hover:text-[#eceef2]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Scope Toggle */}
            <div className="flex items-center gap-0.5 rounded border border-[#2f343e] bg-[#111215] p-0.5">
              <button
                type="button"
                onClick={() => onChangeScope('scene')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                  scope === 'scene'
                    ? 'bg-[#2f343e] text-[#eceef2]'
                    : 'text-[#8c93a0] hover:text-[#eceef2]'
                }`}
              >
                {t.wholeScene}
              </button>
              <button
                type="button"
                disabled={!hasSelection}
                onClick={() => onChangeScope('selected')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-sm whitespace-nowrap ${
                  scope === 'selected'
                    ? 'bg-[#2f343e] text-[#eceef2]'
                    : !hasSelection
                    ? 'text-[#505662] cursor-not-allowed'
                    : 'text-[#8c93a0] hover:text-[#eceef2] cursor-pointer'
                }`}
              >
                {t.selectedScope}{selectedName ? `: ${selectedName}` : ''}
              </button>
            </div>
          </div>

          {/* Options */}
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#b5bcc8]">
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeLightsAndWorld}
                onChange={(e) => onToggleLightsAndWorld(e.target.checked)}
                className="accent-[#e87a2e]"
              />
              {t.lightsAndWorld}
            </label>
            {outputMode !== 'json' && (
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeKeyframes}
                  onChange={(e) => onToggleKeyframes(e.target.checked)}
                  className="accent-[#e87a2e]"
                />
                {t.keyframesOpt}
              </label>
            )}
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={useMathOptimize}
                onChange={(e) => onToggleMathOptimize(e.target.checked)}
                className="accent-[#58c47d]"
              />
              <span className={useMathOptimize ? 'text-[#58c47d] font-medium' : ''}>
                {t.mathOptimizeOpt}
                {useMathOptimize && typeof optimizedSavingsPct === 'number' && optimizedSavingsPct > 0
                  ? ` (-${optimizedSavingsPct}%)`
                  : ''}
              </span>
            </label>
          </div>
        </div>

        {/* Code Preview */}
        <div className="flex-1 min-h-[260px] overflow-auto bg-[#0f1014] p-4 studio-scroll">
          {content ? (
            <pre className="font-mono text-[11.5px] leading-relaxed text-[#d2d7e0] whitespace-pre">
              {previewText}
            </pre>
          ) : (
            <div className="flex h-40 items-center justify-center text-xs text-[#7e8592]">
              {t.emptyExportMsg}
            </div>
          )}
        </div>

        {/* Footer Stats & Output File Name */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2c3038] bg-[#16181d] px-4 py-2 text-[11px] text-[#8d94a2]">
          <div className="flex flex-wrap items-center gap-3">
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
                className="w-40 bg-transparent font-mono text-[11px] text-[#eceef2] outline-none placeholder:text-[#5c6370]"
              />
              <span className="font-mono text-[#e87a2e]">{extLabel}</span>
            </label>
            <span className="font-mono tabular-nums">
              {stats.meshes} {t.meshUnit} · {stats.vertices.toLocaleString()} {t.vertices} ·{' '}
              {stats.triangles.toLocaleString()} {t.triangles} · {sizeKb} KB
            </span>
          </div>
          <span className="font-mono text-[10.5px]">
            {outputMode === 'json'
              ? 'new THREE.ObjectLoader().parse(data)'
              : `import { ... } from "./${sanitizeFileStem(customName, defaultFileName)}"`}
          </span>
        </div>
      </div>
    </div>
  );
};

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }) => {
  const { lang, t } = useI18n();
  if (!open) return null;
  const shortcuts = getLocalizedShortcuts(lang);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.shortcutsTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg border border-[#363b45] bg-[#1a1c20] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#30343d] px-4 py-3">
          <h2 className="text-sm font-semibold text-[#eceef2]">{t.shortcutsTitle}</h2>
          <button
            type="button"
            aria-label={t.close}
            onClick={onClose}
            className="rounded p-1.5 text-[#9aa0ab] hover:bg-[#2a2e37] hover:text-[#eceef2] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="divide-y divide-[#282c34] px-4 py-2 max-h-[68vh] overflow-y-auto studio-scroll">
          {shortcuts.map(([key, desc]) => (
            <div key={key} className="flex items-center justify-between py-2 text-xs">
              <span className="text-[#c2c7d0]">{desc}</span>
              <kbd className="rounded border border-[#3a3f4a] bg-[#23262c] px-2 py-0.5 font-mono text-[11px] text-[#e87a2e]">
                {key}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
