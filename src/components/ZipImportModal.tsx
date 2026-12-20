import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Box,
  CheckSquare,
  Download,
  FileWarning,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Loader2,
  Palette,
  ShieldAlert,
  Square,
  X,
} from 'lucide-react';
import {
  type AnalyzedZipArchive,
  type ZipFileEntry,
  type ZipImportExecutionResult,
  type ZipProgressEvent,
} from '../engine/zipArchive';
import { useI18n } from '../i18n';
import {
  localizeEngineMessage,
  localizeEngineStage,
  localizeFormattedBytes,
} from '../i18n/engineStrings';

type ModalTab = 'models' | 'tree' | 'resources' | 'issues';

interface ZipImportModalProps {
  open: boolean;
  phase: 'idle' | 'analyzing' | 'ready' | 'importing' | 'done' | 'error';
  archiveName: string | null;
  archiveSizeBytes: number;
  progress: ZipProgressEvent | null;
  errorMessage: string | null;
  archive: AnalyzedZipArchive | null;
  selectedPaths: string[];
  importResult: ZipImportExecutionResult | null;
  onToggleModel: (path: string) => void;
  onSelectAllSupported: () => void;
  onClearSelection: () => void;
  onConfirmImport: () => void;
  onCancelWork: () => void;
  onLoadHdrFromZip: (entry: ZipFileEntry) => void;
  onClose: () => void;
}

export const ZipImportModal: React.FC<ZipImportModalProps> = ({
  open,
  phase,
  archiveName,
  archiveSizeBytes,
  progress,
  errorMessage,
  archive,
  selectedPaths,
  importResult,
  onToggleModel,
  onSelectAllSupported,
  onClearSelection,
  onConfirmImport,
  onCancelWork,
  onLoadHdrFromZip,
  onClose,
}) => {
  const { lang, t } = useI18n();
  const [tab, setTab] = useState<ModalTab>('models');

  const selectedSet = useMemo(() => new Set(selectedPaths), [selectedPaths]);

  const sortedTreeEntries = useMemo(() => {
    if (!archive) return [];
    return [...archive.entries].sort((a, b) => a.fullPath.localeCompare(b.fullPath));
  }, [archive]);

  if (!open) return null;

  const isBusy = phase === 'analyzing' || phase === 'importing';
  const supportedModels = archive?.models.filter((m) => m.supported) ?? [];
  const selectedSupportedCount = selectedPaths.filter((p) =>
    supportedModels.some((m) => m.fullPath === p)
  ).length;
  const issueCount =
    (archive?.missingResources.length ?? 0) +
    (archive?.unsupportedFiles.length ?? 0) +
    (archive?.securityWarnings.length ?? 0) +
    (archive?.stats.unsupportedModelCount ?? 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.zipImportTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4"
      onClick={() => {
        if (!isBusy) onClose();
      }}
    >
      <div
        className="flex w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#363b45] bg-[#1a1c20] shadow-2xl max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#30343d] px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <Archive className="h-4 w-4 shrink-0 text-[#e87a2e]" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#eceef2] truncate">
                {t.zipImportTitle} {archiveName ? `— ${archiveName}` : ''}
              </h2>
              {archiveSizeBytes > 0 && (
                <p className="text-[11px] font-mono text-[#8d94a2]">
                  {t.archiveSize}: {localizeFormattedBytes(archiveSizeBytes, lang)}
                  {archive
                    ? ` · ${t.uncompressedSize}: ${localizeFormattedBytes(archive.stats.totalUncompressedBytes, lang)}`
                    : ''}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            aria-label={t.close}
            disabled={isBusy}
            onClick={onClose}
            className="rounded p-1.5 text-[#9aa0ab] hover:bg-[#2a2e37] hover:text-[#eceef2] disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-3 text-xs text-[#c2c7d0]">
          {/* Progress Bar (analyzing / importing) */}
          {isBusy && (
            <div className="rounded-md border border-[#30343d] bg-[#14161a] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-medium text-[#eceef2]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#e87a2e]" />
                  {localizeEngineStage(progress?.stage, lang) || (phase === 'analyzing' ? t.analyzingArchive : t.importingModels)}
                </span>
                <span className="font-mono text-xs text-[#e87a2e] tabular-nums">
                  {progress?.percent ?? 0}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded bg-[#23262e]">
                <div
                  className="h-full bg-[#e87a2e] transition-all duration-150"
                  style={{ width: `${Math.max(4, Math.min(100, progress?.percent ?? 10))}%` }}
                />
              </div>
              {progress?.currentFile && (
                <p className="truncate font-mono text-[10.5px] text-[#7e8592]">
                  {progress.currentFile}
                </p>
              )}
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onCancelWork}
                  className="rounded border border-[#4a3434] bg-[#2a1f1f] px-3 py-1 text-[11px] font-medium text-[#ff9494] hover:bg-[#382525] cursor-pointer"
                >
                  {t.cancel}
                </button>
              </div>
            </div>
          )}

          {/* Error state */}
          {phase === 'error' && (
            <div className="rounded-md border border-[#ff6b6b]/40 bg-[#ff6b6b]/10 p-4 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-[#ff9494]">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                {t.zipOpenError}
              </div>
              <p className="text-[11.5px] leading-relaxed text-[#e8c6c6]">
                {errorMessage ? localizeEngineMessage(errorMessage, lang) : t.statusError}
              </p>
            </div>
          )}

          {/* Summary Metrics Grid */}
          {archive && !isBusy && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                <MetricCard label={t.metricTotalFiles} value={archive.stats.totalFiles} />
                <MetricCard
                  label={t.metricModels}
                  value={archive.stats.modelCount}
                  accent={archive.stats.supportedModelCount > 0 ? 'orange' : 'amber'}
                  sub={`${archive.stats.supportedModelCount} ${t.metricSupportedSuffix}`}
                />
                <MetricCard label={t.metricTextures} value={archive.stats.textureCount} accent="blue" />
                <MetricCard label={t.metricMaterials} value={archive.stats.materialCount} accent="green" />
                <MetricCard
                  label={t.metricUnsupported}
                  value={archive.stats.unsupportedFileCount + archive.stats.unsupportedModelCount}
                  accent={
                    archive.stats.unsupportedFileCount + archive.stats.unsupportedModelCount > 0
                      ? 'amber'
                      : 'default'
                  }
                />
                <MetricCard
                  label={t.metricMissing}
                  value={archive.stats.missingResourceCount}
                  accent={archive.stats.missingResourceCount > 0 ? 'red' : 'default'}
                />
              </div>

              {/* Security / Duplicate Warnings */}
              {(archive.securityWarnings.length > 0 || archive.duplicateGroups.length > 0) && (
                <div className="rounded border border-[#f4a261]/35 bg-[#f4a261]/10 p-2.5 space-y-1 text-[11px] text-[#ecd4be]">
                  {archive.securityWarnings.map((w, i) => (
                    <div key={`sec-${i}`} className="flex items-start gap-1.5">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#f4a261]" />
                      <span>{localizeEngineMessage(w, lang)}</span>
                    </div>
                  ))}
                  {archive.duplicateGroups.length > 0 && (
                    <div className="flex items-start gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#f4a261]" />
                      <span>
                        {t.duplicateWarning} ({archive.duplicateGroups.length})
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Blender Project Detected Banner */}
              {archive.blenderProject.detected && (
                <div className="rounded-md border border-[#e87a2e]/45 bg-[#e87a2e]/10 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-[#f3a063]">
                      <FileWarning className="h-4 w-4 shrink-0" />
                      {t.blenderDetectedTitle}
                    </div>
                    <span className="font-mono text-[10px] text-[#f3c49d]">
                      {archive.blenderProject.hasSourceFolder ? 'source/' : ''}
                      {archive.blenderProject.hasSourceFolder && archive.blenderProject.hasTexturesFolder
                        ? ' + '
                        : ''}
                      {archive.blenderProject.hasTexturesFolder ? 'textures/' : ''}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#e8d6c5]">
                    {t.blenderDetectedDesc}
                  </p>
                  <ol className="list-decimal list-inside space-y-0.5 text-[11px] text-[#e0cbb8] leading-relaxed">
                    {archive.blenderProject.guide.map((step, i) => (
                      <li key={i}>{localizeEngineMessage(step, lang)}</li>
                    ))}
                  </ol>
                  {archive.blenderProject.texturesInFolder.length > 0 && (
                    <p className="text-[10.5px] text-[#cbb6a3]">
                      {t.detectedExtTextures} ({archive.blenderProject.texturesInFolder.length}):{' '}
                      <span className="font-mono">
                        {archive.blenderProject.texturesInFolder.slice(0, 6).join(', ')}
                        {archive.blenderProject.texturesInFolder.length > 6 ? ' ...' : ''}
                      </span>
                    </p>
                  )}
                </div>
              )}

              {/* Import Completion Banner */}
              {phase === 'done' && importResult && (
                <div className="rounded-md border border-[#58c47d]/40 bg-[#58c47d]/10 p-3 space-y-1.5 text-[11.5px]">
                  <div className="font-semibold text-[#7ae09c]">
                    {t.importCompleted}: {importResult.totalImportedObjects} {t.objectsAdded}
                  </div>
                  <div className="space-y-1">
                    {importResult.modelResults.map((mr) => (
                      <div key={mr.modelPath} className="flex items-center justify-between gap-2 font-mono text-[10.5px]">
                        <span className="truncate text-[#d9e5dd]">{mr.modelPath}</span>
                        <span
                          className={
                            mr.status === 'imported'
                              ? 'text-[#7ae09c]'
                              : mr.status === 'unsupported'
                              ? 'text-[#f4a261]'
                              : 'text-[#ff9494]'
                          }
                        >
                          {mr.status === 'imported'
                            ? `${t.statusImported} (${mr.objectCount})`
                            : mr.status === 'unsupported'
                            ? t.statusUnsupported
                            : `${t.statusError}: ${mr.error ? localizeEngineMessage(mr.error, lang) : ''}`}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Navigation Tabs */}
              <div className="flex flex-wrap items-center gap-1 border-b border-[#2c3038] pb-2">
                <TabButton
                  active={tab === 'models'}
                  onClick={() => setTab('models')}
                  label={`${t.tabModels} (${archive.models.length})`}
                />
                <TabButton
                  active={tab === 'tree'}
                  onClick={() => setTab('tree')}
                  label={`${t.tabFolderTree} (${archive.stats.totalFiles})`}
                />
                <TabButton
                  active={tab === 'resources'}
                  onClick={() => setTab('resources')}
                  label={`${t.tabTexMtl} (${archive.stats.textureCount + archive.stats.materialCount})`}
                />
                <TabButton
                  active={tab === 'issues'}
                  onClick={() => setTab('issues')}
                  label={`${t.tabIssues} (${issueCount})`}
                />
              </div>

              {/* TAB: MODELS */}
              {tab === 'models' && (
                <div className="space-y-2">
                  {archive.models.length === 0 ? (
                    <div className="rounded border border-[#2c3038] bg-[#14161a] p-4 text-center text-[#8d94a2]">
                      {t.noModelsFound}
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-[11px] text-[#8d94a2]">
                        <span>{t.selectModelsHint}</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={supportedModels.length === 0}
                            onClick={onSelectAllSupported}
                            className="text-[#e87a2e] hover:underline disabled:opacity-40 cursor-pointer"
                          >
                            {t.selectAll}
                          </button>
                          <button
                            type="button"
                            onClick={onClearSelection}
                            className="text-[#9aa0ab] hover:underline cursor-pointer"
                          >
                            {t.clear}
                          </button>
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        {archive.models.map((m) => {
                          const checked = selectedSet.has(m.fullPath);
                          return (
                            <div
                              key={m.fullPath}
                              onClick={() => {
                                if (m.supported && !isBusy) onToggleModel(m.fullPath);
                              }}
                              className={`flex items-start gap-2.5 rounded-md border p-2.5 transition-colors ${
                                !m.supported
                                  ? 'border-[#3a332b] bg-[#1c1916] opacity-85 cursor-not-allowed'
                                  : checked
                                  ? 'border-[#e87a2e] bg-[#e87a2e]/10 cursor-pointer'
                                  : 'border-[#2c3038] bg-[#14161a] hover:border-[#424854] cursor-pointer'
                              }`}
                            >
                              <div className="mt-0.5 shrink-0">
                                {m.supported ? (
                                  checked ? (
                                    <CheckSquare className="h-4 w-4 text-[#e87a2e]" />
                                  ) : (
                                    <Square className="h-4 w-4 text-[#6f7683]" />
                                  )
                                ) : (
                                  <FileWarning className="h-4 w-4 text-[#f4a261]" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <Box className="h-3.5 w-3.5 shrink-0 text-[#9aa0ab]" />
                                    <span className="truncate font-mono text-[11.5px] font-medium text-[#eceef2]">
                                      {m.fullPath}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0 text-[10px] font-mono">
                                    <span className="text-[#8d94a2]">{localizeFormattedBytes(m.sizeBytes, lang)}</span>
                                    <span
                                      className={`rounded px-1.5 py-0.5 uppercase ${
                                        m.supported
                                          ? 'bg-[#25332a] text-[#7ae09c]'
                                          : 'bg-[#36281c] text-[#f4a261]'
                                      }`}
                                    >
                                      {m.supported ? m.ext.slice(1) : `${m.ext.slice(1)} · ${t.unsupportedTag}`}
                                    </span>
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] text-[#8d94a2]">
                                  {m.linkedMtlPaths.length > 0 && (
                                    <span className="text-[#7ae09c]">
                                      MTL: {m.linkedMtlPaths.join(', ')}
                                    </span>
                                  )}
                                  {m.linkedTexturePaths.length > 0 && (
                                    <span className="text-[#8ab8ff]">
                                      {t.metricTextures}: {m.linkedTexturePaths.length}
                                    </span>
                                  )}
                                  {m.linkedBufferPaths.length > 0 && (
                                    <span className="text-[#b5bcc8]">
                                      Buffer (.bin): {m.linkedBufferPaths.length}
                                    </span>
                                  )}
                                  {m.missingResources.length > 0 && (
                                    <span className="text-[#ff9494]">
                                      {t.missingLabel}: {m.missingResources.length} ({m.missingResources.map((r) => r.rawRef).slice(0, 3).join(', ')})
                                    </span>
                                  )}
                                </div>
                                {m.unsupportedReason && (
                                  <p className="text-[10.5px] text-[#e6c4a4] leading-relaxed">
                                    {localizeEngineMessage(m.unsupportedReason, lang)}
                                  </p>
                                )}
                                {m.warnings.length > 0 && (
                                  <div className="space-y-0.5">
                                    {m.warnings.map((w, wi) => (
                                      <p key={wi} className="text-[10.5px] text-[#d6be9c]">
                                        • {localizeEngineMessage(w, lang)}
                                      </p>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB: FOLDER TREE */}
              {tab === 'tree' && (
                <div className="rounded border border-[#2c3038] bg-[#14161a] divide-y divide-[#20232b] max-h-72 overflow-y-auto studio-scroll">
                  {archive.folders.length > 0 && (
                    <div className="px-2.5 py-1.5 text-[10.5px] text-[#8d94a2] flex items-center gap-1.5 bg-[#17191f]">
                      <FolderOpen className="h-3.5 w-3.5 text-[#e87a2e]" />
                      {archive.folders.length} {t.zipFoldersUnit} · {archive.stats.totalFiles} {t.zipFilesUnit}
                    </div>
                  )}
                  {sortedTreeEntries.map((e) => (
                    <div
                      key={e.fullPath}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="flex items-center gap-1.5 min-w-0 font-mono text-[#d6dae1]">
                        {e.dirPath ? (
                          <Folder className="h-3 w-3 shrink-0 text-[#6f7683]" />
                        ) : (
                          <Layers className="h-3 w-3 shrink-0 text-[#6f7683]" />
                        )}
                        <span className="truncate">{e.fullPath}</span>
                        {e.hasDuplicateName && (
                          <span className="shrink-0 text-[9.5px] text-[#f4a261]">{t.zipSameNameTag}</span>
                        )}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[#7e8592]">
                        {localizeFormattedBytes(e.uncompressedSize, lang)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* TAB: TEXTURES & MATERIALS */}
              {tab === 'resources' && (
                <div className="space-y-3">
                  <div>
                    <h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#eceef2]">
                      <Palette className="h-3.5 w-3.5 text-[#58c47d]" /> {t.metricMaterials} ({archive.materials.length})
                    </h3>
                    {archive.materials.length === 0 ? (
                      <p className="text-[11px] text-[#7e8592]">{t.noMaterials}</p>
                    ) : (
                      <div className="rounded border border-[#2c3038] bg-[#14161a] divide-y divide-[#20232b]">
                        {archive.materials.map((m) => (
                          <div key={m.fullPath} className="flex items-center justify-between px-2.5 py-1.5 font-mono text-[11px]">
                            <span className="truncate text-[#d6dae1]">{m.fullPath}</span>
                            <span className="text-[10px] text-[#7e8592]">{localizeFormattedBytes(m.uncompressedSize, lang)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#eceef2]">
                      <ImageIcon className="h-3.5 w-3.5 text-[#8ab8ff]" /> {t.metricTextures} ({archive.textures.length})
                    </h3>
                    {archive.textures.length === 0 ? (
                      <p className="text-[11px] text-[#7e8592]">{t.noTextures}</p>
                    ) : (
                      <div className="rounded border border-[#2c3038] bg-[#14161a] divide-y divide-[#20232b] max-h-56 overflow-y-auto studio-scroll">
                        {archive.textures.map((tEntry) => (
                          <div key={tEntry.fullPath} className="flex items-center justify-between gap-2 px-2.5 py-1.5 font-mono text-[11px]">
                            <span className="truncate text-[#d6dae1]">
                              {tEntry.fullPath}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              {tEntry.ext === '.hdr' && (
                                <button
                                  type="button"
                                  onClick={() => onLoadHdrFromZip(tEntry)}
                                  className="rounded bg-[#252932] px-2 py-0.5 text-[10px] font-sans text-[#8ab8ff] hover:bg-[#313744] cursor-pointer"
                                >
                                  {t.loadHdrEnv}
                                </button>
                              )}
                              <span className="text-[10px] text-[#7e8592]">{localizeFormattedBytes(tEntry.uncompressedSize, lang)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB: ISSUES (MISSING + UNSUPPORTED + DUPLICATES) */}
              {tab === 'issues' && (
                <div className="space-y-3">
                  <div>
                    <h3 className="mb-1.5 text-[11px] font-semibold text-[#ff9494]">
                      {t.metricMissing} ({archive.missingResources.length})
                    </h3>
                    {archive.missingResources.length === 0 ? (
                      <p className="text-[11px] text-[#7e8592]">{t.noMissing}</p>
                    ) : (
                      <div className="rounded border border-[#ff6b6b]/30 bg-[#1f1616] divide-y divide-[#2f2020] max-h-40 overflow-y-auto studio-scroll">
                        {archive.missingResources.map((r, i) => (
                          <div key={i} className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px]">
                            <span className="font-mono text-[#ffb3b3] truncate">{r.rawRef}</span>
                            <span className="shrink-0 font-mono text-[10px] text-[#b89292]">
                              {r.sourcePath}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {archive.duplicateGroups.length > 0 && (
                    <div>
                      <h3 className="mb-1.5 text-[11px] font-semibold text-[#f4a261]">
                        {t.duplicateWarning} ({archive.duplicateGroups.length})
                      </h3>
                      <div className="rounded border border-[#f4a261]/30 bg-[#1e1a15] divide-y divide-[#2e261d] max-h-40 overflow-y-auto studio-scroll">
                        {archive.duplicateGroups.map((g) => (
                          <div key={g.fileName} className="px-2.5 py-1.5 text-[10.5px]">
                            <div className="font-mono font-semibold text-[#f4a261]">{g.fileName}</div>
                            <div className="font-mono text-[#d6c2ae]">{g.paths.join(' · ')}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <h3 className="mb-1.5 text-[11px] font-semibold text-[#f4a261]">
                      {t.metricUnsupported} ({archive.unsupportedFiles.length})
                    </h3>
                    {archive.unsupportedFiles.length === 0 ? (
                      <p className="text-[11px] text-[#7e8592]">{t.noUnsupported}</p>
                    ) : (
                      <div className="rounded border border-[#2c3038] bg-[#14161a] divide-y divide-[#20232b] max-h-40 overflow-y-auto studio-scroll">
                        {archive.unsupportedFiles.map((u) => (
                          <div key={u.fullPath} className="flex items-center justify-between px-2.5 py-1.5 font-mono text-[10.5px]">
                            <span className="truncate text-[#b5bcc8]">{u.fullPath}</span>
                            <span className="text-[#7e8592]">{u.ext || 'file'}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#30343d] bg-[#16181d] px-4 py-2.5">
          <span className="text-[11px] text-[#8d94a2]">
            {archive && !isBusy
              ? `${selectedSupportedCount} / ${supportedModels.length} ${t.selectedSupportedModels}`
              : isBusy
              ? t.operationRunning
              : ''}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={onClose}
              className="rounded border border-[#3a3f4a] bg-[#23262d] px-3 py-1.5 text-[11.5px] font-medium text-[#eceef2] hover:bg-[#2d323b] disabled:opacity-40 cursor-pointer"
            >
              {phase === 'done' ? t.close : t.cancel}
            </button>
            {archive && phase === 'ready' && supportedModels.length > 0 && (
              <button
                type="button"
                disabled={selectedSupportedCount === 0}
                onClick={onConfirmImport}
                className="flex items-center gap-1.5 rounded bg-[#e87a2e] px-3.5 py-1.5 text-[11.5px] font-semibold text-[#111215] hover:bg-[#f28b42] disabled:opacity-40 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> {t.importSelectedBtn} ({selectedSupportedCount})
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface MetricCardProps {
  label: string;
  value: number;
  sub?: string;
  accent?: 'default' | 'orange' | 'blue' | 'green' | 'amber' | 'red';
}

const MetricCard: React.FC<MetricCardProps> = ({ label, value, sub, accent = 'default' }) => {
  const colorMap: Record<NonNullable<MetricCardProps['accent']>, string> = {
    default: 'text-[#eceef2]',
    orange: 'text-[#e87a2e]',
    blue: 'text-[#8ab8ff]',
    green: 'text-[#7ae09c]',
    amber: 'text-[#f4a261]',
    red: 'text-[#ff9494]',
  };
  return (
    <div className="rounded border border-[#2c3038] bg-[#14161a] px-2.5 py-2">
      <div className="text-[10px] text-[#7e8592] truncate">{label}</div>
      <div className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${colorMap[accent]}`}>
        {value}
      </div>
      {sub && <div className="text-[9.5px] text-[#8d94a2]">{sub}</div>}
    </div>
  );
};

const TabButton: React.FC<{ active: boolean; onClick: () => void; label: string }> = ({
  active,
  onClick,
  label,
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
      active
        ? 'bg-[#e87a2e] text-[#111215]'
        : 'text-[#a6adb9] hover:bg-[#23262d] hover:text-[#eceef2]'
    }`}
  >
    {label}
  </button>
);
