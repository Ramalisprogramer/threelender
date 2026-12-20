import React from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  FileWarning,
  Image as ImageIcon,
  Layers,
  Upload,
  X,
} from 'lucide-react';
import type { C4DInspectionReport } from '../engine/cadFormats';
import type { ParsedPSDResult } from '../engine/textureFormats';
import { useI18n } from '../i18n';
import { localizeEngineMessage } from '../i18n/engineStrings';

interface FormatInfoModalProps {
  c4dReport: C4DInspectionReport | null;
  psdReport: ParsedPSDResult | null;
  hasSelection: boolean;
  onApplyPSDAsTexture: (dataUrl: string, name: string) => void;
  onDownloadPSDPng: (dataUrl: string, name: string) => void;
  onClose: () => void;
}

export const FormatInfoModal: React.FC<FormatInfoModalProps> = ({
  c4dReport,
  psdReport,
  hasSelection,
  onApplyPSDAsTexture,
  onDownloadPSDPng,
  onClose,
}) => {
  const { lang, t } = useI18n();
  if (!c4dReport && !psdReport) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={c4dReport ? t.c4dInfoAria : t.psdImportAria}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-lg border border-[#363b45] bg-[#1a1c20] shadow-2xl max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#30343d] px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            {c4dReport ? (
              <FileWarning className="h-4 w-4 shrink-0 text-[#f4a261]" />
            ) : (
              <Layers className="h-4 w-4 shrink-0 text-[#8ab8ff]" />
            )}
            <h2 className="text-sm font-semibold text-[#eceef2] truncate">
              {c4dReport ? t.c4dTitle : t.psdTitle}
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

        <div className="overflow-y-auto studio-scroll p-4 space-y-3 text-xs text-[#c2c7d0]">
          {c4dReport && (
            <>
              <div className="rounded border border-[#f4a261]/40 bg-[#f4a261]/10 p-3 space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-[#f4a261]">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {t.unsupportedDirect}
                </div>
                <p className="text-[11px] leading-relaxed text-[#e6d5c4]">
                  {localizeEngineMessage(c4dReport.reason, lang)}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded border border-[#2c3038] bg-[#14161a] px-3 py-2">
                  <div className="text-[#7e8592]">{t.metaFile}</div>
                  <div className="font-mono text-[#eceef2] truncate">{c4dReport.filename}</div>
                </div>
                <div className="rounded border border-[#2c3038] bg-[#14161a] px-3 py-2">
                  <div className="text-[#7e8592]">{t.metaSizeSig}</div>
                  <div className="font-mono text-[#eceef2]">
                    {(c4dReport.sizeBytes / 1024).toFixed(1)} KB · {c4dReport.isValidSignature ? 'C4D' : t.metaUnknown}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[#eceef2]">
                  {t.recommendedPath}
                </div>
                <ol className="list-decimal list-inside space-y-1 text-[11px] text-[#b5bcc8] leading-relaxed">
                  {c4dReport.conversionSteps.map((step, i) => (
                    <li key={i}>{localizeEngineMessage(step, lang)}</li>
                  ))}
                </ol>
              </div>
            </>
          )}

          {psdReport && (
            <>
              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <div className="rounded border border-[#2c3038] bg-[#14161a] px-3 py-2">
                  <div className="text-[#7e8592]">{t.metaSize}</div>
                  <div className="font-mono text-[#eceef2]">
                    {psdReport.width}×{psdReport.height} px
                  </div>
                </div>
                <div className="rounded border border-[#2c3038] bg-[#14161a] px-3 py-2">
                  <div className="text-[#7e8592]">{t.metaLayers}</div>
                  <div className="font-mono text-[#eceef2]">{psdReport.layers.length}</div>
                </div>
                <div className="rounded border border-[#2c3038] bg-[#14161a] px-3 py-2">
                  <div className="text-[#7e8592]">{t.metaBitDepth}</div>
                  <div className="font-mono text-[#eceef2]">{psdReport.bitsPerChannel}-bit</div>
                </div>
              </div>

              {psdReport.compositePngDataUrl && (
                <div className="overflow-hidden rounded border border-[#2c3038] bg-[#111215]">
                  <img
                    src={psdReport.compositePngDataUrl}
                    alt={psdReport.filename}
                    className="max-h-48 w-full object-contain"
                  />
                </div>
              )}

              {psdReport.layers.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-[#eceef2]">{t.metaParsedLayers}</div>
                  <div className="max-h-36 overflow-y-auto studio-scroll rounded border border-[#2c3038] bg-[#14161a] divide-y divide-[#22252d]">
                    {psdReport.layers.map((l, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="flex items-center gap-1.5 truncate text-[#d6dae1]">
                          {l.hidden ? (
                            <EyeOff className="h-3 w-3 shrink-0 text-[#6e7480]" />
                          ) : (
                            <Eye className="h-3 w-3 shrink-0 text-[#58c47d]" />
                          )}
                          <span className="truncate font-mono">{l.name}</span>
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-[#838a98]">
                          {l.blendMode} · {Math.round(l.opacity * 100)}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {psdReport.warnings.length > 0 && (
                <div className="rounded border border-[#f4a261]/35 bg-[#f4a261]/10 p-2.5 space-y-1 text-[11px] text-[#e6d5c4]">
                  {psdReport.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-1.5">
                      <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5 text-[#f4a261]" />
                      <span>{localizeEngineMessage(w, lang)}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#30343d] bg-[#16181d] px-4 py-2.5">
          {psdReport?.compositePngDataUrl && (
            <>
              <button
                type="button"
                onClick={() =>
                  onDownloadPSDPng(
                    psdReport.compositePngDataUrl!,
                    psdReport.filename.replace(/\.psd$/i, '.png')
                  )
                }
                className="flex items-center gap-1.5 rounded border border-[#3a3f4a] bg-[#23262d] px-3 py-1.5 text-[11px] font-medium text-[#eceef2] hover:bg-[#2d323b] cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" /> {t.downloadPng}
              </button>
              <button
                type="button"
                disabled={!hasSelection}
                title={hasSelection ? t.applyToMaterial : t.toastSelectObjectFirst}
                onClick={() => {
                  onApplyPSDAsTexture(
                    psdReport.compositePngDataUrl!,
                    psdReport.filename.replace(/\.psd$/i, '.png')
                  );
                  onClose();
                }}
                className="flex items-center gap-1.5 rounded bg-[#e87a2e] px-3 py-1.5 text-[11px] font-semibold text-[#111215] hover:bg-[#f28b42] disabled:opacity-40 cursor-pointer"
              >
                <ImageIcon className="h-3.5 w-3.5" /> {t.applyToMaterial}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[#3a3f4a] bg-[#23262d] px-3 py-1.5 text-[11px] font-medium text-[#eceef2] hover:bg-[#2d323b] cursor-pointer"
          >
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
};
