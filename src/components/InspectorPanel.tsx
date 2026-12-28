import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  FolderPlus,
  Globe,
  Image as ImageIcon,
  Layers,
  Lightbulb,
  Palette,
  Pencil,
  Plus,
  Sliders,
  Sparkles,
  Trash2,
  Ungroup,
  Upload,
  X,
} from 'lucide-react';
import type {
  Axis,
  InspectorTab,
  MaterialConfig,
  MeshStats,
  ModifierConfig,
  ModifierType,
  ObjectGlowMode,
  SceneGroupData,
  SceneLightData,
  SceneObjectData,
  Vec3,
  WorldSettings,
} from '../types/studio';
import { MATERIAL_PRESETS } from '../engine/sceneModel';
import { resolveSkyPreset, SKY_PRESETS } from '../engine/skyAndNeon';
import { useI18n } from '../i18n';
import { getOutlinerGroupStrings } from '../i18n/outlinerGroupStrings';
import {
  localizeEntityName,
  localizeMaterialPreset,
  localizeModifier,
  localizePrimitive,
} from '../i18n/names';

interface InspectorPanelProps {
  objects: SceneObjectData[];
  groups?: SceneGroupData[];
  lights: SceneLightData[];
  world: WorldSettings;
  selectedId: string | null;
  selectedIds?: string[];
  selectedLightId: string | null;
  activeTab: InspectorTab;
  selectedStats: MeshStats | null;
  onSetTab: (tab: InspectorTab) => void;
  onSelectObject: (id: string, additive?: boolean, range?: boolean, orderedIds?: string[]) => void;
  onGroupSelected?: () => void;
  onUngroupSelected?: () => void;
  onSelectGroup?: (groupId: string, additive?: boolean, range?: boolean, orderedIds?: string[]) => void;
  onToggleGroupCollapsed?: (groupId: string) => void;
  onToggleGroupVisible?: (groupId: string) => void;
  onRenameGroup?: (groupId: string, name: string) => void;
  onUngroupById?: (groupId: string) => void;
  onDeleteGroup?: (groupId: string) => void;
  onSelectLight: (id: string) => void;
  onToggleObjectVisible: (id: string) => void;
  onToggleLightVisible: (id: string) => void;
  onRenameObject: (id: string, name: string) => void;
  onDuplicateObject: (id: string) => void;
  onDeleteObject: (id: string) => void;
  onDeleteLight: (id: string) => void;
  onUpdateTransform: (id: string, position: Vec3, rotation: Vec3, scale: Vec3) => void;
  onResetTransform: (id: string) => void;
  onUpdateObjectFlags: (id: string, patch: Partial<Pick<SceneObjectData, 'castShadow' | 'receiveShadow'>>) => void;
  onUpdateMaterial: (id: string, patch: Partial<MaterialConfig>) => void;
  onAddModifier: (id: string, type: ModifierType) => void;
  onUpdateModifier: (objId: string, modId: string, patch: Partial<ModifierConfig>) => void;
  onRemoveModifier: (objId: string, modId: string) => void;
  onMoveModifier: (objId: string, modId: string, dir: -1 | 1) => void;
  onApplyModifiers: (objId: string) => void;
  onUpdateLight: (id: string, patch: Partial<SceneLightData>) => void;
  onUpdateWorld: (patch: Partial<WorldSettings>) => void;
  onUploadTexture: (objId: string) => void;
  onExportTexture: (objId: string, format: 'png' | 'jpg') => void;
  onClearTexture: (objId: string) => void;
  onUploadHDR: () => void;
  onClearHDR: () => void;
  onUploadCustomSky: () => void;
  onClearCustomSky: () => void;
  compactSheet?: boolean;
  onClosePanel?: () => void;
}

const MODIFIER_OPTIONS: ModifierType[] = [
  'subdivision',
  'smooth',
  'twist',
  'bend',
  'taper',
  'noise',
  'mirror',
  'array',
  'spherify',
];

const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

function NumericRow({
  label,
  values,
  step = 0.1,
  precision = 2,
  onChange,
}: {
  label: string;
  values: Vec3;
  step?: number;
  precision?: number;
  onChange: (next: Vec3) => void;
}) {
  const axes: { idx: 0 | 1 | 2; name: string; color: string }[] = [
    { idx: 0, name: 'X', color: 'text-[#f06e6e]' },
    { idx: 1, name: 'Y', color: 'text-[#6ee08e]' },
    { idx: 2, name: 'Z', color: 'text-[#6eb4ff]' },
  ];
  return (
    <div className="space-y-1">
      <div className="text-[11px] text-[#9aa0ab]">{label}</div>
      <div className="grid grid-cols-3 gap-1">
        {axes.map((a) => (
          <label
            key={a.name}
            className="flex items-center gap-1 rounded border border-[#2d3139] bg-[#14161a] px-1.5 py-1 focus-within:border-[#e87a2e]"
          >
            <span className={`text-[10px] font-mono font-semibold ${a.color}`}>{a.name}</span>
            <input
              type="number"
              aria-label={`${label} ${a.name}`}
              step={step}
              value={Number(values[a.idx].toFixed(precision))}
              onChange={(e) => {
                const parsed = parseFloat(e.target.value);
                if (!Number.isFinite(parsed)) return;
                const next: Vec3 = [...values] as Vec3;
                next[a.idx] = parsed;
                onChange(next);
              }}
              className="w-full min-w-0 bg-transparent text-right font-mono text-[11px] tabular-nums text-[#eceef2] outline-none"
            />
          </label>
        ))}
      </div>
    </div>
  );
}

function SliderRow({
  label,
  value,
  min,
  max,
  step = 0.01,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (val: number) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[#9aa0ab]">{label}</span>
        <span className="font-mono tabular-nums text-[#eceef2]">{value.toFixed(step >= 1 ? 0 : 2)}</span>
      </div>
      <input
        type="range"
        aria-label={label}
        className="studio-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  );
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  objects,
  groups,
  lights,
  world,
  selectedId,
  selectedIds,
  selectedLightId,
  activeTab,
  selectedStats,
  onSetTab,
  onSelectObject,
  onGroupSelected,
  onUngroupSelected,
  onSelectGroup,
  onToggleGroupCollapsed,
  onToggleGroupVisible,
  onRenameGroup,
  onUngroupById,
  onDeleteGroup,
  onSelectLight,
  onToggleObjectVisible,
  onToggleLightVisible,
  onRenameObject,
  onDuplicateObject,
  onDeleteObject,
  onDeleteLight,
  onUpdateTransform,
  onResetTransform,
  onUpdateObjectFlags,
  onUpdateMaterial,
  onAddModifier,
  onUpdateModifier,
  onRemoveModifier,
  onMoveModifier,
  onApplyModifiers,
  onUpdateLight,
  onUpdateWorld,
  onUploadTexture,
  onExportTexture,
  onClearTexture,
  onUploadHDR,
  onClearHDR,
  onUploadCustomSky,
  onClearCustomSky,
  compactSheet = false,
  onClosePanel,
}) => {
  const { lang, t } = useI18n();
  const groupStrings = getOutlinerGroupStrings(lang);
  const [newModType, setNewModType] = useState<ModifierType>('subdivision');
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingGroupName, setEditingGroupName] = useState<string>('');
  const selectedObj = objects.find((o) => o.id === selectedId) ?? null;
  const selectedLight = lights.find((l) => l.id === selectedLightId) ?? null;
  const selectedIdSet = new Set(
    selectedIds && selectedIds.length > 0 ? selectedIds : selectedId ? [selectedId] : []
  );

  const validGroups = groups ?? [];
  const validGroupIdSet = new Set(validGroups.map((g) => g.id));
  const childGroupsByParent = new Map<string | null, SceneGroupData[]>();
  for (const g of validGroups) {
    const parentKey =
      g.parentGroupId && g.parentGroupId !== g.id && validGroupIdSet.has(g.parentGroupId)
        ? g.parentGroupId
        : null;
    const list = childGroupsByParent.get(parentKey) ?? [];
    list.push(g);
    childGroupsByParent.set(parentKey, list);
  }
  const directObjectsByGroup = new Map<string | null, SceneObjectData[]>();
  for (const o of objects) {
    const groupKey = o.groupId && validGroupIdSet.has(o.groupId) ? o.groupId : null;
    const list = directObjectsByGroup.get(groupKey) ?? [];
    list.push(o);
    directObjectsByGroup.set(groupKey, list);
  }

  // Compute recursive member object IDs for each group (cycle-safe)
  const allMembersByGroup = new Map<string, SceneObjectData[]>();
  const collectGroupObjects = (gid: string, seen = new Set<string>()): SceneObjectData[] => {
    if (seen.has(gid)) return [];
    seen.add(gid);
    const out: SceneObjectData[] = [];
    for (const childGrp of childGroupsByParent.get(gid) ?? []) {
      out.push(...collectGroupObjects(childGrp.id, seen));
    }
    out.push(...(directObjectsByGroup.get(gid) ?? []));
    return out;
  };
  for (const g of validGroups) {
    allMembersByGroup.set(g.id, collectGroupObjects(g.id));
  }

  const orderedVisibleObjectIds: string[] = [];
  const orderedAllObjectIds: string[] = [];
  const walkOrder = (parentKey: string | null, parentVisible: boolean, seen = new Set<string>()) => {
    for (const childGrp of childGroupsByParent.get(parentKey) ?? []) {
      if (seen.has(childGrp.id)) continue;
      seen.add(childGrp.id);
      walkOrder(childGrp.id, parentVisible && !childGrp.collapsed, seen);
    }
    for (const obj of directObjectsByGroup.get(parentKey) ?? []) {
      orderedAllObjectIds.push(obj.id);
      if (parentVisible) orderedVisibleObjectIds.push(obj.id);
    }
  };
  walkOrder(null, true);

  const hasWhollySelectedGroup = validGroups.some((g) => {
    const members = allMembersByGroup.get(g.id) ?? [];
    return members.length > 0 && members.every((m) => selectedIdSet.has(m.id));
  });
  const canGroup = (selectedIdSet.size >= 2 || hasWhollySelectedGroup) && Boolean(onGroupSelected);
  const canUngroup =
    Boolean(onUngroupSelected) &&
    objects.some((o) => selectedIdSet.has(o.id) && Boolean(o.groupId));

  const commitGroupRename = (groupId: string) => {
    const clean = editingGroupName.trim();
    if (clean && onRenameGroup) {
      onRenameGroup(groupId, clean);
    }
    setEditingGroupId(null);
    setEditingGroupName('');
  };

  const GROUP_PAD_CLASSES = ['pl-1.5', 'pl-4', 'pl-7', 'pl-10', 'pl-12'];
  const OBJECT_PAD_CLASSES = ['pl-2.5', 'pl-6', 'pl-9', 'pl-12', 'pl-14'];

  const renderObjectRow = (obj: SceneObjectData, depth: number) => {
    const active = obj.id === selectedId;
    const inMulti = selectedIdSet.has(obj.id);
    const padClass = OBJECT_PAD_CLASSES[Math.min(depth, OBJECT_PAD_CLASSES.length - 1)];
    return (
      <div
        key={obj.id}
        className={`group flex items-center gap-1.5 py-1 pr-2.5 text-xs transition-colors ${padClass} ${
          active
            ? 'bg-[#e87a2e]/25 text-[#eceef2] ring-1 ring-inset ring-[#e87a2e]/45'
            : inMulti
              ? 'bg-[#e87a2e]/12 text-[#eceef2] ring-1 ring-inset ring-[#e87a2e]/25'
              : 'text-[#b5bcc8] hover:bg-[#23262d]'
        }`}
      >
        <button
          type="button"
          title={groupStrings.rangeSelectHint}
          onClick={(e) => {
            if (e.shiftKey) e.preventDefault();
            onSelectObject(obj.id, e.ctrlKey || e.metaKey, e.shiftKey, orderedVisibleObjectIds);
          }}
          className="flex flex-1 min-w-0 items-center gap-1.5 text-left cursor-pointer"
        >
          <Box
            className={`h-3.5 w-3.5 shrink-0 ${
              active ? 'text-[#e87a2e]' : inMulti ? 'text-[#f0a46a]' : 'text-[#7e8592]'
            }`}
          />
          <span className="truncate">{localizeEntityName(obj.name, lang)}</span>
        </button>
        <button
          type="button"
          aria-label={`${localizeEntityName(obj.name, lang)} ${t.ariaToggleVisible}`}
          onClick={() => onToggleObjectVisible(obj.id)}
          className="p-0.5 text-[#7e8592] hover:text-[#eceef2] cursor-pointer"
        >
          {obj.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3 opacity-50" />}
        </button>
        <button
          type="button"
          aria-label={`${localizeEntityName(obj.name, lang)} ${t.ariaDuplicate}`}
          onClick={() => onDuplicateObject(obj.id)}
          className="p-0.5 text-[#7e8592] hover:text-[#eceef2] opacity-100 md:opacity-0 md:group-hover:opacity-100 cursor-pointer"
        >
          <Copy className="h-3 w-3" />
        </button>
        <button
          type="button"
          aria-label={`${localizeEntityName(obj.name, lang)} ${t.ariaDelete}`}
          onClick={() => onDeleteObject(obj.id)}
          className="p-0.5 text-[#7e8592] hover:text-[#ff8585] opacity-100 md:opacity-0 md:group-hover:opacity-100 cursor-pointer"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    );
  };

  const tabs: { id: InspectorTab; label: string; icon: React.ReactNode }[] = [
    { id: 'object', label: t.tabObject, icon: <Sliders className="h-3.5 w-3.5" /> },
    { id: 'modifiers', label: t.tabMod, icon: <Layers className="h-3.5 w-3.5" /> },
    { id: 'material', label: t.tabMaterial, icon: <Palette className="h-3.5 w-3.5" /> },
    { id: 'world', label: t.tabWorld, icon: <Globe className="h-3.5 w-3.5" /> },
  ];

  return (
    <aside
      aria-label={t.outliner}
      className={`flex shrink-0 flex-col bg-[#1a1c20] overflow-hidden select-none ${
        compactSheet
          ? 'h-full w-full rounded-t-xl border-t border-[#3a3f4a] shadow-2xl'
          : 'h-full w-72 border-l border-[#30343d]'
      }`}
    >
      {compactSheet && (
        <div className="flex shrink-0 items-center justify-center pt-1.5 pb-0.5">
          <div className="h-1 w-10 rounded-full bg-[#444a57]" />
        </div>
      )}
      {/* Top half: Outliner */}
      <div
        className={`flex flex-col border-b border-[#30343d] ${
          compactSheet ? 'max-h-[34%] min-h-[104px]' : 'max-h-[38%] min-h-[150px]'
        }`}
      >
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[#262a32]">
          <span className="text-[11px] font-semibold text-[#c9cfd9]">{t.outliner}</span>
          <div className="flex items-center gap-1.5">
            {canGroup && (
              <button
                type="button"
                aria-label={groupStrings.groupBtn}
                title={`${groupStrings.groupBtn} (Ctrl+G)`}
                onClick={onGroupSelected}
                className="flex items-center gap-1 rounded bg-[#262a32] px-1.5 py-0.5 text-[10px] font-medium text-[#eceef2] hover:bg-[#e87a2e] hover:text-[#111215] transition-colors cursor-pointer"
              >
                <FolderPlus className="h-3 w-3" />
                <span className="hidden sm:inline">{groupStrings.groupBtn}</span>
              </button>
            )}
            {canUngroup && (
              <button
                type="button"
                aria-label={groupStrings.ungroupBtn}
                title={`${groupStrings.ungroupBtn} (Ctrl+Shift+G)`}
                onClick={onUngroupSelected}
                className="rounded p-0.5 text-[#9aa0ab] hover:bg-[#2a2e37] hover:text-[#eceef2] cursor-pointer"
              >
                <Ungroup className="h-3.5 w-3.5" />
              </button>
            )}
            {selectedIdSet.size > 1 && (
              <span className="rounded bg-[#e87a2e]/20 px-1.5 py-0.5 text-[10px] font-mono font-semibold tabular-nums text-[#f0a46a] ring-1 ring-inset ring-[#e87a2e]/40">
                {selectedIdSet.size}×
              </span>
            )}
            <span className="text-[10px] font-mono tabular-nums text-[#7e8592]">
              {objects.length} {t.objectsCount} · {lights.length} {t.lightsCount}
            </span>
            {onClosePanel && (
              <button
                type="button"
                aria-label={t.close}
                title={t.close}
                onClick={onClosePanel}
                className="rounded p-0.5 text-[#8d94a2] hover:bg-[#2a2e37] hover:text-[#eceef2] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto studio-scroll py-1">
          {objects.length === 0 ? (
            <div className="px-3 py-4 text-center text-[11px] text-[#7e8592]">
              {t.outlinerEmpty}
            </div>
          ) : (
            <>
              {(() => {
                const renderGroupNode = (group: SceneGroupData, depth: number, seen = new Set<string>()): React.ReactNode => {
                  if (seen.has(group.id)) return null;
                  const nextSeen = new Set(seen);
                  nextSeen.add(group.id);
                  const allMembers = allMembersByGroup.get(group.id) ?? [];
                  const directObjects = directObjectsByGroup.get(group.id) ?? [];
                  const childGroups = childGroupsByParent.get(group.id) ?? [];
                  const allSelected =
                    allMembers.length > 0 && allMembers.every((m) => selectedIdSet.has(m.id));
                  const someSelected = allMembers.some((m) => selectedIdSet.has(m.id));
                  const anyVisible = allMembers.some((m) => m.visible);
                  const isEditing = editingGroupId === group.id;
                  const padClass = GROUP_PAD_CLASSES[Math.min(depth, GROUP_PAD_CLASSES.length - 1)];
                  return (
                    <div key={group.id}>
                      <div
                        className={`group flex items-center gap-1 pr-1.5 py-1 text-xs transition-colors ${padClass} ${
                          allSelected
                            ? 'bg-[#e87a2e]/20 text-[#eceef2] ring-1 ring-inset ring-[#e87a2e]/40'
                            : someSelected
                              ? 'bg-[#e87a2e]/10 text-[#eceef2]'
                              : 'text-[#d4d8df] hover:bg-[#23262d]'
                        }`}
                      >
                        <button
                          type="button"
                          aria-label={groupStrings.toggleGroupCollapseAria}
                          onClick={() => onToggleGroupCollapsed?.(group.id)}
                          className="p-0.5 text-[#7e8592] hover:text-[#eceef2] cursor-pointer"
                        >
                          {group.collapsed ? (
                            <ChevronRight className="h-3 w-3" />
                          ) : (
                            <ChevronDown className="h-3 w-3" />
                          )}
                        </button>

                        {isEditing ? (
                          <input
                            type="text"
                            autoFocus
                            value={editingGroupName}
                            aria-label={groupStrings.renameGroupAria}
                            onChange={(e) => setEditingGroupName(e.target.value)}
                            onBlur={() => commitGroupRename(group.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitGroupRename(group.id);
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                setEditingGroupId(null);
                                setEditingGroupName('');
                              }
                            }}
                            className="flex-1 min-w-0 rounded border border-[#e87a2e] bg-[#14161a] px-1.5 py-0.5 text-xs text-[#eceef2] outline-none"
                          />
                        ) : (
                          <button
                            type="button"
                            title={groupStrings.rangeSelectHint}
                            onClick={(e) => {
                              if (e.shiftKey) e.preventDefault();
                              onSelectGroup?.(
                                group.id,
                                e.ctrlKey || e.metaKey,
                                e.shiftKey,
                                orderedAllObjectIds
                              );
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              setEditingGroupId(group.id);
                              setEditingGroupName(group.name);
                            }}
                            className="flex flex-1 min-w-0 items-center gap-1.5 text-left cursor-pointer"
                          >
                            {group.collapsed ? (
                              <Folder className="h-3.5 w-3.5 shrink-0 text-[#f0a46a]" />
                            ) : (
                              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#e87a2e]" />
                            )}
                            <span className="truncate font-medium">{group.name}</span>
                            <span className="shrink-0 font-mono text-[10px] tabular-nums text-[#7e8592]">
                              {allMembers.length}
                            </span>
                          </button>
                        )}

                        {!isEditing && (
                          <>
                            <button
                              type="button"
                              aria-label={`${group.name} ${groupStrings.toggleGroupVisibleAria}`}
                              title={groupStrings.toggleGroupVisibleAria}
                              onClick={() => onToggleGroupVisible?.(group.id)}
                              className="p-0.5 text-[#7e8592] hover:text-[#eceef2] cursor-pointer"
                            >
                              {anyVisible ? (
                                <Eye className="h-3 w-3" />
                              ) : (
                                <EyeOff className="h-3 w-3 opacity-50" />
                              )}
                            </button>
                            <button
                              type="button"
                              aria-label={`${group.name} ${groupStrings.renameGroupAria}`}
                              title={groupStrings.renameGroupAria}
                              onClick={() => {
                                setEditingGroupId(group.id);
                                setEditingGroupName(group.name);
                              }}
                              className="p-0.5 text-[#7e8592] hover:text-[#eceef2] opacity-100 md:opacity-0 md:group-hover:opacity-100 cursor-pointer"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              aria-label={`${group.name} ${groupStrings.ungroupAria}`}
                              title={groupStrings.ungroupAria}
                              onClick={() => onUngroupById?.(group.id)}
                              className="p-0.5 text-[#7e8592] hover:text-[#eceef2] opacity-100 md:opacity-0 md:group-hover:opacity-100 cursor-pointer"
                            >
                              <Ungroup className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              aria-label={`${group.name} ${groupStrings.deleteGroupAria}`}
                              title={groupStrings.deleteGroupAria}
                              onClick={() => onDeleteGroup?.(group.id)}
                              className="p-0.5 text-[#7e8592] hover:text-[#ff8585] opacity-100 md:opacity-0 md:group-hover:opacity-100 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </>
                        )}
                      </div>
                      {!group.collapsed && (
                        <>
                          {childGroups.map((cg) => renderGroupNode(cg, depth + 1, nextSeen))}
                          {directObjects.map((obj) => renderObjectRow(obj, depth + 1))}
                        </>
                      )}
                    </div>
                  );
                };
                return (
                  <>
                    {(childGroupsByParent.get(null) ?? []).map((g) => renderGroupNode(g, 0))}
                    {(directObjectsByGroup.get(null) ?? []).map((obj) => renderObjectRow(obj, 0))}
                  </>
                );
              })()}
            </>
          )}

          {lights.length > 0 && (
            <>
              <div className="mt-1 px-3 py-1 text-[10px] font-medium text-[#7e8592]">{t.lightsSection}</div>
              {lights.map((light) => {
                const active = light.id === selectedLightId && activeTab === 'world';
                return (
                  <div
                    key={light.id}
                    className={`group flex items-center gap-1.5 px-2.5 py-1 text-xs transition-colors ${
                      active ? 'bg-[#e87a2e]/20 text-[#eceef2]' : 'text-[#b5bcc8] hover:bg-[#23262d]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectLight(light.id);
                        onSetTab('world');
                      }}
                      className="flex flex-1 min-w-0 items-center gap-1.5 text-left cursor-pointer"
                    >
                      <Lightbulb className="h-3.5 w-3.5 shrink-0 text-[#f5c06b]" />
                      <span className="truncate">{localizeEntityName(light.name, lang)}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`${localizeEntityName(light.name, lang)} ${t.ariaToggleVisible}`}
                      onClick={() => onToggleLightVisible(light.id)}
                      className="p-0.5 text-[#7e8592] hover:text-[#eceef2] cursor-pointer"
                    >
                      {light.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3 opacity-50" />}
                    </button>
                    {lights.length > 1 && (
                      <button
                        type="button"
                        aria-label={`${localizeEntityName(light.name, lang)} ${t.ariaDelete}`}
                        onClick={() => onDeleteLight(light.id)}
                        className="p-0.5 text-[#7e8592] hover:text-[#ff8585] opacity-100 md:opacity-0 md:group-hover:opacity-100 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>

      {/* Inspector Tabs */}
      <div className="grid grid-cols-4 border-b border-[#30343d] bg-[#15171b]">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSetTab(tab.id)}
              title={tab.label}
              className={`flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium transition-colors border-b-2 cursor-pointer ${
                active
                  ? 'border-[#e87a2e] text-[#eceef2] bg-[#1a1c20]'
                  : 'border-transparent text-[#7e8592] hover:text-[#c9cfd9]'
              }`}
            >
              {tab.icon}
              <span className="whitespace-nowrap">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Bottom half: Active Property Tab */}
      <div className="flex-1 overflow-y-auto studio-scroll p-3 space-y-3.5">
        {activeTab === 'object' && (
          <>
            {!selectedObj ? (
              <p className="text-xs text-[#7e8592] py-6 text-center">
                {t.objectEmptyHint}
              </p>
            ) : (
              <>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="obj-name-input" className="text-[11px] text-[#9aa0ab]">
                      {t.nameLabel}
                    </label>
                    <span className="text-[10px] text-[#7e8592]">{localizePrimitive(selectedObj.kind, lang)}</span>
                  </div>
                  <input
                    id="obj-name-input"
                    type="text"
                    value={localizeEntityName(selectedObj.name, lang)}
                    onChange={(e) => onRenameObject(selectedObj.id, e.target.value)}
                    className="w-full rounded border border-[#2d3139] bg-[#14161a] px-2.5 py-1.5 text-xs text-[#eceef2] outline-none focus:border-[#e87a2e]"
                  />
                </div>

                <NumericRow
                  label={t.positionLabel}
                  values={selectedObj.position}
                  step={0.1}
                  onChange={(pos) => onUpdateTransform(selectedObj.id, pos, selectedObj.rotation, selectedObj.scale)}
                />
                <NumericRow
                  label={t.rotationLabel}
                  values={[
                    selectedObj.rotation[0] * RAD_TO_DEG,
                    selectedObj.rotation[1] * RAD_TO_DEG,
                    selectedObj.rotation[2] * RAD_TO_DEG,
                  ]}
                  step={5}
                  precision={1}
                  onChange={(deg) =>
                    onUpdateTransform(
                      selectedObj.id,
                      selectedObj.position,
                      [deg[0] * DEG_TO_RAD, deg[1] * DEG_TO_RAD, deg[2] * DEG_TO_RAD],
                      selectedObj.scale
                    )
                  }
                />
                <NumericRow
                  label={t.scaleLabel}
                  values={selectedObj.scale}
                  step={0.1}
                  onChange={(sc) =>
                    onUpdateTransform(selectedObj.id, selectedObj.position, selectedObj.rotation, [
                      Math.max(0.05, sc[0]),
                      Math.max(0.05, sc[1]),
                      Math.max(0.05, sc[2]),
                    ])
                  }
                />

                <button
                  type="button"
                  onClick={() => onResetTransform(selectedObj.id)}
                  className="w-full rounded bg-[#23262c] py-1.5 text-[11px] font-medium text-[#c9cfd9] hover:bg-[#2f343e] hover:text-[#eceef2] transition-colors cursor-pointer"
                >
                  {t.resetTransform}
                </button>

                <div className="border-t border-[#2d3139] pt-2.5 space-y-2">
                  <div className="text-[11px] font-medium text-[#9aa0ab]">{t.shadowSettings}</div>
                  <label className="flex items-center justify-between text-xs text-[#c2c7d0] cursor-pointer">
                    <span>{t.castShadow}</span>
                    <input
                      type="checkbox"
                      checked={selectedObj.castShadow}
                      onChange={(e) => onUpdateObjectFlags(selectedObj.id, { castShadow: e.target.checked })}
                      className="accent-[#e87a2e]"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs text-[#c2c7d0] cursor-pointer">
                    <span>{t.receiveShadow}</span>
                    <input
                      type="checkbox"
                      checked={selectedObj.receiveShadow}
                      onChange={(e) => onUpdateObjectFlags(selectedObj.id, { receiveShadow: e.target.checked })}
                      className="accent-[#e87a2e]"
                    />
                  </label>
                </div>

                {selectedStats && (
                  <div className="border-t border-[#2d3139] pt-2.5 text-[11px] text-[#8d94a2] flex items-center justify-between font-mono tabular-nums">
                    <span>{t.vertices}: {selectedStats.vertices}</span>
                    <span>{t.triangles}: {selectedStats.triangles}</span>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {activeTab === 'modifiers' && (
          <>
            {!selectedObj ? (
              <p className="text-xs text-[#7e8592] py-6 text-center">
                {t.modEmptyHint}
              </p>
            ) : (
              <>
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label={t.modTypeAria}
                    value={newModType}
                    onChange={(e) => setNewModType(e.target.value as ModifierType)}
                    className="flex-1 min-w-0 rounded border border-[#2d3139] bg-[#14161a] px-2 py-1.5 text-xs text-[#eceef2] outline-none focus:border-[#e87a2e]"
                  >
                    {MODIFIER_OPTIONS.map((modType) => (
                      <option key={modType} value={modType}>
                        {localizeModifier(modType, lang)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label={t.modAddAria}
                    onClick={() => onAddModifier(selectedObj.id, newModType)}
                    className="flex items-center gap-1 rounded bg-[#e87a2e] px-2.5 py-1.5 text-xs font-semibold text-[#111215] hover:bg-[#f28b42] cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" /> {t.modAddBtn}
                  </button>
                </div>

                {selectedObj.modifiers.length === 0 ? (
                  <p className="py-5 text-center text-[11px] text-[#7e8592]">
                    {t.modNoneHint}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedObj.modifiers.map((mod, idx) => (
                      <div
                        key={mod.id}
                        className="rounded border border-[#2d3139] bg-[#15171b] p-2.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <label className="flex items-center gap-1.5 min-w-0 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={mod.enabled}
                              onChange={(e) =>
                                onUpdateModifier(selectedObj.id, mod.id, { enabled: e.target.checked })
                              }
                              className="accent-[#e87a2e]"
                            />
                            <span className="truncate text-[11px] font-semibold text-[#eceef2]">
                              {localizeModifier(mod.type, lang)}
                            </span>
                          </label>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              aria-label={t.modMoveUp}
                              disabled={idx === 0}
                              onClick={() => onMoveModifier(selectedObj.id, mod.id, -1)}
                              className="p-0.5 text-[#8c93a0] hover:text-[#eceef2] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              aria-label={t.modMoveDown}
                              disabled={idx === selectedObj.modifiers.length - 1}
                              onClick={() => onMoveModifier(selectedObj.id, mod.id, 1)}
                              className="p-0.5 text-[#8c93a0] hover:text-[#eceef2] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              aria-label={t.modDeleteAria}
                              onClick={() => onRemoveModifier(selectedObj.id, mod.id)}
                              className="p-0.5 text-[#8c93a0] hover:text-[#ff8585] cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        {mod.type === 'subdivision' && (
                          <SliderRow
                            label={t.modLevels}
                            value={mod.levels ?? 1}
                            min={1}
                            max={3}
                            step={1}
                            onChange={(v) => onUpdateModifier(selectedObj.id, mod.id, { levels: v })}
                          />
                        )}
                        {mod.type === 'smooth' && (
                          <>
                            <SliderRow
                              label={t.modIterations}
                              value={mod.iterations ?? 2}
                              min={1}
                              max={6}
                              step={1}
                              onChange={(v) => onUpdateModifier(selectedObj.id, mod.id, { iterations: v })}
                            />
                            <SliderRow
                              label={t.modStrength}
                              value={mod.factor ?? 0.5}
                              min={0.05}
                              max={1}
                              step={0.05}
                              onChange={(v) => onUpdateModifier(selectedObj.id, mod.id, { factor: v })}
                            />
                          </>
                        )}
                        {(mod.type === 'twist' || mod.type === 'bend') && (
                          <>
                            <SliderRow
                              label={t.modAngle}
                              value={mod.angle ?? 45}
                              min={-270}
                              max={270}
                              step={5}
                              onChange={(v) => onUpdateModifier(selectedObj.id, mod.id, { angle: v })}
                            />
                            <div className="flex items-center gap-1">
                              {(['x', 'y', 'z'] as Axis[]).map((ax) => (
                                <button
                                  key={ax}
                                  type="button"
                                  onClick={() => onUpdateModifier(selectedObj.id, mod.id, { axis: ax })}
                                  className={`flex-1 rounded py-1 text-[10px] font-mono uppercase cursor-pointer ${
                                    (mod.axis ?? 'y') === ax
                                      ? 'bg-[#e87a2e] text-[#111215] font-semibold'
                                      : 'bg-[#23262c] text-[#9aa0ab]'
                                  }`}
                                >
                                  {ax}
                                </button>
                              ))}
                            </div>
                          </>
                        )}
                        {mod.type === 'taper' && (
                          <>
                            <SliderRow
                              label={t.modFactor}
                              value={mod.factor ?? -0.35}
                              min={-0.85}
                              max={1.2}
                              step={0.05}
                              onChange={(v) => onUpdateModifier(selectedObj.id, mod.id, { factor: v })}
                            />
                            <div className="flex items-center gap-1">
                              {(['x', 'y', 'z'] as Axis[]).map((ax) => (
                                <button
                                  key={ax}
                                  type="button"
                                  onClick={() => onUpdateModifier(selectedObj.id, mod.id, { axis: ax })}
                                  className={`flex-1 rounded py-1 text-[10px] font-mono uppercase cursor-pointer ${
                                    (mod.axis ?? 'y') === ax
                                      ? 'bg-[#e87a2e] text-[#111215] font-semibold'
                                      : 'bg-[#23262c] text-[#9aa0ab]'
                                  }`}
                                >
                                  {ax}
                                </button>
                              ))}
                            </div>
                          </>
                        )}
                        {mod.type === 'noise' && (
                          <>
                            <SliderRow
                              label={t.modAmplitude}
                              value={mod.amplitude ?? 0.14}
                              min={0.02}
                              max={0.6}
                              step={0.02}
                              onChange={(v) => onUpdateModifier(selectedObj.id, mod.id, { amplitude: v })}
                            />
                            <SliderRow
                              label={t.modFrequency}
                              value={mod.frequency ?? 2.4}
                              min={0.5}
                              max={8}
                              step={0.2}
                              onChange={(v) => onUpdateModifier(selectedObj.id, mod.id, { frequency: v })}
                            />
                          </>
                        )}
                        {mod.type === 'mirror' && (
                          <div className="flex items-center gap-1">
                            {(['x', 'y', 'z'] as Axis[]).map((ax) => (
                              <button
                                key={ax}
                                type="button"
                                onClick={() => onUpdateModifier(selectedObj.id, mod.id, { axis: ax })}
                                className={`flex-1 rounded py-1 text-[10px] font-mono uppercase cursor-pointer ${
                                  (mod.axis ?? 'x') === ax
                                    ? 'bg-[#e87a2e] text-[#111215] font-semibold'
                                    : 'bg-[#23262c] text-[#9aa0ab]'
                                }`}
                              >
                                {ax}
                              </button>
                            ))}
                          </div>
                        )}
                        {mod.type === 'array' && (
                          <>
                            <SliderRow
                              label={t.modCount}
                              value={mod.count ?? 3}
                              min={2}
                              max={10}
                              step={1}
                              onChange={(v) => onUpdateModifier(selectedObj.id, mod.id, { count: v })}
                            />
                            <NumericRow
                              label={t.modOffset}
                              values={mod.offset ?? [1.8, 0, 0]}
                              step={0.1}
                              onChange={(off) => onUpdateModifier(selectedObj.id, mod.id, { offset: off })}
                            />
                          </>
                        )}
                        {mod.type === 'spherify' && (
                          <SliderRow
                            label={t.modFactor}
                            value={mod.factor ?? 0.6}
                            min={0}
                            max={1}
                            step={0.05}
                            onChange={(v) => onUpdateModifier(selectedObj.id, mod.id, { factor: v })}
                          />
                        )}
                      </div>
                    ))}

                    <button
                      type="button"
                      onClick={() => onApplyModifiers(selectedObj.id)}
                      className="flex w-full items-center justify-center gap-1.5 rounded bg-[#2a2e37] py-1.5 text-[11px] font-medium text-[#eceef2] hover:bg-[#e87a2e] hover:text-[#111215] transition-colors cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" /> {t.modApplyAll}
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {activeTab === 'material' && (
          <>
            {!selectedObj ? (
              <p className="text-xs text-[#7e8592] py-6 text-center">
                {t.matEmptyHint}
              </p>
            ) : (
              <>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-[#9aa0ab]">{t.matPresets}</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {MATERIAL_PRESETS.map((preset) => {
                      const presetLabel = localizeMaterialPreset(preset, lang);
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => onUpdateMaterial(selectedObj.id, preset.config)}
                          title={presetLabel}
                          className="flex flex-col items-center gap-1 rounded border border-[#2d3139] bg-[#15171b] p-1.5 hover:border-[#e87a2e] transition-colors cursor-pointer"
                        >
                          <span
                            className="h-4 w-4 rounded-full border border-white/20"
                            style={{ backgroundColor: preset.config.color }}
                          />
                          <span className="text-[9px] text-[#b5bcc8] truncate max-w-full">{presetLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2 border-t border-[#2d3139] pt-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[#9aa0ab]">{t.matBaseColor}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] text-[#9aa0ab]">{selectedObj.material.color}</span>
                      <input
                        type="color"
                        aria-label={t.matBaseColor}
                        value={selectedObj.material.color}
                        onChange={(e) => onUpdateMaterial(selectedObj.id, { color: e.target.value })}
                        className="h-6 w-8 cursor-pointer rounded border border-[#3a3f4a] bg-transparent p-0"
                      />
                    </div>
                  </div>

                  <SliderRow
                    label={t.matRoughness}
                    value={selectedObj.material.roughness}
                    min={0.04}
                    max={1}
                    onChange={(v) => onUpdateMaterial(selectedObj.id, { roughness: v })}
                  />
                  <SliderRow
                    label={t.matMetalness}
                    value={selectedObj.material.metalness}
                    min={0}
                    max={1}
                    onChange={(v) => onUpdateMaterial(selectedObj.id, { metalness: v })}
                  />
                  <SliderRow
                    label={t.matClearcoat}
                    value={selectedObj.material.clearcoat}
                    min={0}
                    max={1}
                    onChange={(v) => onUpdateMaterial(selectedObj.id, { clearcoat: v })}
                  />
                  <SliderRow
                    label={t.matOpacity}
                    value={selectedObj.material.opacity}
                    min={0.1}
                    max={1}
                    onChange={(v) => onUpdateMaterial(selectedObj.id, { opacity: v })}
                  />
                  <SliderRow
                    label={t.matTransmission}
                    value={selectedObj.material.transmission}
                    min={0}
                    max={1}
                    onChange={(v) => onUpdateMaterial(selectedObj.id, { transmission: v })}
                  />
                </div>

                {/* Per-Object Neon & Luminous Effects */}
                {(() => {
                  const isAz = lang === 'az';
                  const glowMode: ObjectGlowMode = selectedObj.material.glowMode ?? 'none';
                  const hasActiveGlow =
                    glowMode !== 'none' || selectedObj.material.emissiveIntensity > 0.05;
                  const currentEmissiveOr = (fallback: string) =>
                    selectedObj.material.emissive.toLowerCase() !== '#000000'
                      ? selectedObj.material.emissive
                      : fallback;
                  const applyGlowMode = (nextMode: ObjectGlowMode) => {
                    const leavingHolo =
                      glowMode === 'hologram' || Math.abs(selectedObj.material.opacity - 0.52) < 0.01;
                    const restoredOpacity = leavingHolo ? 1 : selectedObj.material.opacity;
                    if (nextMode === 'none') {
                      onUpdateMaterial(selectedObj.id, {
                        glowMode: 'none',
                        emissiveIntensity: 0,
                        emitLight: false,
                        opacity: restoredOpacity,
                      });
                      return;
                    }
                    if (nextMode === 'neon') {
                      onUpdateMaterial(selectedObj.id, {
                        glowMode: 'neon',
                        emissive: currentEmissiveOr('#00e5ff'),
                        emissiveIntensity: 1.8,
                        opacity: restoredOpacity,
                        emitLight: true,
                        emitLightIntensity: 2.5,
                        emitLightDistance: 6.5,
                      });
                      if (!world.bloomEnabled) onUpdateWorld({ bloomEnabled: true });
                      return;
                    }
                    if (nextMode === 'lamp') {
                      onUpdateMaterial(selectedObj.id, {
                        glowMode: 'lamp',
                        emissive: currentEmissiveOr('#ffd699'),
                        emissiveIntensity: 1.35,
                        opacity: restoredOpacity,
                        emitLight: true,
                        emitLightIntensity: 4.5,
                        emitLightDistance: 9.0,
                      });
                      return;
                    }
                    if (nextMode === 'hologram') {
                      onUpdateMaterial(selectedObj.id, {
                        glowMode: 'hologram',
                        emissive: currentEmissiveOr('#00e5ff'),
                        emissiveIntensity: 1.4,
                        opacity: 0.52,
                        doubleSided: true,
                        emitLight: false,
                      });
                      return;
                    }
                    // pulse
                    onUpdateMaterial(selectedObj.id, {
                      glowMode: 'pulse',
                      emissive: currentEmissiveOr('#ff2a9d'),
                      emissiveIntensity: 1.8,
                      opacity: restoredOpacity,
                      emitLight: true,
                      emitLightIntensity: 2.5,
                      emitLightDistance: 6.5,
                    });
                    if (!world.bloomEnabled) onUpdateWorld({ bloomEnabled: true });
                  };
                  const glowModes: { id: ObjectGlowMode; label: string }[] = [
                    { id: 'none', label: isAz ? 'Sönülü' : 'Off' },
                    { id: 'neon', label: 'Neon' },
                    { id: 'lamp', label: isAz ? 'Lampa' : 'Lamp' },
                    { id: 'hologram', label: isAz ? 'Holoqram' : 'Holo' },
                    { id: 'pulse', label: isAz ? 'Nəbz' : 'Pulse' },
                  ];
                  const neonSwatches = [
                    { hex: '#00e5ff', name: 'Cyan' },
                    { hex: '#ff2a9d', name: 'Magenta' },
                    { hex: '#ff8800', name: 'Amber' },
                    { hex: '#39ff14', name: 'Lime' },
                    { hex: '#a855f7', name: 'Violet' },
                    { hex: '#ffe8b8', name: 'Warm' },
                  ];
                  return (
                    <div className="space-y-2 border-t border-[#2d3139] pt-2.5">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#eceef2]">
                          <Sparkles className="h-3 w-3 text-[#e87a2e]" />
                          {isAz ? 'Neon & İşıqlı Effektlər' : 'Neon & Luminous'}
                        </span>
                      </div>

                      <div className="grid grid-cols-5 gap-1">
                        {glowModes.map((gm) => {
                          const active = glowMode === gm.id;
                          return (
                            <button
                              key={gm.id}
                              type="button"
                              data-testid={`glow-mode-${gm.id}`}
                              onClick={() => applyGlowMode(gm.id)}
                              className={`rounded py-1 text-[9.5px] font-medium transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#e87a2e] text-[#111215] font-semibold'
                                  : 'bg-[#1d2027] text-[#b5bcc8] hover:bg-[#2a2f38] hover:text-[#eceef2]'
                              }`}
                            >
                              {gm.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Quick luminous color swatches */}
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] text-[#8d94a2]">
                          {isAz ? 'Sürətli rəng' : 'Glow presets'}
                        </span>
                        <div className="flex items-center gap-1">
                          {neonSwatches.map((sw) => (
                            <button
                              key={sw.hex}
                              type="button"
                              title={sw.name}
                              onClick={() => {
                                onUpdateMaterial(selectedObj.id, {
                                  emissive: sw.hex,
                                  ...(glowMode === 'none'
                                    ? {
                                        glowMode: 'neon',
                                        emissiveIntensity: 1.8,
                                        emitLight: true,
                                        emitLightIntensity: 2.5,
                                        emitLightDistance: 6.5,
                                      }
                                    : {}),
                                });
                                if (glowMode === 'none' && !world.bloomEnabled) {
                                  onUpdateWorld({ bloomEnabled: true });
                                }
                              }}
                              className="h-4 w-4 rounded-full border border-white/25 hover:scale-110 transition-transform cursor-pointer"
                              style={{
                                backgroundColor: sw.hex,
                                boxShadow: `0 0 6px ${sw.hex}66`,
                              }}
                            />
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="text-[11px] text-[#9aa0ab]">{t.matEmission}</span>
                        <input
                          type="color"
                          aria-label={t.matEmissionColor}
                          value={selectedObj.material.emissive}
                          onChange={(e) => onUpdateMaterial(selectedObj.id, { emissive: e.target.value })}
                          className="h-6 w-8 cursor-pointer rounded border border-[#3a3f4a] bg-transparent p-0"
                        />
                      </div>
                      <SliderRow
                        label={t.matEmissionStrength}
                        value={selectedObj.material.emissiveIntensity}
                        min={0}
                        max={8}
                        step={0.05}
                        onChange={(v) => onUpdateMaterial(selectedObj.id, { emissiveIntensity: v })}
                      />

                      <label className="flex items-center justify-between text-[11px] text-[#c2c7d0] cursor-pointer pt-0.5">
                        <span>{isAz ? 'Real İşıq Saç (Point Light)' : 'Cast Real Light'}</span>
                        <input
                          type="checkbox"
                          data-testid="emit-light-toggle"
                          checked={Boolean(selectedObj.material.emitLight)}
                          onChange={(e) =>
                            onUpdateMaterial(selectedObj.id, {
                              emitLight: e.target.checked,
                              emitLightIntensity: selectedObj.material.emitLightIntensity ?? 2.5,
                              emitLightDistance: selectedObj.material.emitLightDistance ?? 6.5,
                              ...(e.target.checked && selectedObj.material.emissiveIntensity < 0.5
                                ? {
                                    emissive: currentEmissiveOr('#00e5ff'),
                                    emissiveIntensity: 1.8,
                                    glowMode: glowMode === 'none' ? 'neon' : glowMode,
                                  }
                                : {}),
                            })
                          }
                          className="accent-[#e87a2e]"
                        />
                      </label>

                      {selectedObj.material.emitLight && (
                        <div className="space-y-1.5 rounded border border-[#2d3139] bg-[#14161a] p-2">
                          <SliderRow
                            label={isAz ? 'İşıq Gücü' : 'Light Power'}
                            value={selectedObj.material.emitLightIntensity ?? 2.5}
                            min={0.5}
                            max={25}
                            step={0.5}
                            onChange={(v) =>
                              onUpdateMaterial(selectedObj.id, { emitLightIntensity: v })
                            }
                          />
                          <SliderRow
                            label={isAz ? 'İşıq Məsafəsi' : 'Light Range'}
                            value={selectedObj.material.emitLightDistance ?? 6.5}
                            min={1}
                            max={25}
                            step={0.5}
                            onChange={(v) =>
                              onUpdateMaterial(selectedObj.id, { emitLightDistance: v })
                            }
                          />
                        </div>
                      )}

                      {hasActiveGlow && !world.bloomEnabled && (
                        <button
                          type="button"
                          onClick={() => onUpdateWorld({ bloomEnabled: true })}
                          className="flex w-full items-center justify-center gap-1.5 rounded border border-[#e87a2e]/40 bg-[#e87a2e]/15 py-1 text-[10.5px] font-medium text-[#f4a261] hover:bg-[#e87a2e]/25 cursor-pointer"
                        >
                          <Sparkles className="h-3 w-3" />
                          {isAz ? 'HDR Neon Bloom Aktiv Et' : 'Enable HDR Neon Bloom'}
                        </button>
                      )}
                    </div>
                  );
                })()}

                <div className="space-y-2 border-t border-[#2d3139] pt-2.5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#c9cfd9]">
                      <ImageIcon className="h-3 w-3 text-[#e87a2e]" /> {t.textureSection}
                    </span>
                    {selectedObj.material.mapDataUrl && (
                      <button
                        type="button"
                        onClick={() => onClearTexture(selectedObj.id)}
                        className="text-[10px] text-[#ff8585] hover:underline cursor-pointer"
                      >
                        {t.remove}
                      </button>
                    )}
                  </div>
                  {selectedObj.material.mapDataUrl && (
                    <div className="flex items-center gap-2 rounded border border-[#2d3139] bg-[#14161a] p-1.5">
                      <img
                        src={selectedObj.material.mapDataUrl}
                        alt={selectedObj.material.mapName ?? 'texture'}
                        className="h-9 w-9 shrink-0 rounded object-cover border border-[#3a3f4a]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[10.5px] font-mono text-[#eceef2]">
                          {selectedObj.material.mapName ?? 'texture.png'}
                        </div>
                        <div className="mt-1 flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onExportTexture(selectedObj.id, 'png')}
                            className="flex items-center gap-0.5 rounded bg-[#23262c] px-1.5 py-0.5 text-[9.5px] text-[#d6dae1] hover:bg-[#2f343e] cursor-pointer"
                          >
                            <Upload className="h-2.5 w-2.5" /> PNG
                          </button>
                          <button
                            type="button"
                            onClick={() => onExportTexture(selectedObj.id, 'jpg')}
                            className="flex items-center gap-0.5 rounded bg-[#23262c] px-1.5 py-0.5 text-[9.5px] text-[#d6dae1] hover:bg-[#2f343e] cursor-pointer"
                          >
                            <Upload className="h-2.5 w-2.5" /> JPG
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                  {selectedObj.material.normalMapDataUrl && (
                    <div className="flex items-center gap-2 rounded border border-[#2d3139] bg-[#14161a] p-1.5">
                      <img
                        src={selectedObj.material.normalMapDataUrl}
                        alt={selectedObj.material.normalMapName ?? 'normal map'}
                        className="h-8 w-8 shrink-0 rounded object-cover border border-[#3a3f4a]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[9.5px] text-[#8ab8ff]">{t.normalMap}</div>
                        <div className="truncate text-[10.5px] font-mono text-[#eceef2]">
                          {selectedObj.material.normalMapName ?? 'normal.png'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateMaterial(selectedObj.id, {
                            normalMapDataUrl: undefined,
                            normalMapName: undefined,
                          })
                        }
                        className="text-[10px] text-[#ff8585] hover:underline cursor-pointer shrink-0"
                      >
                        {t.remove}
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => onUploadTexture(selectedObj.id)}
                    className="flex w-full items-center justify-center gap-1.5 rounded border border-[#3a3f4a] bg-[#23262c] py-1.5 text-[11px] font-medium text-[#eceef2] hover:bg-[#2e333d] cursor-pointer"
                  >
                    <Download className="h-3 w-3" /> {t.uploadTexture}
                  </button>
                </div>

                <div className="space-y-1.5 border-t border-[#2d3139] pt-2.5">
                  <label className="flex items-center justify-between text-xs text-[#c2c7d0] cursor-pointer">
                    <span>{t.matFlatShading}</span>
                    <input
                      type="checkbox"
                      checked={selectedObj.material.flatShading}
                      onChange={(e) => onUpdateMaterial(selectedObj.id, { flatShading: e.target.checked })}
                      className="accent-[#e87a2e]"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs text-[#c2c7d0] cursor-pointer">
                    <span>{t.matWireframe}</span>
                    <input
                      type="checkbox"
                      checked={selectedObj.material.wireframe}
                      onChange={(e) => onUpdateMaterial(selectedObj.id, { wireframe: e.target.checked })}
                      className="accent-[#e87a2e]"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs text-[#c2c7d0] cursor-pointer">
                    <span>{t.matDoubleSided}</span>
                    <input
                      type="checkbox"
                      checked={selectedObj.material.doubleSided}
                      onChange={(e) => onUpdateMaterial(selectedObj.id, { doubleSided: e.target.checked })}
                      className="accent-[#e87a2e]"
                    />
                  </label>
                </div>
              </>
            )}
          </>
        )}

        {activeTab === 'world' && (
          <div className="space-y-3">
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-[#c9cfd9]">{t.worldEnvCamera}</div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-[#9aa0ab]">{t.worldBgColor}</span>
                <input
                  type="color"
                  aria-label={t.worldBgColor}
                  value={world.background}
                  onChange={(e) => onUpdateWorld({ background: e.target.value, fogColor: e.target.value })}
                  className="h-6 w-8 cursor-pointer rounded border border-[#3a3f4a] bg-transparent p-0"
                />
              </div>
              <SliderRow
                label={t.worldExposure}
                value={world.exposure}
                min={0.4}
                max={2.2}
                step={0.04}
                onChange={(v) => onUpdateWorld({ exposure: v })}
              />
              <SliderRow
                label={t.worldIbl}
                value={world.environmentIntensity}
                min={0}
                max={2}
                step={0.05}
                onChange={(v) => onUpdateWorld({ environmentIntensity: v })}
              />
              <div className="rounded border border-[#2d3139] bg-[#14161a] p-2 space-y-1.5">
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="text-[#9aa0ab]">{t.worldHdrEnv}</span>
                  {world.envMapName && (
                    <button
                      type="button"
                      onClick={onClearHDR}
                      className="text-[10px] text-[#ff8585] hover:underline cursor-pointer"
                    >
                      {t.worldReset}
                    </button>
                  )}
                </div>
                <div className="truncate font-mono text-[10.5px] text-[#eceef2]">
                  {world.envMapName ?? localizeEntityName('Standart Studiya IBL', lang)}
                </div>
                <button
                  type="button"
                  onClick={onUploadHDR}
                  className="flex w-full items-center justify-center gap-1.5 rounded bg-[#23262c] py-1 text-[10.5px] font-medium text-[#eceef2] hover:bg-[#2f343e] cursor-pointer"
                >
                  <Download className="h-3 w-3 text-[#e87a2e]" /> {t.uploadHdr}
                </button>
              </div>
              <label className="flex items-center justify-between text-xs text-[#c2c7d0] cursor-pointer">
                <span>{t.worldFog}</span>
                <input
                  type="checkbox"
                  checked={world.fogEnabled}
                  onChange={(e) => onUpdateWorld({ fogEnabled: e.target.checked })}
                  className="accent-[#e87a2e]"
                />
              </label>
              {world.fogEnabled && (
                <SliderRow
                  label={t.worldFogDensity}
                  value={world.fogDensity}
                  min={0.005}
                  max={0.08}
                  step={0.002}
                  onChange={(v) => onUpdateWorld({ fogDensity: v })}
                />
              )}

              {/* Universal Sky Dome (Templates + Custom Sky Import) */}
              {(() => {
                const isAz = lang === 'az';
                const activePresetKey = resolveSkyPreset(world.skyPreset);
                const activePreset = SKY_PRESETS[activePresetKey];
                const isCustomSkyMode =
                  world.skyMode === 'custom_image' || world.skyPreset === 'custom_image';

                return (
                  <div className="pt-1.5 space-y-2 border-t border-[#2d3139]">
                    <label className="flex items-center justify-between text-xs text-[#c2c7d0] cursor-pointer">
                      <span>{isAz ? 'Səma (Sky Dome)' : 'Sky Dome'}</span>
                      <input
                        type="checkbox"
                        data-testid="sky-enabled-toggle"
                        checked={Boolean(world.skyEnabled)}
                        onChange={(e) => onUpdateWorld({ skyEnabled: e.target.checked })}
                        className="accent-[#e87a2e]"
                      />
                    </label>
                    {world.skyEnabled && (
                      <div className="space-y-2 rounded border border-[#2d3139] bg-[#14161a] p-2">
                        {/* Mode tabs: Templates vs Custom Sky */}
                        <div className="grid grid-cols-2 gap-1 rounded bg-[#0f1115] p-0.5 border border-[#252932]">
                          <button
                            type="button"
                            data-testid="sky-mode-preset"
                            onClick={() =>
                              onUpdateWorld({
                                skyMode: 'preset',
                                skyPreset: activePresetKey,
                              })
                            }
                            className={`rounded py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                              !isCustomSkyMode
                                ? 'bg-[#e87a2e] text-[#111215] font-semibold'
                                : 'text-[#9aa0ab] hover:text-[#eceef2]'
                            }`}
                          >
                            {isAz ? 'Şablonlar' : 'Templates'}
                          </button>
                          <button
                            type="button"
                            data-testid="sky-mode-custom"
                            onClick={() =>
                              onUpdateWorld({
                                skyMode: 'custom_image',
                                skyPreset: 'custom_image',
                              })
                            }
                            className={`rounded py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                              isCustomSkyMode
                                ? 'bg-[#e87a2e] text-[#111215] font-semibold'
                                : 'text-[#9aa0ab] hover:text-[#eceef2]'
                            }`}
                          >
                            {isAz ? 'Özəl Səma' : 'Custom Sky'}
                          </button>
                        </div>

                        {!isCustomSkyMode ? (
                          <>
                            <div className="grid grid-cols-2 gap-1">
                              {Object.values(SKY_PRESETS).map((preset) => {
                                const active = activePresetKey === preset.id;
                                return (
                                  <button
                                    key={preset.id}
                                    type="button"
                                    data-testid={`sky-preset-${preset.id}`}
                                    onClick={() =>
                                      onUpdateWorld({
                                        skyMode: 'preset',
                                        skyPreset: preset.id,
                                        skyZenithColor: preset.zenith,
                                        skyHorizonColor: preset.horizon,
                                        skyCloudOpacity: preset.cloudOpacity,
                                        skyStarIntensity: preset.starIntensity,
                                      })
                                    }
                                    className={`flex items-center gap-1.5 rounded px-1.5 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                                      active
                                        ? 'bg-[#e87a2e]/25 text-[#f4a261] border border-[#e87a2e]/50'
                                        : 'bg-[#1f232a] text-[#b5bcc8] hover:bg-[#2a2f38] border border-transparent'
                                    }`}
                                  >
                                    <span
                                      className="h-3 w-3 shrink-0 rounded-sm border border-white/20"
                                      style={{
                                        background: `linear-gradient(180deg, ${preset.zenith}, ${preset.horizon})`,
                                      }}
                                    />
                                    <span className="truncate">{preset.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="text-[10.5px] text-[#9aa0ab]">Zenith</span>
                              <input
                                type="color"
                                aria-label="Sky Zenith Color"
                                value={world.skyZenithColor ?? activePreset.zenith}
                                onChange={(e) => onUpdateWorld({ skyZenithColor: e.target.value })}
                                className="h-5 w-7 cursor-pointer rounded border border-[#3a3f4a] bg-transparent p-0"
                              />
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="text-[10.5px] text-[#9aa0ab]">Horizon</span>
                              <input
                                type="color"
                                aria-label="Sky Horizon Color"
                                value={world.skyHorizonColor ?? activePreset.horizon}
                                onChange={(e) => onUpdateWorld({ skyHorizonColor: e.target.value })}
                                className="h-5 w-7 cursor-pointer rounded border border-[#3a3f4a] bg-transparent p-0"
                              />
                            </div>
                            <SliderRow
                              label={isAz ? 'Buludlar' : 'Clouds'}
                              value={world.skyCloudOpacity ?? activePreset.cloudOpacity}
                              min={0}
                              max={1}
                              step={0.02}
                              onChange={(v) => onUpdateWorld({ skyCloudOpacity: v })}
                            />
                            <SliderRow
                              label={isAz ? 'Ulduzlar' : 'Stars'}
                              value={world.skyStarIntensity ?? activePreset.starIntensity}
                              min={0}
                              max={1}
                              step={0.02}
                              onChange={(v) => onUpdateWorld({ skyStarIntensity: v })}
                            />
                          </>
                        ) : (
                          <div className="space-y-1.5">
                            {world.skyImageDataUrl && (
                              <img
                                src={world.skyImageDataUrl}
                                alt={world.skyImageName ?? 'Custom Sky'}
                                className="h-14 w-full rounded object-cover border border-[#30343d]"
                              />
                            )}
                            <div className="flex items-center justify-between gap-1 text-[10px]">
                              <span className="truncate font-mono text-[#eceef2]">
                                {world.skyImageName ??
                                  (isAz ? 'Səma şəkli seçilməyib' : 'No custom sky loaded')}
                              </span>
                              {(world.skyImageName || world.skyImageDataUrl) && (
                                <button
                                  type="button"
                                  onClick={onClearCustomSky}
                                  className="shrink-0 text-[10px] text-[#ff8585] hover:underline cursor-pointer"
                                >
                                  {t.worldReset}
                                </button>
                              )}
                            </div>
                            <button
                              type="button"
                              data-testid="upload-custom-sky-btn"
                              onClick={onUploadCustomSky}
                              className="flex w-full items-center justify-center gap-1.5 rounded bg-[#23262c] py-1.5 text-[10.5px] font-medium text-[#eceef2] hover:bg-[#2f343e] cursor-pointer"
                            >
                              <Download className="h-3 w-3 text-[#e87a2e]" />
                              {isAz
                                ? 'Custom Sky Yüklə (.png/.jpg/.hdr)'
                                : 'Import Custom Sky (.png/.jpg/.hdr)'}
                            </button>
                          </div>
                        )}

                        <SliderRow
                          label={isAz ? 'Fırlatma (°)' : 'Rotation (°)'}
                          value={world.skyRotation ?? 0}
                          min={0}
                          max={360}
                          step={1}
                          onChange={(v) => onUpdateWorld({ skyRotation: v })}
                        />
                        <SliderRow
                          label={isAz ? 'Parlaqlıq' : 'Brightness'}
                          value={world.skyBrightness ?? 1.0}
                          min={0.2}
                          max={2.5}
                          step={0.05}
                          onChange={(v) => onUpdateWorld({ skyBrightness: v })}
                        />
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Real HDR Neon Bloom Post-Processing */}
              <div className="pt-1.5 space-y-2 border-t border-[#2d3139]">
                <label className="flex items-center justify-between text-xs text-[#c2c7d0] cursor-pointer">
                  <span>Neon Bloom (HDR)</span>
                  <input
                    type="checkbox"
                    checked={Boolean(world.bloomEnabled)}
                    onChange={(e) => onUpdateWorld({ bloomEnabled: e.target.checked })}
                    className="accent-[#e87a2e]"
                  />
                </label>
                {world.bloomEnabled && (
                  <div className="space-y-1.5 rounded border border-[#2d3139] bg-[#14161a] p-2">
                    <SliderRow
                      label="Strength"
                      value={world.bloomStrength ?? 0.28}
                      min={0}
                      max={1.5}
                      step={0.02}
                      onChange={(v) => onUpdateWorld({ bloomStrength: v })}
                    />
                    <SliderRow
                      label="Radius"
                      value={world.bloomRadius ?? 0.24}
                      min={0}
                      max={1.0}
                      step={0.02}
                      onChange={(v) => onUpdateWorld({ bloomRadius: v })}
                    />
                    <SliderRow
                      label="Threshold"
                      value={world.bloomThreshold ?? 1.38}
                      min={0.1}
                      max={2.0}
                      step={0.02}
                      onChange={(v) => onUpdateWorld({ bloomThreshold: v })}
                    />
                  </div>
                )}
              </div>
              <div className="pt-1 space-y-1.5 border-t border-[#2d3139]">
                <label className="flex items-center justify-between text-xs text-[#c2c7d0] cursor-pointer">
                  <span>{t.worldGrid}</span>
                  <input
                    type="checkbox"
                    checked={world.showGrid}
                    onChange={(e) => onUpdateWorld({ showGrid: e.target.checked })}
                    className="accent-[#e87a2e]"
                  />
                </label>
                <label className="flex items-center justify-between text-xs text-[#c2c7d0] cursor-pointer">
                  <span>{t.worldAxes}</span>
                  <input
                    type="checkbox"
                    checked={world.showAxes}
                    onChange={(e) => onUpdateWorld({ showAxes: e.target.checked })}
                    className="accent-[#e87a2e]"
                  />
                </label>
                <label className="flex items-center justify-between text-xs text-[#c2c7d0] cursor-pointer">
                  <span>{t.worldLightHelpers}</span>
                  <input
                    type="checkbox"
                    checked={world.showLightHelpers}
                    onChange={(e) => onUpdateWorld({ showLightHelpers: e.target.checked })}
                    className="accent-[#e87a2e]"
                  />
                </label>
              </div>
            </div>

            {selectedLight && (
              <div className="border-t border-[#2d3139] pt-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[#c9cfd9]">{localizeEntityName(selectedLight.name, lang)}</span>
                  <input
                    type="color"
                    aria-label={t.lightColorAria}
                    value={selectedLight.color}
                    onChange={(e) => onUpdateLight(selectedLight.id, { color: e.target.value })}
                    className="h-6 w-8 cursor-pointer rounded border border-[#3a3f4a] bg-transparent p-0"
                  />
                </div>
                <SliderRow
                  label={t.lightIntensity}
                  value={selectedLight.intensity}
                  min={0}
                  max={selectedLight.kind === 'directional' ? 6 : 45}
                  step={selectedLight.kind === 'directional' ? 0.1 : 0.5}
                  onChange={(v) => onUpdateLight(selectedLight.id, { intensity: v })}
                />
                <NumericRow
                  label={t.lightPosition}
                  values={selectedLight.position}
                  step={0.25}
                  onChange={(pos) => onUpdateLight(selectedLight.id, { position: pos })}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
