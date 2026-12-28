import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  Box,
  Camera,
  ChevronDown,
  ChevronUp,
  Diamond,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  Music,
} from 'lucide-react';
import { DEFAULT_EASING, EASING_PRESETS, getEasingBezierPreset } from '../engine/easing';
import type {
  BezierControlPoints,
  CameraKeyframe,
  KeyframeEasingType,
  KeyframeTrackPoint,
  SceneAudioTrack,
} from '../types/studio';
import { useI18n } from '../i18n';
import { getGraphStrings } from '../i18n/graphStrings';
import { getRenderVideoStrings } from '../i18n/renderVideoStrings';
import { getFeatureStrings } from '../i18n/featureStrings';
import { formatAudioDuration } from '../engine/audioEngine';
import { AnimationGraphPanel } from './AnimationGraphPanel';

export type TimelineTrackMode = 'object' | 'camera';

interface TimelineBarProps {
  frame: number;
  startFrame: number;
  endFrame: number;
  fps: number;
  playing: boolean;
  collapsed: boolean;
  graphOpen: boolean;
  hasSelection: boolean;
  keyframeDirty?: boolean;
  keyframes: KeyframeTrackPoint[];
  cameraKeyframes?: CameraKeyframe[];
  cameraKeyframeDirty?: boolean;
  timelineTrack?: TimelineTrackMode;
  onChangeTrack?: (track: TimelineTrackMode) => void;
  onToggleCollapse: () => void;
  onToggleGraph: () => void;
  onSetFrame: (frame: number) => void;
  onTogglePlay: () => void;
  onSetPlaying: (playing: boolean) => void;
  onSetEndFrame: (end: number) => void;
  onAddKeyframe: () => void;
  onRemoveKeyframe: () => void;
  onMoveKeyframe?: (fromFrame: number, toFrame: number) => void;
  onUpdateSegmentEasing: (
    fromFrame: number,
    easing: KeyframeEasingType,
    bezier?: BezierControlPoints
  ) => void;
  onApplyEasingToAll: (easing: KeyframeEasingType, bezier?: BezierControlPoints) => void;
  audioTracks?: SceneAudioTrack[];
  onAddAudioClick?: () => void;
  onToggleAudioMute?: (id: string) => void;
  onAudioVolumeChange?: (id: string, volume: number) => void;
  onRemoveAudioTrack?: (id: string) => void;
}

export const TimelineBar: React.FC<TimelineBarProps> = ({
  frame,
  startFrame,
  endFrame,
  fps,
  playing,
  collapsed,
  graphOpen,
  hasSelection,
  keyframeDirty = false,
  keyframes,
  cameraKeyframes = [],
  cameraKeyframeDirty = false,
  timelineTrack = 'object',
  onChangeTrack,
  onToggleCollapse,
  onToggleGraph,
  onSetFrame,
  onTogglePlay,
  onSetPlaying,
  onSetEndFrame,
  onAddKeyframe,
  onRemoveKeyframe,
  onMoveKeyframe,
  onUpdateSegmentEasing,
  onApplyEasingToAll,
  audioTracks = [],
  onAddAudioClick,
  onToggleAudioMute,
  onAudioVolumeChange,
  onRemoveAudioTrack,
}) => {
  const { lang, t } = useI18n();
  const gs = getGraphStrings(lang);
  const vs = getRenderVideoStrings(lang);
  const fs = getFeatureStrings(lang);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const isScrubbingRef = useRef<boolean>(false);
  const resumeAfterScrubRef = useRef<boolean>(false);
  const draggingKfRef = useRef<{
    from: number;
    to: number;
    startX: number;
    moved: boolean;
  } | null>(null);
  const [dragPreviewKf, setDragPreviewKf] = useState<{ from: number; to: number } | null>(null);

  const isCameraTrack = timelineTrack === 'camera';
  const activeKeyframes: Array<Pick<KeyframeTrackPoint, 'frame' | 'easing' | 'bezier'>> =
    isCameraTrack ? cameraKeyframes : keyframes;
  const activeDirty = isCameraTrack ? cameraKeyframeDirty : keyframeDirty;
  const canEditTrack = isCameraTrack ? true : hasSelection;
  const hasKfAtCurrent = activeKeyframes.some((k) => k.frame === Math.round(frame));

  const sortedKeyframes = useMemo(
    () => [...activeKeyframes].sort((a, b) => a.frame - b.frame),
    [activeKeyframes]
  );

  // Locate active segment [k0, k1] for easing selector & track highlight
  const activeSegment = useMemo(() => {
    if (sortedKeyframes.length < 2) return null;
    if (frame <= sortedKeyframes[0].frame) return { k0: sortedKeyframes[0], k1: sortedKeyframes[1] };
    if (frame >= sortedKeyframes[sortedKeyframes.length - 1].frame) {
      return {
        k0: sortedKeyframes[sortedKeyframes.length - 2],
        k1: sortedKeyframes[sortedKeyframes.length - 1],
      };
    }
    for (let i = 0; i < sortedKeyframes.length - 1; i++) {
      if (frame >= sortedKeyframes[i].frame && frame <= sortedKeyframes[i + 1].frame) {
        return { k0: sortedKeyframes[i], k1: sortedKeyframes[i + 1] };
      }
    }
    return null;
  }, [frame, sortedKeyframes]);

  const activeEasing: KeyframeEasingType = activeSegment?.k0.easing ?? DEFAULT_EASING;

  const scrubFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const targetFrame = Math.round(startFrame + ratio * (endFrame - startFrame));
    onSetFrame(targetFrame);
  };

  const span = Math.max(1, endFrame - startFrame);
  const progressPct = ((frame - startFrame) / span) * 100;

  return (
    <footer className="shrink-0 border-t border-[#30343d] bg-[#1a1c20] select-none">
      {/* Expandable Animation Graph Editor */}
      {graphOpen && (
        <AnimationGraphPanel
          frame={frame}
          keyframes={activeKeyframes}
          onSetFrame={onSetFrame}
          onUpdateSegmentEasing={onUpdateSegmentEasing}
          onApplyEasingToAll={onApplyEasingToAll}
          onClose={onToggleGraph}
        />
      )}

      {/* Control strip */}
      <div className="flex h-9 items-center justify-between gap-2 px-2.5 sm:px-3 overflow-hidden">
        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
          <button
            type="button"
            aria-label={t.timeline}
            onClick={onToggleCollapse}
            className="flex items-center gap-1 rounded px-1.5 py-1 text-[11px] font-medium text-[#b5bcc8] hover:bg-[#25282f] hover:text-[#eceef2] cursor-pointer whitespace-nowrap shrink-0"
          >
            {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{t.timeline}</span>
          </button>

          <div className="mx-0.5 sm:mx-1 h-4 w-px bg-[#30343d] shrink-0" />

          <button
            type="button"
            aria-label={t.firstFrame}
            onClick={() => onSetFrame(startFrame)}
            className="p-1 rounded text-[#b5bcc8] hover:bg-[#25282f] hover:text-[#eceef2] cursor-pointer shrink-0"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label={playing ? t.pause : t.play}
            onClick={onTogglePlay}
            className={`flex h-6 w-7 items-center justify-center rounded transition-colors cursor-pointer shrink-0 ${
              playing
                ? 'bg-[#e87a2e] text-[#111215]'
                : 'bg-[#2a2e37] text-[#eceef2] hover:bg-[#353a46]'
            }`}
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            aria-label={t.lastFrame}
            onClick={() => onSetFrame(endFrame)}
            className="p-1 rounded text-[#b5bcc8] hover:bg-[#25282f] hover:text-[#eceef2] cursor-pointer shrink-0"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>

          <div className="mx-0.5 sm:mx-1 h-4 w-px bg-[#30343d] shrink-0" />

          {/* Track selector: Object vs Camera */}
          {onChangeTrack && (
            <div className="flex items-center rounded border border-[#2d3139] bg-[#14161a] p-0.5 shrink-0">
              <button
                type="button"
                aria-label={vs.trackObject}
                title={vs.trackObject}
                onClick={() => onChangeTrack('object')}
                className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium transition-colors cursor-pointer ${
                  !isCameraTrack
                    ? 'bg-[#e87a2e]/25 text-[#f4a261]'
                    : 'text-[#7e8592] hover:text-[#d2d7e0]'
                }`}
              >
                <Box className="h-3 w-3" />
                <span className="hidden lg:inline">{vs.trackObject}</span>
              </button>
              <button
                type="button"
                aria-label={vs.trackCamera}
                title={vs.cameraKeyframeTitle}
                onClick={() => onChangeTrack('camera')}
                className={`relative flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium transition-colors cursor-pointer ${
                  isCameraTrack
                    ? 'bg-[#56a5ff]/25 text-[#86beff]'
                    : 'text-[#7e8592] hover:text-[#d2d7e0]'
                }`}
              >
                <Camera className="h-3 w-3" />
                <span className="hidden lg:inline">{vs.trackCamera}</span>
                {cameraKeyframes.length > 0 && !isCameraTrack && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#56a5ff]" />
                )}
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={!canEditTrack}
            onClick={onAddKeyframe}
            title={
              isCameraTrack
                ? vs.cameraKeyframeTitle
                : `${hasKfAtCurrent ? gs.updateKeyframeBtn : t.keyframe} (I)`
            }
            className={`relative flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              !canEditTrack
                ? 'text-[#4e5460] cursor-not-allowed'
                : isCameraTrack
                ? hasKfAtCurrent && activeDirty
                  ? 'bg-[#56a5ff] text-[#111215] hover:bg-[#74b5ff] cursor-pointer'
                  : hasKfAtCurrent
                  ? 'bg-[#56a5ff]/25 text-[#86beff] hover:bg-[#56a5ff]/35 cursor-pointer'
                  : 'bg-[#23262c] text-[#c9cfd9] hover:bg-[#2f343e] cursor-pointer'
                : hasKfAtCurrent && activeDirty
                ? 'bg-[#e87a2e] text-[#111215] hover:bg-[#f28b42] cursor-pointer'
                : hasKfAtCurrent
                ? 'bg-[#e87a2e]/25 text-[#f4a261] hover:bg-[#e87a2e]/35 cursor-pointer'
                : 'bg-[#23262c] text-[#c9cfd9] hover:bg-[#2f343e] cursor-pointer'
            }`}
          >
            <Diamond className={`h-3 w-3 ${hasKfAtCurrent ? 'fill-current' : ''}`} />
            <span className="hidden sm:inline">
              {isCameraTrack
                ? hasKfAtCurrent
                  ? vs.cameraUpdateBtn
                  : vs.cameraKeyframeBtn
                : hasKfAtCurrent
                ? gs.updateKeyframeBtn
                : t.keyframe}
            </span>
          </button>
          {hasKfAtCurrent && canEditTrack && (
            <button
              type="button"
              aria-label={isCameraTrack ? vs.cameraRemoveKeyframe : t.removeKeyframe}
              onClick={onRemoveKeyframe}
              className="p-1 rounded text-[#c97a7a] hover:bg-[#352023] cursor-pointer shrink-0"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}

          {/* Quick Easing Selector */}
          {activeSegment && canEditTrack && (
            <select
              aria-label={gs.graphTitle}
              value={activeEasing}
              onChange={(e) => {
                const next = e.target.value as KeyframeEasingType;
                const bezier =
                  next === 'custom'
                    ? activeSegment.k0.bezier ?? getEasingBezierPreset(activeEasing)
                    : undefined;
                onUpdateSegmentEasing(activeSegment.k0.frame, next, bezier);
              }}
              className="hidden sm:block h-6 max-w-[120px] rounded border border-[#2d3139] bg-[#14161a] px-1.5 text-[10.5px] text-[#d2d7e0] outline-none focus:border-[#e87a2e] cursor-pointer shrink-0"
            >
              {EASING_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {gs.easingLabels[p.id]}
                </option>
              ))}
            </select>
          )}

          {/* Animation Graph Toggle */}
          <button
            type="button"
            disabled={!canEditTrack}
            onClick={onToggleGraph}
            title={gs.graphTitle}
            className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              !canEditTrack
                ? 'text-[#4e5460] cursor-not-allowed'
                : graphOpen
                ? 'bg-[#56a5ff]/20 text-[#86beff] border border-[#56a5ff]/40 cursor-pointer'
                : 'bg-[#23262c] text-[#c9cfd9] hover:bg-[#2f343e] cursor-pointer'
            }`}
          >
            <Activity className="h-3 w-3" />
            <span className="hidden sm:inline">{gs.graphBtn}</span>
          </button>

          {onAddAudioClick && (
            <button
              type="button"
              onClick={onAddAudioClick}
              title={fs.audioAddBtn}
              className="flex items-center gap-1 rounded bg-[#23262c] px-2 py-1 text-[11px] font-medium text-[#c9cfd9] hover:bg-[#2f343e] hover:text-[#eceef2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Music className="h-3 w-3 text-[#e87a2e]" />
              <span className="hidden sm:inline">{fs.audioAddBtn}</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-3 text-[11px] font-mono tabular-nums text-[#9aa0ab] shrink-0">
          <span className="hidden md:inline">{fps} fps</span>
          <label className="flex items-center gap-1">
            <span className="hidden sm:inline">{t.frame}</span>
            <input
              type="number"
              aria-label={t.frame}
              min={startFrame}
              max={endFrame}
              value={frame}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                if (Number.isFinite(v)) onSetFrame(Math.max(startFrame, Math.min(endFrame, v)));
              }}
              className="w-11 sm:w-12 rounded border border-[#2d3139] bg-[#14161a] px-1 py-0.5 text-center text-[#eceef2] outline-none focus:border-[#e87a2e]"
            />
          </label>
          <span className="text-[#6f7683]">/</span>
          <input
            type="number"
            aria-label={t.lastFrame}
            min={20}
            max={600}
            value={endFrame}
            onChange={(e) => {
              const v = parseInt(e.target.value, 10);
              if (Number.isFinite(v) && v >= 20) onSetEndFrame(Math.min(600, v));
            }}
            className="w-11 sm:w-12 rounded border border-[#2d3139] bg-[#14161a] px-1 py-0.5 text-center text-[#9aa0ab] outline-none focus:border-[#e87a2e]"
          />
        </div>
      </div>

      {/* Expandable Keyframe Track */}
      {!collapsed && (
        <>
          {audioTracks.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-[#262a33] bg-[#16181d] px-3 py-1">
              {audioTracks.map((tr) => (
                <div
                  key={tr.id}
                  className="flex items-center gap-1.5 rounded border border-[#2d323d] bg-[#1d2027] px-2 py-0.5 text-[10.5px] text-[#d2d7e0]"
                >
                  <Music className="h-3 w-3 text-[#e87a2e] shrink-0" />
                  <span className="max-w-[130px] truncate">{tr.name}</span>
                  <span className="font-mono text-[9.5px] text-[#7e8592]">
                    {formatAudioDuration(tr.durationSec)}
                  </span>
                  <button
                    type="button"
                    title={tr.muted ? fs.audioUnmuteLabel : fs.audioMuteLabel}
                    onClick={() => onToggleAudioMute?.(tr.id)}
                    className="rounded p-0.5 text-[#9aa0ab] hover:bg-[#2b303a] hover:text-[#eceef2] cursor-pointer"
                  >
                    {tr.muted ? <VolumeX className="h-3 w-3 text-[#f87171]" /> : <Volume2 className="h-3 w-3" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={tr.muted ? 0 : Math.min(1, tr.volume)}
                    onChange={(e) => onAudioVolumeChange?.(tr.id, parseFloat(e.target.value))}
                    className="w-12 accent-[#e87a2e] cursor-pointer"
                  />
                  <button
                    type="button"
                    title={fs.audioRemoveLabel}
                    onClick={() => onRemoveAudioTrack?.(tr.id)}
                    className="rounded p-0.5 text-[#7e8592] hover:bg-[#2b303a] hover:text-[#f87171] cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        <div className="px-3 pb-2.5 pt-1">
          <div
            ref={trackRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              isScrubbingRef.current = true;
              if (playing) {
                resumeAfterScrubRef.current = true;
                onSetPlaying(false);
              } else {
                resumeAfterScrubRef.current = false;
              }
              scrubFromClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (isScrubbingRef.current || e.buttons === 1) scrubFromClientX(e.clientX);
            }}
            onPointerUp={(e) => {
              if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              isScrubbingRef.current = false;
              if (resumeAfterScrubRef.current) {
                resumeAfterScrubRef.current = false;
                onSetPlaying(true);
              }
            }}
            onPointerCancel={() => {
              isScrubbingRef.current = false;
              if (resumeAfterScrubRef.current) {
                resumeAfterScrubRef.current = false;
                onSetPlaying(true);
              }
            }}
            className="relative h-7 w-full touch-none rounded border border-[#2d3139] bg-[#131519] px-2 cursor-ew-resize"
          >
            {/* Subtle frame ticks */}
            <div className="pointer-events-none absolute inset-0 flex justify-between px-2 items-end pb-0.5">
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const label = Math.round(startFrame + ratio * span);
                return (
                  <span key={ratio} className="text-[9px] font-mono tabular-nums text-[#5b626f]">
                    {label}
                  </span>
                );
              })}
            </div>

            <div className="relative h-full w-full">
              {/* Highlight active segment between k0 and k1 */}
              {activeSegment && (
                <div
                  style={{
                    left: `${Math.max(0, Math.min(100, ((activeSegment.k0.frame - startFrame) / span) * 100))}%`,
                    width: `${Math.max(0, ((activeSegment.k1.frame - activeSegment.k0.frame) / span) * 100)}%`,
                  }}
                  className={`pointer-events-none absolute inset-y-1 rounded-sm border-x ${
                    isCameraTrack
                      ? 'bg-[#56a5ff]/15 border-[#56a5ff]/35'
                      : 'bg-[#e87a2e]/12 border-[#e87a2e]/30'
                  }`}
                />
              )}

              {/* Subtle camera keyframe dots while viewing object track */}
              {!isCameraTrack &&
                cameraKeyframes.map((ck) => {
                  const pct = ((ck.frame - startFrame) / span) * 100;
                  return (
                    <span
                      key={`cam_dot_${ck.frame}`}
                      title={`${vs.trackCamera} ${ck.frame}`}
                      style={{ left: `${pct}%` }}
                      className="pointer-events-none absolute bottom-0.5 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-[#56a5ff]/80"
                    />
                  );
                })}

              {/* Draggable keyframe diamonds for active track */}
              {sortedKeyframes.map((kf) => {
                const isDraggingThis = dragPreviewKf?.from === kf.frame;
                const displayFrame = isDraggingThis ? dragPreviewKf.to : kf.frame;
                const pct = ((displayFrame - startFrame) / span) * 100;
                const isActiveStart = activeSegment?.k0.frame === kf.frame;
                const isOverOccupied =
                  isDraggingThis &&
                  dragPreviewKf.to !== dragPreviewKf.from &&
                  sortedKeyframes.some((other) => other.frame === dragPreviewKf.to);
                return (
                  <div
                    key={kf.frame}
                    style={{ left: `${pct}%` }}
                    className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 ${
                      isDraggingThis ? 'z-30' : isActiveStart ? 'z-10' : 'z-0'
                    }`}
                  >
                    {isDraggingThis && (
                      <div
                        className={`pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 rounded px-1.5 py-0.5 text-[9.5px] font-mono font-semibold tabular-nums shadow-lg whitespace-nowrap ${
                          isOverOccupied
                            ? 'bg-[#ff5f5f] text-[#111215]'
                            : isCameraTrack
                            ? 'bg-[#56a5ff] text-[#111215]'
                            : 'bg-[#e87a2e] text-[#111215]'
                        }`}
                      >
                        {displayFrame}
                      </div>
                    )}
                    <button
                      type="button"
                      aria-label={`${isCameraTrack ? vs.trackCamera : t.keyframe} ${kf.frame} (${gs.easingLabels[kf.easing ?? DEFAULT_EASING]})`}
                      title={`${kf.frame} · ${gs.easingLabels[kf.easing ?? DEFAULT_EASING]} · ${gs.dragKeyframeHint}`}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        draggingKfRef.current = {
                          from: kf.frame,
                          to: kf.frame,
                          startX: e.clientX,
                          moved: false,
                        };
                        if (playing) onSetPlaying(false);
                      }}
                      onPointerMove={(e) => {
                        const drag = draggingKfRef.current;
                        if (!drag || drag.from !== kf.frame) return;
                        e.stopPropagation();
                        if (!drag.moved && Math.abs(e.clientX - drag.startX) < 3) return;
                        const el = trackRef.current;
                        if (!el) return;
                        drag.moved = true;
                        const rect = el.getBoundingClientRect();
                        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                        const targetFrame = Math.round(startFrame + ratio * (endFrame - startFrame));
                        drag.to = targetFrame;
                        setDragPreviewKf({ from: drag.from, to: targetFrame });
                      }}
                      onPointerUp={(e) => {
                        const drag = draggingKfRef.current;
                        if (!drag || drag.from !== kf.frame) return;
                        e.stopPropagation();
                        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                          e.currentTarget.releasePointerCapture(e.pointerId);
                        }
                        draggingKfRef.current = null;
                        setDragPreviewKf(null);
                        if (drag.moved && drag.to !== drag.from && onMoveKeyframe) {
                          onMoveKeyframe(drag.from, drag.to);
                          onSetFrame(drag.to);
                        } else {
                          onSetFrame(kf.frame);
                        }
                      }}
                      onPointerCancel={() => {
                        draggingKfRef.current = null;
                        setDragPreviewKf(null);
                      }}
                      className={`block h-3 w-3 rotate-45 border transition-colors ${
                        isDraggingThis
                          ? 'scale-125 cursor-grabbing ring-2 ring-white/50'
                          : 'cursor-grab hover:scale-110'
                      } ${
                        isOverOccupied
                          ? 'bg-[#ff5f5f] border-white'
                          : isCameraTrack
                          ? isActiveStart || isDraggingThis
                            ? 'bg-[#86beff] border-white/80'
                            : 'bg-[#56a5ff] border-[#111215] hover:bg-[#86beff]'
                          : isActiveStart || isDraggingThis
                          ? 'bg-[#ff9b50] border-white/80'
                          : 'bg-[#e87a2e] border-[#111215] hover:bg-[#ff9b50]'
                      }`}
                    />
                  </div>
                );
              })}

              {/* Playhead */}
              <div
                style={{ left: `${Math.max(0, Math.min(100, progressPct))}%` }}
                className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-[#56a5ff]"
              >
                <div className="absolute -top-0.5 left-1/2 h-2 w-2.5 -translate-x-1/2 rounded-b-sm bg-[#56a5ff]" />
              </div>
            </div>
          </div>
        </div>
        </>
      )}
    </footer>
  );
};
