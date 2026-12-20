import React, { useRef } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Diamond,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Trash2,
} from 'lucide-react';
import type { KeyframeTrackPoint } from '../types/studio';
import { useI18n } from '../i18n';

interface TimelineBarProps {
  frame: number;
  startFrame: number;
  endFrame: number;
  fps: number;
  playing: boolean;
  collapsed: boolean;
  hasSelection: boolean;
  keyframes: KeyframeTrackPoint[];
  onToggleCollapse: () => void;
  onSetFrame: (frame: number) => void;
  onTogglePlay: () => void;
  onSetEndFrame: (end: number) => void;
  onAddKeyframe: () => void;
  onRemoveKeyframe: () => void;
}

export const TimelineBar: React.FC<TimelineBarProps> = ({
  frame,
  startFrame,
  endFrame,
  fps,
  playing,
  collapsed,
  hasSelection,
  keyframes,
  onToggleCollapse,
  onSetFrame,
  onTogglePlay,
  onSetEndFrame,
  onAddKeyframe,
  onRemoveKeyframe,
}) => {
  const { t } = useI18n();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const hasKfAtCurrent = keyframes.some((k) => k.frame === Math.round(frame));

  const scrubFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const targetFrame = Math.round(startFrame + t * (endFrame - startFrame));
    onSetFrame(targetFrame);
  };

  const progressPct = ((frame - startFrame) / Math.max(1, endFrame - startFrame)) * 100;

  return (
    <footer className="shrink-0 border-t border-[#30343d] bg-[#1a1c20] select-none">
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
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const label = Math.round(startFrame + t * (endFrame - startFrame));
                return (
                  <span key={t} className="text-[9px] font-mono tabular-nums text-[#5b626f]">
                    {label}
                  </span>
                );
              })}
            </div>

            <div className="relative h-full w-full">
              {/* Keyframe diamonds for selected object */}
              {keyframes.map((kf) => {
                const pct = ((kf.frame - startFrame) / Math.max(1, endFrame - startFrame)) * 100;
                return (
                  <div
                    key={kf.frame}
                    style={{ left: `${pct}%` }}
                    className="pointer-events-none absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-[#e87a2e] border border-[#111215]"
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
