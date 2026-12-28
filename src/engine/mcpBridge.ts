import type React from 'react';
import type {
  BezierControlPoints,
  KeyframeEasingType,
  KeyframeTrackPoint,
  MaterialConfig,
  ModifierType,
  PrimitiveKind,
  SceneDocument,
  SkyPresetId,
  SkySourceMode,
  Vec3,
  WorldSettings,
} from '../types/studio';
import {
  createDefaultModifier,
  createObjectGroup,
  createSceneObject,
  deleteObjectGroup,
  moveKeyframeToFrame,
  PRIMITIVE_LABELS,
  pruneEmptyGroups,
  renameObjectGroup,
  setGroupVisibility,
  getGroupMemberObjectIds,
  ungroupObjects,
  upsertCameraKeyframe,
  upsertKeyframe,
} from './sceneModel';

export interface McpCommand {
  id: string;
  action: string;
  params: Record<string, unknown>;
}

export interface McpTimelineBridgeControls {
  getTimeline: () => { currentFrame: number; isPlaying: boolean };
  setTimeline: (patch: { currentFrame?: number; isPlaying?: boolean }) => void;
  getSelectedIds?: () => string[];
}

function isVec3(v: unknown): v is Vec3 {
  return (
    Array.isArray(v) &&
    v.length === 3 &&
    v.every((n) => typeof n === 'number' && Number.isFinite(n))
  );
}

function isBezier(v: unknown): v is BezierControlPoints {
  return (
    Array.isArray(v) &&
    v.length === 4 &&
    v.every((n) => typeof n === 'number' && Number.isFinite(n))
  );
}

function resolveTargetIds(p: Record<string, unknown>): string[] {
  if (Array.isArray(p.ids)) {
    return p.ids.map((v) => String(v)).filter(Boolean);
  }
  if (typeof p.id === 'string' && p.id.trim()) {
    return [p.id.trim()];
  }
  return [];
}

/**
 * Starts the browser-side polling bridge for Threelender MCP control.
 * Supports scene objects, modifiers, object grouping, multi-selection,
 * object keyframes, easing/bezier curves, camera keyframes, and timeline playback.
 */
export function startThreelenderMcpBridge(
  getScene: () => SceneDocument,
  setScene: React.Dispatch<React.SetStateAction<SceneDocument>>,
  setSelectedIds?: (ids: string[]) => void,
  timeline?: McpTimelineBridgeControls
): () => void {
  let stopped = false;

  const execute = (cmd: McpCommand): unknown => {
    const p = cmd.params || {};
    switch (cmd.action) {
      case 'get_scene': {
        const doc = getScene();
        const tl = timeline?.getTimeline() ?? { currentFrame: 1, isPlaying: false };
        return {
          name: doc.name,
          objectCount: doc.objects.length,
          selectedIds: timeline?.getSelectedIds?.() ?? [],
          groups: (doc.groups ?? []).map((g) => ({
            id: g.id,
            name: g.name,
            parentGroupId: g.parentGroupId ?? null,
            collapsed: Boolean(g.collapsed),
            memberIds: getGroupMemberObjectIds(doc, g.id),
          })),
          fps: doc.fps,
          startFrame: doc.startFrame,
          endFrame: doc.endFrame,
          currentFrame: tl.currentFrame,
          isPlaying: tl.isPlaying,
          world: doc.world,
          cameraKeyframes: doc.cameraKeyframes ?? [],
          objects: doc.objects.map((o) => ({
            id: o.id,
            name: o.name,
            kind: o.kind,
            groupId: o.groupId ?? null,
            position: o.position,
            rotation: o.rotation,
            scale: o.scale,
            visible: o.visible,
            color: o.material.color,
            modifiers: o.modifiers.map((m) => m.type),
            keyframes: o.keyframes,
          })),
        };
      }

      case 'add_object': {
        const kind = (p.kind as PrimitiveKind) || 'cube';
        const doc = getScene();
        const obj = createSceneObject(kind, {
          name: `${PRIMITIVE_LABELS[kind] ?? kind} ${doc.objects.length + 1}`,
        });
        if (typeof p.name === 'string' && p.name.trim()) obj.name = p.name.trim();
        if (isVec3(p.position)) obj.position = [...p.position] as Vec3;
        if (isVec3(p.rotation)) obj.rotation = [...p.rotation] as Vec3;
        if (isVec3(p.scale)) obj.scale = [...p.scale] as Vec3;
        if (typeof p.groupId === 'string' && p.groupId.trim()) obj.groupId = p.groupId.trim();
        if (p.material && typeof p.material === 'object') {
          obj.material = { ...obj.material, ...(p.material as Partial<MaterialConfig>) };
        }
        setScene((prev) => ({
          ...prev,
          objects: [...prev.objects, obj],
        }));
        if (setSelectedIds) setSelectedIds([obj.id]);
        return { ok: true, id: obj.id, name: obj.name, kind: obj.kind };
      }

      case 'update_object': {
        const id = String(p.id || '');
        if (!id) return { ok: false, error: 'Missing object id' };
        let found = false;
        setScene((prev) => ({
          ...prev,
          objects: prev.objects.map((o) => {
            if (o.id !== id) return o;
            found = true;
            const nextGroupId =
              p.groupId === null
                ? undefined
                : typeof p.groupId === 'string'
                ? p.groupId
                : o.groupId;
            return {
              ...o,
              name: typeof p.name === 'string' ? p.name : o.name,
              position: isVec3(p.position) ? ([...p.position] as Vec3) : o.position,
              rotation: isVec3(p.rotation) ? ([...p.rotation] as Vec3) : o.rotation,
              scale: isVec3(p.scale) ? ([...p.scale] as Vec3) : o.scale,
              visible: typeof p.visible === 'boolean' ? p.visible : o.visible,
              groupId: nextGroupId,
              material:
                p.material && typeof p.material === 'object'
                  ? { ...o.material, ...(p.material as Partial<MaterialConfig>) }
                  : o.material,
            };
          }),
        }));
        return { ok: true, id, found };
      }

      case 'delete_object': {
        const ids = new Set(resolveTargetIds(p));
        if (ids.size === 0) return { ok: false, error: 'Missing object id' };
        setScene((prev) =>
          pruneEmptyGroups({
            ...prev,
            objects: prev.objects.filter((o) => !ids.has(o.id)),
          })
        );
        return { ok: true, deletedIds: [...ids] };
      }

      case 'clear_scene': {
        setScene((prev) => ({
          ...prev,
          objects: [],
          groups: undefined,
          cameraKeyframes: undefined,
        }));
        if (setSelectedIds) setSelectedIds([]);
        return { ok: true };
      }

      case 'select_objects': {
        const ids = resolveTargetIds(p);
        if (setSelectedIds) setSelectedIds(ids);
        return { ok: true, selectedIds: ids };
      }

      case 'add_modifier': {
        const id = String(p.id || '');
        const type = p.type as ModifierType;
        const mod = createDefaultModifier(type);
        setScene((prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            o.id === id ? { ...o, modifiers: [...o.modifiers, mod] } : o
          ),
        }));
        return { ok: true, id, modifierId: mod.id, type };
      }

      case 'remove_modifier': {
        const id = String(p.id || '');
        const modifierId = typeof p.modifierId === 'string' ? p.modifierId : '';
        const type = typeof p.type === 'string' ? p.type : '';
        setScene((prev) => ({
          ...prev,
          objects: prev.objects.map((o) => {
            if (o.id !== id) return o;
            return {
              ...o,
              modifiers: o.modifiers.filter((m) => {
                if (modifierId) return m.id !== modifierId;
                if (type) return m.type !== type;
                return true;
              }),
            };
          }),
        }));
        return { ok: true, id };
      }

      // ---- Grouping actions ----
      case 'create_group': {
        const ids = resolveTargetIds(p);
        if (ids.length === 0) return { ok: false, error: 'Missing object ids' };
        const name = typeof p.name === 'string' ? p.name : undefined;
        let createdGroupId: string | null = null;
        setScene((prev) => {
          const res = createObjectGroup(prev, ids, name);
          createdGroupId = res.groupId;
          return res.doc;
        });
        return { ok: Boolean(createdGroupId), groupId: createdGroupId, memberIds: ids };
      }

      case 'ungroup': {
        if (typeof p.groupId === 'string' && p.groupId.trim()) {
          const gid = p.groupId.trim();
          setScene((prev) => ungroupObjects(prev, gid));
          return { ok: true, groupId: gid };
        }
        const ids = resolveTargetIds(p);
        if (ids.length === 0) return { ok: false, error: 'Provide groupId or ids' };
        setScene((prev) => ungroupObjects(prev, ids));
        return { ok: true, ids };
      }

      case 'rename_group': {
        const gid = String(p.groupId || '');
        const name = String(p.name || '').trim();
        if (!gid || !name) return { ok: false, error: 'Missing groupId or name' };
        setScene((prev) => renameObjectGroup(prev, gid, name));
        return { ok: true, groupId: gid, name };
      }

      case 'set_group_visible': {
        const gid = String(p.groupId || '');
        if (!gid) return { ok: false, error: 'Missing groupId' };
        const visible = typeof p.visible === 'boolean' ? p.visible : undefined;
        setScene((prev) => setGroupVisibility(prev, gid, visible));
        return { ok: true, groupId: gid, visible };
      }

      case 'delete_group': {
        const gid = String(p.groupId || '');
        if (!gid) return { ok: false, error: 'Missing groupId' };
        setScene((prev) => deleteObjectGroup(prev, gid));
        return { ok: true, groupId: gid };
      }

      // ---- Object Animation / Keyframes ----
      case 'set_keyframe': {
        const targetIds = resolveTargetIds(p);
        const frame = Math.round(Number(p.frame));
        if (targetIds.length === 0 || !Number.isFinite(frame)) {
          return { ok: false, error: 'Missing id(s) or valid frame' };
        }
        const idSet = new Set(targetIds);
        const easing =
          typeof p.easing === 'string' ? (p.easing as KeyframeEasingType) : undefined;
        const bezier = isBezier(p.bezier) ? p.bezier : undefined;

        setScene((prev) => ({
          ...prev,
          objects: prev.objects.map((o) => {
            if (!idSet.has(o.id)) return o;
            const pos: Vec3 = isVec3(p.position) ? ([...p.position] as Vec3) : o.position;
            const rot: Vec3 = isVec3(p.rotation) ? ([...p.rotation] as Vec3) : o.rotation;
            const scl: Vec3 = isVec3(p.scale) ? ([...p.scale] as Vec3) : o.scale;
            return {
              ...o,
              keyframes: upsertKeyframe(o.keyframes, frame, pos, rot, scl, easing, bezier),
            };
          }),
        }));
        return { ok: true, ids: targetIds, frame };
      }

      case 'set_keyframes_batch': {
        const id = String(p.id || '');
        const rawList = Array.isArray(p.keyframes) ? p.keyframes : null;
        if (!id || !rawList) return { ok: false, error: 'Missing id or keyframes array' };
        const replace = p.replace !== false;

        setScene((prev) => ({
          ...prev,
          objects: prev.objects.map((o) => {
            if (o.id !== id) return o;
            let kfs: KeyframeTrackPoint[] = replace ? [] : [...o.keyframes];
            for (const item of rawList) {
              if (!item || typeof item !== 'object') continue;
              const rec = item as Record<string, unknown>;
              const frame = Math.round(Number(rec.frame));
              if (!Number.isFinite(frame)) continue;
              const pos: Vec3 = isVec3(rec.position) ? ([...rec.position] as Vec3) : o.position;
              const rot: Vec3 = isVec3(rec.rotation) ? ([...rec.rotation] as Vec3) : o.rotation;
              const scl: Vec3 = isVec3(rec.scale) ? ([...rec.scale] as Vec3) : o.scale;
              const easing =
                typeof rec.easing === 'string'
                  ? (rec.easing as KeyframeEasingType)
                  : undefined;
              const bezier = isBezier(rec.bezier) ? rec.bezier : undefined;
              kfs = upsertKeyframe(kfs, frame, pos, rot, scl, easing, bezier);
            }
            return { ...o, keyframes: kfs };
          }),
        }));
        return { ok: true, id, count: rawList.length, replace };
      }

      case 'remove_keyframe': {
        const targetIds = resolveTargetIds(p);
        const frame = Math.round(Number(p.frame));
        if (targetIds.length === 0 || !Number.isFinite(frame)) {
          return { ok: false, error: 'Missing id(s) or valid frame' };
        }
        const idSet = new Set(targetIds);
        setScene((prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            idSet.has(o.id)
              ? { ...o, keyframes: o.keyframes.filter((k) => k.frame !== frame) }
              : o
          ),
        }));
        return { ok: true, ids: targetIds, frame };
      }

      case 'move_keyframe': {
        const targetIds = resolveTargetIds(p);
        const fromFrame = Math.round(Number(p.fromFrame));
        const toFrame = Math.round(Number(p.toFrame));
        if (
          targetIds.length === 0 ||
          !Number.isFinite(fromFrame) ||
          !Number.isFinite(toFrame)
        ) {
          return { ok: false, error: 'Missing id(s), fromFrame, or toFrame' };
        }
        const idSet = new Set(targetIds);
        setScene((prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            idSet.has(o.id)
              ? { ...o, keyframes: moveKeyframeToFrame(o.keyframes, fromFrame, toFrame) }
              : o
          ),
        }));
        return { ok: true, ids: targetIds, fromFrame, toFrame };
      }

      case 'set_keyframe_easing': {
        const targetIds = resolveTargetIds(p);
        const frame = Math.round(Number(p.frame));
        const easing = String(p.easing || '') as KeyframeEasingType;
        if (targetIds.length === 0 || !Number.isFinite(frame) || !easing) {
          return { ok: false, error: 'Missing id(s), frame, or easing' };
        }
        const bezier = isBezier(p.bezier) ? p.bezier : undefined;
        const idSet = new Set(targetIds);
        setScene((prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            idSet.has(o.id)
              ? {
                  ...o,
                  keyframes: o.keyframes.map((k) =>
                    k.frame === frame
                      ? { ...k, easing, ...(bezier ? { bezier } : {}) }
                      : k
                  ),
                }
              : o
          ),
        }));
        return { ok: true, ids: targetIds, frame, easing };
      }

      case 'clear_keyframes': {
        const targetIds = resolveTargetIds(p);
        if (targetIds.length === 0) return { ok: false, error: 'Missing id(s)' };
        const idSet = new Set(targetIds);
        setScene((prev) => ({
          ...prev,
          objects: prev.objects.map((o) =>
            idSet.has(o.id) ? { ...o, keyframes: [] } : o
          ),
        }));
        return { ok: true, ids: targetIds };
      }

      // ---- Camera Animation / Keyframes ----
      case 'set_camera_keyframe': {
        const frame = Math.round(Number(p.frame));
        if (!Number.isFinite(frame) || !isVec3(p.position) || !isVec3(p.target)) {
          return { ok: false, error: 'Missing valid frame, position, or target' };
        }
        const camPos: Vec3 = [...p.position] as Vec3;
        const camTarget: Vec3 = [...p.target] as Vec3;
        const fov =
          typeof p.fov === 'number' && Number.isFinite(p.fov) ? p.fov : 45;
        const easing =
          typeof p.easing === 'string' ? (p.easing as KeyframeEasingType) : undefined;
        const bezier = isBezier(p.bezier) ? p.bezier : undefined;
        setScene((prev) => ({
          ...prev,
          cameraKeyframes: upsertCameraKeyframe(
            prev.cameraKeyframes ?? [],
            frame,
            camPos,
            camTarget,
            fov,
            easing,
            bezier
          ),
        }));
        return { ok: true, frame };
      }

      case 'remove_camera_keyframe': {
        const frame = Math.round(Number(p.frame));
        if (!Number.isFinite(frame)) return { ok: false, error: 'Missing valid frame' };
        setScene((prev) => ({
          ...prev,
          cameraKeyframes: (prev.cameraKeyframes ?? []).filter((k) => k.frame !== frame),
        }));
        return { ok: true, frame };
      }

      case 'move_camera_keyframe': {
        const fromFrame = Math.round(Number(p.fromFrame));
        const toFrame = Math.round(Number(p.toFrame));
        if (!Number.isFinite(fromFrame) || !Number.isFinite(toFrame)) {
          return { ok: false, error: 'Missing fromFrame or toFrame' };
        }
        setScene((prev) => ({
          ...prev,
          cameraKeyframes: moveKeyframeToFrame(
            prev.cameraKeyframes ?? [],
            fromFrame,
            toFrame
          ),
        }));
        return { ok: true, fromFrame, toFrame };
      }

      case 'clear_camera_keyframes': {
        setScene((prev) => ({ ...prev, cameraKeyframes: undefined }));
        return { ok: true };
      }

      case 'update_world': {
        const patch: Partial<WorldSettings> = {};
        if (typeof p.background === 'string') patch.background = p.background;
        if (typeof p.fogEnabled === 'boolean') patch.fogEnabled = p.fogEnabled;
        if (typeof p.fogColor === 'string') patch.fogColor = p.fogColor;
        if (typeof p.fogDensity === 'number' && Number.isFinite(p.fogDensity)) patch.fogDensity = p.fogDensity;
        if (typeof p.exposure === 'number' && Number.isFinite(p.exposure)) patch.exposure = p.exposure;
        if (typeof p.environmentIntensity === 'number' && Number.isFinite(p.environmentIntensity)) patch.environmentIntensity = p.environmentIntensity;
        if (typeof p.showGrid === 'boolean') patch.showGrid = p.showGrid;
        if (typeof p.showAxes === 'boolean') patch.showAxes = p.showAxes;
        if (typeof p.skyEnabled === 'boolean') patch.skyEnabled = p.skyEnabled;
        if (typeof p.skyMode === 'string') patch.skyMode = p.skyMode as SkySourceMode;
        if (typeof p.skyPreset === 'string') patch.skyPreset = p.skyPreset as SkyPresetId;
        if (typeof p.skyZenithColor === 'string') patch.skyZenithColor = p.skyZenithColor;
        if (typeof p.skyHorizonColor === 'string') patch.skyHorizonColor = p.skyHorizonColor;
        if (typeof p.skyRotation === 'number' && Number.isFinite(p.skyRotation)) patch.skyRotation = p.skyRotation;
        if (typeof p.skyBrightness === 'number' && Number.isFinite(p.skyBrightness)) patch.skyBrightness = p.skyBrightness;
        if (typeof p.skyCloudOpacity === 'number' && Number.isFinite(p.skyCloudOpacity)) patch.skyCloudOpacity = p.skyCloudOpacity;
        if (typeof p.skyStarIntensity === 'number' && Number.isFinite(p.skyStarIntensity)) patch.skyStarIntensity = p.skyStarIntensity;
        if (typeof p.skyImageName === 'string') patch.skyImageName = p.skyImageName;
        if (typeof p.skyImageDataUrl === 'string') patch.skyImageDataUrl = p.skyImageDataUrl;
        if (typeof p.bloomEnabled === 'boolean') patch.bloomEnabled = p.bloomEnabled;
        if (typeof p.bloomStrength === 'number' && Number.isFinite(p.bloomStrength)) patch.bloomStrength = p.bloomStrength;
        if (typeof p.bloomRadius === 'number' && Number.isFinite(p.bloomRadius)) patch.bloomRadius = p.bloomRadius;
        if (typeof p.bloomThreshold === 'number' && Number.isFinite(p.bloomThreshold)) patch.bloomThreshold = p.bloomThreshold;
        setScene((prev) => ({
          ...prev,
          world: { ...prev.world, ...patch },
        }));
        return { ok: true, worldPatch: patch };
      }

      // ---- Timeline & Playback ----
      case 'get_timeline': {
        const doc = getScene();
        const tl = timeline?.getTimeline() ?? { currentFrame: 1, isPlaying: false };
        return {
          fps: doc.fps,
          startFrame: doc.startFrame,
          endFrame: doc.endFrame,
          currentFrame: tl.currentFrame,
          isPlaying: tl.isPlaying,
        };
      }

      case 'set_timeline': {
        const docPatch: Partial<Pick<SceneDocument, 'startFrame' | 'endFrame' | 'fps'>> = {};
        if (typeof p.startFrame === 'number' && Number.isFinite(p.startFrame)) {
          docPatch.startFrame = Math.max(1, Math.round(p.startFrame));
        }
        if (typeof p.endFrame === 'number' && Number.isFinite(p.endFrame)) {
          docPatch.endFrame = Math.max(2, Math.round(p.endFrame));
        }
        if (typeof p.fps === 'number' && Number.isFinite(p.fps)) {
          docPatch.fps = Math.max(1, Math.min(120, Math.round(p.fps)));
        }
        if (Object.keys(docPatch).length > 0) {
          setScene((prev) => ({ ...prev, ...docPatch }));
        }
        if (timeline) {
          timeline.setTimeline({
            currentFrame:
              typeof p.currentFrame === 'number' && Number.isFinite(p.currentFrame)
                ? Math.round(p.currentFrame)
                : undefined,
            isPlaying: typeof p.isPlaying === 'boolean' ? p.isPlaying : undefined,
          });
        }
        return { ok: true, ...docPatch, currentFrame: p.currentFrame, isPlaying: p.isPlaying };
      }

      default:
        return { ok: false, error: `Unknown action: ${cmd.action}` };
    }
  };

  const apiBase =
    typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
      ? 'http://127.0.0.1:3847'
      : '';

  const poll = async () => {
    if (stopped) return;
    try {
      const res = await fetch(`${apiBase}/api/mcp/poll`);
      if (res.ok) {
        const data = (await res.json()) as { commands?: McpCommand[] };
        for (const cmd of data.commands || []) {
          const result = execute(cmd);
          await fetch(`${apiBase}/api/mcp/result`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: cmd.id, result }),
          });
        }
      }
    } catch {
      // Dev server / desktop MCP bridge not reachable — ignore quietly.
    }
  };

  const timer = window.setInterval(poll, 400);
  return () => {
    stopped = true;
    window.clearInterval(timer);
  };
}
