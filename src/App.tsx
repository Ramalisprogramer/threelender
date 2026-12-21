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
  createDefaultModifier,
  createDefaultScene,
  createPresetScene,
  createSceneObject,
  deserializeScene,
  duplicateObject,
  generateId,
  HistoryManager,
  PRIMITIVE_LABELS,
  serializeScene,
  STORAGE_KEY,
  upsertKeyframe,
} from './engine/sceneModel';
import {
  applySmoothModifier,
  computeGroundOffsetY,
  deleteFaces,
  extractUniqueVertices,
  extrudeFaces,
  flipNormals,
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
import { Viewport3D, type ViewportHandle } from './components/Viewport3D';
import { TopBar } from './components/TopBar';
import { ToolShelf } from './components/ToolShelf';
import { InspectorPanel } from './components/InspectorPanel';
import { TimelineBar } from './components/TimelineBar';
import { RenderModal, ShortcutsModal, ThreeJSExportModal } from './components/Modals';
import { OptimizationModal } from './components/OptimizationModal';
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
  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const textureInputRef = useRef<HTMLInputElement | null>(null);
  const hdrInputRef = useRef<HTMLInputElement | null>(null);
  const textureTargetIdRef = useRef<string | null>(null);
  const zipAbortRef = useRef<AbortController | null>(null);
  const historyRef = useRef<HistoryManager<SceneDocument>>(new HistoryManager(40));
  const toastTimerRef = useRef<number | null>(null);

  const initialSceneRef = useRef<SceneDocument | null>(null);
  if (!initialSceneRef.current) {
    initialSceneRef.current = loadInitialScene();
  }
  const [sceneDoc, setSceneDoc] = useState<SceneDocument>(() => initialSceneRef.current!);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const init = initialSceneRef.current!;
    return init.objects.length > 1 ? init.objects[1].id : init.objects[0]?.id ?? null;
  });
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
  const superTimerRef = useRef<number | null>(null);
  // Additional format modal & HDR state
  const [c4dReport, setC4dReport] = useState<C4DInspectionReport | null>(null);
  const [psdReport, setPsdReport] = useState<ParsedPSDResult | null>(null);
  const [hdrEnvTexture, setHdrEnvTexture] = useState<THREE.DataTexture | null>(null);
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
    (updater: (prev: SceneDocument) => SceneDocument, recordHistory = true) => {
      setSceneDoc((prev) => {
        if (recordHistory) {
          historyRef.current.push(cloneSceneDocument(prev));
          forceHistoryTick((t) => t + 1);
        }
        return updater(prev);
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setSceneDoc((prev) => {
      const restored = historyRef.current.undo(cloneSceneDocument(prev));
      if (!restored) return prev;
      forceHistoryTick((t) => t + 1);
      showToast(t.toastUndo);
      return restored;
    });
  }, [showToast, t.toastUndo]);

  const handleRedo = useCallback(() => {
    setSceneDoc((prev) => {
      const restored = historyRef.current.redo(cloneSceneDocument(prev));
      if (!restored) return prev;
      forceHistoryTick((t) => t + 1);
      showToast(t.toastRedo);
      return restored;
    });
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

  const handleAddPrimitive = useCallback(
    (kind: PrimitiveKind) => {
      const existingCount = sceneDoc.objects.filter((o) => o.kind === kind).length;
      const offset = (existingCount % 5) * 0.45;
      const obj = createSceneObject(kind, {
        name: existingCount > 0 ? `${PRIMITIVE_LABELS[kind]} ${existingCount + 1}` : PRIMITIVE_LABELS[kind],
        position: [offset, kind === 'plane' ? 0.02 : kind === 'vase' || kind === 'arch' || kind === 'monkey' ? 0 : 0.75, offset * 0.6],
      });
      commitScene((prev) => ({
        ...prev,
        objects: [...prev.objects, obj],
      }));
      setSelectedId(obj.id);
      setMode('object');
      setSelectedFaces([]);
      setSelectedVertexIndex(null);
      showToast(`${localizePrimitive(kind, lang)}${existingCount > 0 ? ` ${existingCount + 1}` : ''} +`);
    },
    [commitScene, lang, sceneDoc.objects, showToast]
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
      commitScene((prev) => ({
        ...prev,
        objects: prev.objects.filter((o) => o.id !== id),
      }));
      if (selectedId === id) {
        setSelectedId(null);
        setMode('object');
        setSelectedFaces([]);
        setSelectedVertexIndex(null);
      }
      showToast(t.toastDeleted);
    },
    [commitScene, selectedId, showToast, t.toastDeleted]
  );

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
    [commitScene, lang, sceneDoc.objects, showToast]
  );

  const handleObjectTransform = useCallback(
    (id: string, position: Vec3, rotation: Vec3, scale: Vec3, commit: boolean) => {
      commitScene(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            o.id === id ? { ...o, position, rotation, scale } : o
          ),
        }),
        commit
      );
    },
    [commitScene]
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
      commitScene(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            o.id === id ? { ...o, material: { ...o.material, ...patch } } : o
          ),
        }),
        false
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
        false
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
    if (!selectedId) return;
    const obj = sceneDoc.objects.find((o) => o.id === selectedId);
    if (!obj) return;
    const live = viewportRef.current?.getLiveObjectTransform(selectedId);
    const pos = live?.position ?? obj.position;
    const rot = live?.rotation ?? obj.rotation;
    const sc = live?.scale ?? obj.scale;
    commitScene((prev) => ({
      ...prev,
      objects: prev.objects.map((o) =>
        o.id === selectedId
          ? {
              ...o,
              position: pos,
              rotation: rot,
              scale: sc,
              keyframes: upsertKeyframe(o.keyframes, currentFrame, pos, rot, sc),
            }
          : o
      ),
    }));
    showToast(`${t.toastKeyframeAdded} ${currentFrame}`);
  }, [commitScene, currentFrame, sceneDoc.objects, selectedId, showToast, t.toastKeyframeAdded]);

  const handleRemoveKeyframe = useCallback(() => {
    if (!selectedId) return;
    commitScene((prev) => ({
      ...prev,
      objects: prev.objects.map((o) =>
        o.id === selectedId
          ? {
              ...o,
              keyframes: o.keyframes.filter((k) => k.frame !== Math.round(currentFrame)),
            }
          : o
      ),
    }));
    showToast(`${t.toastKeyframeRemoved} ${currentFrame}`);
  }, [commitScene, currentFrame, selectedId, showToast, t.toastKeyframeRemoved]);

  const handleUpdateSegmentEasing = useCallback(
    (fromFrame: number, easing: KeyframeEasingType, bezier?: BezierControlPoints) => {
      if (!selectedId) return;
      const targetFrame = Math.round(fromFrame);
      commitScene(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) => {
            if (o.id !== selectedId) return o;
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
        easing !== 'custom'
      );
    },
    [commitScene, selectedId]
  );

  const handleApplyEasingToAll = useCallback(
    (easing: KeyframeEasingType, bezier?: BezierControlPoints) => {
      if (!selectedId) return;
      commitScene((prev) => ({
        ...prev,
        objects: prev.objects.map((o) => {
          if (o.id !== selectedId) return o;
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
    [commitScene, lang, selectedId, showToast]
  );

  // Preset & File IO
  const handleLoadPreset = useCallback(
    (preset: ScenePresetId) => {
      const next = createPresetScene(preset);
      historyRef.current.clear();
      forceHistoryTick((t) => t + 1);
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
          false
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
          file.name.replace(/(\.three)?\.[^.]+$/i, '') || 'Imported Model';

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
            commitScene((prev) => ({
              ...prev,
              objects: [...prev.objects, ...converted],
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
          historyRef.current.clear();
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
          false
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
      await exportSceneToGLB(group, `${getLocalizedFileStem(sceneDoc.name, lang)}.glb`);
      showToast(t.toastGlbExported);
    } catch {
      showToast(t.toastGlbExportError);
    }
  }, [lang, sceneDoc.name, showToast, t.toastGlbExportError, t.toastGlbExported, t.toastNoVisibleObjects]);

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

  const handleRenderPreview = useCallback(() => {
    const url = viewportRef.current?.capturePNG(2);
    if (!url) {
      showToast(t.toastRenderFailed);
      return;
    }
    setRenderImageUrl(url);
  }, [showToast, t.toastRenderFailed]);

  const threeExportPayload = useMemo(() => {
    if (!threeExportOpen) {
      return {
        content: '',
        stats: { meshes: 0, vertices: 0, triangles: 0 },
        savingsPct: 0,
      };
    }
    const targets =
      threeExportScope === 'selected' && selectedId
        ? sceneDoc.objects.filter((o) => o.id === selectedId)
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
        sceneDoc.world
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
            lights: sceneDoc.lights,
            world: sceneDoc.world,
            pretty: true,
          })
        : localizeGeneratedCodeComments(
            generateThreeJsCode(entries, {
              format: threeExportMode,
              includeLightsAndWorld: threeExportIncludeLights,
              includeKeyframes: threeExportIncludeKeyframes,
              sceneName: exportName,
              lights: sceneDoc.lights,
              world: sceneDoc.world,
            }),
            lang
          );

    entries.forEach((e) => e.geometry.dispose());
    return { content, stats: { meshes: entries.length, vertices, triangles }, savingsPct: 0 };
  }, [
    lang,
    sceneDoc.lights,
    sceneDoc.name,
    sceneDoc.objects,
    sceneDoc.world,
    selectedId,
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
    const res = optimizeScene(
      entries,
      sceneDoc.name,
      optMode,
      optMode === 'custom' ? optCustomSettings : undefined,
      sceneDoc.lights,
      sceneDoc.world
    );
    entries.forEach((e) => e.geometry.dispose());
    return res;
  }, [
    optCustomSettings,
    optMode,
    optimizerOpen,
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

  const executeSuperOptimization = useCallback(() => {
    const targets = sceneDoc.objects.filter((o) => o.visible);
    if (targets.length === 0) {
      setSuperResult(null);
      setSuperRunning(false);
      setSuperProgress(null);
      showToast(t.toastNoObjectsToAnalyze);
      return;
    }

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

      const res = runSuperOptimization(entries, sceneDoc.name, {
        lights: sceneDoc.lights,
        world: sceneDoc.world,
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
    historyRef.current.push(cloneSceneDocument(sceneDoc));
    forceHistoryTick((t) => t + 1);
    setSceneDoc(cloneSceneDocument(superBackupDoc));
    setSuperApplied(false);
    showToast(t.toastRestoredBackup);
  }, [sceneDoc, showToast, superBackupDoc, t.toastNoBackup, t.toastRestoredBackup]);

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
    codeBuilderOpen ||
    Boolean(c4dReport) ||
    Boolean(psdReport);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (helpOpen) setHelpOpen(false);
        if (renderImageUrl) setRenderImageUrl(null);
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

      if (inInput || anyModalOpen) return;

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

      if (e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (selectedId) handleDuplicateObject(selectedId);
        return;
      }

      switch (e.key.toLowerCase()) {
        case 'q':
          setTool('select');
          break;
        case 'g':
          setTool('translate');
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
          if (mode === 'object' && selectedId) handleDeleteObject(selectedId);
          else if (mode === 'edit' && selectedFaces.length > 0) handleDeleteFaces();
          break;
        case 'f':
          if (selectedId) viewportRef.current?.focusObject(selectedId);
          break;
        case 'i':
          handleAddKeyframe();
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
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    anyModalOpen,
    c4dReport,
    handleAddKeyframe,
    handleDeleteFaces,
    handleDeleteObject,
    handleDuplicateObject,
    handleRedo,
    handleSetMode,
    handleUndo,
    helpOpen,
    mode,
    optimizerOpen,
    psdReport,
    renderImageUrl,
    selectedFaces.length,
    selectedId,
    threeExportOpen,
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
          onAddLight={handleAddLight}
          onOpenCodeBuilder={() => setCodeBuilderOpen(true)}
          onLoadPreset={handleLoadPreset}
          onSaveLocal={handleSaveLocal}
          onImportClick={() => fileInputRef.current?.click()}
          onImportZipClick={() => zipInputRef.current?.click()}
          onExportGLB={() => void handleExportGLB()}
          onExportOBJ={handleExportOBJ}
          onExportOBJMTL={handleExportOBJMTL}
          onExportSTL={handleExportSTL}
          onExport3DS={handleExport3DS}
          onExportDXF={handleExportDXF}
          onExportZip={() => setZipExportOpen(true)}
          onExportJSON={handleExportJSON}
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
              onDuplicate={() => selectedId && handleDuplicateObject(selectedId)}
              onFocus={() => selectedId && viewportRef.current?.focusObject(selectedId)}
              onDelete={() => selectedId && handleDeleteObject(selectedId)}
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
            />
          </div>
        )}

        {/* Unobstructed Central 3D Viewport */}
        <section className="relative flex-1 min-w-0 min-h-0 overflow-hidden">
          <Viewport3D
            ref={viewportRef}
            objects={sceneDoc.objects}
            lights={sceneDoc.lights}
            world={sceneDoc.world}
            selectedId={selectedId}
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
            onSelectObject={(id) => {
              setSelectedId(id);
              setSelectedFaces([]);
              setSelectedVertexIndex(null);
            }}
            onObjectTransform={handleObjectTransform}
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
          />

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
              lights={sceneDoc.lights}
              world={sceneDoc.world}
              selectedId={selectedId}
              selectedLightId={selectedLightId}
              activeTab={inspectorTab}
              selectedStats={selectedStats}
              compactSheet={isPortraitCompact}
              onClosePanel={() => setInspectorOpen(false)}
              onSetTab={setInspectorTab}
              onSelectObject={(id) => {
                setSelectedId(id);
                setSelectedFaces([]);
                setSelectedVertexIndex(null);
              }}
              onSelectLight={setSelectedLightId}
              onToggleObjectVisible={(id) =>
                commitScene(
                  (prev) => ({
                    ...prev,
                    objects: prev.objects.map((o) =>
                      o.id === id ? { ...o, visible: !o.visible } : o
                    ),
                  }),
                  false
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
                  false
                )
              }
              onRenameObject={(id, name) =>
                commitScene(
                  (prev) => ({
                    ...prev,
                    objects: prev.objects.map((o) => (o.id === id ? { ...o, name } : o)),
                  }),
                  false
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
              onUpdateTransform={(id, pos, rot, sc) =>
                handleObjectTransform(id, pos, rot, sc, true)
              }
              onResetTransform={handleResetTransform}
              onUpdateObjectFlags={(id, patch) =>
                commitScene(
                  (prev) => ({
                    ...prev,
                    objects: prev.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)),
                  }),
                  false
                )
              }
              onUpdateMaterial={handleUpdateMaterial}
              onAddModifier={handleAddModifier}
              onUpdateModifier={handleUpdateModifier}
              onRemoveModifier={handleRemoveModifier}
              onMoveModifier={handleMoveModifier}
              onApplyModifiers={handleApplyModifiers}
              onUpdateLight={(id, patch) =>
                commitScene(
                  (prev) => ({
                    ...prev,
                    lights: prev.lights.map((l) => (l.id === id ? { ...l, ...patch } : l)),
                  }),
                  false
                )
              }
              onUpdateWorld={(patch: Partial<WorldSettings>) =>
                commitScene((prev) => ({ ...prev, world: { ...prev.world, ...patch } }), false)
              }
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
                  false
                );
                showToast(t.toastDefaultIblRestored);
              }}
            />
          </div>
        )}
      </main>

      {!zenMode && (
        <TimelineBar
          frame={currentFrame}
          startFrame={sceneDoc.startFrame}
          endFrame={sceneDoc.endFrame}
          fps={sceneDoc.fps}
          playing={isPlaying}
          collapsed={timelineCollapsed}
          graphOpen={graphOpen}
          hasSelection={Boolean(selectedId)}
          keyframes={selectedObj?.keyframes ?? []}
          onToggleCollapse={() => setTimelineCollapsed((c) => !c)}
          onToggleGraph={() => setGraphOpen((g) => !g)}
          onSetFrame={setCurrentFrame}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          onSetEndFrame={(end) =>
            commitScene((prev) => ({ ...prev, endFrame: end }), false)
          }
          onAddKeyframe={handleAddKeyframe}
          onRemoveKeyframe={handleRemoveKeyframe}
          onUpdateSegmentEasing={handleUpdateSegmentEasing}
          onApplyEasingToAll={handleApplyEasingToAll}
        />
      )}

      <RenderModal
        imageUrl={renderImageUrl}
        defaultFileName={`${getLocalizedFileStem(sceneDoc.name, lang)}-render`}
        onClose={() => setRenderImageUrl(null)}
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
          void exportSceneToGLB(optimizerResult.rebuiltGroup, `${base}.optimized.glb`).then(
            () => showToast(t.toastOptGlbDownloaded),
            () => showToast(t.toastGlbExportError)
          );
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
        onRunSuperAgain={executeSuperOptimization}
        onApplySuperToScene={handleApplySuperToScene}
        onRestoreSuperBackup={handleRestoreSuperBackup}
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
          void exportSceneToGLB(superResult.rebuiltGroup, `${base}.super.glb`).then(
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
