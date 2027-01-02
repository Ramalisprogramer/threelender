/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Eye,
  Plus,
  Redo2,
  Undo2,
} from 'lucide-react';
import { useI18n } from './i18n';
import { localizeEntityName, localizeLightKind, localizePrimitive } from './i18n/names';
import { localizeEngineMessage } from './i18n/engineStrings';
import { localizeGeneratedCodeComments } from './i18n/codeComments';
import { getCodeBuilderStrings } from './i18n/codeBuilderStrings';
import { getPanelStrings } from './i18n/panelStrings';
import { getGraphStrings } from './i18n/graphStrings';
import { getRenderVideoStrings } from './i18n/renderVideoStrings';
import { getTsImportStrings } from './i18n/tsImportStrings';
import { getOutlinerGroupStrings } from './i18n/outlinerGroupStrings';
import type {
  BezierControlPoints,
  KeyframeEasingType,
  CameraPreset,
  CustomGeometryData,
  EditSubMode,
  EditorMode,
  InspectorTab,
  LightKind,
  MaterialConfig,
  MeshStats,
  ModifierConfig,
  ModifierType,
  PrimitiveKind,
  SceneDocument,
  SceneLightData,
  SceneObjectData,
  ScenePresetId,
  SculptBrushType,
  ShadingMode,
  TransformSpace,
  TransformTool,
  Vec3,
  WorldSettings,
} from './types/studio';
import {
  cloneSceneDocument,
  computeRangeSelection,
  createDefaultModifier,
  createDefaultScene,
  createObjectGroup,
  createPresetScene,
  createSceneObject,
  deleteObjectGroup,
  deserializeScene,
  duplicateObject,
  generateId,
  getGroupMemberObjectIds,
  getOutermostWhollySelectedGroupIds,
  HistoryManager,
  type HistoryPushOptions,
  moveKeyframeToFrame,
  PRIMITIVE_LABELS,
  pruneEmptyGroups,
  renameObjectGroup,
  serializeScene,
  setGroupVisibility,
  STORAGE_KEY,
  toggleGroupCollapsed,
  ungroupObjects,
  upsertCameraKeyframe,
  upsertKeyframe,
} from './engine/sceneModel';
import { startThreelenderMcpBridge } from './engine/mcpBridge';
import {
  applySmoothModifier,
  computeGroundOffsetY,
  deleteFaces,
  extractUniqueVertices,
  extrudeFaces,
  flipNormals,
  getPrimitiveBottomOffset,
  insetFaces,
  moveVertexCluster,
  serializeGeometryData,
  subdivideGeometry,
} from './engine/geometryOps';
import {
  exportBinaryFile,
  exportDataUrl,
  exportSceneTo3DS,
  exportSceneToDXF,
  exportSceneToGLB,
  exportSceneToOBJ,
  exportSceneToOBJWithMTL,
  exportSceneToSTL,
  exportTextFile,
  importModelFileWithReport,
  importThreeJsJsonObject,
} from './engine/exporters';
import {
  decodeTlndr,
  encodeTlndr,
  TLNDR_EXTENSION,
  type TlndrEncodeResult,
  type TlndrOptimizationLevel,
} from './engine/tlndrFormat';
import { TlndrExportModal } from './components/TlndrExportModal';
import {
  clearRecents,
  loadRecents,
  loadRecentTlndrBlob,
  recordRecent,
  saveRecentTlndrBlob,
  type RecentProjectEntry,
} from './engine/recents';
import { getFeatureStrings } from './i18n/featureStrings';
import {
  isSupportedAudioFile,
  MAX_AUDIO_FILE_BYTES,
  readAudioDuration,
  SceneAudioEngine,
  SUPPORTED_AUDIO_ACCEPT,
} from './engine/audioEngine';
import {
  inspectC4DFile,
  parseMTLText,
  type C4DInspectionReport,
} from './engine/cadFormats';
import {
  convertDataUrlToTextureFormat,
  parseHDRBuffer,
  parsePSDBuffer,
  readImageTextureFile,
  type ParsedPSDResult,
} from './engine/textureFormats';
import {
  generateThreeJsCode,
  generateThreeJsJSON,
  IMPORT_ACCEPT_ATTR,
  isSupportedImportFile,
  isThreeJsObjectJson,
  sanitizeIdentifier,
  type ThreeJsExportEntry,
  type ThreeJsOutputMode,
} from './engine/threejsConverter';
import {
  OPTIMIZATION_PRESETS,
  optimizeScene,
  type OptimizationMode,
  type OptimizationSettings,
} from './engine/geometryOptimizer';
import {
  runSuperOptimization,
  type SuperOptimizationProgress,
  type SuperOptimizationResult,
} from './engine/superOptimizer';
import { buildSceneAnimationClip } from './engine/animationExport';
import { CodeShapeSandboxClient } from './engine/codeShapeSandbox';
import {
  convertCodeShapeToSceneObjects,
  disposeObject3DTree,
} from './engine/codeShapeRunner';
import {
  applyExtractedKeyframes,
  prepareThreeJsTypeScript,
} from './engine/tsImporter';
import {
  renderSequenceToVideo,
  type VideoRenderOptions,
  type VideoRenderProgress,
  type VideoRenderResult,
} from './engine/videoRenderer';
import { Viewport3D, type ViewportHandle } from './components/Viewport3D';
import { TopBar } from './components/TopBar';
import { ToolShelf } from './components/ToolShelf';
import { ShapeLibraryPanel, SHAPE_DRAG_MIME } from './components/ShapeLibraryPanel';
import { InspectorPanel } from './components/InspectorPanel';
import { TimelineBar, type TimelineTrackMode } from './components/TimelineBar';
import { RenderModal, ShortcutsModal, ThreeJSExportModal } from './components/Modals';
import { OptimizationModal, type SuperModalSettings } from './components/OptimizationModal';
import { FormatInfoModal } from './components/FormatInfoModal';
import { ZipImportModal } from './components/ZipImportModal';
import { ZipExportModal } from './components/ZipExportModal';
import { ThreeJsCodeModal } from './components/ThreeJsCodeModal';
import {
  analyzeZipArchive,
  exportSceneToZipBlob,
  importModelsFromZip,
  triggerZipDownload,
  ZipImportError,
  type AnalyzedZipArchive,
  type ZipExportOptions,
  type ZipFileEntry,
  type ZipImportExecutionResult,
  type ZipProgressEvent,
} from './engine/zipArchive';
import { getLocalizedFileStem, resolveExportStem } from './i18n/outputFileName';

function loadInitialScene(): SceneDocument {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = deserializeScene(raw);
      if (parsed) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return createDefaultScene();
}

export default function App() {
  const { lang, t } = useI18n();
  const viewportRef = useRef<ViewportHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const audioEngineRef = useRef<SceneAudioEngine | null>(null);
  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const textureInputRef = useRef<HTMLInputElement | null>(null);
  const hdrInputRef = useRef<HTMLInputElement | null>(null);
  const skyInputRef = useRef<HTMLInputElement | null>(null);
  const textureTargetIdRef = useRef<string | null>(null);
  const zipAbortRef = useRef<AbortController | null>(null);
  const historyRef = useRef<HistoryManager<SceneDocument>>(new HistoryManager(40));
  const pendingDragSnapshotRef = useRef<SceneDocument | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const initialSceneRef = useRef<SceneDocument | null>(null);
  if (!initialSceneRef.current) {
    initialSceneRef.current = loadInitialScene();
  }
  const [sceneDoc, setSceneDoc] = useState<SceneDocument>(() => initialSceneRef.current!);
  const sceneDocRef = useRef<SceneDocument>(sceneDoc);
  sceneDocRef.current = sceneDoc;
  const [selectedIdsRaw, setSelectedIds] = useState<string[]>(() => {
    const init = initialSceneRef.current!;
    const initial = init.objects.length > 1 ? init.objects[1].id : init.objects[0]?.id ?? null;
    return initial ? [initial] : [];
  });
  const selectedIds = useMemo(() => {
    const existing = new Set(sceneDoc.objects.map((o) => o.id));
    return selectedIdsRaw.filter((id) => existing.has(id));
  }, [sceneDoc.objects, selectedIdsRaw]);
  const selectedId = selectedIds[0] ?? null;
  const outlinerAnchorIdRef = useRef<string | null>(selectedIds[0] ?? null);
  const outlinerAnchorGroupIdRef = useRef<string | null>(null);
  const selectedIdsRef = useRef<string[]>(selectedIds);
  selectedIdsRef.current = selectedIds;
  const setSelectedId = useCallback((id: string | null) => {
    outlinerAnchorIdRef.current = id;
    outlinerAnchorGroupIdRef.current = null;
    setSelectedIds(id ? [id] : []);
  }, []);
  const handleSelectObject = useCallback(
    (id: string | null, additive = false, range = false, orderedIds?: string[]) => {
      if (range && id && orderedIds && orderedIds.length > 0) {
        const anchorGroup = outlinerAnchorGroupIdRef.current;
        const anchor = outlinerAnchorIdRef.current ?? selectedIdsRef.current[0] ?? id;
        const anchorSpanIds = anchorGroup
          ? getGroupMemberObjectIds(sceneDocRef.current, anchorGroup)
          : [anchor];
        const targetIdx = orderedIds.indexOf(id);
        const anchorIndices = anchorSpanIds
          .map((aid) => orderedIds.indexOf(aid))
          .filter((idx) => idx >= 0);
        if (targetIdx >= 0 && anchorIndices.length > 0) {
          const start = Math.min(targetIdx, ...anchorIndices);
          const end = Math.max(targetIdx, ...anchorIndices);
          const rangeIds = orderedIds.slice(start, end + 1);
          setSelectedIds((prev) => {
            if (!additive) return rangeIds;
            const merged = new Set(prev);
            for (const rid of rangeIds) merged.add(rid);
            return Array.from(merged);
          });
        } else {
          setSelectedIds((prev) =>
            computeRangeSelection(orderedIds, anchor, id, prev, additive)
          );
        }
        if (!outlinerAnchorIdRef.current) outlinerAnchorIdRef.current = anchor;
        setSelectedFaces([]);
        setSelectedVertexIndex(null);
        return;
      }
      if (!additive) {
        outlinerAnchorIdRef.current = id;
        outlinerAnchorGroupIdRef.current = null;
        setSelectedIds(id ? [id] : []);
        setSelectedFaces([]);
        setSelectedVertexIndex(null);
        return;
      }
      if (!id) return;
      outlinerAnchorIdRef.current = id;
      outlinerAnchorGroupIdRef.current = null;
      setSelectedIds((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
      );
      setSelectedFaces([]);
      setSelectedVertexIndex(null);
    },
    []
  );
  const [selectedLightId, setSelectedLightId] = useState<string | null>('light_key');
  const [mode, setMode] = useState<EditorMode>('object');
  const [editSubMode, setEditSubMode] = useState<EditSubMode>('face');
  const [tool, setTool] = useState<TransformTool>('translate');
  const [space, setSpace] = useState<TransformSpace>('world');
  const [shading, setShading] = useState<ShadingMode>('material');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('object');

  const [sculptBrush, setSculptBrush] = useState<SculptBrushType>('draw');
  const [sculptRadius, setSculptRadius] = useState<number>(0.42);
  const [sculptStrength, setSculptStrength] = useState<number>(0.65);

  const [selectedFaces, setSelectedFaces] = useState<number[]>([]);
  const [selectedVertexIndex, setSelectedVertexIndex] = useState<number | null>(null);
  const [selectedVertexPos, setSelectedVertexPos] = useState<Vec3 | null>(null);

  const [currentFrame, setCurrentFrame] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const currentFrameRef = useRef<number>(currentFrame);
  currentFrameRef.current = currentFrame;
  const isPlayingRef = useRef<boolean>(isPlaying);
  isPlayingRef.current = isPlaying;
  const portraitMediaQuery = '(max-width: 767px), ((orientation: portrait) and (max-width: 900px))';
  const [isPortraitCompact, setIsPortraitCompact] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia(portraitMediaQuery).matches;
  });
  const [timelineCollapsed, setTimelineCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia(portraitMediaQuery).matches;
  });
  const [graphOpen, setGraphOpen] = useState<boolean>(false);
  const [timelineTrack, setTimelineTrack] = useState<TimelineTrackMode>('object');
  const [zenMode, setZenMode] = useState<boolean>(false);
  const [toolsOpen, setToolsOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true;
    return !window.matchMedia(portraitMediaQuery).matches;
  });
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true;
    return !window.matchMedia(portraitMediaQuery).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia(portraitMediaQuery);
    const onChange = (e: MediaQueryListEvent) => {
      setIsPortraitCompact(e.matches);
      if (e.matches) {
        // Auto-collapse panels when entering portrait so the 3D scene stays spacious
        setToolsOpen(false);
        setInspectorOpen(false);
        setTimelineCollapsed(true);
      } else {
        // Restore docked studio layout when rotating back to landscape/desktop
        setToolsOpen(true);
        setInspectorOpen(true);
        setTimelineCollapsed(false);
      }
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const [sceneStats, setSceneStats] = useState<MeshStats>({ vertices: 0, triangles: 0, edges: 0 });
  const [selectedStats, setSelectedStats] = useState<MeshStats | null>(null);

  const [renderImageUrl, setRenderImageUrl] = useState<string | null>(null);
  const [videoRendering, setVideoRendering] = useState<boolean>(false);
  const [videoProgress, setVideoProgress] = useState<VideoRenderProgress | null>(null);
  const [videoResult, setVideoResult] = useState<VideoRenderResult | null>(null);
  const videoAbortRef = useRef<AbortController | null>(null);
  const videoResultUrlRef = useRef<string | null>(null);
  useEffect(() => {
    videoResultUrlRef.current = videoResult?.url ?? null;
  }, [videoResult]);
  useEffect(() => {
    return () => {
      videoAbortRef.current?.abort();
      if (videoResultUrlRef.current) {
        URL.revokeObjectURL(videoResultUrlRef.current);
      }
    };
  }, []);
  const [threeExportOpen, setThreeExportOpen] = useState<boolean>(false);
  const [threeExportMode, setThreeExportMode] = useState<ThreeJsOutputMode>('js');
  const [threeExportScope, setThreeExportScope] = useState<'scene' | 'selected'>('scene');
  const [threeExportIncludeLights, setThreeExportIncludeLights] = useState<boolean>(true);
  const [threeExportIncludeKeyframes, setThreeExportIncludeKeyframes] = useState<boolean>(true);
  const [threeExportUseMathOptimize, setThreeExportUseMathOptimize] = useState<boolean>(true);
  const [optimizerOpen, setOptimizerOpen] = useState<boolean>(false);
  const [optMode, setOptMode] = useState<OptimizationMode>('balanced');
  const [optCustomSettings, setOptCustomSettings] = useState<OptimizationSettings>({
    ...OPTIMIZATION_PRESETS.balanced,
  });
  // Independent Super Optimasiya state
  const [superModeActive, setSuperModeActive] = useState<boolean>(false);
  const [superRunning, setSuperRunning] = useState<boolean>(false);
  const [superProgress, setSuperProgress] = useState<SuperOptimizationProgress | null>(null);
  const [superResult, setSuperResult] = useState<SuperOptimizationResult | null>(null);
  const [superBackupDoc, setSuperBackupDoc] = useState<SceneDocument | null>(null);
  const [superApplied, setSuperApplied] = useState<boolean>(false);
  const [superSettings, setSuperSettings] = useState<SuperModalSettings>({
    errorTolerance: 0.02,
    enableQuantizedMesh: true,
    enableContourSimplify: true,
    enableCompactCode: true,
  });
  const superSettingsRef = useRef<SuperModalSettings>(superSettings);
  superSettingsRef.current = superSettings;
  const superTimerRef = useRef<number | null>(null);
  // Additional format modal & HDR state
  const [c4dReport, setC4dReport] = useState<C4DInspectionReport | null>(null);
  const [psdReport, setPsdReport] = useState<ParsedPSDResult | null>(null);
  const [hdrEnvTexture, setHdrEnvTexture] = useState<THREE.DataTexture | null>(null);
  const [customSkyTexture, setCustomSkyTexture] = useState<THREE.DataTexture | null>(null);
  const [shapesOpen, setShapesOpen] = useState<boolean>(false);
  const [draggingShapeKind, setDraggingShapeKind] = useState<PrimitiveKind | null>(null);
  const [shapeDropPos, setShapeDropPos] = useState<Vec3 | null>(null);
  // ZIP archive import / export state
  const [zipModalOpen, setZipModalOpen] = useState<boolean>(false);
  const [zipPhase, setZipPhase] = useState<'idle' | 'analyzing' | 'ready' | 'importing' | 'done' | 'error'>('idle');
  const [zipArchiveName, setZipArchiveName] = useState<string | null>(null);
  const [zipArchiveSize, setZipArchiveSize] = useState<number>(0);
  const [zipProgress, setZipProgress] = useState<ZipProgressEvent | null>(null);
  const [zipError, setZipError] = useState<string | null>(null);
  const [zipArchive, setZipArchive] = useState<AnalyzedZipArchive | null>(null);
  const [zipSelectedPaths, setZipSelectedPaths] = useState<string[]>([]);
  const [zipImportResult, setZipImportResult] = useState<ZipImportExecutionResult | null>(null);
  const [zipExportOpen, setZipExportOpen] = useState<boolean>(false);
  const [zipExporting, setZipExporting] = useState<boolean>(false);
  const [tlndrExportOpen, setTlndrExportOpen] = useState<boolean>(false);
  const [recents, setRecents] = useState<RecentProjectEntry[]>(() => loadRecents());
  const [codeBuilderOpen, setCodeBuilderOpen] = useState<boolean>(false);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const dragDepthRef = useRef<number>(0);
  const [helpOpen, setHelpOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);
  const [, forceHistoryTick] = useState(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Persist to localStorage whenever sceneDoc changes
  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, serializeScene(sceneDoc));
      } catch {
        // storage quota full for huge sculpted meshes — silent fallback
      }
    }, 350);
    return () => window.clearTimeout(id);
  }, [sceneDoc]);

  const commitScene = useCallback(
    (
      updater: (prev: SceneDocument) => SceneDocument,
      recordHistory = true,
      historyOptions?: HistoryPushOptions & { snapshotOverride?: SceneDocument | null }
    ) => {
      const prev = sceneDocRef.current;
      const next = updater(prev);
      if (next === prev) return;
      if (recordHistory) {
        const snapshot = historyOptions?.snapshotOverride ?? cloneSceneDocument(prev);
        historyRef.current.push(snapshot, historyOptions);
        forceHistoryTick((t) => t + 1);
      }
      sceneDocRef.current = next;
      setSceneDoc(next);
    },
    []
  );

  // Load any supported 3D file (.tlndr, .glb, .gltf, .obj, .stl, .ply, .fbx, .dae, .3ds, .dxf)
  // passed via OS file association / command line when running inside Tauri desktop app
  useEffect(() => {
    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
    let cancelled = false;
    void import('@tauri-apps/api/core')
      .then(({ invoke }) =>
        invoke<{
          name: string;
          bytes: number[];
          companions?: { name: string; bytes: number[] }[];
        } | null>('take_startup_file')
      )
      .then(async (payload) => {
        if (cancelled || !payload || !Array.isArray(payload.bytes) || payload.bytes.length === 0) {
          return;
        }
        const raw = new Uint8Array(payload.bytes);
        const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
        const lower = payload.name.toLowerCase();

        if (lower.endsWith(TLNDR_EXTENSION)) {
          if (payload.bytes.length < 12) return;
          const decoded = await decodeTlndr(ab);
          if (cancelled) return;
          pendingDragSnapshotRef.current = null;
          historyRef.current.clear();
          forceHistoryTick((tick) => tick + 1);
          sceneDocRef.current = decoded.doc;
          setSceneDoc(decoded.doc);
          setCurrentFrame(decoded.doc.startFrame);
          setIsPlaying(false);
          setSelectedId(decoded.doc.objects[0]?.id ?? null);
          setMode('object');
          if (decoded.camera) {
            const cam = decoded.camera;
            window.setTimeout(() => {
              viewportRef.current?.applyCameraState(cam.position, cam.target, cam.fov);
            }, 80);
          }
          const kb = (decoded.stats.compressedBytes / 1024).toFixed(1);
          const rec = recordRecent({
            name: decoded.doc.name,
            fileName: payload.name,
            kind: 'tlndr',
            objectCount: decoded.doc.objects.length,
            sizeBytes: decoded.stats.compressedBytes,
          });
          setRecents(rec.updated);
          void saveRecentTlndrBlob(rec.activeId, ab);
          showToast(
            lang === 'az'
              ? `${payload.name} yükləndi (${decoded.doc.objects.length} obyekt · ${kb} KB)`
              : `${payload.name} loaded (${decoded.doc.objects.length} objects · ${kb} KB)`
          );
          return;
        }

        const mainFile = new File([ab], payload.name);
        const companionFiles = Array.isArray(payload.companions)
          ? payload.companions.map((c) => {
              const cRaw = new Uint8Array(c.bytes);
              const cAb = cRaw.buffer.slice(cRaw.byteOffset, cRaw.byteOffset + cRaw.byteLength);
              return new File([cAb], c.name);
            })
          : [];

        const report = await importModelFileWithReport(mainFile, companionFiles);
        if (cancelled) return;
        if (report.objects.length === 0) {
          showToast(
            report.warnings[0]
              ? localizeEngineMessage(report.warnings[0], lang)
              : t.toastNoMeshInFile
          );
          return;
        }
        commitScene((prev) => ({
          ...prev,
          objects: [...prev.objects, ...report.objects],
        }));
        setSelectedId(report.objects[0].id);
        setMode('object');
        const warnSuffix =
          report.warnings.length > 0
            ? ` · ${localizeEngineMessage(report.warnings[0], lang)}`
            : '';
        showToast(
          `${report.format}: ${payload.name} (${report.objects.length} ${t.objectsAdded})${warnSuffix}`
        );
      })
      .catch(() => {
        // Ignore if not running inside desktop shell or startup file is invalid
      });
    return () => {
      cancelled = true;
    };
  }, [commitScene, lang, setSelectedId, showToast, t.objectsAdded, t.toastNoMeshInFile]);

  const handleUndo = useCallback(() => {
    pendingDragSnapshotRef.current = null;
    const prev = sceneDocRef.current;
    const restored = historyRef.current.undo(cloneSceneDocument(prev));
    if (!restored) return;
    sceneDocRef.current = restored;
    setSceneDoc(restored);
    forceHistoryTick((t) => t + 1);
    showToast(t.toastUndo);
  }, [showToast, t.toastUndo]);

  const handleRedo = useCallback(() => {
    pendingDragSnapshotRef.current = null;
    const prev = sceneDocRef.current;
    const restored = historyRef.current.redo(cloneSceneDocument(prev));
    if (!restored) return;
    sceneDocRef.current = restored;
    setSceneDoc(restored);
    forceHistoryTick((t) => t + 1);
    showToast(t.toastRedo);
  }, [showToast, t.toastRedo]);

  const handleSetMode = useCallback(
    (nextMode: EditorMode) => {
      if (nextMode !== 'object' && !selectedId) {
        showToast(t.toastSelectObjectFirst);
        return;
      }
      setMode(nextMode);
      setSelectedFaces([]);
      setSelectedVertexIndex(null);
      setSelectedVertexPos(null);
    },
    [selectedId, showToast, t.toastSelectObjectFirst]
  );

  const handleAddPrimitiveAt = useCallback(
    (kind: PrimitiveKind, position?: Vec3) => {
      const existingCount = sceneDocRef.current.objects.filter((o) => o.kind === kind).length;
      const offset = (existingCount % 5) * 0.45;
      const defaultY = Number(getPrimitiveBottomOffset(kind).toFixed(3));
      const finalPos: Vec3 = position
        ? [position[0], position[1], position[2]]
        : [offset, defaultY, offset * 0.6];
      const obj = createSceneObject(kind, {
        name:
          existingCount > 0
            ? `${PRIMITIVE_LABELS[kind]} ${existingCount + 1}`
            : PRIMITIVE_LABELS[kind],
        position: finalPos,
      });
      commitScene((prev) => ({
        ...prev,
        objects: [...prev.objects, obj],
      }));
      setSelectedId(obj.id);
      setMode('object');
      setSelectedFaces([]);
      setSelectedVertexIndex(null);
      showToast(
        `${localizePrimitive(kind, lang)}${existingCount > 0 ? ` ${existingCount + 1}` : ''} +`
      );
    },
    [commitScene, lang, setSelectedId, showToast]
  );

  const handleAddPrimitive = useCallback(
    (kind: PrimitiveKind) => {
      handleAddPrimitiveAt(kind);
    },
    [handleAddPrimitiveAt]
  );

  const handleAddCodeObjects = useCallback(
    (objs: SceneObjectData[], label: string) => {
      if (objs.length === 0) return;
      commitScene((prev) => ({
        ...prev,
        objects: [...prev.objects, ...objs],
      }));
      setSelectedId(objs[0].id);
      setMode('object');
      setSelectedFaces([]);
      setSelectedVertexIndex(null);
      setSelectedVertexPos(null);
      setCodeBuilderOpen(false);
      showToast(`${getCodeBuilderStrings(lang).addedToast}: ${label}`);
    },
    [commitScene, lang, showToast]
  );

  const handleAddLight = useCallback(
    (kind: LightKind) => {
      const labels: Record<LightKind, string> = {
        directional: 'İstiqamətli İşıq',
        point: 'Nöqtəvi İşıq',
        spot: 'Projektor İşığı',
      };
      const newLight: SceneLightData = {
        id: generateId('light'),
        name: `${labels[kind]} ${sceneDoc.lights.length + 1}`,
        kind,
        color: '#fff0d6',
        intensity: kind === 'directional' ? 1.8 : 18,
        position: [3.5, 5.5, 3.5],
        target: [0, 0.5, 0],
        visible: true,
        castShadow: false,
        angle: Math.PI / 4,
        penumbra: 0.5,
      };
      commitScene((prev) => ({
        ...prev,
        lights: [...prev.lights, newLight],
      }));
      setSelectedLightId(newLight.id);
      setInspectorTab('world');
      showToast(`${localizeLightKind(kind, lang)} ${sceneDoc.lights.length + 1} +`);
    },
    [commitScene, lang, sceneDoc.lights.length, showToast]
  );

  const handleDeleteObject = useCallback(
    (id: string) => {
      commitScene((prev) =>
        pruneEmptyGroups({
          ...prev,
          objects: prev.objects.filter((o) => o.id !== id),
        })
      );
      setSelectedIds((prev) => {
        const next = prev.filter((item) => item !== id);
        if (next.length === 0 && prev.length > 0) {
          setMode('object');
          setSelectedFaces([]);
          setSelectedVertexIndex(null);
        }
        return next;
      });
      showToast(t.toastDeleted);
    },
    [commitScene, showToast, t.toastDeleted]
  );

  const handleDeleteSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const toRemove = new Set(selectedIds);
    commitScene((prev) =>
      pruneEmptyGroups({
        ...prev,
        objects: prev.objects.filter((o) => !toRemove.has(o.id)),
      })
    );
    setSelectedIds([]);
    setMode('object');
    setSelectedFaces([]);
    setSelectedVertexIndex(null);
    showToast(selectedIds.length > 1 ? `${t.toastDeleted} (${selectedIds.length})` : t.toastDeleted);
  }, [commitScene, selectedIds, showToast, t.toastDeleted]);

  const handleGroupSelected = useCallback(() => {
    const canWrapGroup =
      getOutermostWhollySelectedGroupIds(sceneDocRef.current, selectedIds).length > 0;
    if (selectedIds.length < 2 && !canWrapGroup) return;
    const gs = getOutlinerGroupStrings(lang);
    const nextIndex = (sceneDocRef.current.groups?.length ?? 0) + 1;
    let created = false;
    commitScene((prev) => {
      const res = createObjectGroup(prev, selectedIds, `${gs.groupDefaultPrefix} ${nextIndex}`);
      created = Boolean(res.groupId);
      return res.doc;
    });
    if (created) showToast(gs.groupCreatedToast);
  }, [commitScene, lang, selectedIds, showToast]);

  const handleUngroupSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const hasGrouped = sceneDocRef.current.objects.some(
      (o) => selectedIds.includes(o.id) && Boolean(o.groupId)
    );
    if (!hasGrouped) return;
    commitScene((prev) => ungroupObjects(prev, selectedIds));
    showToast(getOutlinerGroupStrings(lang).groupUngroupedToast);
  }, [commitScene, lang, selectedIds, showToast]);

  const handleSelectGroup = useCallback(
    (groupId: string, additive = false, range = false, orderedIds?: string[]) => {
      const memberIds = getGroupMemberObjectIds(sceneDocRef.current, groupId);
      if (memberIds.length === 0) return;
      setSelectedFaces([]);
      setSelectedVertexIndex(null);

      if (range && orderedIds && orderedIds.length > 0) {
        const anchorGroup = outlinerAnchorGroupIdRef.current;
        const anchorObj = outlinerAnchorIdRef.current ?? selectedIdsRef.current[0] ?? memberIds[0];
        const anchorSpanIds = anchorGroup
          ? getGroupMemberObjectIds(sceneDocRef.current, anchorGroup)
          : [anchorObj];
        const targetIndices = memberIds
          .map((mid) => orderedIds.indexOf(mid))
          .filter((idx) => idx >= 0);
        const anchorIndices = anchorSpanIds
          .map((aid) => orderedIds.indexOf(aid))
          .filter((idx) => idx >= 0);

        if (targetIndices.length > 0 && anchorIndices.length > 0) {
          const start = Math.min(...anchorIndices, ...targetIndices);
          const end = Math.max(...anchorIndices, ...targetIndices);
          const rangeIds = orderedIds.slice(start, end + 1);
          setSelectedIds((prev) => {
            if (!additive) return rangeIds;
            const merged = new Set(prev);
            for (const rid of rangeIds) merged.add(rid);
            return Array.from(merged);
          });
          return;
        }
      }

      outlinerAnchorGroupIdRef.current = groupId;
      outlinerAnchorIdRef.current = memberIds[0];
      if (!additive) {
        setSelectedIds(memberIds);
        return;
      }
      setSelectedIds((prev) => {
        const prevSet = new Set(prev);
        const allIncluded = memberIds.every((id) => prevSet.has(id));
        if (allIncluded) {
          const removeSet = new Set(memberIds);
          return prev.filter((id) => !removeSet.has(id));
        }
        for (const id of memberIds) prevSet.add(id);
        return Array.from(prevSet);
      });
    },
    []
  );

  const handleToggleGroupCollapsed = useCallback(
    (groupId: string) => {
      commitScene((prev) => toggleGroupCollapsed(prev, groupId), false);
    },
    [commitScene]
  );

  const handleToggleGroupVisible = useCallback(
    (groupId: string) => {
      commitScene((prev) => setGroupVisibility(prev, groupId));
    },
    [commitScene]
  );

  const handleRenameGroup = useCallback(
    (groupId: string, name: string) => {
      commitScene((prev) => renameObjectGroup(prev, groupId, name));
    },
    [commitScene]
  );

  const handleUngroupById = useCallback(
    (groupId: string) => {
      commitScene((prev) => ungroupObjects(prev, groupId));
      showToast(getOutlinerGroupStrings(lang).groupUngroupedToast);
    },
    [commitScene, lang, showToast]
  );

  const handleDeleteGroup = useCallback(
    (groupId: string) => {
      const memberSet = new Set(getGroupMemberObjectIds(sceneDocRef.current, groupId));
      commitScene((prev) => deleteObjectGroup(prev, groupId));
      setSelectedIds((prev) => prev.filter((id) => !memberSet.has(id)));
      showToast(getOutlinerGroupStrings(lang).groupDeletedToast);
    },
    [commitScene, lang, showToast]
  );

  // Connect Threelender MCP bridge in dev server OR Tauri v2 desktop app so external AI/MCP tools can control scene, grouping, and animation
  useEffect(() => {
    const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
    if (!import.meta.env.DEV && !isTauri) return;
    return startThreelenderMcpBridge(
      () => sceneDocRef.current,
      (updater) => {
        commitScene((prev) => (typeof updater === 'function' ? updater(prev) : updater));
      },
      (ids) => {
        outlinerAnchorIdRef.current = ids[0] ?? null;
        setSelectedIds(ids);
        setSelectedFaces([]);
        setSelectedVertexIndex(null);
      },
      {
        getTimeline: () => ({
          currentFrame: currentFrameRef.current,
          isPlaying: isPlayingRef.current,
        }),
        setTimeline: (patch) => {
          if (typeof patch.currentFrame === 'number') {
            setCurrentFrame(patch.currentFrame);
          }
          if (typeof patch.isPlaying === 'boolean') {
            setIsPlaying(patch.isPlaying);
          }
        },
        getSelectedIds: () => selectedIdsRef.current,
      }
    );
  }, [commitScene]);

  const handleDuplicateObject = useCallback(
    (id: string) => {
      const source = sceneDoc.objects.find((o) => o.id === id);
      if (!source) return;
      const copy = duplicateObject(source);
      commitScene((prev) => ({
        ...prev,
        objects: [...prev.objects, copy],
      }));
      setSelectedId(copy.id);
      showToast(`${localizeEntityName(copy.name, lang)}`);
    },
    [commitScene, lang, sceneDoc.objects, setSelectedId, showToast]
  );

  const handleDuplicateSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    if (selectedIds.length === 1) {
      handleDuplicateObject(selectedIds[0]);
      return;
    }
    const sources = selectedIds
      .map((id) => sceneDoc.objects.find((o) => o.id === id))
      .filter((o): o is SceneObjectData => Boolean(o));
    if (sources.length === 0) return;
    const copies = sources.map((src) => duplicateObject(src));
    commitScene((prev) => ({
      ...prev,
      objects: [...prev.objects, ...copies],
    }));
    setSelectedIds(copies.map((c) => c.id));
    showToast(`${copies.length}× ${localizeEntityName(copies[0].name, lang)}`);
  }, [commitScene, handleDuplicateObject, lang, sceneDoc.objects, selectedIds, showToast]);

  const handleObjectTransformStart = useCallback(() => {
    pendingDragSnapshotRef.current = cloneSceneDocument(sceneDocRef.current);
  }, []);

  const handleObjectTransformCancel = useCallback(() => {
    pendingDragSnapshotRef.current = null;
  }, []);

  const handleObjectTransform = useCallback(
    (id: string, position: Vec3, rotation: Vec3, scale: Vec3, commit: boolean) => {
      const preDrag = commit ? pendingDragSnapshotRef.current : null;
      if (commit) pendingDragSnapshotRef.current = null;
      commitScene(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            o.id === id ? { ...o, position, rotation, scale } : o
          ),
        }),
        commit,
        preDrag ? { snapshotOverride: preDrag } : undefined
      );
    },
    [commitScene]
  );

  const handleObjectsTransform = useCallback(
    (
      updates: Array<{ id: string; position: Vec3; rotation: Vec3; scale: Vec3 }>,
      commit: boolean
    ) => {
      if (updates.length === 0) return;
      const preDrag = commit ? pendingDragSnapshotRef.current : null;
      if (commit) pendingDragSnapshotRef.current = null;
      const map = new Map(updates.map((u) => [u.id, u]));
      commitScene(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) => {
            const u = map.get(o.id);
            return u ? { ...o, position: u.position, rotation: u.rotation, scale: u.scale } : o;
          }),
        }),
        commit,
        preDrag ? { snapshotOverride: preDrag } : undefined
      );
    },
    [commitScene]
  );

  const handleInspectorTransform = useCallback(
    (id: string, position: Vec3, rotation: Vec3, scale: Vec3) => {
      if (selectedIds.length <= 1 || !selectedIds.includes(id)) {
        handleObjectTransform(id, position, rotation, scale, true);
        return;
      }
      const prevObjects = sceneDocRef.current.objects;
      const anchor = prevObjects.find((o) => o.id === id);
      if (!anchor) return;

      const anchorPos0 = new THREE.Vector3(...anchor.position);
      const anchorPos1 = new THREE.Vector3(...position);
      const deltaPos = anchorPos1.clone().sub(anchorPos0);
      const posChanged = deltaPos.lengthSq() > 1e-10;

      const anchorQuat0 = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(anchor.rotation[0], anchor.rotation[1], anchor.rotation[2], 'XYZ')
      );
      const anchorQuat1 = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(rotation[0], rotation[1], rotation[2], 'XYZ')
      );
      const deltaQuat = anchorQuat1.clone().multiply(anchorQuat0.clone().invert());
      const rotChanged = Math.abs(anchorQuat1.angleTo(anchorQuat0)) > 1e-6;

      const ratio = new THREE.Vector3(
        Math.abs(anchor.scale[0]) > 1e-6 ? scale[0] / anchor.scale[0] : 1,
        Math.abs(anchor.scale[1]) > 1e-6 ? scale[1] / anchor.scale[1] : 1,
        Math.abs(anchor.scale[2]) > 1e-6 ? scale[2] / anchor.scale[2] : 1
      );
      const scaleChanged =
        Math.abs(ratio.x - 1) > 1e-6 ||
        Math.abs(ratio.y - 1) > 1e-6 ||
        Math.abs(ratio.z - 1) > 1e-6;

      const selectedSet = new Set(selectedIds);
      const updates: Array<{ id: string; position: Vec3; rotation: Vec3; scale: Vec3 }> = [
        { id, position, rotation, scale },
      ];

      for (const obj of prevObjects) {
        if (obj.id === id || !selectedSet.has(obj.id)) continue;
        const p = new THREE.Vector3(...obj.position);
        const q = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(obj.rotation[0], obj.rotation[1], obj.rotation[2], 'XYZ')
        );
        const s = new THREE.Vector3(...obj.scale);

        if (posChanged) {
          p.add(deltaPos);
        }
        if (rotChanged) {
          const off = p.clone().sub(anchorPos0).applyQuaternion(deltaQuat);
          p.copy(anchorPos0).add(off);
          q.premultiply(deltaQuat);
        }
        if (scaleChanged) {
          const off = p.clone().sub(anchorPos0).multiply(ratio);
          p.copy(anchorPos0).add(off);
          s.multiply(ratio);
        }

        const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
        updates.push({
          id: obj.id,
          position: [p.x, p.y, p.z],
          rotation: [e.x, e.y, e.z],
          scale: [s.x, s.y, s.z],
        });
      }

      handleObjectsTransform(updates, true);
    },
    [handleObjectTransform, handleObjectsTransform, selectedIds]
  );

  const handleResetTransform = useCallback(
    (id: string) => {
      handleObjectTransform(id, [0, 0.6, 0], [0, 0, 0], [1, 1, 1], true);
      showToast(t.toastResetTransform);
    },
    [handleObjectTransform, showToast, t.toastResetTransform]
  );

  const handleSnapToGround = useCallback(() => {
    if (!selectedId) return;
    const obj = sceneDoc.objects.find((o) => o.id === selectedId);
    const geo = viewportRef.current?.getEffectiveGeometryForObject(selectedId);
    if (!obj || !geo) return;
    const targetY = computeGroundOffsetY(geo, obj.scale[1]);
    geo.dispose();
    handleObjectTransform(
      selectedId,
      [obj.position[0], Number(targetY.toFixed(3)), obj.position[2]],
      obj.rotation,
      obj.scale,
      true
    );
    showToast(t.toastSnapped);
  }, [handleObjectTransform, sceneDoc.objects, selectedId, showToast, t.toastSnapped]);

  const handleUpdateMaterial = useCallback(
    (id: string, patch: Partial<MaterialConfig>) => {
      const keys = Object.keys(patch);
      commitScene(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            o.id === id ? { ...o, material: { ...o.material, ...patch } } : o
          ),
        }),
        true,
        keys.length === 1 ? { coalesceKey: `mat:${id}:${keys[0]}` } : undefined
      );
    },
    [commitScene]
  );

  const handleAddModifier = useCallback(
    (id: string, type: ModifierType) => {
      const mod = createDefaultModifier(type);
      commitScene((prev) => ({
        ...prev,
        objects: prev.objects.map((o) =>
          o.id === id ? { ...o, modifiers: [...o.modifiers, mod] } : o
        ),
      }));
      showToast(t.toastModAdded);
    },
    [commitScene, showToast, t.toastModAdded]
  );

  const handleUpdateModifier = useCallback(
    (objId: string, modId: string, patch: Partial<ModifierConfig>) => {
      const keys = Object.keys(patch);
      commitScene(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            o.id === objId
              ? {
                  ...o,
                  modifiers: o.modifiers.map((m) => (m.id === modId ? { ...m, ...patch } : m)),
                }
              : o
          ),
        }),
        true,
        keys.length === 1 && keys[0] !== 'enabled'
          ? { coalesceKey: `mod:${objId}:${modId}:${keys[0]}` }
          : undefined
      );
    },
    [commitScene]
  );

  const handleRemoveModifier = useCallback(
    (objId: string, modId: string) => {
      commitScene((prev) => ({
        ...prev,
        objects: prev.objects.map((o) =>
          o.id === objId ? { ...o, modifiers: o.modifiers.filter((m) => m.id !== modId) } : o
        ),
      }));
    },
    [commitScene]
  );

  const handleMoveModifier = useCallback(
    (objId: string, modId: string, dir: -1 | 1) => {
      commitScene((prev) => ({
        ...prev,
        objects: prev.objects.map((o) => {
          if (o.id !== objId) return o;
          const idx = o.modifiers.findIndex((m) => m.id === modId);
          const swap = idx + dir;
          if (idx < 0 || swap < 0 || swap >= o.modifiers.length) return o;
          const next = [...o.modifiers];
          [next[idx], next[swap]] = [next[swap], next[idx]];
          return { ...o, modifiers: next };
        }),
      }));
    },
    [commitScene]
  );

  const handleApplyModifiers = useCallback(
    (objId: string) => {
      const eff = viewportRef.current?.getEffectiveGeometryForObject(objId);
      if (!eff) return;
      const custom = serializeGeometryData(eff);
      eff.dispose();
      commitScene((prev) => ({
        ...prev,
        objects: prev.objects.map((o) =>
          o.id === objId ? { ...o, customGeometry: custom, modifiers: [] } : o
        ),
      }));
      showToast(t.toastModApplied);
    },
    [commitScene, showToast, t.toastModApplied]
  );

  // Edit Mode Mesh Operations
  const commitEditedGeometry = useCallback(
    (objId: string, nextGeo: THREE.BufferGeometry, toastText: string) => {
      const data = serializeGeometryData(nextGeo);
      nextGeo.dispose();
      commitScene((prev) => ({
        ...prev,
        objects: prev.objects.map((o) =>
          o.id === objId ? { ...o, customGeometry: data, modifiers: [] } : o
        ),
      }));
      showToast(toastText);
    },
    [commitScene, showToast]
  );

  const handleCommitCustomGeometry = useCallback(
    (id: string, data: CustomGeometryData) => {
      commitScene((prev) => ({
        ...prev,
        objects: prev.objects.map((o) =>
          o.id === id ? { ...o, customGeometry: data, modifiers: [] } : o
        ),
      }));
    },
    [commitScene]
  );

  const handleSubdivideMesh = useCallback(() => {
    if (!selectedId) return;
    const eff = viewportRef.current?.getEffectiveGeometryForObject(selectedId);
    if (!eff) return;
    const next = subdivideGeometry(eff, 1);
    eff.dispose();
    setSelectedFaces([]);
    commitEditedGeometry(selectedId, next, t.toastMeshSubdivided);
  }, [commitEditedGeometry, selectedId, t.toastMeshSubdivided]);

  const handleSmoothMesh = useCallback(() => {
    if (!selectedId) return;
    const eff = viewportRef.current?.getEffectiveGeometryForObject(selectedId);
    if (!eff) return;
    const next = applySmoothModifier(eff, 2, 0.55);
    eff.dispose();
    commitEditedGeometry(selectedId, next, t.toastMeshSmoothed);
  }, [commitEditedGeometry, selectedId, t.toastMeshSmoothed]);

  const handleFlipNormals = useCallback(() => {
    if (!selectedId) return;
    const eff = viewportRef.current?.getEffectiveGeometryForObject(selectedId);
    if (!eff) return;
    const next = flipNormals(eff);
    eff.dispose();
    commitEditedGeometry(selectedId, next, t.toastNormalsFlipped);
  }, [commitEditedGeometry, selectedId, t.toastNormalsFlipped]);

  const handleExtrudeFaces = useCallback(() => {
    if (!selectedId || selectedFaces.length === 0) return;
    const eff = viewportRef.current?.getEffectiveGeometryForObject(selectedId);
    if (!eff) return;
    const next = extrudeFaces(eff, selectedFaces, 0.32);
    eff.dispose();
    setSelectedFaces([]);
    commitEditedGeometry(selectedId, next, t.toastFacesExtruded);
  }, [commitEditedGeometry, selectedFaces, selectedId, t.toastFacesExtruded]);

  const handleInsetFaces = useCallback(() => {
    if (!selectedId || selectedFaces.length === 0) return;
    const eff = viewportRef.current?.getEffectiveGeometryForObject(selectedId);
    if (!eff) return;
    const next = insetFaces(eff, selectedFaces, 0.28);
    eff.dispose();
    setSelectedFaces([]);
    commitEditedGeometry(selectedId, next, t.toastFacesInset);
  }, [commitEditedGeometry, selectedFaces, selectedId, t.toastFacesInset]);

  const handleDeleteFaces = useCallback(() => {
    if (!selectedId || selectedFaces.length === 0) return;
    const eff = viewportRef.current?.getEffectiveGeometryForObject(selectedId);
    if (!eff) return;
    const next = deleteFaces(eff, selectedFaces);
    eff.dispose();
    setSelectedFaces([]);
    commitEditedGeometry(selectedId, next, t.toastFacesDeleted);
  }, [commitEditedGeometry, selectedFaces, selectedId, t.toastFacesDeleted]);

  const handleSelectAllFaces = useCallback(() => {
    if (!selectedId) return;
    const eff = viewportRef.current?.getEffectiveGeometryForObject(selectedId);
    if (!eff) return;
    const pos = eff.getAttribute('position');
    const idx = eff.getIndex();
    const count = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
    eff.dispose();
    setSelectedFaces(Array.from({ length: Math.min(count, 400) }, (_, i) => i));
  }, [selectedId]);

  const handleNudgeVertex = useCallback(
    (axis: 'x' | 'y' | 'z', delta: number) => {
      if (!selectedId || !selectedVertexPos) return;
      const eff = viewportRef.current?.getEffectiveGeometryForObject(selectedId);
      if (!eff) return;
      const target = new THREE.Vector3(
        selectedVertexPos[0],
        selectedVertexPos[1],
        selectedVertexPos[2]
      );
      const dVec = new THREE.Vector3(
        axis === 'x' ? delta : 0,
        axis === 'y' ? delta : 0,
        axis === 'z' ? delta : 0
      );
      const next = moveVertexCluster(eff, target, dVec);
      eff.dispose();
      const updatedPos: Vec3 = [
        selectedVertexPos[0] + dVec.x,
        selectedVertexPos[1] + dVec.y,
        selectedVertexPos[2] + dVec.z,
      ];
      setSelectedVertexPos(updatedPos);
      // Keep vertex index synced
      const verts = extractUniqueVertices(next);
      const foundIdx = verts.findIndex(
        (v) => v.distanceTo(new THREE.Vector3(...updatedPos)) < 0.01
      );
      if (foundIdx >= 0) setSelectedVertexIndex(foundIdx);
      commitEditedGeometry(selectedId, next, t.toastVertexMoved);
    },
    [commitEditedGeometry, selectedId, selectedVertexPos, t.toastVertexMoved]
  );

  // Timeline keyframes
  const handleAddKeyframe = useCallback(() => {
    if (selectedIds.length === 0) return;
    const roundedFrame = Math.round(currentFrame);
    const idSet = new Set(selectedIds);
    const updates = new Map<string, { pos: Vec3; rot: Vec3; sc: Vec3 }>();
    let updatedCount = 0;
    let addedCount = 0;
    const currentObjects = sceneDocRef.current.objects;
    for (const id of selectedIds) {
      const obj = currentObjects.find((o) => o.id === id);
      if (!obj) continue;
      if (obj.keyframes.some((k) => k.frame === roundedFrame)) updatedCount += 1;
      else addedCount += 1;
      const live = viewportRef.current?.getLiveObjectTransform(id);
      updates.set(id, {
        pos: live?.position ?? obj.position,
        rot: live?.rotation ?? obj.rotation,
        sc: live?.scale ?? obj.scale,
      });
    }
    if (updates.size === 0) return;
    commitScene((prev) => ({
      ...prev,
      objects: prev.objects.map((o) => {
        if (!idSet.has(o.id)) return o;
        const u = updates.get(o.id);
        if (!u) return o;
        return {
          ...o,
          position: u.pos,
          rotation: u.rot,
          scale: u.sc,
          keyframes: upsertKeyframe(o.keyframes, roundedFrame, u.pos, u.rot, u.sc),
        };
      }),
    }));
    const suffix = updates.size > 1 ? ` (${updates.size})` : '';
    const isPureUpdate = updatedCount > 0 && addedCount === 0;
    showToast(
      isPureUpdate
        ? `${getGraphStrings(lang).toastKeyframeUpdated} ${roundedFrame}${suffix}`
        : `${t.toastKeyframeAdded} ${roundedFrame}${suffix}`
    );
  }, [commitScene, currentFrame, lang, selectedIds, showToast, t.toastKeyframeAdded]);

  const handleRemoveKeyframe = useCallback(() => {
    if (selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    const roundedFrame = Math.round(currentFrame);
    commitScene((prev) => ({
      ...prev,
      objects: prev.objects.map((o) =>
        idSet.has(o.id)
          ? {
              ...o,
              keyframes: o.keyframes.filter((k) => k.frame !== roundedFrame),
            }
          : o
      ),
    }));
    const suffix = selectedIds.length > 1 ? ` (${selectedIds.length})` : '';
    showToast(`${t.toastKeyframeRemoved} ${roundedFrame}${suffix}`);
  }, [commitScene, currentFrame, selectedIds, showToast, t.toastKeyframeRemoved]);

  const handleMoveKeyframe = useCallback(
    (fromFrame: number, toFrame: number) => {
      if (selectedIds.length === 0 || Math.round(fromFrame) === Math.round(toFrame)) return;
      const idSet = new Set(selectedIds);
      const target = Math.round(toFrame);
      commitScene((prev) => ({
        ...prev,
        objects: prev.objects.map((o) =>
          idSet.has(o.id)
            ? {
                ...o,
                keyframes: moveKeyframeToFrame(o.keyframes, fromFrame, target),
              }
            : o
        ),
      }));
      const suffix = selectedIds.length > 1 ? ` (${selectedIds.length})` : '';
      showToast(`${getGraphStrings(lang).toastKeyframeMoved} ${target}${suffix}`);
    },
    [commitScene, lang, selectedIds, showToast]
  );

  const handleMoveCameraKeyframe = useCallback(
    (fromFrame: number, toFrame: number) => {
      if (Math.round(fromFrame) === Math.round(toFrame)) return;
      const target = Math.round(toFrame);
      commitScene((prev) => ({
        ...prev,
        cameraKeyframes: moveKeyframeToFrame(prev.cameraKeyframes ?? [], fromFrame, target),
      }));
      showToast(`${getGraphStrings(lang).toastKeyframeMoved} ${target}`);
    },
    [commitScene, lang, showToast]
  );

  const handleUpdateSegmentEasing = useCallback(
    (fromFrame: number, easing: KeyframeEasingType, bezier?: BezierControlPoints) => {
      if (selectedIds.length === 0) return;
      const idSet = new Set(selectedIds);
      const targetFrame = Math.round(fromFrame);
      commitScene(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) => {
            if (!idSet.has(o.id)) return o;
            return {
              ...o,
              keyframes: o.keyframes.map((k) => {
                if (k.frame !== targetFrame) return k;
                const next = { ...k, easing };
                if (bezier && easing === 'custom') {
                  next.bezier = [...bezier] as BezierControlPoints;
                } else if (easing !== 'custom') {
                  delete next.bezier;
                }
                return next;
              }),
            };
          }),
        }),
        true,
        easing === 'custom' && bezier
          ? { coalesceKey: `kf-bezier:${selectedIds.join(',')}:${targetFrame}` }
          : undefined
      );
    },
    [commitScene, selectedIds]
  );

  const handleApplyEasingToAll = useCallback(
    (easing: KeyframeEasingType, bezier?: BezierControlPoints) => {
      if (selectedIds.length === 0) return;
      const idSet = new Set(selectedIds);
      commitScene((prev) => ({
        ...prev,
        objects: prev.objects.map((o) => {
          if (!idSet.has(o.id)) return o;
          return {
            ...o,
            keyframes: o.keyframes.map((k) => {
              const next = { ...k, easing };
              if (bezier && easing === 'custom') {
                next.bezier = [...bezier] as BezierControlPoints;
              } else if (easing !== 'custom') {
                delete next.bezier;
              }
              return next;
            }),
          };
        }),
      }));
      showToast(getGraphStrings(lang).toastEasingAppliedAll);
    },
    [commitScene, lang, selectedIds, showToast]
  );

  // Camera keyframes
  const handleAddCameraKeyframe = useCallback(() => {
    const cam = viewportRef.current?.getLiveCameraState();
    if (!cam) return;
    const roundedFrame = Math.round(currentFrame);
    const isUpdate = (sceneDoc.cameraKeyframes ?? []).some((k) => k.frame === roundedFrame);
    commitScene((prev) => ({
      ...prev,
      cameraKeyframes: upsertCameraKeyframe(
        prev.cameraKeyframes,
        roundedFrame,
        cam.position,
        cam.target,
        cam.fov
      ),
    }));
    const vs = getRenderVideoStrings(lang);
    showToast(
      isUpdate ? `${vs.cameraKfUpdated} ${roundedFrame}` : `${vs.cameraKfAdded} ${roundedFrame}`
    );
  }, [commitScene, currentFrame, lang, sceneDoc.cameraKeyframes, showToast]);

  const handleRemoveCameraKeyframe = useCallback(() => {
    const roundedFrame = Math.round(currentFrame);
    commitScene((prev) => ({
      ...prev,
      cameraKeyframes: (prev.cameraKeyframes ?? []).filter((k) => k.frame !== roundedFrame),
    }));
    showToast(`${getRenderVideoStrings(lang).cameraKfRemoved} ${roundedFrame}`);
  }, [commitScene, currentFrame, lang, showToast]);

  const handleUpdateCameraSegmentEasing = useCallback(
    (fromFrame: number, easing: KeyframeEasingType, bezier?: BezierControlPoints) => {
      const targetFrame = Math.round(fromFrame);
      commitScene(
        (prev) => ({
          ...prev,
          cameraKeyframes: (prev.cameraKeyframes ?? []).map((k) => {
            if (k.frame !== targetFrame) return k;
            const next = { ...k, easing };
            if (bezier && easing === 'custom') {
              next.bezier = [...bezier] as BezierControlPoints;
            } else if (easing !== 'custom') {
              delete next.bezier;
            }
            return next;
          }),
        }),
        true,
        easing === 'custom' && bezier
          ? { coalesceKey: `cam-kf-bezier:${targetFrame}` }
          : undefined
      );
    },
    [commitScene]
  );

  const handleApplyCameraEasingToAll = useCallback(
    (easing: KeyframeEasingType, bezier?: BezierControlPoints) => {
      commitScene((prev) => ({
        ...prev,
        cameraKeyframes: (prev.cameraKeyframes ?? []).map((k) => {
          const next = { ...k, easing };
          if (bezier && easing === 'custom') {
            next.bezier = [...bezier] as BezierControlPoints;
          } else if (easing !== 'custom') {
            delete next.bezier;
          }
          return next;
        }),
      }));
      showToast(getGraphStrings(lang).toastEasingAppliedAll);
    },
    [commitScene, lang, showToast]
  );

  // Preset & File IO
  const handleLoadPreset = useCallback(
    (preset: ScenePresetId) => {
      const next = createPresetScene(preset);
      pendingDragSnapshotRef.current = null;
      historyRef.current.clear();
      forceHistoryTick((t) => t + 1);
      sceneDocRef.current = next;
      setSceneDoc(next);
      setSelectedId(next.objects.length > 1 ? next.objects[1].id : next.objects[0]?.id ?? null);
      setMode('object');
      setSelectedFaces([]);
      setSelectedVertexIndex(null);
      setCurrentFrame(1);
      setIsPlaying(false);
      setSuperApplied(false);
      setSuperBackupDoc(null);
      viewportRef.current?.setCameraPreset('perspective');
      showToast(localizeEntityName(next.name, lang));
    },
    [lang, showToast]
  );

  const handleSaveLocal = useCallback(() => {
    try {
      localStorage.setItem(STORAGE_KEY, serializeScene(sceneDoc));
      showToast(t.toastSaved);
    } catch {
      showToast(t.toastStorageFull);
    }
  }, [sceneDoc, showToast, t.toastSaved, t.toastStorageFull]);

  useEffect(() => {
    return () => {
      hdrEnvTexture?.dispose();
    };
  }, [hdrEnvTexture]);

  useEffect(() => {
    return () => {
      customSkyTexture?.dispose();
    };
  }, [customSkyTexture]);

  const handleLoadCustomSkyFile = useCallback(
    async (file: File) => {
      try {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.hdr')) {
          const buf = await file.arrayBuffer();
          const res = parseHDRBuffer(buf);
          setCustomSkyTexture((prev) => {
            prev?.dispose();
            return res.texture;
          });
          commitScene(
            (prev) => ({
              ...prev,
              world: {
                ...prev.world,
                skyEnabled: true,
                skyMode: 'custom_image',
                skyPreset: 'custom_image',
                skyImageName: file.name,
                skyImageDataUrl: undefined,
              },
            }),
            true
          );
          showToast(
            `${lang === 'az' ? 'Özəl səma yükləndi' : 'Custom sky loaded'}: ${file.name} (${res.width}×${res.height})`
          );
          return;
        }

        const info = await readImageTextureFile(file);
        // Resize very wide sky panoramas to max 2048px width so localStorage & WebGL stay responsive
        let finalDataUrl = info.dataUrl;
        if (info.width > 2048 || info.height > 1024) {
          const img = new Image();
          await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('Image load failed'));
            img.src = info.dataUrl;
          });
          const scale = Math.min(2048 / img.width, 1024 / img.height, 1);
          const cw = Math.max(1, Math.round(img.width * scale));
          const ch = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, cw, ch);
            finalDataUrl = canvas.toDataURL('image/jpeg', 0.88);
          }
        }
        setCustomSkyTexture((prev) => {
          prev?.dispose();
          return null;
        });
        commitScene(
          (prev) => ({
            ...prev,
            world: {
              ...prev.world,
              skyEnabled: true,
              skyMode: 'custom_image',
              skyPreset: 'custom_image',
              skyImageDataUrl: finalDataUrl,
              skyImageName: info.name,
            },
          }),
          true
        );
        showToast(
          `${lang === 'az' ? 'Özəl səma yükləndi' : 'Custom sky loaded'}: ${info.name} (${info.width}×${info.height})`
        );
      } catch {
        showToast(lang === 'az' ? 'Səma faylı yüklənə bilmədi' : 'Failed to load custom sky image');
      }
    },
    [commitScene, lang, showToast]
  );

  const handleClearCustomSky = useCallback(() => {
    setCustomSkyTexture((prev) => {
      prev?.dispose();
      return null;
    });
    commitScene(
      (prev) => ({
        ...prev,
        world: {
          ...prev.world,
          skyMode: 'preset',
          skyPreset: 'clear_day',
          skyImageDataUrl: undefined,
          skyImageName: undefined,
        },
      }),
      true
    );
    showToast(lang === 'az' ? 'Özəl səma sıfırlandı' : 'Custom sky cleared');
  }, [commitScene, lang, showToast]);

  const handleLoadHDRFile = useCallback(
    async (file: File) => {
      try {
        const buf = await file.arrayBuffer();
        const res = parseHDRBuffer(buf);
        setHdrEnvTexture((prev) => {
          prev?.dispose();
          return res.texture;
        });
        commitScene(
          (prev) => ({
            ...prev,
            world: { ...prev.world, envMapName: file.name },
          }),
          true
        );
        showToast(`${t.toastHdrLoaded}: ${file.name} (${res.width}×${res.height})`);
      } catch {
        showToast(t.toastHdrError);
      }
    },
    [commitScene, showToast, t.toastHdrError, t.toastHdrLoaded]
  );

  const handleLoadTextureForObject = useCallback(
    async (objId: string, file: File) => {
      try {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.psd')) {
          const buf = await file.arrayBuffer();
          const parsed = parsePSDBuffer(buf, file.name);
          setPsdReport(parsed);
          return;
        }
        const info = await readImageTextureFile(file);
        commitScene((prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            o.id === objId
              ? {
                  ...o,
                  material: {
                    ...o.material,
                    mapDataUrl: info.dataUrl,
                    mapName: info.name,
                  },
                }
              : o
          ),
        }));
        showToast(`${t.toastTexApplied}: ${info.name} (${info.width}×${info.height})`);
      } catch {
        showToast(t.toastTexError);
      }
    },
    [commitScene, showToast, t.toastTexApplied, t.toastTexError]
  );

  const handleExportTexture = useCallback(
    async (objId: string, format: 'png' | 'jpg') => {
      const obj = sceneDoc.objects.find((o) => o.id === objId);
      if (!obj?.material.mapDataUrl) return;
      try {
        const outUrl = await convertDataUrlToTextureFormat(obj.material.mapDataUrl, format);
        const base = sanitizeIdentifier(obj.material.mapName?.replace(/\.[^.]+$/, '') || obj.name, 'texture').toLowerCase();
        exportDataUrl(outUrl, `${base}.${format}`);
        showToast(`${t.exportSection}: ${base}.${format}`);
      } catch {
        showToast(t.toastTexExportError);
      }
    },
    [sceneDoc.objects, showToast, t.exportSection, t.toastTexExportError]
  );

  const handleImportFile = useCallback(
    async (file: File, companionFiles: File[] = []) => {
      try {
        if (!isSupportedImportFile(file.name)) {
          showToast(t.toastUnsupportedFmt);
          return;
        }
        const lower = file.name.toLowerCase();
        const baseName =
          file.name.replace(/(\.(?:three|super|opt))?\.[^.]+$/i, '') || 'Imported Model';

        // Native Threelender ultra-optimized lossless binary scene (.tlndr)
        if (lower.endsWith(TLNDR_EXTENSION)) {
          const buf = await file.arrayBuffer();
          const decoded = await decodeTlndr(buf);
          pendingDragSnapshotRef.current = null;
          historyRef.current.clear();
          forceHistoryTick((t) => t + 1);
          sceneDocRef.current = decoded.doc;
          setSceneDoc(decoded.doc);
          setCurrentFrame(decoded.doc.startFrame);
          setIsPlaying(false);
          setSelectedId(decoded.doc.objects[0]?.id ?? null);
          setMode('object');
          if (decoded.camera) {
            const cam = decoded.camera;
            window.setTimeout(() => {
              viewportRef.current?.applyCameraState(cam.position, cam.target, cam.fov);
            }, 40);
          }
          const kb = (decoded.stats.compressedBytes / 1024).toFixed(1);
          const rec = recordRecent({
            name: decoded.doc.name,
            fileName: file.name,
            kind: 'tlndr',
            objectCount: decoded.doc.objects.length,
            sizeBytes: decoded.stats.compressedBytes,
          });
          setRecents(rec.updated);
          void saveRecentTlndrBlob(rec.activeId, buf);
          showToast(
            lang === 'az'
              ? `${decoded.doc.name}.tlndr yükləndi (${decoded.doc.objects.length} obyekt · ${kb} KB)`
              : `${decoded.doc.name}.tlndr loaded (${decoded.doc.objects.length} objects · ${kb} KB)`
          );
          return;
        }

        // ZIP archive — open interactive archive inspector & selective importer
        if (lower.endsWith('.zip')) {
          void handleOpenZipFile(file);
          return;
        }

        // Blender standalone .blend — honest unsupported notice (no fake parser)
        if (lower.endsWith('.blend')) {
          showToast(t.toastBlendUnsupported);
          return;
        }

        // Cinema 4D (.c4d) — honest binary inspection + GLB/FBX conversion guide
        if (lower.endsWith('.c4d')) {
          const buf = await file.arrayBuffer();
          setC4dReport(inspectC4DFile(buf, file.name));
          return;
        }

        // Photoshop (.psd) — layer tree + composite preview + PNG conversion
        if (lower.endsWith('.psd')) {
          const buf = await file.arrayBuffer();
          setPsdReport(parsePSDBuffer(buf, file.name));
          return;
        }

        // Radiance HDR (.hdr) — live environment map
        if (lower.endsWith('.hdr')) {
          await handleLoadHDRFile(file);
          return;
        }

        // PNG / JPG / JPEG / WebP — apply as texture to selected object (or show prompt)
        if (lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.webp')) {
          if (!selectedId) {
            showToast(t.toastSelectObjForTex);
            return;
          }
          await handleLoadTextureForObject(selectedId, file);
          return;
        }

        // Standalone MTL (.mtl) — apply first material to selected object
        if (lower.endsWith('.mtl')) {
          const mtlText = await file.text();
          const parsed = parseMTLText(mtlText);
          if (parsed.size === 0) {
            showToast(t.toastMtlEmpty);
            return;
          }
          if (!selectedId) {
            showToast(`${parsed.size} ${t.toastMtlParsedNoSel}`);
            return;
          }
          const firstMat = [...parsed.values()][0];
          commitScene((prev) => ({
            ...prev,
            objects: prev.objects.map((o) =>
              o.id === selectedId
                ? {
                    ...o,
                    material: {
                      ...o.material,
                      color: firstMat.color,
                      roughness: firstMat.roughness,
                      metalness: firstMat.metalness,
                      emissive: firstMat.emissive,
                      opacity: firstMat.opacity,
                      mapName: firstMat.mapKd ?? o.material.mapName,
                    },
                  }
                : o
            ),
          }));
          showToast(`${t.toastMtlApplied}: ${firstMat.name}`);
          return;
        }

        // TypeScript Three.js module/script (.ts) -> strip TS safely & run in isolated sandbox
        if (lower.endsWith('.ts')) {
          const tsStrings = getTsImportStrings(lang);
          const source = await file.text();
          const prepared = prepareThreeJsTypeScript(source);
          const sandbox = new CodeShapeSandboxClient();
          try {
            const { result } = await sandbox.run(prepared.code, { timeoutMs: 12000 });
            if (!result.ok || !result.root) {
              showToast(
                `${tsStrings.toastTsImportError}${result.error ? `: ${result.error}` : ''}`
              );
              return;
            }
            const converted = convertCodeShapeToSceneObjects(result.root, baseName, {
              normalizeSize: false,
              maxSeparateMeshes: Math.max(512, prepared.keyframes.length + 256),
              preserveTransforms: true,
            });
            disposeObject3DTree(result.root);
            if (converted.length === 0) {
              showToast(tsStrings.toastTsImportError);
              return;
            }
            const withKeyframes = applyExtractedKeyframes(converted, prepared.keyframes);
            const hasAnim =
              withKeyframes.some((o) => o.keyframes.length > 0) ||
              prepared.cameraKeyframes.length > 0;
            let maxFrame = 0;
            for (const o of withKeyframes) {
              for (const k of o.keyframes) {
                if (k.frame > maxFrame) maxFrame = k.frame;
              }
            }
            for (const ck of prepared.cameraKeyframes) {
              if (ck.frame > maxFrame) maxFrame = ck.frame;
            }
            commitScene((prev) => ({
              ...prev,
              objects: [...prev.objects, ...withKeyframes],
              sourceScript: source,
              sourceScriptName: file.name,
              ...(prepared.skyPatch ? { world: { ...prev.world, ...prepared.skyPatch } } : {}),
              ...(prepared.fps ? { fps: prepared.fps } : {}),
              ...(maxFrame > prev.endFrame ? { endFrame: maxFrame } : {}),
              ...(prepared.cameraKeyframes.length > 0
                ? { cameraKeyframes: prepared.cameraKeyframes }
                : {}),
            }));
            setSelectedId(withKeyframes[0].id);
            setMode('object');
            showToast(
              `${baseName}: ${tsStrings.toastTsImported} (${withKeyframes.length} ${t.meshUnit}${
                hasAnim ? ` · ${tsStrings.toastTsAnimatedSuffix}` : ''
              })`
            );
          } catch {
            showToast(tsStrings.toastTsImportError);
          } finally {
            sandbox.dispose();
          }
          return;
        }

        if (lower.endsWith('.json')) {
          const text = await file.text();
          let rawJson: unknown;
          try {
            rawJson = JSON.parse(text);
          } catch {
            showToast(t.toastJsonError);
            return;
          }

          // Native Three.js ObjectLoader / BufferGeometry JSON -> import as editable Three.js objects
          if (isThreeJsObjectJson(rawJson)) {
            const converted = importThreeJsJsonObject(
              rawJson as Record<string, unknown>,
              baseName
            );
            if (converted.length === 0) {
              showToast(t.toastThreeJsonEmpty);
              return;
            }
            const tlMeta = (
              (rawJson as { object?: { userData?: { threelender?: { sky?: Partial<WorldSettings> } } } })
                ?.object?.userData?.threelender
            );
            commitScene((prev) => ({
              ...prev,
              objects: [...prev.objects, ...converted],
              ...(tlMeta?.sky ? { world: { ...prev.world, ...tlMeta.sky } } : {}),
            }));
            setSelectedId(converted[0].id);
            setMode('object');
            showToast(
              `${baseName}: ${t.toastConvertedFromThree} (${converted.length} ${t.meshUnit})`
            );
            return;
          }

          // Threelender scene project JSON
          const parsed = deserializeScene(text);
          if (!parsed) {
            showToast(t.toastProjectLoadError);
            return;
          }
          pendingDragSnapshotRef.current = null;
          historyRef.current.clear();
          forceHistoryTick((t) => t + 1);
          sceneDocRef.current = parsed;
          setSceneDoc(parsed);
          setSelectedId(parsed.objects[0]?.id ?? null);
          setMode('object');
          showToast(t.toastProjectLoaded);
          return;
        }

        const report = await importModelFileWithReport(file, companionFiles);
        if (report.objects.length === 0) {
          showToast(
            report.warnings[0]
              ? localizeEngineMessage(report.warnings[0], lang)
              : t.toastNoMeshInFile
          );
          return;
        }
        commitScene((prev) => ({
          ...prev,
          objects: [...prev.objects, ...report.objects],
        }));
        setSelectedId(report.objects[0].id);
        setMode('object');
        const warnSuffix =
          report.warnings.length > 0
            ? ` · ${localizeEngineMessage(report.warnings[0], lang)}`
            : '';
        showToast(
          `${report.format}: ${report.objects.length} ${t.objectsAdded}${warnSuffix}`
        );
      } catch {
        showToast(t.toastThreeConvertError);
      }
    },
    [commitScene, handleLoadHDRFile, handleLoadTextureForObject, lang, selectedId, showToast, t]
  );

  const handleOpenZipFile = useCallback(
    async (file: File) => {
      zipAbortRef.current?.abort();
      const controller = new AbortController();
      zipAbortRef.current = controller;

      setZipModalOpen(true);
      setZipPhase('analyzing');
      setZipArchiveName(file.name);
      setZipArchiveSize(file.size);
      setZipProgress({ percent: 5, stage: 'ZIP arxivi hazırlanır...' });
      setZipError(null);
      setZipArchive(null);
      setZipSelectedPaths([]);
      setZipImportResult(null);

      try {
        const analyzed = await analyzeZipArchive(file, {
          archiveName: file.name,
          signal: controller.signal,
          onProgress: (p) => setZipProgress(p),
        });
        setZipArchive(analyzed);
        // Auto-select supported models by default so user can import immediately or toggle
        const supported = analyzed.models.filter((m) => m.supported).map((m) => m.fullPath);
        setZipSelectedPaths(supported);
        setZipPhase('ready');
      } catch (err) {
        if (err instanceof ZipImportError && err.code === 'CANCELLED') {
          setZipModalOpen(false);
          setZipPhase('idle');
          showToast(t.toastZipCancelled);
          return;
        }
        const msg =
          err instanceof ZipImportError
            ? err.message
            : t.toastZipReadError;
        setZipError(msg);
        setZipPhase('error');
      } finally {
        if (zipAbortRef.current === controller) {
          zipAbortRef.current = null;
        }
      }
    },
    [showToast, t.toastZipCancelled, t.toastZipReadError]
  );

  const handleConfirmZipImport = useCallback(async () => {
    if (!zipArchive || zipSelectedPaths.length === 0) return;
    zipAbortRef.current?.abort();
    const controller = new AbortController();
    zipAbortRef.current = controller;

    setZipPhase('importing');
    setZipProgress({ percent: 5, stage: 'Seçilmiş modellər çıxarılır...' });

    try {
      const result = await importModelsFromZip(zipArchive, zipSelectedPaths, {
        signal: controller.signal,
        onProgress: (p) => setZipProgress(p),
      });
      setZipImportResult(result);

      if (result.objects.length > 0) {
        commitScene((prev) => ({
          ...prev,
          objects: [...prev.objects, ...result.objects],
        }));
        setSelectedId(result.objects[0].id);
        setMode('object');
        showToast(
          `ZIP: ${result.totalImportedObjects} ${t.objectsAdded}` +
            (result.totalMissingResources > 0
              ? ` · ${result.totalMissingResources} ${t.toastMissingResSuffix}`
              : '')
        );
      } else {
        showToast(t.toastZipNoMesh);
      }
      setZipPhase('done');
    } catch (err) {
      if (err instanceof ZipImportError && err.code === 'CANCELLED') {
        setZipPhase('ready');
        showToast(t.toastZipImportCancelled);
        return;
      }
      setZipError(err instanceof Error ? err.message : t.toastZipImportError);
      setZipPhase('error');
    } finally {
      if (zipAbortRef.current === controller) {
        zipAbortRef.current = null;
      }
    }
  }, [commitScene, showToast, t.objectsAdded, t.toastMissingResSuffix, t.toastZipImportCancelled, t.toastZipImportError, t.toastZipNoMesh, zipArchive, zipSelectedPaths]);

  const handleLoadHdrFromZip = useCallback(
    async (entry: ZipFileEntry) => {
      if (!zipArchive) return;
      try {
        const obj = zipArchive.zip.file(entry.rawPath);
        if (!obj) return;
        const buf = await obj.async('arraybuffer');
        const res = parseHDRBuffer(buf);
        setHdrEnvTexture((prev) => {
          prev?.dispose();
          return res.texture;
        });
        commitScene(
          (prev) => ({ ...prev, world: { ...prev.world, envMapName: entry.fileName } }),
          true
        );
        showToast(`${t.toastZipHdrLoaded}: ${entry.fileName}`);
      } catch {
        showToast(t.toastHdrError);
      }
    },
    [commitScene, showToast, t.toastHdrError, t.toastZipHdrLoaded, zipArchive]
  );

  const handleExportZipSubmit = useCallback(
    async (options: ZipExportOptions) => {
      const group = viewportRef.current?.getExportScene();
      if (!group || group.children.length === 0) {
        showToast(t.toastNoVisibleObjects);
        return;
      }
      setZipExporting(true);
      try {
        const summary = await exportSceneToZipBlob(group, sceneDoc, options);
        triggerZipDownload(summary);
        showToast(`ZIP: ${summary.fileName} (${summary.fileList.length} ${t.zipFilesUnit})`);
        setZipExportOpen(false);
      } catch {
        showToast(t.toastZipExportError);
      } finally {
        setZipExporting(false);
      }
    },
    [sceneDoc, showToast, t.toastNoVisibleObjects, t.toastZipExportError, t.zipFilesUnit]
  );

  const handleImportFileBatch = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      // Handle dropped/selected .zip archive directly in interactive ZIP modal
      const zipFile = files.find((f) => f.name.toLowerCase().endsWith('.zip'));
      if (zipFile) {
        void handleOpenZipFile(zipFile);
        return;
      }
      const hasObj = files.some((f) => f.name.toLowerCase().endsWith('.obj'));
      const has3ds = files.some((f) => f.name.toLowerCase().endsWith('.3ds'));
      for (const f of files) {
        const l = f.name.toLowerCase();
        // Skip companion .mtl / textures already consumed by .obj / .3ds in the same drop batch
        if (hasObj && l.endsWith('.mtl')) continue;
        if ((hasObj || has3ds) && /\.(png|jpe?g|webp)$/i.test(l)) continue;
        await handleImportFile(
          f,
          files.filter((x) => x !== f)
        );
      }
    },
    [handleImportFile, handleOpenZipFile]
  );

  const handleExportGLB = useCallback(async () => {
    const group = viewportRef.current?.getExportScene();
    if (!group || group.children.length === 0) {
      showToast(t.toastNoVisibleObjects);
      return;
    }
    try {
      const liveCam = viewportRef.current?.getLiveCameraState() ?? undefined;
      const clip = buildSceneAnimationClip(
        sceneDoc.objects,
        sceneDoc.fps,
        'Threelender_Animation',
        sceneDoc.cameraKeyframes
      );
      await exportSceneToGLB(
        group,
        `${getLocalizedFileStem(sceneDoc.name, lang)}.glb`,
        clip ? [clip] : [],
        { camera: liveCam, cameraKeyframes: sceneDoc.cameraKeyframes }
      );
      showToast(t.toastGlbExported);
    } catch {
      showToast(t.toastGlbExportError);
    }
  }, [lang, sceneDoc.cameraKeyframes, sceneDoc.fps, sceneDoc.name, sceneDoc.objects, showToast, t.toastGlbExportError, t.toastGlbExported, t.toastNoVisibleObjects]);

  const handleExportOBJ = useCallback(() => {
    const group = viewportRef.current?.getExportScene();
    if (!group || group.children.length === 0) {
      showToast(t.toastNoVisibleObjects);
      return;
    }
    exportSceneToOBJ(group, `${getLocalizedFileStem(sceneDoc.name, lang)}.obj`);
    showToast(t.toastObjExported);
  }, [lang, sceneDoc.name, showToast, t.toastNoVisibleObjects, t.toastObjExported]);

  const handleExportOBJMTL = useCallback(() => {
    const group = viewportRef.current?.getExportScene();
    if (!group || group.children.length === 0) {
      showToast(t.toastNoVisibleObjects);
      return;
    }
    const { objFilename, mtlFilename } = exportSceneToOBJWithMTL(
      group,
      getLocalizedFileStem(sceneDoc.name, lang)
    );
    showToast(`${t.exportSection}: ${objFilename} + ${mtlFilename}`);
  }, [lang, sceneDoc.name, showToast, t.exportSection, t.toastNoVisibleObjects]);

  const handleExport3DS = useCallback(() => {
    const group = viewportRef.current?.getExportScene();
    if (!group || group.children.length === 0) {
      showToast(t.toastNoVisibleObjects);
      return;
    }
    const base = getLocalizedFileStem(sceneDoc.name, lang);
    const res = exportSceneTo3DS(group, `${base}.3ds`);
    showToast(
      res.warnings.length > 0
        ? `${t.toast3dsExported} (${res.meshCount} ${t.meshUnit}) · ${localizeEngineMessage(res.warnings[0], lang)}`
        : `${t.toast3dsExported} (${res.meshCount} ${t.meshUnit}, ${res.materialCount} mat)`
    );
  }, [lang, sceneDoc.name, showToast, t.meshUnit, t.toast3dsExported, t.toastNoVisibleObjects]);

  const handleExportDXF = useCallback(() => {
    const group = viewportRef.current?.getExportScene();
    if (!group || group.children.length === 0) {
      showToast(t.toastNoVisibleObjects);
      return;
    }
    const base = getLocalizedFileStem(sceneDoc.name, lang);
    exportSceneToDXF(group, `${base}.dxf`);
    showToast(t.toastDxfExported);
  }, [lang, sceneDoc.name, showToast, t.toastDxfExported, t.toastNoVisibleObjects]);

  const handleExportSTL = useCallback(() => {
    const group = viewportRef.current?.getExportScene();
    if (!group || group.children.length === 0) {
      showToast(t.toastNoVisibleObjects);
      return;
    }
    exportSceneToSTL(group, `${getLocalizedFileStem(sceneDoc.name, lang)}.stl`);
    showToast(t.toastStlExported);
  }, [lang, sceneDoc.name, showToast, t.toastNoVisibleObjects, t.toastStlExported]);

  const handleExportJSON = useCallback(() => {
    exportTextFile(
      serializeScene(sceneDoc),
      `${getLocalizedFileStem(sceneDoc.name, lang)}.json`,
      'application/json'
    );
    showToast(t.toastJsonSaved);
  }, [lang, sceneDoc, showToast, t.toastJsonSaved]);

  const handleExportTlndr = useCallback(() => {
    setTlndrExportOpen(true);
  }, []);

  const handleConfirmExportTlndr = useCallback(
    (result: TlndrEncodeResult, fileNameStem: string, level: TlndrOptimizationLevel) => {
      const base = resolveExportStem(fileNameStem, sceneDoc.name, lang);
      const fname = `${base}${TLNDR_EXTENSION}`;
      exportBinaryFile(result.buffer, fname, 'application/x-threelender');
      const rec = recordRecent({
        name: sceneDoc.name,
        fileName: fname,
        kind: 'tlndr',
        objectCount: sceneDoc.objects.length,
        sizeBytes: result.stats.compressedBytes,
      });
      setRecents(rec.updated);
      void saveRecentTlndrBlob(rec.activeId, result.buffer);
      const kb = (result.stats.compressedBytes / 1024).toFixed(1);
      const rawJsonBytes = new TextEncoder().encode(serializeScene(sceneDoc)).byteLength;
      const savedPct =
        rawJsonBytes > 0
          ? Math.max(0, Math.round(((rawJsonBytes - result.stats.compressedBytes) / rawJsonBytes) * 100))
          : 0;
      setTlndrExportOpen(false);
      showToast(
        lang === 'az'
          ? `${fname} (${level}) ixrac edildi (${kb} KB · -${savedPct}%)`
          : `${fname} (${level}) exported (${kb} KB · -${savedPct}%)`
      );
    },
    [lang, sceneDoc, showToast]
  );

  const handleRenderPreview = useCallback(() => {
    setIsPlaying(false);
    const url = viewportRef.current?.capturePNG(2);
    if (!url) {
      showToast(t.toastRenderFailed);
      return;
    }
    setRenderImageUrl(url);
  }, [showToast, t.toastRenderFailed]);

  const handleClearVideoResult = useCallback(() => {
    setVideoResult((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  const handleCancelVideoRender = useCallback(() => {
    videoAbortRef.current?.abort();
  }, []);

  const handleCloseRenderModal = useCallback(() => {
    videoAbortRef.current?.abort();
    handleClearVideoResult();
    setVideoRendering(false);
    setVideoProgress(null);
    setRenderImageUrl(null);
  }, [handleClearVideoResult]);

  const handleStartVideoRender = useCallback(
    async (options: VideoRenderOptions) => {
      const vp = viewportRef.current;
      if (!vp) return;
      const vs = getRenderVideoStrings(lang);

      setIsPlaying(false);
      handleClearVideoResult();
      const session = vp.beginVideoRenderSession(
        options.width,
        options.height,
        options.includeGrid
      );
      if (!session) {
        showToast(vs.videoFailedToast);
        return;
      }

      const controller = new AbortController();
      videoAbortRef.current = controller;
      setVideoRendering(true);
      setVideoProgress({
        frame: options.startFrame,
        rendered: 0,
        total: Math.max(1, options.endFrame - options.startFrame + 1),
        pct: 0,
      });

      try {
        const result = await renderSequenceToVideo(
          options,
          (frame, canvas, idx, total) => {
            session.drawFrame(frame, canvas, idx, total, options.cameraMode);
          },
          (p) => setVideoProgress(p),
          controller.signal,
          () => session.end()
        );
        setVideoResult(result);
        showToast(vs.videoRenderedToast);
      } catch (err) {
        session.end();
        if (err instanceof DOMException && err.name === 'AbortError') {
          showToast(vs.videoCancelledToast);
        } else {
          showToast(vs.videoFailedToast);
        }
      } finally {
        videoAbortRef.current = null;
        setVideoRendering(false);
      }
    },
    [handleClearVideoResult, lang, showToast]
  );

  const handleDownloadVideo = useCallback(
    (customName?: string) => {
      if (!videoResult) return;
      const stem = resolveExportStem(
        customName,
        `${localizeEntityName(sceneDoc.name, lang)}-video`,
        lang
      );
      const a = document.createElement('a');
      a.href = videoResult.url;
      a.download = `${stem}.${videoResult.extension}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast(getRenderVideoStrings(lang).videoDownloadedToast);
    },
    [lang, sceneDoc.name, showToast, videoResult]
  );

  const threeExportPayload = useMemo(() => {
    if (!threeExportOpen) {
      return {
        content: '',
        stats: { meshes: 0, vertices: 0, triangles: 0 },
        savingsPct: 0,
      };
    }
    const targets =
      threeExportScope === 'selected' && selectedIds.length > 0
        ? sceneDoc.objects.filter((o) => selectedIds.includes(o.id))
        : sceneDoc.objects.filter((o) => o.visible);

    const entries: ThreeJsExportEntry[] = [];
    let vertices = 0;
    let triangles = 0;
    for (const obj of targets) {
      const geo = viewportRef.current?.getEffectiveGeometryForObject(obj.id);
      if (!geo) continue;
      const pos = geo.getAttribute('position');
      const idx = geo.getIndex();
      if (!pos || pos.count === 0) {
        geo.dispose();
        continue;
      }
      vertices += pos.count;
      triangles += idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
      entries.push({ data: obj, geometry: geo });
    }

    if (entries.length === 0) {
      return {
        content: '',
        stats: { meshes: 0, vertices: 0, triangles: 0 },
        savingsPct: 0,
      };
    }

    const rawExportName =
      threeExportScope === 'selected' && targets[0] ? targets[0].name : sceneDoc.name;
    const exportName = localizeEntityName(rawExportName, lang);

    const liveCamera = viewportRef.current?.getLiveCameraState() ?? undefined;

    if (threeExportUseMathOptimize) {
      const optRes = optimizeScene(
        entries,
        exportName,
        'balanced',
        {
          includeLightsAndWorld: threeExportIncludeLights,
          includeKeyframes: threeExportIncludeKeyframes,
        },
        sceneDoc.lights,
        sceneDoc.world,
        {
          camera: liveCamera,
          cameraKeyframes: sceneDoc.cameraKeyframes,
          fps: sceneDoc.fps,
        }
      );
      const rawContent =
        threeExportMode === 'json'
          ? optRes.threeJson
          : threeExportMode === 'ts'
          ? optRes.tsCode
          : optRes.jsCode;
      const content =
        threeExportMode === 'json' ? rawContent : localizeGeneratedCodeComments(rawContent, lang);
      const stats = {
        meshes: entries.length,
        vertices: optRes.summary.optimizedVertices,
        triangles: optRes.summary.optimizedTriangles,
      };
      const savingsPct = optRes.summary.compressionPercent;
      optRes.dispose();
      entries.forEach((e) => e.geometry.dispose());
      return { content, stats, savingsPct };
    }

    const content =
      threeExportMode === 'json'
        ? generateThreeJsJSON(entries, exportName, {
            includeLightsAndWorld: threeExportIncludeLights,
            includeKeyframes: threeExportIncludeKeyframes,
            fps: sceneDoc.fps,
            lights: sceneDoc.lights,
            world: sceneDoc.world,
            camera: liveCamera,
            cameraKeyframes: sceneDoc.cameraKeyframes,
            pretty: true,
          })
        : localizeGeneratedCodeComments(
            generateThreeJsCode(entries, {
              format: threeExportMode,
              includeLightsAndWorld: threeExportIncludeLights,
              includeKeyframes: threeExportIncludeKeyframes,
              fps: sceneDoc.fps,
              sceneName: exportName,
              lights: sceneDoc.lights,
              world: sceneDoc.world,
              camera: liveCamera,
              cameraKeyframes: sceneDoc.cameraKeyframes,
            }),
            lang
          );

    entries.forEach((e) => e.geometry.dispose());
    return { content, stats: { meshes: entries.length, vertices, triangles }, savingsPct: 0 };
  }, [
    lang,
    sceneDoc.cameraKeyframes,
    sceneDoc.fps,
    sceneDoc.lights,
    sceneDoc.name,
    sceneDoc.objects,
    sceneDoc.world,
    selectedId,
    selectedIds,
    threeExportIncludeKeyframes,
    threeExportIncludeLights,
    threeExportMode,
    threeExportOpen,
    threeExportScope,
    threeExportUseMathOptimize,
  ]);

  const activeOptSettings = useMemo<OptimizationSettings>(
    () => (optMode === 'custom' ? optCustomSettings : OPTIMIZATION_PRESETS[optMode]),
    [optCustomSettings, optMode]
  );

  const optimizerResult = useMemo(() => {
    if (!optimizerOpen || superModeActive) return null;
    const targets = sceneDoc.objects.filter((o) => o.visible);
    if (targets.length === 0) return null;
    const entries: ThreeJsExportEntry[] = [];
    for (const obj of targets) {
      const geo = viewportRef.current?.getEffectiveGeometryForObject(obj.id);
      if (!geo) continue;
      entries.push({ data: obj, geometry: geo });
    }
    if (entries.length === 0) return null;
    const liveCamera = viewportRef.current?.getLiveCameraState() ?? undefined;
    const res = optimizeScene(
      entries,
      sceneDoc.name,
      optMode,
      optMode === 'custom' ? optCustomSettings : undefined,
      sceneDoc.lights,
      sceneDoc.world,
      {
        camera: liveCamera,
        cameraKeyframes: sceneDoc.cameraKeyframes,
        fps: sceneDoc.fps,
      }
    );
    entries.forEach((e) => e.geometry.dispose());
    return res;
  }, [
    optCustomSettings,
    optMode,
    optimizerOpen,
    sceneDoc.cameraKeyframes,
    sceneDoc.fps,
    sceneDoc.lights,
    sceneDoc.name,
    sceneDoc.objects,
    sceneDoc.world,
    superModeActive,
  ]);

  useEffect(() => {
    return () => {
      optimizerResult?.dispose();
    };
  }, [optimizerResult]);

  useEffect(() => {
    return () => {
      superResult?.dispose();
    };
  }, [superResult]);

  useEffect(() => {
    return () => {
      if (superTimerRef.current !== null) window.clearTimeout(superTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      zipAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!audioEngineRef.current) {
      audioEngineRef.current = new SceneAudioEngine();
    }
    audioEngineRef.current.sync(
      sceneDoc.audioTracks ?? [],
      currentFrame,
      sceneDoc.fps,
      isPlaying
    );
  }, [sceneDoc.audioTracks, sceneDoc.fps, currentFrame, isPlaying]);

  useEffect(() => {
    return () => {
      audioEngineRef.current?.dispose();
    };
  }, []);

  const handleImportAudioFile = useCallback(
    async (file: File) => {
      const fs = getFeatureStrings(lang);
      if (!isSupportedAudioFile(file.name)) {
        showToast(fs.audioUnsupportedToast);
        return;
      }
      if (file.size > MAX_AUDIO_FILE_BYTES) {
        showToast(fs.audioTooLargeToast);
        return;
      }
      const dataUrl = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      });
      if (!dataUrl) return;
      const durationSec = await readAudioDuration(dataUrl);
      const track = {
        id: `audio_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        dataUrl,
        mimeType: file.type || 'audio/mpeg',
        durationSec,
        startFrame: sceneDoc.startFrame,
        volume: 0.8,
        muted: false,
        loop: false,
      };
      commitScene((prev) => ({
        ...prev,
        audioTracks: [...(prev.audioTracks ?? []), track],
      }));
      showToast(`${fs.audioAddedToast}: ${file.name}`);
    },
    [commitScene, lang, sceneDoc.startFrame, showToast]
  );

  // Ensure drag-and-drop overlay never gets stuck if a drag is cancelled outside the window
  useEffect(() => {
    const resetDrag = () => {
      dragDepthRef.current = 0;
      setIsDragOver(false);
    };
    window.addEventListener('dragend', resetDrag);
    window.addEventListener('blur', resetDrag);
    window.addEventListener('drop', resetDrag);
    return () => {
      window.removeEventListener('dragend', resetDrag);
      window.removeEventListener('blur', resetDrag);
      window.removeEventListener('drop', resetDrag);
    };
  }, []);

  const executeSuperOptimization = useCallback((overrideSettings?: SuperModalSettings) => {
    const targets = sceneDoc.objects.filter((o) => o.visible);
    if (targets.length === 0) {
      setSuperResult(null);
      setSuperRunning(false);
      setSuperProgress(null);
      showToast(t.toastNoObjectsToAnalyze);
      return;
    }

    const cfg = overrideSettings ?? superSettingsRef.current;

    if (superTimerRef.current !== null) window.clearTimeout(superTimerRef.current);
    if (!superApplied) {
      setSuperBackupDoc(cloneSceneDocument(sceneDoc));
    }
    setSuperRunning(true);
    setSuperProgress({ percent: 5, stage: 'İlkin ölçü və backup hazırlanır...' });

    // Defer execution by one frame so the progress bar paints immediately
    superTimerRef.current = window.setTimeout(() => {
      const entries: ThreeJsExportEntry[] = [];
      for (const obj of targets) {
        const geo = viewportRef.current?.getEffectiveGeometryForObject(obj.id);
        if (!geo) continue;
        entries.push({ data: obj, geometry: geo });
      }
      if (entries.length === 0) {
        setSuperResult(null);
        setSuperRunning(false);
        setSuperProgress(null);
        return;
      }

      const liveCamera = viewportRef.current?.getLiveCameraState() ?? undefined;
      const res = runSuperOptimization(entries, sceneDoc.name, {
        lights: sceneDoc.lights,
        world: sceneDoc.world,
        camera: liveCamera,
        cameraKeyframes: sceneDoc.cameraKeyframes,
        fps: sceneDoc.fps,
        errorTolerance: cfg.errorTolerance,
        enableQuantizedMesh: cfg.enableQuantizedMesh,
        enableContourSimplify: cfg.enableContourSimplify,
        enableCompactCode: cfg.enableCompactCode,
        onProgress: (p) => setSuperProgress(p),
      });
      entries.forEach((e) => e.geometry.dispose());

      setSuperResult((prev) => {
        prev?.dispose();
        return res;
      });
      setSuperRunning(false);
      setSuperProgress({ percent: 100, stage: 'Super Optimasiya tamamlandı' });
      showToast(
        `${t.toastSuperReady}: -${res.stats.compressionPercent}% (${res.stats.mathReconstructedCount} ${t.optStatMathShort})`
      );
    }, 30);
  }, [sceneDoc, showToast, superApplied, t.optStatMathShort, t.toastNoObjectsToAnalyze, t.toastSuperReady]);

  const handleUpdateSuperSettings = useCallback((patch: Partial<SuperModalSettings>) => {
    const next: SuperModalSettings = { ...superSettingsRef.current, ...patch };
    superSettingsRef.current = next;
    setSuperSettings(next);
    executeSuperOptimization(next);
  }, [executeSuperOptimization]);

  const handleSelectSuperMode = useCallback(() => {
    setSuperModeActive(true);
    executeSuperOptimization();
  }, [executeSuperOptimization]);

  const handleApplySuperToScene = useCallback(() => {
    if (!superResult) return;
    const backup = superBackupDoc ?? cloneSceneDocument(sceneDoc);
    setSuperBackupDoc(backup);

    const geoById = new Map<string, THREE.BufferGeometry>();
    superResult.objects.forEach((rep, i) => {
      const child = superResult.rebuiltGroup.children[i] as THREE.Mesh | undefined;
      if (child?.isMesh) geoById.set(rep.id, child.geometry);
    });

    commitScene((prev) => ({
      ...prev,
      objects: prev.objects.map((obj) => {
        // Keep pure parametric primitives lightweight — don't needlessly bake them into customGeometry!
        if (!obj.customGeometry && obj.modifiers.length === 0 && obj.kind !== 'imported') {
          return obj;
        }
        const geo = geoById.get(obj.id);
        if (!geo) return obj;
        const serialized = serializeGeometryData(geo);
        return {
          ...obj,
          customGeometry: serialized,
          modifiers: [],
        };
      }),
    }));
    setSuperApplied(true);
    showToast(t.toastSuperApplied);
  }, [commitScene, sceneDoc, showToast, superBackupDoc, superResult, t.toastSuperApplied]);

  const handleRestoreSuperBackup = useCallback(() => {
    if (!superBackupDoc) {
      showToast(t.toastNoBackup);
      return;
    }
    pendingDragSnapshotRef.current = null;
    historyRef.current.push(cloneSceneDocument(sceneDocRef.current));
    forceHistoryTick((t) => t + 1);
    const restored = cloneSceneDocument(superBackupDoc);
    sceneDocRef.current = restored;
    setSceneDoc(restored);
    setSuperApplied(false);
    showToast(t.toastRestoredBackup);
  }, [showToast, superBackupDoc, t.toastNoBackup, t.toastRestoredBackup]);

  const handleCopyAnyText = useCallback(
    (text: string) => {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(
          () => showToast(t.toastCodeCopied),
          () => showToast(t.toastCopyFailed)
        );
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        try {
          ta.select();
          if (document.execCommand('copy')) {
            showToast(t.toastCodeCopied);
          } else {
            showToast(t.toastCopyFailed);
          }
        } catch {
          showToast(t.toastCopyFailed);
        } finally {
          document.body.removeChild(ta);
        }
      }
    },
    [showToast, t.toastCodeCopied, t.toastCopyFailed]
  );

  const handleOpenThreeExport = useCallback(() => {
    setThreeExportOpen(true);
  }, []);

  const handleDownloadThreeExport = useCallback(
    (customName?: string) => {
      if (!threeExportPayload.content) return;
      const rawBase =
        threeExportScope === 'selected' && selectedId
          ? sceneDoc.objects.find((o) => o.id === selectedId)?.name ?? sceneDoc.name
          : sceneDoc.name;
      const safeFile = resolveExportStem(customName, rawBase, lang, 'threelender-model');
      const ext =
        threeExportMode === 'ts'
          ? '.ts'
          : threeExportMode === 'json'
          ? '.three.json'
          : '.js';
      const mime =
        threeExportMode === 'json'
          ? 'application/json'
          : threeExportMode === 'ts'
          ? 'text/typescript;charset=utf-8'
          : 'text/javascript;charset=utf-8';
      exportTextFile(threeExportPayload.content, `${safeFile}${ext}`, mime);
      showToast(`${t.toastThreeFileLoaded} (${safeFile}${ext})`);
    },
    [
      lang,
      sceneDoc.name,
      sceneDoc.objects,
      selectedId,
      showToast,
      t.toastThreeFileLoaded,
      threeExportMode,
      threeExportPayload.content,
      threeExportScope,
    ]
  );

  // Blender Keyboard Shortcuts
  const anyModalOpen =
    helpOpen ||
    Boolean(renderImageUrl) ||
    threeExportOpen ||
    optimizerOpen ||
    zipModalOpen ||
    zipExportOpen ||
    tlndrExportOpen ||
    codeBuilderOpen ||
    Boolean(c4dReport) ||
    Boolean(psdReport);

  useEffect(() => {
    let shiftTapActive = false;
    let shiftDownAt = 0;

    const cancelShiftTap = () => {
      shiftTapActive = false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        cancelShiftTap();
        if (helpOpen) setHelpOpen(false);
        if (renderImageUrl) {
          if (videoRendering) handleCancelVideoRender();
          else handleCloseRenderModal();
        }
        if (threeExportOpen) setThreeExportOpen(false);
        if (optimizerOpen) setOptimizerOpen(false);
        if (c4dReport) setC4dReport(null);
        if (psdReport) setPsdReport(null);
        if (zipExportOpen && !zipExporting) setZipExportOpen(false);
        if (zipModalOpen && zipPhase !== 'analyzing' && zipPhase !== 'importing') {
          setZipModalOpen(false);
        }
        return;
      }

      if (inInput || anyModalOpen) {
        cancelShiftTap();
        return;
      }

      if (e.key === 'Shift') {
        if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
          shiftTapActive = true;
          shiftDownAt = performance.now();
        }
        return;
      }

      // Any other key pressed while holding Shift cancels the standalone Shift tap
      cancelShiftTap();

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        if (e.shiftKey) handleUngroupSelected();
        else handleGroupSelected();
        return;
      }

      if (e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (selectedIds.length > 0) handleDuplicateSelected();
        return;
      }

      switch (e.key.toLowerCase()) {
        case 'q':
          setTool('select');
          break;
        case 'g':
          if (!e.ctrlKey && !e.metaKey) setTool('translate');
          break;
        case 'r':
          setTool('rotate');
          break;
        case 's':
          setTool('scale');
          break;
        case 'tab':
          e.preventDefault();
          if (selectedId) {
            handleSetMode(mode === 'object' ? 'edit' : 'object');
          }
          break;
        case 'x':
        case 'delete':
          if (mode === 'object' && selectedIds.length > 0) handleDeleteSelected();
          else if (mode === 'edit' && selectedFaces.length > 0) handleDeleteFaces();
          break;
        case 'f':
          if (selectedId) viewportRef.current?.focusObject(selectedId);
          break;
        case 'i':
          if (timelineTrack === 'camera') handleAddCameraKeyframe();
          else handleAddKeyframe();
          break;
        case ' ':
          e.preventDefault();
          setIsPlaying((p) => !p);
          break;
        case 'h':
          setZenMode((z) => !z);
          break;
        case '?':
          setHelpOpen((h) => !h);
          break;
        case '1':
          viewportRef.current?.setCameraPreset('front');
          break;
        case '3':
          viewportRef.current?.setCameraPreset('right');
          break;
        case '7':
          viewportRef.current?.setCameraPreset('top');
          break;
        case '0':
          viewportRef.current?.setCameraPreset('perspective');
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key !== 'Shift' || !shiftTapActive) return;
      const elapsed = performance.now() - shiftDownAt;
      shiftTapActive = false;
      if (elapsed > 450 || anyModalOpen || mode !== 'object' || selectedIds.length === 0) return;
      const nextTool: TransformTool =
        tool === 'translate' ? 'rotate' : tool === 'rotate' ? 'scale' : 'translate';
      setTool(nextTool);
      const label =
        nextTool === 'translate' ? t.toolMove : nextTool === 'rotate' ? t.toolRotate : t.toolScale;
      showToast(label);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointerdown', cancelShiftTap);
    window.addEventListener('blur', cancelShiftTap);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerdown', cancelShiftTap);
      window.removeEventListener('blur', cancelShiftTap);
    };
  }, [
    anyModalOpen,
    c4dReport,
    handleAddCameraKeyframe,
    handleAddKeyframe,
    timelineTrack,
    handleDeleteFaces,
    handleDeleteSelected,
    handleDuplicateSelected,
    handleGroupSelected,
    handleUngroupSelected,
    handleRedo,
    handleSetMode,
    handleUndo,
    helpOpen,
    mode,
    optimizerOpen,
    psdReport,
    renderImageUrl,
    videoRendering,
    handleCancelVideoRender,
    handleCloseRenderModal,
    selectedFaces.length,
    selectedId,
    selectedIds,
    showToast,
    t.toolMove,
    t.toolRotate,
    t.toolScale,
    threeExportOpen,
    tool,
    zipExportOpen,
    zipExporting,
    zipModalOpen,
    zipPhase,
  ]);

  const selectedObj = sceneDoc.objects.find((o) => o.id === selectedId) ?? null;
  const ps = getPanelStrings(lang);

  return (
    <div
      className="relative flex h-dvh w-screen flex-col overflow-hidden overscroll-none bg-[#111215] text-[#eceef2]"
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setIsDragOver(true);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setIsDragOver(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        dragDepthRef.current = 0;
        setIsDragOver(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length === 0) return;
        void handleImportFileBatch(files);
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={IMPORT_ACCEPT_ATTR}
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) void handleImportFileBatch(files);
          e.target.value = '';
        }}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept={SUPPORTED_AUDIO_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportAudioFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip,application/zip"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleOpenZipFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={textureInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.psd"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && textureTargetIdRef.current) {
            void handleLoadTextureForObject(textureTargetIdRef.current, f);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={hdrInputRef}
        type="file"
        accept=".hdr"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleLoadHDRFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={skyInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,.hdr"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleLoadCustomSkyFile(f);
          e.target.value = '';
        }}
      />

      {!zenMode && (
        <TopBar
          sceneName={sceneDoc.name}
          mode={mode}
          shading={shading}
          canUndo={historyRef.current.canUndo()}
          canRedo={historyRef.current.canRedo()}
          zenMode={zenMode}
          hasSelection={Boolean(selectedId)}
          onSetMode={handleSetMode}
          onSetShading={setShading}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onAddPrimitive={handleAddPrimitive}
          onStartDragShape={(kind) => setDraggingShapeKind(kind)}
          onEndDragShape={() => {
            setDraggingShapeKind(null);
            setShapeDropPos(null);
            viewportRef.current?.setDropPreview(null);
          }}
          onToggleShapes={() => {
            setMode('object');
            setShapesOpen((v) => !v);
          }}
          shapesOpen={shapesOpen}
          onAddLight={handleAddLight}
          onOpenCodeBuilder={() => setCodeBuilderOpen(true)}
          onLoadPreset={handleLoadPreset}
          onSaveLocal={handleSaveLocal}
          onImportClick={() => fileInputRef.current?.click()}
          onImportZipClick={() => zipInputRef.current?.click()}
          recents={recents}
          onOpenRecent={(entry) => {
            void (async () => {
              const savedBuf = await loadRecentTlndrBlob(entry.id);
              if (savedBuf) {
                try {
                  const decoded = await decodeTlndr(savedBuf);
                  pendingDragSnapshotRef.current = null;
                  historyRef.current.clear();
                  forceHistoryTick((t) => t + 1);
                  sceneDocRef.current = decoded.doc;
                  setSceneDoc(decoded.doc);
                  setCurrentFrame(decoded.doc.startFrame);
                  setIsPlaying(false);
                  setSelectedId(decoded.doc.objects[0]?.id ?? null);
                  setMode('object');
                  if (decoded.camera) {
                    const cam = decoded.camera;
                    window.setTimeout(() => {
                      viewportRef.current?.applyCameraState(cam.position, cam.target, cam.fov);
                    }, 40);
                  }
                  const kb = (decoded.stats.compressedBytes / 1024).toFixed(1);
                  showToast(
                    lang === 'az'
                      ? `${decoded.doc.name}.tlndr açıldı (${decoded.doc.objects.length} obyekt · ${kb} KB)`
                      : `${decoded.doc.name}.tlndr opened (${decoded.doc.objects.length} objects · ${kb} KB)`
                  );
                  return;
                } catch {
                  // Fall through to file picker hint
                }
              }
              showToast(
                lang === 'az'
                  ? `${entry.fileName || entry.name} lokal yaddaşda tapılmadı`
                  : `${entry.fileName || entry.name} not found in local storage`
              );
            })();
          }}
          onClearRecents={() => setRecents(clearRecents())}
          onExportGLB={() => void handleExportGLB()}
          onExportOBJ={handleExportOBJ}
          onExportOBJMTL={handleExportOBJMTL}
          onExportSTL={handleExportSTL}
          onExport3DS={handleExport3DS}
          onExportDXF={handleExportDXF}
          onExportZip={() => setZipExportOpen(true)}
          onExportJSON={handleExportJSON}
          onExportTlndr={handleExportTlndr}
          onExportThreeJS={handleOpenThreeExport}
          onOpenOptimizer={() => setOptimizerOpen(true)}
          onRenderPreview={handleRenderPreview}
          onCameraPreset={(p) => viewportRef.current?.setCameraPreset(p)}
          onToggleZen={() => setZenMode((z) => !z)}
          onOpenHelp={() => setHelpOpen(true)}
          toolsOpen={toolsOpen}
          inspectorOpen={inspectorOpen}
          timelineOpen={!timelineCollapsed}
          onToggleTools={() => setToolsOpen((v) => !v)}
          onToggleInspector={() => setInspectorOpen((v) => !v)}
          onToggleTimeline={() => setTimelineCollapsed((c) => !c)}
        />
      )}

      {/* Compact Quick Bar for Portrait / Narrow Screens (keeps landscape untouched) */}
      {!zenMode && isPortraitCompact && (
        <div className="flex h-9 shrink-0 items-center gap-1.5 overflow-x-auto studio-scroll border-b border-[#30343d] bg-[#15171c] px-2 select-none">
          <div className="flex items-center gap-0.5 pr-1.5 border-r border-[#2b2f38] shrink-0">
            <button
              type="button"
              aria-label={t.undo}
              disabled={!historyRef.current.canUndo()}
              onClick={handleUndo}
              className={`p-1.5 rounded ${
                historyRef.current.canUndo()
                  ? 'text-[#c2c7d0] hover:bg-[#25282f] hover:text-[#eceef2] cursor-pointer'
                  : 'text-[#4e5460] cursor-not-allowed'
              }`}
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={t.redo}
              disabled={!historyRef.current.canRedo()}
              onClick={handleRedo}
              className={`p-1.5 rounded ${
                historyRef.current.canRedo()
                  ? 'text-[#c2c7d0] hover:bg-[#25282f] hover:text-[#eceef2] cursor-pointer'
                  : 'text-[#4e5460] cursor-not-allowed'
              }`}
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-0.5 rounded bg-[#111317] p-0.5 border border-[#2a2e37] shrink-0">
            {(
              [
                ['object', t.modeObject],
                ['edit', t.modeEdit],
                ['sculpt', t.modeSculpt],
              ] as [EditorMode, string][]
            ).map(([m, label]) => {
              const disabled = m !== 'object' && !selectedId;
              const active = mode === m;
              return (
                <button
                  key={m}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleSetMode(m)}
                  className={`px-2.5 py-0.5 text-[11px] font-medium rounded-sm whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#e87a2e] text-[#111215]'
                      : disabled
                      ? 'text-[#555b67] cursor-not-allowed'
                      : 'text-[#b5bcc8] hover:text-[#eceef2] hover:bg-[#23262d] cursor-pointer'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="h-4 w-px bg-[#2b2f38] shrink-0" />

          <div className="flex items-center gap-0.5 rounded bg-[#111317] p-0.5 border border-[#2a2e37] shrink-0">
            {(
              [
                ['solid', 'Solid'],
                ['wireframe', 'Wire'],
                ['material', 'Mat'],
                ['rendered', 'Rend'],
                ['normals', 'Norm'],
                ['xray', 'XRay'],
              ] as [ShadingMode, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setShading(id)}
                className={`px-2 py-0.5 text-[10px] font-medium rounded-sm whitespace-nowrap cursor-pointer ${
                  shading === id
                    ? 'bg-[#2f343e] text-[#eceef2]'
                    : 'text-[#8c93a0] hover:text-[#eceef2]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Docked Workspace */}
      <main className="relative flex flex-1 min-h-0 overflow-hidden">
        {/* Portrait overlay backdrop when drawer or sheet is open */}
        {!zenMode && isPortraitCompact && (toolsOpen || inspectorOpen) && (
          <button
            type="button"
            aria-label={t.close}
            onClick={() => {
              setToolsOpen(false);
              setInspectorOpen(false);
            }}
            className="absolute inset-0 z-30 bg-black/45 cursor-default"
          />
        )}

        {!zenMode && toolsOpen && (
          <div
            className={
              isPortraitCompact
                ? 'absolute inset-y-0 left-0 z-40 flex shadow-2xl'
                : 'flex shrink-0'
            }
          >
            <ToolShelf
              mode={mode}
              tool={tool}
              space={space}
              editSubMode={editSubMode}
              sculptBrush={sculptBrush}
              sculptRadius={sculptRadius}
              sculptStrength={sculptStrength}
              hasSelection={Boolean(selectedId)}
              selectedFaceCount={selectedFaces.length}
              selectedVertexIndex={selectedVertexIndex}
              onClosePanel={() => setToolsOpen(false)}
              onSetTool={setTool}
              onToggleSpace={() => setSpace((s) => (s === 'world' ? 'local' : 'world'))}
              onSnapToGround={handleSnapToGround}
              onDuplicate={handleDuplicateSelected}
              onFocus={() => selectedId && viewportRef.current?.focusObject(selectedId)}
              onDelete={handleDeleteSelected}
              onSetEditSubMode={(sub) => {
                setEditSubMode(sub);
                setSelectedFaces([]);
                setSelectedVertexIndex(null);
                setSelectedVertexPos(null);
              }}
              onExtrudeFaces={handleExtrudeFaces}
              onInsetFaces={handleInsetFaces}
              onSubdivideMesh={handleSubdivideMesh}
              onDeleteFaces={handleDeleteFaces}
              onFlipNormals={handleFlipNormals}
              onSmoothMesh={handleSmoothMesh}
              onSelectAllFaces={handleSelectAllFaces}
              onClearFaces={() => setSelectedFaces([])}
              onNudgeVertex={handleNudgeVertex}
              onSetSculptBrush={setSculptBrush}
              onSetSculptRadius={setSculptRadius}
              onSetSculptStrength={setSculptStrength}
              shapesOpen={shapesOpen}
              onToggleShapes={() => setShapesOpen((v) => !v)}
            />
          </div>
        )}

        {/* Geometric Shapes Drag-and-Drop Library Panel */}
        {!zenMode && mode === 'object' && shapesOpen && (
          <div
            className={
              isPortraitCompact
                ? 'absolute inset-y-0 left-12 z-40 flex shadow-2xl'
                : 'flex shrink-0'
            }
          >
            <ShapeLibraryPanel
              onAddShape={(kind) => handleAddPrimitiveAt(kind)}
              onStartDragShape={(kind) => setDraggingShapeKind(kind)}
              onEndDragShape={() => {
                setDraggingShapeKind(null);
                setShapeDropPos(null);
                viewportRef.current?.setDropPreview(null);
              }}
              onClose={() => setShapesOpen(false)}
            />
          </div>
        )}

        {/* Unobstructed Central 3D Viewport */}
        <section
          className="relative flex-1 min-w-0 min-h-0 overflow-hidden"
          onDragEnter={(e) => {
            const isShape =
              draggingShapeKind !== null || e.dataTransfer.types.includes(SHAPE_DRAG_MIME);
            if (!isShape) return;
            e.preventDefault();
            e.stopPropagation();
          }}
          onDragOver={(e) => {
            const isShape =
              draggingShapeKind !== null || e.dataTransfer.types.includes(SHAPE_DRAG_MIME);
            if (!isShape) return;
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = 'copy';
            const kind = draggingShapeKind ?? 'cube';
            const hit = viewportRef.current?.pickDropPosition(e.clientX, e.clientY, kind);
            if (hit) {
              setShapeDropPos(hit.position);
              viewportRef.current?.setDropPreview(hit.position, hit.surfaceY);
            }
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setShapeDropPos(null);
              viewportRef.current?.setDropPreview(null);
            }
          }}
          onDrop={(e) => {
            const isShape =
              draggingShapeKind !== null || e.dataTransfer.types.includes(SHAPE_DRAG_MIME);
            if (!isShape) return;
            const rawKind = (
              e.dataTransfer.getData(SHAPE_DRAG_MIME) ||
              draggingShapeKind ||
              e.dataTransfer.getData('text/plain') ||
              ''
            ).trim() as PrimitiveKind;
            if (!rawKind || !(rawKind in PRIMITIVE_LABELS)) return;
            e.preventDefault();
            e.stopPropagation();
            const hit = viewportRef.current?.pickDropPosition(e.clientX, e.clientY, rawKind);
            handleAddPrimitiveAt(rawKind, hit?.position);
            setDraggingShapeKind(null);
            setShapeDropPos(null);
            viewportRef.current?.setDropPreview(null);
          }}
        >
          <Viewport3D
            ref={viewportRef}
            objects={sceneDoc.objects}
            lights={sceneDoc.lights}
            world={sceneDoc.world}
            selectedId={selectedId}
            selectedIds={selectedIds}
            mode={mode}
            editSubMode={editSubMode}
            tool={tool}
            space={space}
            shading={shading}
            sculptBrush={sculptBrush}
            sculptRadius={sculptRadius}
            sculptStrength={sculptStrength}
            selectedFaces={selectedFaces}
            selectedVertexIndex={selectedVertexIndex}
            currentFrame={currentFrame}
            isPlaying={isPlaying}
            startFrame={sceneDoc.startFrame}
            endFrame={sceneDoc.endFrame}
            fps={sceneDoc.fps}
            cameraKeyframes={sceneDoc.cameraKeyframes}
            onSelectObject={handleSelectObject}
            onObjectTransform={handleObjectTransform}
            onObjectsTransform={handleObjectsTransform}
            onObjectTransformStart={handleObjectTransformStart}
            onObjectTransformCancel={handleObjectTransformCancel}
            onToggleFaceSelection={(idx, additive) => {
              setSelectedFaces((prev) => {
                if (additive) {
                  return prev.includes(idx) ? prev.filter((f) => f !== idx) : [...prev, idx];
                }
                return [idx];
              });
            }}
            onSelectVertex={(idx, pos) => {
              setSelectedVertexIndex(idx);
              setSelectedVertexPos(pos);
            }}
            onCommitCustomGeometry={handleCommitCustomGeometry}
            onFrameAdvance={setCurrentFrame}
            onStatsChange={(st, selSt) => {
              setSceneStats(st);
              setSelectedStats(selSt);
            }}
            hdrEnvTexture={hdrEnvTexture}
            customSkyTexture={customSkyTexture}
          />

          {/* Live 3D Shape Drag-and-Drop Coordinate Badge */}
          {draggingShapeKind && shapeDropPos && (
            <div className="pointer-events-none absolute left-1/2 top-11 z-30 -translate-x-1/2 rounded-full border border-[#e87a2e]/70 bg-[#181a1f]/90 px-3 py-1 text-[11px] font-medium text-[#eceef2] shadow-lg backdrop-blur-xs">
              <span className="text-[#f4a261] font-semibold">
                {localizePrimitive(draggingShapeKind, lang)}
              </span>{' '}
              <span className="font-mono text-[10px] text-[#9aa0ab]">
                ({shapeDropPos[0].toFixed(1)}, {shapeDropPos[1].toFixed(1)}, {shapeDropPos[2].toFixed(1)})
              </span>
            </div>
          )}

          {/* Quiet Top-Left Viewport Info (unboxed, zero pills) */}
          <div className="pointer-events-none absolute left-2.5 sm:left-3 top-2.5 flex max-w-[55%] sm:max-w-[65%] items-center gap-1.5 sm:gap-2 truncate text-[11px] font-medium text-[#b5bcc8] drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
            <span className="text-[#eceef2] truncate">
              {mode === 'object'
                ? t.modeObjectLong
                : mode === 'edit'
                ? t.modeEditLong
                : t.modeSculptLong}
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-[#6f7683]">·</span>
            <span className="hidden sm:inline font-mono tabular-nums text-[#9aa0ab]">
              {sceneStats.vertices.toLocaleString()} {t.vertices} · {sceneStats.triangles.toLocaleString()} {t.triangles}
            </span>
          </div>

          {/* Quiet Top-Right Camera Quick Buttons */}
          <div className="absolute right-3 top-2.5 flex items-center gap-1">
            {zenMode && (
              <button
                type="button"
                onClick={() => setZenMode(false)}
                className="flex items-center gap-1 rounded border border-[#3a3f4a] bg-[#1a1c20]/90 px-2.5 py-1 text-[11px] font-medium text-[#eceef2] hover:bg-[#e87a2e] hover:text-[#111215] cursor-pointer"
              >
                <Eye className="h-3 w-3" /> {t.panelsBtn}
              </button>
            )}
            <div className="hidden sm:flex items-center gap-0.5 rounded border border-[#2f343e] bg-[#181a1f]/90 p-0.5">
              {(
                [
                  ['front', t.camFront.replace(/\s*\(\d+\)/, '')],
                  ['right', t.camRight.replace(/\s*\(\d+\)/, '')],
                  ['top', t.camTop.replace(/\s*\(\d+\)/, '')],
                  ['iso', t.camIso.slice(0, 3)],
                ] as [CameraPreset, string][]
              ).map(([p, label]) => (
                <button
                  key={p}
                  type="button"
                  title={label}
                  onClick={() => viewportRef.current?.setCameraPreset(p)}
                  className="px-2 py-0.5 text-[10px] font-medium text-[#b5bcc8] rounded-sm hover:bg-[#2a2e37] hover:text-[#eceef2] cursor-pointer"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Non-intrusive Edge Seam Panel Toggles */}
          {!zenMode && (
            <>
              {/* Left seam: Tools panel toggle */}
              {!(isPortraitCompact && toolsOpen) && (
                <button
                  type="button"
                  aria-label={ps.toolsPanel}
                  title={ps.toolsPanel}
                  aria-pressed={toolsOpen}
                  onClick={() => {
                    setToolsOpen((o) => {
                      const next = !o;
                      if (next && isPortraitCompact) setInspectorOpen(false);
                      return next;
                    });
                  }}
                  className="absolute left-0 top-1/2 z-20 flex h-12 w-4 -translate-y-1/2 items-center justify-center rounded-r border border-l-0 border-[#30343d] bg-[#181a1f]/75 text-[#8d94a2] backdrop-blur-xs transition-colors hover:bg-[#262a33] hover:text-[#eceef2] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e87a2e] cursor-pointer"
                >
                  {toolsOpen ? (
                    <ChevronLeft className="h-3 w-3" />
                  ) : (
                    <ChevronRight className="h-3 w-3" />
                  )}
                </button>
              )}

              {/* Right seam (landscape) or Bottom seam (portrait): Inspector panel toggle */}
              {isPortraitCompact ? (
                !inspectorOpen && (
                  <button
                    type="button"
                    aria-label={ps.inspectorPanel}
                    title={ps.inspectorPanel}
                    aria-pressed={false}
                    onClick={() => {
                      setToolsOpen(false);
                      setInspectorOpen(true);
                    }}
                    className="absolute bottom-0 left-1/2 z-20 flex h-4 w-16 -translate-x-1/2 items-center justify-center rounded-t border border-b-0 border-[#30343d] bg-[#181a1f]/80 text-[#8d94a2] backdrop-blur-xs transition-colors hover:bg-[#262a33] hover:text-[#eceef2] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e87a2e] cursor-pointer"
                  >
                    <ChevronUp className="h-3 w-3" />
                  </button>
                )
              ) : (
                <button
                  type="button"
                  aria-label={ps.inspectorPanel}
                  title={ps.inspectorPanel}
                  aria-pressed={inspectorOpen}
                  onClick={() => setInspectorOpen((o) => !o)}
                  className="absolute right-0 top-1/2 z-20 flex h-12 w-4 -translate-y-1/2 items-center justify-center rounded-l border border-r-0 border-[#30343d] bg-[#181a1f]/75 text-[#8d94a2] backdrop-blur-xs transition-colors hover:bg-[#262a33] hover:text-[#eceef2] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e87a2e] cursor-pointer"
                >
                  {inspectorOpen ? (
                    <ChevronRight className="h-3 w-3" />
                  ) : (
                    <ChevronLeft className="h-3 w-3" />
                  )}
                </button>
              )}
            </>
          )}

          {/* Empty Scene Hint */}
          {sceneDoc.objects.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="pointer-events-auto flex flex-col items-center gap-3 rounded-lg border border-[#30343d] bg-[#1a1c20]/95 px-6 py-5 text-center shadow-lg">
                <Camera className="h-6 w-6 text-[#7e8592]" />
                <div>
                  <p className="text-sm font-semibold text-[#eceef2]">{t.emptySceneTitle}</p>
                  <p className="mt-0.5 text-xs text-[#9aa0ab]">
                    {t.emptySceneDesc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleAddPrimitive('cube')}
                  className="flex items-center gap-1.5 rounded bg-[#e87a2e] px-3.5 py-1.5 text-xs font-semibold text-[#111215] hover:bg-[#f28b42] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> {t.addCubeBtn}
                </button>
              </div>
            </div>
          )}

          {/* Action Feedback Toast */}
          {toast && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-none absolute bottom-6 sm:bottom-3 left-3 rounded border border-[#3a3f4a] bg-[#1a1c20]/95 px-3 py-1.5 text-xs text-[#eceef2] shadow-lg"
            >
              {toast}
            </div>
          )}

          {/* Compact Selected Object Hint */}
          {selectedObj && !toast && !zenMode && (
            <div className="pointer-events-none absolute bottom-5 sm:bottom-2.5 left-3 max-w-[calc(100%-1.5rem)] truncate text-[11px] text-[#8d94a2] drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
              {t.selectedLabel}: <span className="text-[#eceef2]">{localizeEntityName(selectedObj.name, lang)}</span>
              <span className="hidden md:inline text-[#6f7683]"> · {t.controlsHint}</span>
            </div>
          )}
        </section>

        {/* Right Docked Inspector & Outliner (bottom sheet on portrait, docked panel on landscape) */}
        {!zenMode && inspectorOpen && (
          <div
            className={
              isPortraitCompact
                ? 'absolute inset-x-0 bottom-0 z-40 flex h-[52dvh] max-h-[460px]'
                : 'flex shrink-0'
            }
          >
            <InspectorPanel
              objects={sceneDoc.objects}
              groups={sceneDoc.groups}
              lights={sceneDoc.lights}
              world={sceneDoc.world}
              selectedId={selectedId}
              selectedIds={selectedIds}
              selectedLightId={selectedLightId}
              activeTab={inspectorTab}
              selectedStats={selectedStats}
              compactSheet={isPortraitCompact}
              onClosePanel={() => setInspectorOpen(false)}
              onSetTab={setInspectorTab}
              onSelectObject={handleSelectObject}
              onGroupSelected={handleGroupSelected}
              onUngroupSelected={handleUngroupSelected}
              onSelectGroup={handleSelectGroup}
              onToggleGroupCollapsed={handleToggleGroupCollapsed}
              onToggleGroupVisible={handleToggleGroupVisible}
              onRenameGroup={handleRenameGroup}
              onUngroupById={handleUngroupById}
              onDeleteGroup={handleDeleteGroup}
              onSelectLight={setSelectedLightId}
              onToggleObjectVisible={(id) =>
                commitScene(
                  (prev) => ({
                    ...prev,
                    objects: prev.objects.map((o) =>
                      o.id === id ? { ...o, visible: !o.visible } : o
                    ),
                  }),
                  true
                )
              }
              onToggleLightVisible={(id) =>
                commitScene(
                  (prev) => ({
                    ...prev,
                    lights: prev.lights.map((l) =>
                      l.id === id ? { ...l, visible: !l.visible } : l
                    ),
                  }),
                  true
                )
              }
              onRenameObject={(id, name) =>
                commitScene(
                  (prev) => ({
                    ...prev,
                    objects: prev.objects.map((o) => (o.id === id ? { ...o, name } : o)),
                  }),
                  true,
                  { coalesceKey: `rename:${id}`, windowMs: 1200 }
                )
              }
              onDuplicateObject={handleDuplicateObject}
              onDeleteObject={handleDeleteObject}
              onDeleteLight={(id) =>
                commitScene((prev) => ({
                  ...prev,
                  lights: prev.lights.filter((l) => l.id !== id),
                }))
              }
              onUpdateTransform={handleInspectorTransform}
              onResetTransform={handleResetTransform}
              onUpdateObjectFlags={(id, patch) =>
                commitScene(
                  (prev) => ({
                    ...prev,
                    objects: prev.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)),
                  }),
                  true
                )
              }
              onUpdateMaterial={handleUpdateMaterial}
              onAddModifier={handleAddModifier}
              onUpdateModifier={handleUpdateModifier}
              onRemoveModifier={handleRemoveModifier}
              onMoveModifier={handleMoveModifier}
              onApplyModifiers={handleApplyModifiers}
              onUpdateLight={(id, patch) => {
                const keys = Object.keys(patch);
                commitScene(
                  (prev) => ({
                    ...prev,
                    lights: prev.lights.map((l) => (l.id === id ? { ...l, ...patch } : l)),
                  }),
                  true,
                  keys.length === 1 ? { coalesceKey: `light:${id}:${keys[0]}` } : undefined
                );
              }}
              onUpdateWorld={(patch: Partial<WorldSettings>) => {
                const keys = Object.keys(patch);
                commitScene(
                  (prev) => ({ ...prev, world: { ...prev.world, ...patch } }),
                  true,
                  keys.length === 1 ? { coalesceKey: `world:${keys[0]}` } : undefined
                );
              }}
              onUploadTexture={(objId) => {
                textureTargetIdRef.current = objId;
                textureInputRef.current?.click();
              }}
              onExportTexture={(objId, format) => void handleExportTexture(objId, format)}
              onClearTexture={(objId) => {
                commitScene((prev) => ({
                  ...prev,
                  objects: prev.objects.map((o) =>
                    o.id === objId
                      ? {
                          ...o,
                          material: { ...o.material, mapDataUrl: undefined, mapName: undefined },
                        }
                      : o
                  ),
                }));
                showToast('Tekstura silindi');
              }}
              onUploadHDR={() => hdrInputRef.current?.click()}
              onClearHDR={() => {
                setHdrEnvTexture((prev) => {
                  prev?.dispose();
                  return null;
                });
                commitScene(
                  (prev) => ({ ...prev, world: { ...prev.world, envMapName: undefined } }),
                  true
                );
                showToast(t.toastDefaultIblRestored);
              }}
              onUploadCustomSky={() => skyInputRef.current?.click()}
              onClearCustomSky={handleClearCustomSky}
            />
          </div>
        )}
      </main>

      {!zenMode && (() => {
        const roundedFrame = Math.round(currentFrame);
        const vecDiff = (a: [number, number, number], b: [number, number, number]) =>
          Math.abs(a[0] - b[0]) > 1e-3 || Math.abs(a[1] - b[1]) > 1e-3 || Math.abs(a[2] - b[2]) > 1e-3;
        const keyframeDirty =
          !isPlaying &&
          selectedIds.some((id) => {
            const obj = sceneDoc.objects.find((o) => o.id === id);
            if (!obj) return false;
            const existingKf = obj.keyframes.find((k) => k.frame === roundedFrame);
            if (!existingKf) return false;
            const liveT = viewportRef.current?.getLiveObjectTransform(id);
            const curPos = liveT?.position ?? obj.position;
            const curRot = liveT?.rotation ?? obj.rotation;
            const curScale = liveT?.scale ?? obj.scale;
            return (
              vecDiff(curPos, existingKf.position) ||
              vecDiff(curRot, existingKf.rotation) ||
              vecDiff(curScale, existingKf.scale)
            );
          });
        const cameraKf = !isPlaying
          ? (sceneDoc.cameraKeyframes ?? []).find((k) => k.frame === roundedFrame)
          : undefined;
        const liveCam = cameraKf ? viewportRef.current?.getLiveCameraState() : null;
        const cameraKeyframeDirty = Boolean(
          cameraKf &&
            liveCam &&
            (vecDiff(liveCam.position, cameraKf.position) ||
              vecDiff(liveCam.target, cameraKf.target) ||
              Math.abs(liveCam.fov - (cameraKf.fov ?? 42)) > 0.05)
        );
        return (
          <TimelineBar
            frame={currentFrame}
            startFrame={sceneDoc.startFrame}
            endFrame={sceneDoc.endFrame}
            fps={sceneDoc.fps}
            playing={isPlaying}
            collapsed={timelineCollapsed}
            graphOpen={graphOpen}
            hasSelection={Boolean(selectedId)}
            keyframeDirty={keyframeDirty}
            keyframes={selectedObj?.keyframes ?? []}
            cameraKeyframes={sceneDoc.cameraKeyframes ?? []}
            cameraKeyframeDirty={cameraKeyframeDirty}
            timelineTrack={timelineTrack}
            onChangeTrack={setTimelineTrack}
            onToggleCollapse={() => setTimelineCollapsed((c) => !c)}
            onToggleGraph={() => setGraphOpen((g) => !g)}
            onSetFrame={setCurrentFrame}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onSetPlaying={setIsPlaying}
            onSetEndFrame={(end) =>
              commitScene(
                (prev) => ({ ...prev, endFrame: end }),
                true,
                { coalesceKey: 'timeline:endFrame' }
              )
            }
            onAddKeyframe={
              timelineTrack === 'camera' ? handleAddCameraKeyframe : handleAddKeyframe
            }
            onRemoveKeyframe={
              timelineTrack === 'camera' ? handleRemoveCameraKeyframe : handleRemoveKeyframe
            }
            onMoveKeyframe={
              timelineTrack === 'camera' ? handleMoveCameraKeyframe : handleMoveKeyframe
            }
            onUpdateSegmentEasing={
              timelineTrack === 'camera'
                ? handleUpdateCameraSegmentEasing
                : handleUpdateSegmentEasing
            }
            onApplyEasingToAll={
              timelineTrack === 'camera'
                ? handleApplyCameraEasingToAll
                : handleApplyEasingToAll
            }
            audioTracks={sceneDoc.audioTracks ?? []}
            onAddAudioClick={() => audioInputRef.current?.click()}
            onToggleAudioMute={(id) =>
              commitScene((prev) => ({
                ...prev,
                audioTracks: (prev.audioTracks ?? []).map((tr) =>
                  tr.id === id ? { ...tr, muted: !tr.muted } : tr
                ),
              }))
            }
            onAudioVolumeChange={(id, volume) =>
              commitScene((prev) => ({
                ...prev,
                audioTracks: (prev.audioTracks ?? []).map((tr) =>
                  tr.id === id ? { ...tr, volume, muted: volume <= 0 ? true : false } : tr
                ),
              }))
            }
            onRemoveAudioTrack={(id) =>
              commitScene((prev) => ({
                ...prev,
                audioTracks: (prev.audioTracks ?? []).filter((tr) => tr.id !== id),
              }))
            }
          />
        );
      })()}

      <RenderModal
        imageUrl={renderImageUrl}
        defaultFileName={`${getLocalizedFileStem(sceneDoc.name, lang)}-render`}
        sceneStartFrame={sceneDoc.startFrame}
        sceneEndFrame={sceneDoc.endFrame}
        sceneFps={sceneDoc.fps}
        cameraKeyframeCount={sceneDoc.cameraKeyframes?.length ?? 0}
        videoRendering={videoRendering}
        videoProgress={videoProgress}
        videoResult={videoResult}
        onStartVideoRender={handleStartVideoRender}
        onCancelVideoRender={handleCancelVideoRender}
        onClearVideoResult={handleClearVideoResult}
        onDownloadVideo={handleDownloadVideo}
        onClose={handleCloseRenderModal}
        onDownload={(customName) => {
          if (renderImageUrl) {
            const stem = resolveExportStem(
              customName,
              `${localizeEntityName(sceneDoc.name, lang)}-render`,
              lang
            );
            exportDataUrl(renderImageUrl, `${stem}.png`);
            showToast(t.toastPngDownloaded);
          }
        }}
      />
      <ThreeJSExportModal
        open={threeExportOpen}
        hasSelection={Boolean(selectedId)}
        selectedName={selectedObj ? localizeEntityName(selectedObj.name, lang) : null}
        defaultFileName={getLocalizedFileStem(
          threeExportScope === 'selected' && selectedObj ? selectedObj.name : sceneDoc.name,
          lang,
          'threelender-model'
        )}
        outputMode={threeExportMode}
        scope={threeExportScope === 'selected' && !selectedId ? 'scene' : threeExportScope}
        includeLightsAndWorld={threeExportIncludeLights}
        includeKeyframes={threeExportIncludeKeyframes}
        useMathOptimize={threeExportUseMathOptimize}
        optimizedSavingsPct={threeExportPayload.savingsPct}
        content={threeExportPayload.content}
        stats={threeExportPayload.stats}
        onChangeMode={setThreeExportMode}
        onChangeScope={setThreeExportScope}
        onToggleLightsAndWorld={setThreeExportIncludeLights}
        onToggleKeyframes={setThreeExportIncludeKeyframes}
        onToggleMathOptimize={setThreeExportUseMathOptimize}
        onDownload={handleDownloadThreeExport}
        onCopySuccess={() => showToast(t.toastThreeCopied)}
        onClose={() => setThreeExportOpen(false)}
      />
      <OptimizationModal
        open={optimizerOpen}
        defaultFileName={getLocalizedFileStem(sceneDoc.name, lang)}
        mode={optMode}
        settings={activeOptSettings}
        result={optimizerResult}
        onChangeMode={(m) => {
          setSuperModeActive(false);
          setOptMode(m);
          if (m !== 'custom') setOptCustomSettings({ ...OPTIMIZATION_PRESETS[m] });
        }}
        onUpdateSettings={(patch) => {
          setSuperModeActive(false);
          setOptMode('custom');
          setOptCustomSettings((prev) => ({ ...prev, ...patch }));
        }}
        onExportJS={(customName) => {
          if (!optimizerResult) return;
          const base = resolveExportStem(customName, sceneDoc.name, lang);
          exportTextFile(
            localizeGeneratedCodeComments(optimizerResult.jsCode, lang),
            `${base}.optimized.js`,
            'text/javascript;charset=utf-8'
          );
          showToast(t.toastOptJsDownloaded);
        }}
        onExportTS={(customName) => {
          if (!optimizerResult) return;
          const base = resolveExportStem(customName, sceneDoc.name, lang);
          exportTextFile(
            localizeGeneratedCodeComments(optimizerResult.tsCode, lang),
            `${base}.optimized.ts`,
            'text/typescript;charset=utf-8'
          );
          showToast(t.toastOptTsDownloaded);
        }}
        onExportJSON={(customName) => {
          if (!optimizerResult) return;
          const base = resolveExportStem(customName, sceneDoc.name, lang);
          exportTextFile(optimizerResult.threeJson, `${base}.optimized.three.json`, 'application/json');
          showToast(t.toastOptJsonDownloaded);
        }}
        onExportGLB={(customName) => {
          if (!optimizerResult) return;
          const base = resolveExportStem(customName, sceneDoc.name, lang);
          const liveCam = viewportRef.current?.getLiveCameraState() ?? undefined;
          const clip = buildSceneAnimationClip(
            sceneDoc.objects,
            sceneDoc.fps,
            'Threelender_Animation',
            sceneDoc.cameraKeyframes
          );
          void exportSceneToGLB(
            optimizerResult.rebuiltGroup,
            `${base}.optimized.glb`,
            clip ? [clip] : [],
            { camera: liveCam, cameraKeyframes: sceneDoc.cameraKeyframes }
          ).then(
            () => showToast(t.toastOptGlbDownloaded),
            () => showToast(t.toastGlbExportError)
          );
        }}
        onExportOBJ={(customName) => {
          const target = superModeActive ? superResult?.rebuiltGroup : optimizerResult?.rebuiltGroup;
          if (!target) return;
          const base = resolveExportStem(customName, sceneDoc.name, lang);
          const suffix = superModeActive ? 'super' : 'optimized';
          exportSceneToOBJ(target, `${base}.${suffix}.obj`);
          showToast(t.toastObjExported);
        }}
        onExportOBJMTL={(customName) => {
          const target = superModeActive ? superResult?.rebuiltGroup : optimizerResult?.rebuiltGroup;
          if (!target) return;
          const base = resolveExportStem(customName, sceneDoc.name, lang);
          const suffix = superModeActive ? 'super' : 'optimized';
          const { objFilename, mtlFilename } = exportSceneToOBJWithMTL(
            target,
            `${base}.${suffix}`
          );
          showToast(`${t.exportSection}: ${objFilename} + ${mtlFilename}`);
        }}
        onExportSTL={(customName) => {
          const target = superModeActive ? superResult?.rebuiltGroup : optimizerResult?.rebuiltGroup;
          if (!target) return;
          const base = resolveExportStem(customName, sceneDoc.name, lang);
          const suffix = superModeActive ? 'super' : 'optimized';
          exportSceneToSTL(target, `${base}.${suffix}.stl`);
          showToast(t.toastStlExported);
        }}
        onExport3DS={(customName) => {
          const target = superModeActive ? superResult?.rebuiltGroup : optimizerResult?.rebuiltGroup;
          if (!target) return;
          const base = resolveExportStem(customName, sceneDoc.name, lang);
          const suffix = superModeActive ? 'super' : 'optimized';
          const res = exportSceneTo3DS(target, `${base}.${suffix}.3ds`);
          showToast(
            res.warnings.length > 0
              ? `${t.toast3dsExported} (${res.meshCount} ${t.meshUnit}) · ${localizeEngineMessage(res.warnings[0], lang)}`
              : `${t.toast3dsExported} (${res.meshCount} ${t.meshUnit}, ${res.materialCount} mat)`
          );
        }}
        onExportDXF={(customName) => {
          const target = superModeActive ? superResult?.rebuiltGroup : optimizerResult?.rebuiltGroup;
          if (!target) return;
          const base = resolveExportStem(customName, sceneDoc.name, lang);
          const suffix = superModeActive ? 'super' : 'optimized';
          exportSceneToDXF(target, `${base}.${suffix}.dxf`);
          showToast(t.toastDxfExported);
        }}
        onExportZip={(customName) => {
          const target = superModeActive ? superResult?.rebuiltGroup : optimizerResult?.rebuiltGroup;
          if (!target) return;
          const base = resolveExportStem(customName, sceneDoc.name, lang);
          const suffix = superModeActive ? 'super' : 'optimized';
          void exportSceneToZipBlob(target, sceneDoc, {
            format: 'both',
            includeTextures: true,
            includeProjectJson: true,
            preserveFolderStructure: true,
            baseName: `${base}.${suffix}`,
          }).then(
            (summary) => {
              triggerZipDownload(summary);
              showToast(`ZIP: ${summary.fileName} (${summary.fileList.length} ${t.zipFilesUnit})`);
            },
            () => showToast(t.toastZipExportError)
          );
        }}
        onExportSceneJSON={(customName) => {
          const base = resolveExportStem(customName, sceneDoc.name, lang);
          const suffix = superModeActive ? 'super' : 'optimized';
          exportTextFile(
            serializeScene(sceneDoc),
            `${base}.${suffix}.scene.json`,
            'application/json'
          );
          showToast(t.toastJsonSaved);
        }}
        onExportBinary={(customName) => {
          if (!optimizerResult) return;
          const base = resolveExportStem(customName, sceneDoc.name, lang);
          exportBinaryFile(optimizerResult.binaryBuffer, `${base}.f3db`);
          showToast(t.toastBinaryDownloaded);
        }}
        onCopyCode={handleCopyAnyText}
        onClose={() => setOptimizerOpen(false)}
        superActive={superModeActive}
        superRunning={superRunning}
        superProgress={superProgress}
        superResult={superResult}
        superHasBackup={Boolean(superBackupDoc)}
        superApplied={superApplied}
        onSelectSuperMode={handleSelectSuperMode}
        onRunSuperAgain={() => executeSuperOptimization()}
        onApplySuperToScene={handleApplySuperToScene}
        onRestoreSuperBackup={handleRestoreSuperBackup}
        superSettings={superSettings}
        onUpdateSuperSettings={handleUpdateSuperSettings}
        onExportSuperJS={(customName) => {
          if (!superResult) return;
          const base = resolveExportStem(customName, sceneDoc.name, lang);
          exportTextFile(
            localizeGeneratedCodeComments(superResult.jsCode, lang),
            `${base}.super.js`,
            'text/javascript;charset=utf-8'
          );
          showToast(t.toastSuperJsDownloaded);
        }}
        onExportSuperTS={(customName) => {
          if (!superResult) return;
          const base = resolveExportStem(customName, sceneDoc.name, lang);
          exportTextFile(
            localizeGeneratedCodeComments(superResult.tsCode, lang),
            `${base}.super.ts`,
            'text/typescript;charset=utf-8'
          );
          showToast(t.toastSuperTsDownloaded);
        }}
        onExportSuperJSON={(customName) => {
          if (!superResult) return;
          const base = resolveExportStem(customName, sceneDoc.name, lang);
          exportTextFile(superResult.threeJson, `${base}.super.three.json`, 'application/json');
          showToast(t.toastSuperJsonDownloaded);
        }}
        onExportSuperGLB={(customName) => {
          if (!superResult) return;
          const base = resolveExportStem(customName, sceneDoc.name, lang);
          const liveCam = viewportRef.current?.getLiveCameraState() ?? undefined;
          const clip = buildSceneAnimationClip(
            sceneDoc.objects,
            sceneDoc.fps,
            'Threelender_Animation',
            sceneDoc.cameraKeyframes
          );
          void exportSceneToGLB(
            superResult.rebuiltGroup,
            `${base}.super.glb`,
            clip ? [clip] : [],
            { camera: liveCam, cameraKeyframes: sceneDoc.cameraKeyframes }
          ).then(
            () => showToast(t.toastSuperGlbDownloaded),
            () => showToast(t.toastGlbExportError)
          );
        }}
      />
      <FormatInfoModal
        c4dReport={c4dReport}
        psdReport={psdReport}
        hasSelection={Boolean(selectedId)}
        onApplyPSDAsTexture={(dataUrl, name) => {
          if (!selectedId) return;
          commitScene((prev) => ({
            ...prev,
            objects: prev.objects.map((o) =>
              o.id === selectedId
                ? { ...o, material: { ...o.material, mapDataUrl: dataUrl, mapName: name } }
                : o
            ),
          }));
          showToast(`${t.toastPsdApplied}: ${name}`);
        }}
        onDownloadPSDPng={(dataUrl, name) => {
          exportDataUrl(dataUrl, name);
          showToast(`${t.toastPngExportedAs}: ${name}`);
        }}
        onClose={() => {
          setC4dReport(null);
          setPsdReport(null);
        }}
      />
      <ShortcutsModal open={helpOpen} onClose={() => setHelpOpen(false)} />
      <ZipImportModal
        open={zipModalOpen}
        phase={zipPhase}
        archiveName={zipArchiveName}
        archiveSizeBytes={zipArchiveSize}
        progress={zipProgress}
        errorMessage={zipError}
        archive={zipArchive}
        selectedPaths={zipSelectedPaths}
        importResult={zipImportResult}
        onToggleModel={(path) => {
          setZipSelectedPaths((prev) =>
            prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
          );
        }}
        onSelectAllSupported={() => {
          if (!zipArchive) return;
          setZipSelectedPaths(zipArchive.models.filter((m) => m.supported).map((m) => m.fullPath));
        }}
        onClearSelection={() => setZipSelectedPaths([])}
        onConfirmImport={() => void handleConfirmZipImport()}
        onCancelWork={() => {
          zipAbortRef.current?.abort();
        }}
        onLoadHdrFromZip={(entry) => void handleLoadHdrFromZip(entry)}
        onClose={() => {
          if (zipPhase === 'analyzing' || zipPhase === 'importing') return;
          setZipModalOpen(false);
          setZipPhase('idle');
          setZipArchive(null);
          setZipImportResult(null);
          setZipError(null);
        }}
      />
      <ZipExportModal
        open={zipExportOpen}
        sceneName={sceneDoc.name}
        visibleObjectCount={sceneDoc.objects.filter((o) => o.visible).length}
        textureCount={sceneDoc.objects.reduce(
          (acc, o) =>
            acc +
            (o.visible && o.material.mapDataUrl ? 1 : 0) +
            (o.visible && o.material.normalMapDataUrl ? 1 : 0),
          0
        )}
        hasOriginalFolderStructure={sceneDoc.objects.some((o) => Boolean(o.archiveSource?.folderPath))}
        exporting={zipExporting}
        onExport={(opts) => void handleExportZipSubmit(opts)}
        onClose={() => {
          if (!zipExporting) setZipExportOpen(false);
        }}
      />
      <ThreeJsCodeModal
        open={codeBuilderOpen}
        onAddObjects={handleAddCodeObjects}
        onClose={() => setCodeBuilderOpen(false)}
      />
      <TlndrExportModal
        open={tlndrExportOpen}
        sceneDoc={sceneDoc}
        liveCamera={viewportRef.current?.getLiveCameraState() ?? undefined}
        defaultFileName={getLocalizedFileStem(sceneDoc.name, lang)}
        onExport={handleConfirmExportTlndr}
        onClose={() => setTlndrExportOpen(false)}
      />

      {/* Drag & Drop 3D Model Overlay */}
      {isDragOver && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#111215]/80 p-6">
          <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-[#e87a2e] bg-[#1a1c20]/95 px-10 py-8 text-center shadow-2xl">
            <Download className="h-9 w-9 text-[#e87a2e]" />
            <p className="text-base font-semibold text-[#eceef2]">
              {t.dragDropTitle}
            </p>
            <p className="text-xs text-[#9aa0ab]">
              {t.dragDropSubtitle}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
