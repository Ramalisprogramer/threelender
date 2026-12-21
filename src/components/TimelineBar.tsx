import React, { useMemo, useRef } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Diamond,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Trash2,
} from 'lucide-react';
import { DEFAULT_EASING, EASING_PRESETS, getEasingBezierPreset } from '../engine/easing';
import type {
  BezierControlPoints,
  KeyframeEasingType,
  KeyframeTrackPoint,
} from '../types/studio';
import { useI18n } from '../i18n';
import { getGraphStrings } from '../i18n/graphStrings';
import { AnimationGraphPanel } from './AnimationGraphPanel';

interface TimelineBarProps {
  frame: number;
  startFrame: number;
  endFrame: number;
  fps: number;
  playing: boolean;
  collapsed: boolean;
  graphOpen: boolean;
  hasSelection: boolean;
  keyframes: KeyframeTrackPoint[];
  onToggleCollapse: () => void;
  onToggleGraph: () => void;
  onSetFrame: (frame: number) => void;
  onTogglePlay: () => void;
  onSetEndFrame: (end: number) => void;
  onAddKeyframe: () => void;
  onRemoveKeyframe: () => void;
  onUpdateSegmentEasing: (
    fromFrame: number,
    easing: KeyframeEasingType,
    bezier?: BezierControlPoints
  ) => void;
  onApplyEasingToAll: (easing: KeyframeEasingType, bezier?: BezierControlPoints) => void;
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
  keyframes,
  onToggleCollapse,
  onToggleGraph,
  onSetFrame,
  onTogglePlay,
  onSetEndFrame,
  onAddKeyframe,
  onRemoveKeyframe,
  onUpdateSegmentEasing,
  onApplyEasingToAll,
}) => {
  const { lang, t } = useI18n();
  const gs = getGraphStrings(lang);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const hasKfAtCurrent = keyframes.some((k) => k.frame === Math.round(frame));

  const sortedKeyframes = useMemo(
    () => [...keyframes].sort((a, b) => a.frame - b.frame),
    [keyframes]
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
          keyframes={keyframes}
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

          <button
            type="button"
            disabled={!hasSelection}
            onClick={onAddKeyframe}
            title={`${t.keyframe} (I)`}
            className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              !hasSelection
                ? 'text-[#4e5460] cursor-not-allowed'
                : hasKfAtCurrent
                ? 'bg-[#e87a2e]/25 text-[#f4a261] hover:bg-[#e87a2e]/35 cursor-pointer'
                : 'bg-[#23262c] text-[#c9cfd9] hover:bg-[#2f343e] cursor-pointer'
            }`}
          >
            <Diamond className="h-3 w-3" />
            <span className="hidden sm:inline">{t.keyframe}</span>
          </button>
          {hasKfAtCurrent && hasSelection && (
            <button
              type="button"
              aria-label={t.removeKeyframe}
              onClick={onRemoveKeyframe}
              className="p-1 rounded text-[#c97a7a] hover:bg-[#352023] cursor-pointer shrink-0"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}

          {/* Quick Easing Selector */}
          {activeSegment && hasSelection && (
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
            disabled={!hasSelection}
            onClick={onToggleGraph}
            title={gs.graphTitle}
            className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              !hasSelection
                ? 'text-[#4e5460] cursor-not-allowed'
                : graphOpen
                ? 'bg-[#56a5ff]/20 text-[#86beff] border border-[#56a5ff]/40 cursor-pointer'
                : 'bg-[#23262c] text-[#c9cfd9] hover:bg-[#2f343e] cursor-pointer'
            }`}
          >
            <Activity className="h-3 w-3" />
            <span className="hidden sm:inline">{gs.graphBtn}</span>
          </button>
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
        <div className="px-3 pb-2.5 pt-1">
          <div
            ref={trackRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              scrubFromClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (e.buttons === 1) scrubFromClientX(e.clientX);
            }}
            className="relative h-7 w-full rounded border border-[#2d3139] bg-[#131519] px-2 cursor-ew-resize"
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
                  className="pointer-events-none absolute inset-y-1 rounded-sm bg-[#e87a2e]/12 border-x border-[#e87a2e]/30"
                />
              )}

              {/* Clickable keyframe diamonds for selected object */}
              {sortedKeyframes.map((kf) => {
                const pct = ((kf.frame - startFrame) / span) * 100;
                const isActiveStart = activeSegment?.k0.frame === kf.frame;
                return (
                  <button
                    key={kf.frame}
                    type="button"
                    aria-label={`${t.keyframe} ${kf.frame} (${gs.easingLabels[kf.easing ?? DEFAULT_EASING]})`}
                    title={`${kf.frame} · ${gs.easingLabels[kf.easing ?? DEFAULT_EASING]}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onSetFrame(kf.frame);
                    }}
                    style={{ left: `${pct}%` }}
                    className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border transition-colors cursor-pointer ${
                      isActiveStart
                        ? 'bg-[#ff9b50] border-white/80 z-10'
                        : 'bg-[#e87a2e] border-[#111215] hover:bg-[#ff9b50]'
                    }`}
                  />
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
      )}
    </footer>
  );
};
