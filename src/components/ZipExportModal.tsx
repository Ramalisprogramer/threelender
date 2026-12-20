import React, { useEffect, useState } from 'react';
import { Archive, Loader2, Upload, X } from 'lucide-react';
import type { ZipExportModelFormat, ZipExportOptions } from '../engine/zipArchive';
import { useI18n } from '../i18n';
import { getLocalizedFileStem, getOutputFileLabel, sanitizeFileStem } from '../i18n/outputFileName';

interface ZipExportModalProps {
  open: boolean;
  sceneName: string;
  visibleObjectCount: number;
  textureCount: number;
  hasOriginalFolderStructure: boolean;
  exporting: boolean;
  onExport: (options: ZipExportOptions) => void;
  onClose: () => void;
}

export const ZipExportModal: React.FC<ZipExportModalProps> = ({
  open,
  sceneName,
  visibleObjectCount,
  textureCount,
  hasOriginalFolderStructure,
  exporting,
  onExport,
  onClose,
}) => {
  const { lang, t } = useI18n();
  const [format, setFormat] = useState<ZipExportModelFormat>('both');
  const [includeTextures, setIncludeTextures] = useState<boolean>(true);
  const [includeProjectJson, setIncludeProjectJson] = useState<boolean>(true);
  const [preserveFolderStructure, setPreserveFolderStructure] = useState<boolean>(true);
  const defaultStem = getLocalizedFileStem(sceneName, lang, 'threelender-project');
  const [customName, setCustomName] = useState(defaultStem);
  const [isEdited, setIsEdited] = useState(false);

  useEffect(() => {
    if (open && !isEdited) {
      setCustomName(defaultStem);
    }
  }, [defaultStem, open, isEdited]);

  useEffect(() => {
    if (!open) {
      setIsEdited(false);
    }
  }, [open]);

  if (!open) return null;
  const resolvedStem = customName.trim() ? sanitizeFileStem(customName, defaultStem) : defaultStem;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.zipExportTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={() => {
        if (!exporting) onClose();
      }}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-lg border border-[#363b45] bg-[#1a1c20] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#30343d] px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <Archive className="h-4 w-4 shrink-0 text-[#e87a2e]" />
            <h2 className="text-sm font-semibold text-[#eceef2] truncate">
              {t.zipExportTitle}
            </h2>
          </div>
          <button
            type="button"
            aria-label={t.close}
            disabled={exporting}
            onClick={onClose}
            className="rounded p-1.5 text-[#9aa0ab] hover:bg-[#2a2e37] hover:text-[#eceef2] cursor-pointer disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 text-xs text-[#c2c7d0]">
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded border border-[#2c3038] bg-[#14161a] px-3 py-2">
              <div className="text-[#7e8592]">{t.visibleObjects}</div>
              <div className="font-mono text-sm font-semibold text-[#eceef2]">
                {visibleObjectCount}
              </div>
            </div>
            <div className="rounded border border-[#2c3038] bg-[#14161a] px-3 py-2">
              <div className="text-[#7e8592]">{t.textureMaps}</div>
              <div className="font-mono text-sm font-semibold text-[#8ab8ff]">
                {textureCount}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-[#eceef2]">{t.modelFormat}</div>
            <div className="grid grid-cols-1 gap-1.5">
              {(
                [
                  ['both', t.fmtBoth],
                  ['obj-mtl', t.fmtObjMtl],
                  ['glb', t.fmtGlb],
                ] as [ZipExportModelFormat, string][]
              ).map(([val, label]) => (
                <label
                  key={val}
                  className={`flex items-center gap-2 rounded border px-3 py-2 cursor-pointer transition-colors ${
                    format === val
                      ? 'border-[#e87a2e] bg-[#e87a2e]/10 text-[#eceef2]'
                      : 'border-[#2c3038] bg-[#14161a] text-[#b5bcc8] hover:border-[#3e4452]'
                  }`}
                >
                  <input
                    type="radio"
                    name="zipFormat"
                    checked={format === val}
                    onChange={() => setFormat(val)}
                    className="accent-[#e87a2e]"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2 border-t border-[#2c3038] pt-3 text-[11.5px]">
            <label className="flex items-center justify-between cursor-pointer select-none">
              <span>{t.includeTexturesOpt}</span>
              <input
                type="checkbox"
                checked={includeTextures}
                onChange={(e) => setIncludeTextures(e.target.checked)}
                className="accent-[#e87a2e]"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer select-none">
              <span>{t.includeProjectJsonOpt}</span>
              <input
                type="checkbox"
                checked={includeProjectJson}
                onChange={(e) => setIncludeProjectJson(e.target.checked)}
                className="accent-[#e87a2e]"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer select-none">
              <span>
                {t.preserveStructureOpt}
                {!hasOriginalFolderStructure && (
                  <span className="ml-1 text-[10px] text-[#7e8592]">({t.defaultFolderHint})</span>
                )}
              </span>
              <input
                type="checkbox"
                checked={preserveFolderStructure}
                onChange={(e) => setPreserveFolderStructure(e.target.checked)}
                className="accent-[#e87a2e]"
              />
            </label>
          </div>

          <div className="space-y-1.5 border-t border-[#2c3038] pt-3">
            <label className="flex items-center gap-2 rounded border border-[#363b45] bg-[#14161a] px-2.5 py-1.5 text-[11px]">
              <span className="text-[#8d94a2] whitespace-nowrap">{getOutputFileLabel(lang)}:</span>
              <input
                type="text"
                value={customName}
                placeholder={defaultStem}
                disabled={exporting}
                onChange={(e) => {
                  setIsEdited(true);
                  setCustomName(e.target.value);
                }}
                className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-[#eceef2] outline-none placeholder:text-[#5c6370]"
              />
              <span className="font-mono text-[#e87a2e]">.zip</span>
            </label>
            <div className="rounded border border-[#2c3038] bg-[#14161a] px-3 py-1.5 font-mono text-[10.5px] text-[#8d94a2]">
              {resolvedStem}.zip → source/ + textures/ + manifest.json
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#30343d] bg-[#16181d] px-4 py-2.5">
          <button
            type="button"
            disabled={exporting}
            onClick={onClose}
            className="rounded border border-[#3a3f4a] bg-[#23262d] px-3 py-1.5 text-[11.5px] font-medium text-[#eceef2] hover:bg-[#2d323b] disabled:opacity-40 cursor-pointer"
          >
            {t.cancel}
          </button>
          <button
            type="button"
            disabled={exporting || visibleObjectCount === 0}
            onClick={() =>
              onExport({
                format,
                includeTextures,
                includeProjectJson,
                preserveFolderStructure,
                baseName: resolvedStem,
              })
            }
            className="flex items-center gap-1.5 rounded bg-[#e87a2e] px-3.5 py-1.5 text-[11.5px] font-semibold text-[#111215] hover:bg-[#f28b42] disabled:opacity-40 cursor-pointer"
          >
            {exporting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> {t.packingZip}
              </>
            ) : (
              <>
                <Upload className="h-3.5 w-3.5" /> {t.exportZipBtn}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
