import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  Box,
  Camera,
  ChevronDown,
  Clock,
  Code2,
  Trash2,
  Download,
  FileJson,
  FolderOpen,
  Gauge,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  Lightbulb,
  Maximize2,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Plus,
  Redo2,
  Save,
  Search,
  Shapes,
  Sparkles,
  Sun,
  Undo2,
  Upload,
  Check,
} from 'lucide-react';
import { SHAPE_DRAG_MIME } from './ShapeLibraryPanel';
import type {
  CameraPreset,
  EditorMode,
  LightKind,
  PrimitiveKind,
  ScenePresetId,
  ShadingMode,
} from '../types/studio';
import { useI18n } from '../i18n';
import { SUPPORTED_LANGUAGES } from '../i18n/translations';
import { localizeEntityName, localizePrimitive } from '../i18n/names';
import { getCodeBuilderStrings } from '../i18n/codeBuilderStrings';
import { getPanelStrings } from '../i18n/panelStrings';
import { getFeatureStrings } from '../i18n/featureStrings';
import { formatRelativeTime, type RecentProjectEntry } from '../engine/recents';

interface TopBarProps {
  sceneName: string;
  mode: EditorMode;
  shading: ShadingMode;
  canUndo: boolean;
  canRedo: boolean;
  zenMode: boolean;
  hasSelection: boolean;
  onSetMode: (mode: EditorMode) => void;
  onSetShading: (shading: ShadingMode) => void;
  onUndo: () => void;
  onRedo: () => void;
  onAddPrimitive: (kind: PrimitiveKind) => void;
  onStartDragShape?: (kind: PrimitiveKind) => void;
  onEndDragShape?: () => void;
  onToggleShapes?: () => void;
  shapesOpen?: boolean;
  onAddLight: (kind: LightKind) => void;
  onOpenCodeBuilder: () => void;
  onLoadPreset: (preset: ScenePresetId) => void;
  onSaveLocal: () => void;
  onImportClick: () => void;
  onImportZipClick: () => void;
  recents?: RecentProjectEntry[];
  onOpenRecent?: (entry: RecentProjectEntry) => void;
  onClearRecents?: () => void;
  onExportGLB: () => void;
  onExportOBJ: () => void;
  onExportOBJMTL: () => void;
  onExportSTL: () => void;
  onExport3DS: () => void;
  onExportDXF: () => void;
  onExportZip: () => void;
  onExportJSON: () => void;
  onExportTlndr: () => void;
  onExportThreeJS: () => void;
  onOpenOptimizer: () => void;
  onRenderPreview: () => void;
  onCameraPreset: (preset: CameraPreset) => void;
  onToggleZen: () => void;
  onOpenHelp: () => void;
  toolsOpen?: boolean;
  inspectorOpen?: boolean;
  timelineOpen?: boolean;
  onToggleTools?: () => void;
  onToggleInspector?: () => void;
  onToggleTimeline?: () => void;
}

const PRIMITIVE_GROUPS: { key: 'basicShapes' | 'proceduralShapes'; items: PrimitiveKind[] }[] = [
  {
    key: 'basicShapes',
    items: [
      'cube',
      'sphere',
      'cylinder',
      'cone',
      'capsule',
      'plane',
      'pyramid',
      'prism',
      'wedge',
      'octahedron',
      'icosahedron',
      'dodecahedron',
    ],
  },
  {
    key: 'proceduralShapes',
    items: ['torus', 'tube', 'ring', 'hemisphere', 'arch', 'torusKnot'],
  },
];

const SHADING_OPTIONS: { id: ShadingMode; key: 'shadingSolid' | 'shadingWire' | 'shadingMaterial' | 'shadingRendered' | 'shadingNormals' | 'shadingXray'; short: string }[] = [
  { id: 'solid', key: 'shadingSolid', short: 'Solid' },
  { id: 'wireframe', key: 'shadingWire', short: 'Wire' },
  { id: 'material', key: 'shadingMaterial', short: 'Mat' },
  { id: 'rendered', key: 'shadingRendered', short: 'Rend' },
  { id: 'normals', key: 'shadingNormals', short: 'Norm' },
  { id: 'xray', key: 'shadingXray', short: 'XRay' },
];

export const TopBar: React.FC<TopBarProps> = ({
  sceneName,
  mode,
  shading,
  canUndo,
  canRedo,
  zenMode,
  hasSelection,
  onSetMode,
  onSetShading,
  onUndo,
  onRedo,
  onAddPrimitive,
  onStartDragShape,
  onEndDragShape,
  onToggleShapes,
  shapesOpen = false,
  onAddLight,
  onOpenCodeBuilder,
  onLoadPreset,
  onSaveLocal,
  onImportClick,
  onImportZipClick,
  recents = [],
  onOpenRecent,
  onClearRecents,
  onExportGLB,
  onExportOBJ,
  onExportOBJMTL,
  onExportSTL,
  onExport3DS,
  onExportDXF,
  onExportZip,
  onExportJSON,
  onExportTlndr,
  onExportThreeJS,
  onOpenOptimizer,
  onRenderPreview,
  onCameraPreset,
  onToggleZen,
  onOpenHelp,
  toolsOpen = true,
  inspectorOpen = true,
  timelineOpen = true,
  onToggleTools,
  onToggleInspector,
  onToggleTimeline,
}) => {
  const { lang, setLang, t } = useI18n();
  const ps = getPanelStrings(lang);
  const fs = getFeatureStrings(lang);
  const [openMenu, setOpenMenu] = useState<'file' | 'add' | 'view' | 'lang' | null>(null);
  const [isDraggingAddShape, setIsDraggingAddShape] = useState(false);
  const [langQuery, setLangQuery] = useState('');
  const barRef = useRef<HTMLElement | null>(null);
  const normalizedLangQuery = langQuery.trim().toLowerCase();
  const matchesLang = (l: (typeof SUPPORTED_LANGUAGES)[number]) =>
    !normalizedLangQuery ||
    l.nativeName.toLowerCase().includes(normalizedLangQuery) ||
    l.code.toLowerCase().includes(normalizedLangQuery) ||
    l.short.toLowerCase().includes(normalizedLangQuery);
  const primaryLangs = SUPPORTED_LANGUAGES.filter((l) => l.group === 'primary' && matchesLang(l));
  const moreLangs = SUPPORTED_LANGUAGES.filter((l) => l.group === 'more' && matchesLang(l));

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
        setIsDraggingAddShape(false);
        setLangQuery('');
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setIsDraggingAddShape(false);
        setLangQuery('');
      }
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const menuBtnClass = (active: boolean) =>
    `flex items-center gap-1 px-2 sm:px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
      active
        ? 'bg-[#2d3139] text-[#eceef2]'
        : 'text-[#c2c7d0] hover:bg-[#25282f] hover:text-[#eceef2]'
    }`;

  const dropdownItemClass =
    'flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-xs text-[#d6dae1] hover:bg-[#e87a2e] hover:text-[#111215] transition-colors cursor-pointer whitespace-nowrap';

  return (
    <header
      ref={barRef}
      className="relative z-30 flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[#30343d] bg-[#1a1c20] px-2.5 sm:px-3 select-none"
    >
      {/* Left: Brand & Menus */}
      <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2 pr-1.5 sm:pr-2 mr-0.5 sm:mr-1 border-r border-[#30343d] shrink-0">
          <div className="flex h-6 w-6 items-center justify-center rounded bg-[#e87a2e] text-[#111215]">
            <Box className="h-3.5 w-3.5 stroke-[2.4]" />
          </div>
          <span className="hidden sm:inline text-sm font-bold tracking-tight text-[#eceef2] whitespace-nowrap">
            Threelender
          </span>
        </div>

        {/* File Menu */}
        <div className="relative">
          <button
            type="button"
            aria-expanded={openMenu === 'file'}
            onClick={() => setOpenMenu(openMenu === 'file' ? null : 'file')}
            className={menuBtnClass(openMenu === 'file')}
          >
            {t.menuFile} <ChevronDown className="h-3 w-3 opacity-70" />
          </button>
          {openMenu === 'file' && (
            <div className="absolute left-0 top-full mt-1 w-72 max-w-[calc(100vw-1rem)] max-h-[75dvh] overflow-y-auto studio-scroll rounded-md border border-[#363b45] bg-[#1e2026] py-1 shadow-xl z-50">
              <div className="px-3 py-1 text-[10px] font-medium text-[#7e8592]">{t.sceneTemplates}</div>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onLoadPreset('studio');
                  setOpenMenu(null);
                }}
              >
                <FolderOpen className="h-3.5 w-3.5" /> {t.presetStudio}
              </button>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onLoadPreset('cube');
                  setOpenMenu(null);
                }}
              >
                <Box className="h-3.5 w-3.5" /> {t.presetCube}
              </button>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onLoadPreset('bot');
                  setOpenMenu(null);
                }}
              >
                <Box className="h-3.5 w-3.5" /> {t.presetBot}
              </button>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onLoadPreset('empty');
                  setOpenMenu(null);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> {t.presetEmpty}
              </button>
              <div className="my-1 border-t border-[#30343d]" />
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onSaveLocal();
                  setOpenMenu(null);
                }}
              >
                <Save className="h-3.5 w-3.5" /> {t.saveBrowser}
              </button>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onImportClick();
                  setOpenMenu(null);
                }}
              >
                <Download className="h-3.5 w-3.5" /> {t.importLabel}
              </button>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onImportZipClick();
                  setOpenMenu(null);
                }}
              >
                <Archive className="h-3.5 w-3.5 text-[#e87a2e]" /> {t.importZip}
              </button>
              <div className="my-1 border-t border-[#30343d]" />
              <div className="flex items-center justify-between px-3 py-1">
                <span className="flex items-center gap-1.5 text-[10px] font-medium text-[#7e8592]">
                  <Clock className="h-3 w-3" /> {fs.recentsSection}
                </span>
                {recents.length > 0 && onClearRecents && (
                  <button
                    type="button"
                    title={fs.recentsClear}
                    onClick={() => onClearRecents()}
                    className="rounded p-0.5 text-[#7e8592] hover:bg-[#2a2e37] hover:text-[#eceef2] cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
              {recents.length === 0 ? (
                <div className="px-3 py-1.5 text-[11px] text-[#6d7482]">{fs.recentsEmpty}</div>
              ) : (
                <div className="max-h-36 overflow-y-auto studio-scroll">
                  {recents.slice(0, 8).map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-[11px] text-[#c8cdd6] hover:bg-[#2a2e37] hover:text-[#eceef2] cursor-pointer"
                      onClick={() => {
                        onOpenRecent?.(entry);
                        setOpenMenu(null);
                      }}
                    >
                      <span className="min-w-0 flex-1 truncate">{entry.fileName || entry.name}</span>
                      <span className="shrink-0 text-[10px] text-[#7e8592]">
                        {entry.objectCount} {fs.recentsObjectsUnit} · {formatRelativeTime(entry.openedAt, lang === 'az')}
                      </span>
                    </button>
                  ))}
                </div>
              )}
              <div className="my-1 border-t border-[#30343d]" />
              <div className="px-3 py-1 text-[10px] font-medium text-[#7e8592]">{t.exportSection}</div>
              <button
                type="button"
                data-testid="export-tlndr-btn"
                className={dropdownItemClass}
                onClick={() => {
                  onExportTlndr();
                  setOpenMenu(null);
                }}
              >
                <Sparkles className="h-3.5 w-3.5 text-[#e87a2e]" />{' '}
                {fs.exportTlndrMenu}
              </button>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onOpenOptimizer();
                  setOpenMenu(null);
                }}
              >
                <Gauge className="h-3.5 w-3.5" /> {t.exportOptimizer}
              </button>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onExportThreeJS();
                  setOpenMenu(null);
                }}
              >
                <Code2 className="h-3.5 w-3.5" /> {t.exportThreeJS}
              </button>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onExportGLB();
                  setOpenMenu(null);
                }}
              >
                <Upload className="h-3.5 w-3.5" /> {t.exportGLB}
              </button>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onExportOBJ();
                  setOpenMenu(null);
                }}
              >
                <Upload className="h-3.5 w-3.5" /> {t.exportOBJ}
              </button>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onExportOBJMTL();
                  setOpenMenu(null);
                }}
              >
                <Upload className="h-3.5 w-3.5" /> {t.exportOBJMTL}
              </button>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onExportSTL();
                  setOpenMenu(null);
                }}
              >
                <Upload className="h-3.5 w-3.5" /> {t.exportSTL}
              </button>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onExport3DS();
                  setOpenMenu(null);
                }}
              >
                <Upload className="h-3.5 w-3.5" /> {t.export3DS}
              </button>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onExportDXF();
                  setOpenMenu(null);
                }}
              >
                <Upload className="h-3.5 w-3.5" /> {t.exportDXF}
              </button>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onExportZip();
                  setOpenMenu(null);
                }}
              >
                <Archive className="h-3.5 w-3.5 text-[#e87a2e]" /> {t.exportZip}
              </button>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onExportJSON();
                  setOpenMenu(null);
                }}
              >
                <FileJson className="h-3.5 w-3.5" /> {t.exportJSON}
              </button>
            </div>
          )}
        </div>

        {/* Add Menu */}
        <div className="relative">
          <button
            type="button"
            aria-label={t.menuAdd}
            aria-expanded={openMenu === 'add'}
            onClick={() => setOpenMenu(openMenu === 'add' ? null : 'add')}
            className={menuBtnClass(openMenu === 'add')}
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t.menuAdd}</span>
            <ChevronDown className="h-3 w-3 opacity-70" />
          </button>
          {openMenu === 'add' && (
            <div
              className={`absolute left-0 top-full mt-1 w-60 max-w-[calc(100vw-1rem)] max-h-[72dvh] overflow-y-auto studio-scroll rounded-md border border-[#363b45] bg-[#1e2026] py-1 shadow-xl z-50 ${
                isDraggingAddShape ? 'pointer-events-none opacity-0' : ''
              }`}
            >
              {onToggleShapes && (
                <>
                  <button
                    type="button"
                    className={dropdownItemClass}
                    onClick={() => {
                      onToggleShapes();
                      setOpenMenu(null);
                    }}
                  >
                    <Shapes className="h-3.5 w-3.5 text-[#e87a2e]" />
                    {shapesOpen ? fs.shapesToggleClose : fs.shapesToggleOpen}
                  </button>
                  <div className="my-1 border-t border-[#30343d]" />
                </>
              )}
              {PRIMITIVE_GROUPS.map((group, gi) => (
                <div key={group.key}>
                  {gi > 0 && <div className="my-1 border-t border-[#30343d]" />}
                  <div className="px-3 py-1 text-[10px] font-medium text-[#7e8592]">{t[group.key]}</div>
                  {group.items.map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData(SHAPE_DRAG_MIME, kind);
                        e.dataTransfer.setData('text/plain', kind);
                        e.dataTransfer.effectAllowed = 'copy';
                        onStartDragShape?.(kind);
                        // Keep the source button mounted during the drag; hide the menu on the next frame
                        window.requestAnimationFrame(() => setIsDraggingAddShape(true));
                      }}
                      onDragEnd={() => {
                        setIsDraggingAddShape(false);
                        setOpenMenu(null);
                        onEndDragShape?.();
                      }}
                      className={dropdownItemClass}
                      onClick={() => {
                        onAddPrimitive(kind);
                        setOpenMenu(null);
                      }}
                    >
                      <Box className="h-3.5 w-3.5 opacity-80" /> {localizePrimitive(kind, lang)}
                    </button>
                  ))}
                </div>
              ))}
              <div className="my-1 border-t border-[#30343d]" />
              <div className="px-3 py-1 text-[10px] font-medium text-[#7e8592]">{t.lightsSection}</div>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onAddLight('directional');
                  setOpenMenu(null);
                }}
              >
                <Sun className="h-3.5 w-3.5" /> {t.sunLight}
              </button>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onAddLight('point');
                  setOpenMenu(null);
                }}
              >
                <Lightbulb className="h-3.5 w-3.5" /> {t.pointLight}
              </button>
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onAddLight('spot');
                  setOpenMenu(null);
                }}
              >
                <Lightbulb className="h-3.5 w-3.5" /> {t.spotLight}
              </button>
              <div className="my-1 border-t border-[#30343d]" />
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onOpenCodeBuilder();
                  setOpenMenu(null);
                }}
              >
                <Code2 className="h-3.5 w-3.5 text-[#e87a2e]" /> {getCodeBuilderStrings(lang).menuItem}
              </button>
            </div>
          )}
        </div>

        {/* View Menu */}
        <div className="relative hidden sm:block">
          <button
            type="button"
            aria-expanded={openMenu === 'view'}
            onClick={() => setOpenMenu(openMenu === 'view' ? null : 'view')}
            className={menuBtnClass(openMenu === 'view')}
          >
            {t.menuView} <ChevronDown className="h-3 w-3 opacity-70" />
          </button>
          {openMenu === 'view' && (
            <div className="absolute left-0 top-full mt-1 w-48 rounded-md border border-[#363b45] bg-[#1e2026] py-1 shadow-xl z-50">
              <div className="px-3 py-1 text-[10px] font-medium text-[#7e8592]">{t.cameraAngles}</div>
              {(
                [
                  ['perspective', t.camPerspective],
                  ['front', t.camFront],
                  ['back', t.camBack],
                  ['right', t.camRight],
                  ['left', t.camLeft],
                  ['top', t.camTop],
                  ['iso', t.camIso],
                ] as [CameraPreset, string][]
              ).map(([preset, label]) => (
                <button
                  key={preset}
                  type="button"
                  className={dropdownItemClass}
                  onClick={() => {
                    onCameraPreset(preset);
                    setOpenMenu(null);
                  }}
                >
                  <Camera className="h-3.5 w-3.5 opacity-80" /> {label}
                </button>
              ))}
              <div className="my-1 border-t border-[#30343d]" />
              {onToggleTools && (
                <button
                  type="button"
                  className={dropdownItemClass}
                  onClick={() => {
                    onToggleTools();
                    setOpenMenu(null);
                  }}
                >
                  <PanelLeft className="h-3.5 w-3.5" />
                  <span className="flex-1 text-left">{ps.toolsPanel}</span>
                  {toolsOpen && <Check className="h-3.5 w-3.5" />}
                </button>
              )}
              {onToggleInspector && (
                <button
                  type="button"
                  className={dropdownItemClass}
                  onClick={() => {
                    onToggleInspector();
                    setOpenMenu(null);
                  }}
                >
                  <PanelRight className="h-3.5 w-3.5" />
                  <span className="flex-1 text-left">{ps.inspectorPanel}</span>
                  {inspectorOpen && <Check className="h-3.5 w-3.5" />}
                </button>
              )}
              {onToggleTimeline && (
                <button
                  type="button"
                  className={dropdownItemClass}
                  onClick={() => {
                    onToggleTimeline();
                    setOpenMenu(null);
                  }}
                >
                  <PanelBottom className="h-3.5 w-3.5" />
                  <span className="flex-1 text-left">{ps.timelinePanel}</span>
                  {timelineOpen && <Check className="h-3.5 w-3.5" />}
                </button>
              )}
              <button
                type="button"
                className={dropdownItemClass}
                onClick={() => {
                  onToggleZen();
                  setOpenMenu(null);
                }}
              >
                <Maximize2 className="h-3.5 w-3.5" /> {zenMode ? t.showPanels : t.zenMode}
              </button>
            </div>
          )}
        </div>

        <span className="hidden 2xl:inline text-xs text-[#6f7683] pl-2 truncate max-w-[160px]" title={localizeEntityName(sceneName, lang)}>
          {localizeEntityName(sceneName, lang)}
        </span>
      </div>

      {/* Center: Mode Switcher */}
      <nav aria-label={t.modeObject} className="hidden md:flex items-center gap-0.5 rounded bg-[#14161a] p-0.5 border border-[#2a2e37]">
        {(
          [
            ['object', t.modeObject],
            ['edit', t.modeEdit],
            ['sculpt', t.modeSculpt],
          ] as [EditorMode, string][]
        ).map(([m, label]) => {
          const disabled = m !== 'object' && !hasSelection;
          const active = mode === m;
          return (
            <button
              key={m}
              type="button"
              disabled={disabled}
              onClick={() => onSetMode(m)}
              title={disabled ? t.toastSelectObjectFirst : `${label} (Tab)`}
              className={`px-3 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 ${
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
      </nav>

      {/* Right: Undo/Redo, Shading, Language, Render */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        <div className="hidden sm:flex items-center gap-0.5 pr-1.5 border-r border-[#30343d]">
          <button
            type="button"
            aria-label={t.undo}
            title={`${t.undo} (Ctrl+Z)`}
            disabled={!canUndo}
            onClick={onUndo}
            className={`p-1.5 rounded transition-colors ${
              canUndo
                ? 'text-[#c2c7d0] hover:bg-[#25282f] hover:text-[#eceef2] cursor-pointer'
                : 'text-[#4e5460] cursor-not-allowed'
            }`}
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label={t.redo}
            title={`${t.redo} (Ctrl+Shift+Z)`}
            disabled={!canRedo}
            onClick={onRedo}
            className={`p-1.5 rounded transition-colors ${
              canRedo
                ? 'text-[#c2c7d0] hover:bg-[#25282f] hover:text-[#eceef2] cursor-pointer'
                : 'text-[#4e5460] cursor-not-allowed'
            }`}
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Viewport Shading Selector */}
        <div className="hidden lg:flex items-center gap-0.5 rounded bg-[#14161a] p-0.5 border border-[#2a2e37]">
          {SHADING_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              title={t[opt.key]}
              onClick={() => onSetShading(opt.id)}
              className={`px-2 py-1 text-[11px] font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                shading === opt.id
                  ? 'bg-[#2f343e] text-[#eceef2]'
                  : 'text-[#8c93a0] hover:text-[#eceef2]'
              }`}
            >
              {opt.short}
            </button>
          ))}
        </div>

        {/* Language Switcher */}
        <div className="relative">
          <button
            type="button"
            aria-label={t.language}
            title={t.language}
            aria-expanded={openMenu === 'lang'}
            onClick={() => {
              if (openMenu === 'lang') {
                setOpenMenu(null);
                setLangQuery('');
              } else {
                setOpenMenu('lang');
              }
            }}
            className={menuBtnClass(openMenu === 'lang')}
          >
            <Globe className="h-3.5 w-3.5" />
            <span className="font-mono text-[11px] uppercase">{lang}</span>
            <ChevronDown className="h-3 w-3 opacity-70" />
          </button>
          {openMenu === 'lang' && (
            <div className="absolute right-0 top-full mt-1 w-56 max-w-[calc(100vw-1rem)] max-h-[72dvh] flex flex-col rounded-md border border-[#363b45] bg-[#1e2026] shadow-xl z-50 overflow-hidden">
              <div className="p-1.5 border-b border-[#30343d] bg-[#1a1c22]">
                <div className="flex items-center gap-1.5 rounded border border-[#363b45] bg-[#14161b] px-2 py-1">
                  <Search className="h-3 w-3 text-[#7e8592] shrink-0" />
                  <input
                    type="text"
                    value={langQuery}
                    onChange={(e) => setLangQuery(e.target.value)}
                    placeholder={t.searchLanguage}
                    aria-label={t.searchLanguage}
                    autoFocus
                    className="w-full bg-transparent text-xs text-[#eceef2] placeholder:text-[#6f7683] focus:outline-none"
                  />
                </div>
              </div>
              <div className="overflow-y-auto studio-scroll py-1 max-h-[60vh]">
                {primaryLangs.length > 0 && (
                  <>
                    <div className="px-3 py-1 text-[10px] font-medium text-[#7e8592]">
                      {t.primaryLanguages}
                    </div>
                    {primaryLangs.map((l) => (
                      <button
                        key={l.code}
                        type="button"
                        onClick={() => {
                          setLang(l.code);
                          setOpenMenu(null);
                          setLangQuery('');
                        }}
                        className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                          lang === l.code
                            ? 'bg-[#e87a2e]/20 text-[#f3a063] font-medium'
                            : 'text-[#d6dae1] hover:bg-[#e87a2e] hover:text-[#111215]'
                        }`}
                      >
                        <span>{l.nativeName}</span>
                        <span className="flex items-center gap-1.5 font-mono text-[10px] opacity-80">
                          {l.short}
                          {lang === l.code && <Check className="h-3 w-3" />}
                        </span>
                      </button>
                    ))}
                  </>
                )}
                {primaryLangs.length > 0 && moreLangs.length > 0 && (
                  <div className="my-1 border-t border-[#30343d]" />
                )}
                {moreLangs.length > 0 && (
                  <>
                    <div className="px-3 py-1 text-[10px] font-medium text-[#7e8592]">
                      {t.moreLanguages}
                    </div>
                    {moreLangs.map((l) => (
                      <button
                        key={l.code}
                        type="button"
                        onClick={() => {
                          setLang(l.code);
                          setOpenMenu(null);
                          setLangQuery('');
                        }}
                        className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                          lang === l.code
                            ? 'bg-[#e87a2e]/20 text-[#f3a063] font-medium'
                            : 'text-[#d6dae1] hover:bg-[#e87a2e] hover:text-[#111215]'
                        }`}
                      >
                        <span>{l.nativeName}</span>
                        <span className="flex items-center gap-1.5 font-mono text-[10px] opacity-80">
                          {l.short}
                          {lang === l.code && <Check className="h-3 w-3" />}
                        </span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          aria-label={t.shortcuts}
          title={`${t.shortcuts} (?)`}
          onClick={onOpenHelp}
          className="hidden sm:flex p-1.5 rounded text-[#a4aab6] hover:bg-[#25282f] hover:text-[#eceef2] transition-colors cursor-pointer"
        >
          <HelpCircle className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          aria-label={t.optimizeBtn}
          title={t.exportOptimizer}
          onClick={onOpenOptimizer}
          className="flex items-center gap-1.5 rounded border border-[#3a3f4a] bg-[#23262d] px-2 sm:px-2.5 py-1.5 text-xs font-medium text-[#eceef2] hover:bg-[#2d323b] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Gauge className="h-3.5 w-3.5 text-[#58c47d]" />
          <span className="hidden 2xl:inline">{t.optimizeBtn}</span>
        </button>

        <button
          type="button"
          aria-label="Three.js"
          title={t.exportThreeJS}
          onClick={onExportThreeJS}
          className="flex items-center gap-1.5 rounded border border-[#3a3f4a] bg-[#23262d] px-2 sm:px-2.5 py-1.5 text-xs font-medium text-[#eceef2] hover:bg-[#2d323b] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Code2 className="h-3.5 w-3.5 text-[#e87a2e]" />
          <span className="hidden 2xl:inline">Three.js</span>
        </button>

        <button
          type="button"
          aria-label={t.renderBtn}
          title={t.renderBtn}
          onClick={onRenderPreview}
          className="flex items-center gap-1.5 rounded bg-[#e87a2e] px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[#111215] hover:bg-[#f28b42] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ImageIcon className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{t.renderBtn}</span>
        </button>
      </div>
    </header>
  );
};
