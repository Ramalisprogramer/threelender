import React, { useEffect, useState } from 'react';
import { Check, Loader2, Sparkles, Upload, X } from 'lucide-react';
import type { SceneDocument } from '../types/studio';
import {
  encodeTlndr,
  TLNDR_EXTENSION,
  TLNDR_OPTIMIZATION_LEVELS,
  type TlndrCameraSnapshot,
  type TlndrEncodeResult,
  type TlndrOptimizationLevel,
} from '../engine/tlndrFormat';
import { serializeScene } from '../engine/sceneModel';
import { useI18n } from '../i18n';
import { getFeatureStrings } from '../i18n/featureStrings';

interface TlndrExportModalProps {
  open: boolean;
  sceneDoc: SceneDocument;
  liveCamera?: TlndrCameraSnapshot;
  defaultFileName: string;
  onExport: (result: TlndrEncodeResult, fileNameStem: string, level: TlndrOptimizationLevel) => void;
  onClose: () => void;
}

const LEVEL_META: Record<
  TlndrOptimizationLevel,
  { labelEn: string; labelAz: string; descEn: string; descAz: string }
> = {
  lossless: {
    labelEn: 'Lossless',
    labelAz: 'İtkisiz',
    descEn: '100% original Float32 vertices & exact geometry.',
    descAz: '100% orijinal Float32 dəqiqlik və dəyişməz həndəsə.',
  },
  balanced: {
    labelEn: 'Balanced',
    labelAz: 'Balanslı',
    descEn: 'Restores simple primitives, welds vertices & strips zero UVs.',
    descAz: 'Sadə fiqurları parametrik saxlayır, vertex weld və boş UV təmizləmə.',
  },
  maximum: {
    labelEn: 'Maximum',
    labelAz: 'Maksimum',
    descEn: 'Adds Uint16 position quantization for compact archives.',
    descAz: 'Uint16 koordinat kvantlaşdırması ilə daha kiçik arxiv.',
  },
  super: {
    labelEn: 'Super',
    labelAz: 'Super',
    descEn: 'Full parametric recognition + Q16 + vertex colors & skybox kept.',
    descAz: 'Tam parametrik tanıma + Q16 + bütün rənglər və skybox qorunur.',
  },
};

export const TlndrExportModal: React.FC<TlndrExportModalProps> = ({
  open,
  sceneDoc,
  liveCamera,
  defaultFileName,
  onExport,
  onClose,
}) => {
  const { lang } = useI18n();
  const isAz = lang === 'az';
  const fs = getFeatureStrings(lang);
  const LEVEL_TEXT: Record<TlndrOptimizationLevel, { label: string; desc: string }> = {
    lossless: { label: fs.tlndrLosslessLabel, desc: fs.tlndrLosslessDesc },
    balanced: { label: fs.tlndrBalancedLabel, desc: fs.tlndrBalancedDesc },
    maximum: { label: fs.tlndrMaximumLabel, desc: fs.tlndrMaximumDesc },
    super: { label: fs.tlndrSuperLabel, desc: fs.tlndrSuperDesc },
  };
  const [level, setLevel] = useState<TlndrOptimizationLevel>('super');
  const [includeCamera, setIncludeCamera] = useState(true);
  const [recomputeNormals, setRecomputeNormals] = useState(false);
  const [halfFloatKeyframes, setHalfFloatKeyframes] = useState(false);
  const [quant12Positions, setQuant12Positions] = useState(false);
  const [quant8Positions, setQuant8Positions] = useState(false);
  const [blackHoleMode, setBlackHoleMode] = useState(false);
  const [ultraThinMode, setUltraThinMode] = useState(false);
  const [fileName, setFileName] = useState(defaultFileName);
  const [preview, setPreview] = useState<TlndrEncodeResult | null>(null);
  const [computing, setComputing] = useState(false);
  const [jsonBytes, setJsonBytes] = useState(0);

  useEffect(() => {
    if (!open) return;
    setFileName(defaultFileName);
    setJsonBytes(new TextEncoder().encode(serializeScene(sceneDoc)).byteLength);
  }, [open, defaultFileName, sceneDoc]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setComputing(true);
    const timer = window.setTimeout(() => {
      void encodeTlndr(sceneDoc, includeCamera ? liveCamera : undefined, {
        optimizationLevel: level,
        recomputeNormals,
        halfFloatKeyframes,
        quant12Positions,
        quant8Positions,
        blackHoleMode,
        ultraThinMode,
      })
        .then((res) => {
          if (!cancelled) {
            setPreview(res);
            setComputing(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setPreview(null);
            setComputing(false);
          }
        });
    }, 30);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, sceneDoc, liveCamera, includeCamera, level, recomputeNormals, halfFloatKeyframes, quant12Positions, quant8Positions, blackHoleMode, ultraThinMode]);

  if (!open) return null;

  const compressedKb = preview ? (preview.stats.compressedBytes / 1024).toFixed(1) : '—';
  const jsonKb = (jsonBytes / 1024).toFixed(1);
  const savedPct =
    preview && jsonBytes > 0
      ? Math.min(99.99, Math.max(0, ((jsonBytes - preview.stats.compressedBytes) / jsonBytes) * 100)).toFixed(2)
      : '0.00';
  const hasVertexColors = sceneDoc.objects.some(
    (o) => o.customGeometry?.colors && o.customGeometry.colors.length > 0
  );
  const hasSky = Boolean(sceneDoc.world.skyEnabled);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Export .tlndr"
        className="w-full max-w-md rounded-lg border border-[#343944] bg-[#1a1c20] text-[#eceef2] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#2e323b] px-4 py-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#e87a2e]" />
            <h2 className="text-sm font-semibold">
              {fs.tlndrModalTitle}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded p-1 text-[#9aa0ab] hover:bg-[#2a2e37] hover:text-[#eceef2] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-4">
          {/* File name */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[#9aa0ab]">
              {fs.tlndrFileName}
            </label>
            <div className="flex items-center rounded border border-[#30343d] bg-[#14161a] px-2.5 py-1.5 focus-within:border-[#e87a2e]">
              <input
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                className="min-w-0 flex-1 bg-transparent text-xs text-[#eceef2] outline-none"
              />
              <span className="ml-1 font-mono text-[11px] text-[#e87a2e]">{TLNDR_EXTENSION}</span>
            </div>
          </div>

          {/* 4-step Optimization Level selector */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-[#9aa0ab]">
              {fs.tlndrOptLevel}
            </span>
            <div className="grid grid-cols-4 gap-1 rounded-md border border-[#2c3039] bg-[#121418] p-1">
              {TLNDR_OPTIMIZATION_LEVELS.map((lvl) => {
                const active = level === lvl;
                const meta = LEVEL_TEXT[lvl];
                return (
                  <button
                    key={lvl}
                    type="button"
                    data-testid={`tlndr-level-${lvl}`}
                    onClick={() => setLevel(lvl)}
                    className={`rounded py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#e87a2e] text-[#111215] font-semibold'
                        : 'text-[#b5bcc8] hover:bg-[#232730] hover:text-[#eceef2]'
                    }`}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#9aa0ab]">
              {LEVEL_TEXT[level].desc}
            </p>
          </div>

          {/* Live stats */}
          <div className="rounded-md border border-[#2d3139] bg-[#14161a] p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[#9aa0ab]">
                {isAz ? 'Təxmini fayl ölçüsü' : 'Estimated size'}
              </span>
              <div className="flex items-center gap-2 font-mono text-xs">
                {computing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#e87a2e]" />
                ) : (
                  <>
                    <span className="font-semibold text-[#eceef2]">{compressedKb} KB</span>
                    <span className="rounded bg-[#e87a2e]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#f4a261]">
                      -{savedPct}%
                    </span>
                  </>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-[#262a33] pt-2 text-[10.5px] text-[#9aa0ab]">
              <div>
                JSON: <span className="font-mono text-[#c9cfd9]">{jsonKb} KB</span>
              </div>
              <div>
                {isAz ? 'Unikal mesh' : 'Unique meshes'}:{' '}
                <span className="font-mono text-[#c9cfd9]">
                  {preview?.stats.uniqueGeometries ?? '—'}
                </span>
              </div>
              <div>
                {isAz ? 'Parametrik bərpa' : 'Parametric'}:{' '}
                <span className="font-mono text-[#c9cfd9]">
                  {preview?.stats.parametricRestored ?? 0}
                </span>
              </div>
              <div>
                {isAz ? 'Q16 kvantlaşmış' : 'Q16 quantized'}:{' '}
                <span className="font-mono text-[#c9cfd9]">
                  {preview?.stats.quantizedGeometries ?? 0}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[#262a33] pt-2 text-[10px] text-[#8ee3b0]">
              {hasSky && (
                <span className="flex items-center gap-1">
                  <Check className="h-3 w-3" /> Skybox
                </span>
              )}
              {hasVertexColors && (
                <span className="flex items-center gap-1">
                  <Check className="h-3 w-3" /> {isAz ? 'Vertex rəngləri' : 'Vertex colors'}
                </span>
              )}
              <span className="flex items-center gap-1">
                <Check className="h-3 w-3" /> {sceneDoc.fps} FPS
              </span>
              <span className="flex items-center gap-1">
                <Check className="h-3 w-3" /> {sceneDoc.objects.length}{' '}
                {isAz ? 'obyekt' : 'objects'}
              </span>
            </div>
          </div>

          <label className="flex items-center justify-between text-xs text-[#c2c7d0] cursor-pointer">
            <span>{isAz ? 'Cari kamera bucağını saxla' : 'Include live camera view'}</span>
            <input
              type="checkbox"
              checked={includeCamera}
              onChange={(e) => setIncludeCamera(e.target.checked)}
              className="accent-[#e87a2e]"
            />
          </label>
          {level === 'super' && (
            <div className="space-y-1.5 border-t border-[#262a33] pt-2">
              <label className="flex items-center justify-between text-[11px] text-[#b5bcc8] cursor-pointer">
                <span>{isAz ? 'Normalları sil (açanda yenidən hesabla)' : 'Drop normals (recompute on load)'}</span>
                <input
                  type="checkbox"
                  checked={recomputeNormals}
                  onChange={(e) => setRecomputeNormals(e.target.checked)}
                  className="accent-[#e87a2e]"
                />
              </label>
              <label className="flex items-center justify-between text-[11px] text-[#b5bcc8] cursor-pointer">
                <span>{isAz ? 'Float16 keyframe-lər (yarı həcm)' : 'Float16 keyframes (half size)'}</span>
                <input
                  type="checkbox"
                  checked={halfFloatKeyframes}
                  onChange={(e) => setHalfFloatKeyframes(e.target.checked)}
                  className="accent-[#e87a2e]"
                />
              </label>
              <label className="flex items-center justify-between text-[11px] text-[#b5bcc8] cursor-pointer">
                <span>{isAz ? 'Q12 pozisiyalar (Q16 əvəzinə 12-bit)' : 'Q12 positions (12-bit instead of Q16)'}</span>
                <input
                  type="checkbox"
                  checked={quant12Positions}
                  onChange={(e) => setQuant12Positions(e.target.checked)}
                  className="accent-[#e87a2e]"
                />
              </label>
              <label className="flex items-center justify-between text-[11px] font-medium text-[#f59e0b] cursor-pointer pt-0.5">
                <span>
                  {isAz
                    ? 'Qara Dəlik rejimi (Q10 + keyframe seyrəltmə + f16)'
                    : 'Black Hole mode (Q10 + keyframe thin + f16)'}
                </span>
                <input
                  type="checkbox"
                  checked={blackHoleMode}
                  onChange={(e) => setBlackHoleMode(e.target.checked)}
                  className="accent-[#f59e0b]"
                />
              </label>
              <label className="flex items-center justify-between text-[11px] text-[#f59e0b]/90 cursor-pointer">
                <span>
                  {isAz
                    ? 'Q8 ekstremal pozisiyalar (1 bayt/ox)'
                    : 'Q8 extreme positions (1 byte/axis)'}
                </span>
                <input
                  type="checkbox"
                  checked={quant8Positions}
                  onChange={(e) => setQuant8Positions(e.target.checked)}
                  className="accent-[#f59e0b]"
                />
              </label>
              <label className="flex items-center justify-between text-[11px] font-medium text-[#fb7185] cursor-pointer">
                <span>
                  {isAz
                    ? 'Ultra-Thin (4-bit rəng + 1/4 keyframe + Q8)'
                    : 'Ultra-Thin (4-bit colors + 1/4 keyframes + Q8)'}
                </span>
                <input
                  type="checkbox"
                  checked={ultraThinMode}
                  onChange={(e) => setUltraThinMode(e.target.checked)}
                  className="accent-[#fb7185]"
                />
              </label>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#2e323b] bg-[#16181c] px-4 py-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded px-3 py-1.5 text-xs font-medium text-[#b5bcc8] hover:bg-[#252830] hover:text-[#eceef2] cursor-pointer"
          >
            {isAz ? 'Ləğv et' : 'Cancel'}
          </button>
          <button
            type="button"
            data-testid="confirm-export-tlndr-btn"
            disabled={!preview || computing}
            onClick={() => preview && onExport(preview, fileName, level)}
            className="flex items-center gap-1.5 rounded bg-[#e87a2e] px-3.5 py-1.5 text-xs font-semibold text-[#111215] hover:bg-[#f28b42] disabled:opacity-50 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            {isAz ? 'İxrac et (.tlndr)' : 'Export .tlndr'}
          </button>
        </div>
      </div>
    </div>
  );
};
