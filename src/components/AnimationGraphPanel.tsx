import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CopyCheck,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  DEFAULT_BEZIER,
  DEFAULT_EASING,
  EASING_PRESETS,
  clampBezier,
  evaluateEasing,
  getEasingBezierPreset,
  sampleEasingCurve,
} from '../engine/easing';
import type {
  BezierControlPoints,
  KeyframeEasingType,
  KeyframeTrackPoint,
} from '../types/studio';
import { useI18n } from '../i18n';
import { getGraphStrings } from '../i18n/graphStrings';

interface AnimationGraphPanelProps {
  frame: number;
  keyframes: Array<Pick<KeyframeTrackPoint, 'frame' | 'easing' | 'bezier'>>;
  onSetFrame: (frame: number) => void;
  onUpdateSegmentEasing: (
    fromFrame: number,
    easing: KeyframeEasingType,
    bezier?: BezierControlPoints
  ) => void;
  onApplyEasingToAll: (easing: KeyframeEasingType, bezier?: BezierControlPoints) => void;
  onClose: () => void;
}

const SVG_W = 320;
const SVG_H = 156;
const PAD_L = 30;
const PAD_R = 14;
const PAD_T = 16;
const PAD_B = 20;
const PLOT_W = SVG_W - PAD_L - PAD_R;
const PLOT_H = SVG_H - PAD_T - PAD_B;

function buildPath(pts: [number, number][], xFn: (x: number) => number, yFn: (y: number) => number): string {
  return pts
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${xFn(x).toFixed(2)},${yFn(y).toFixed(2)}`)
    .join(' ');
}

const EasingThumb: React.FC<{
  easing: KeyframeEasingType;
  bezier?: BezierControlPoints;
  active: boolean;
}> = ({ easing, bezier, active }) => {
  const pathD = useMemo(() => {
    const pts = sampleEasingCurve(easing, bezier, 24);
    let minY = 0;
    let maxY = 1;
    for (const [, y] of pts) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const pad = (maxY - minY) * 0.14;
    const lo = minY - pad;
    const hi = maxY + pad;
    const span = Math.max(1e-4, hi - lo);
    return buildPath(
      pts,
      (x) => 3 + x * 22,
      (y) => 21 - ((y - lo) / span) * 18
    );
  }, [easing, bezier]);

  return (
    <svg width="28" height="24" viewBox="0 0 28 24" className="shrink-0" aria-hidden="true">
      <line x1="3" y1="21" x2="25" y2="3" stroke="#363c48" strokeWidth="1" strokeDasharray="2 2" />
      <path
        d={pathD}
        fill="none"
        stroke={active ? '#111215' : '#e87a2e'}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const AnimationGraphPanel: React.FC<AnimationGraphPanelProps> = ({
  frame,
  keyframes,
  onSetFrame,
  onUpdateSegmentEasing,
  onApplyEasingToAll,
  onClose,
}) => {
  const { lang } = useI18n();
  const gs = getGraphStrings(lang);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingHandle, setDraggingHandle] = useState<'p1' | 'p2' | null>(null);

  const sorted = useMemo(
    () => [...keyframes].sort((a, b) => a.frame - b.frame),
    [keyframes]
  );

  // Pick the active segment [k0, k1] containing `frame` (or nearest segment if outside range)
  const segIndex = useMemo(() => {
    if (sorted.length < 2) return -1;
    if (frame <= sorted[0].frame) return 0;
    if (frame >= sorted[sorted.length - 1].frame) return sorted.length - 2;
    for (let i = 0; i < sorted.length - 1; i++) {
      if (frame >= sorted[i].frame && frame <= sorted[i + 1].frame) return i;
    }
    return 0;
  }, [frame, sorted]);

  const k0 = segIndex >= 0 ? sorted[segIndex] : sorted[0] ?? null;
  const k1 = segIndex >= 0 ? sorted[segIndex + 1] : null;
  const hasSegment = Boolean(k0 && k1);

  const activeEasing: KeyframeEasingType = k0?.easing ?? DEFAULT_EASING;
  const activeBezier: BezierControlPoints =
    k0?.bezier ?? (activeEasing === 'custom' ? DEFAULT_BEZIER : getEasingBezierPreset(activeEasing));

  // Sample curve & determine vertical domain (auto-expands cleanly for Elastic / Back / custom overshoot)
  const curvePoints = useMemo(
    () => sampleEasingCurve(activeEasing, activeBezier, activeEasing.includes('Elastic') ? 96 : 64),
    [activeEasing, activeBezier]
  );

  const { yMin, yMax } = useMemo(() => {
    let min = -0.05;
    let max = 1.05;
    for (const [, y] of curvePoints) {
      if (y < min) min = y;
      if (y > max) max = y;
    }
    if (activeEasing === 'custom') {
      min = Math.min(min, activeBezier[1], activeBezier[3]);
      max = Math.max(max, activeBezier[1], activeBezier[3]);
    }
    const pad = Math.max(0.18, (max - min) * 0.14);
    return { yMin: Math.min(-0.35, min - pad), yMax: Math.max(1.35, max + pad) };
  }, [activeBezier, activeEasing, curvePoints]);

  const xToSvg = (x: number) => PAD_L + x * PLOT_W;
  const yToSvg = (y: number) => PAD_T + (1 - (y - yMin) / Math.max(1e-4, yMax - yMin)) * PLOT_H;
  const svgToX = (sx: number) => Math.max(0, Math.min(1, (sx - PAD_L) / PLOT_W));
  const svgToY = (sy: number) => {
    const t = 1 - (sy - PAD_T) / PLOT_H;
    return yMin + t * (yMax - yMin);
  };

  const mainPathD = useMemo(
    () => buildPath(curvePoints, xToSvg, yToSvg),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [curvePoints, yMin, yMax]
  );

  // Live marker position on curve
  const localT =
    k0 && k1 ? Math.max(0, Math.min(1, (frame - k0.frame) / Math.max(1e-6, k1.frame - k0.frame))) : 0;
  const markerY = evaluateEasing(localT, activeEasing, activeBezier);

  const updateHandleFromEvent = (e: React.PointerEvent, handle: 'p1' | 'p2') => {
    if (!k0 || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * SVG_W;
    const sy = ((e.clientY - rect.top) / Math.max(1, rect.height)) * SVG_H;
    const nx = svgToX(sx);
    const ny = svgToY(sy);
    const next: BezierControlPoints =
      handle === 'p1'
        ? clampBezier([nx, ny, activeBezier[2], activeBezier[3]])
        : clampBezier([activeBezier[0], activeBezier[1], nx, ny]);
    onUpdateSegmentEasing(k0.frame, 'custom', next);
  };

  const handleSelectPreset = (presetId: KeyframeEasingType) => {
    if (!k0) return;
    if (presetId === 'custom') {
      const startBezier =
        activeEasing === 'custom' ? activeBezier : getEasingBezierPreset(activeEasing);
      onUpdateSegmentEasing(k0.frame, 'custom', startBezier);
    } else {
      onUpdateSegmentEasing(k0.frame, presetId, undefined);
    }
  };

  const p1X = xToSvg(activeBezier[0]);
  const p1Y = yToSvg(activeBezier[1]);
  const p2X = xToSvg(activeBezier[2]);
  const p2Y = yToSvg(activeBezier[3]);
  const originX = xToSvg(0);
  const originY = yToSvg(0);
  const endX = xToSvg(1);
  const endY = yToSvg(1);

  const groups: Array<{
    key: 'basic' | 'smooth' | 'back' | 'elastic' | 'bounce' | 'custom';
    items: typeof EASING_PRESETS;
  }> = [
    { key: 'basic', items: EASING_PRESETS.filter((p) => p.group === 'basic') },
    { key: 'smooth', items: EASING_PRESETS.filter((p) => p.group === 'smooth') },
    { key: 'back', items: EASING_PRESETS.filter((p) => p.group === 'back') },
    { key: 'elastic', items: EASING_PRESETS.filter((p) => p.group === 'elastic') },
    { key: 'bounce', items: EASING_PRESETS.filter((p) => p.group === 'bounce') },
    { key: 'custom', items: EASING_PRESETS.filter((p) => p.group === 'custom') },
  ];

  // Horizontal preview bar dot normalized between 0..1 (clamped visually with overshoot margin)
  const previewPct = 10 + markerY * 80;

  return (
    <div className="border-b border-[#30343d] bg-[#16181d] px-3 py-2.5 text-[#eceef2]">
      {/* Top Bar */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold tracking-wide text-[#eceef2]">
            {gs.graphTitle}
          </span>
          {hasSegment && k0 && k1 && (
            <div className="flex items-center gap-1 rounded border border-[#2d3139] bg-[#111317] px-1.5 py-0.5 text-[10.5px] font-mono tabular-nums text-[#b5bcc8]">
              <button
                type="button"
                aria-label={gs.prevKf}
                disabled={segIndex <= 0}
                onClick={() => onSetFrame(sorted[Math.max(0, segIndex - 1)].frame)}
                className="rounded p-0.5 hover:bg-[#25282f] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="h-3 w-3" />
              </button>
              <span>
                {gs.segmentLabel}:{' '}
                <strong className="text-[#e87a2e]">{k0.frame}</strong> →{' '}
                <strong className="text-[#56a5ff]">{k1.frame}</strong>
              </span>
              <button
                type="button"
                aria-label={gs.nextKf}
                disabled={segIndex >= sorted.length - 2}
                onClick={() => onSetFrame(sorted[Math.min(sorted.length - 2, segIndex + 1)].frame)}
                className="rounded p-0.5 hover:bg-[#25282f] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronRight className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {hasSegment && k0 && (
            <>
              <button
                type="button"
                onClick={() => onApplyEasingToAll(activeEasing, activeEasing === 'custom' ? activeBezier : undefined)}
                className="flex items-center gap-1 rounded border border-[#30343d] bg-[#20232a] px-2 py-0.5 text-[10.5px] text-[#c9cfd9] hover:bg-[#2b2f38] hover:text-[#eceef2] cursor-pointer whitespace-nowrap"
              >
                <CopyCheck className="h-3 w-3 text-[#58c47d]" />
                {gs.applyAllBtn}
              </button>
              <button
                type="button"
                onClick={() => onUpdateSegmentEasing(k0.frame, DEFAULT_EASING, undefined)}
                title={gs.resetCurveBtn}
                className="flex items-center gap-1 rounded border border-[#30343d] bg-[#20232a] px-2 py-0.5 text-[10.5px] text-[#9aa0ab] hover:bg-[#2b2f38] hover:text-[#eceef2] cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span className="hidden sm:inline">{gs.resetCurveBtn}</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close graph"
            className="rounded p-1 text-[#8d94a1] hover:bg-[#25282f] hover:text-[#eceef2] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {!hasSegment ? (
        <div className="flex h-20 items-center justify-center rounded border border-dashed border-[#2d3139] bg-[#121418] px-4 text-center text-[11px] text-[#8d94a1]">
          {gs.noKeyframesHint}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-[minmax(260px,340px)_1fr] gap-3 items-start">
          {/* Interactive SVG Curve Canvas */}
          <div className="flex flex-col gap-1.5">
            <div className="overflow-hidden rounded border border-[#2d3139] bg-[#111317]">
              <svg
                ref={svgRef}
                viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                className="block h-auto w-full touch-none select-none"
                onPointerMove={(e) => {
                  if (!draggingHandle) return;
                  updateHandleFromEvent(e, draggingHandle);
                }}
                onPointerUp={() => setDraggingHandle(null)}
                onPointerCancel={() => setDraggingHandle(null)}
              >
                {/* Plot backdrop */}
                <rect
                  x={PAD_L}
                  y={PAD_T}
                  width={PLOT_W}
                  height={PLOT_H}
                  fill="#14171d"
                />

                {/* Grid vertical quarters */}
                {[0.25, 0.5, 0.75].map((gx) => (
                  <line
                    key={gx}
                    x1={xToSvg(gx)}
                    y1={PAD_T}
                    x2={xToSvg(gx)}
                    y2={PAD_T + PLOT_H}
                    stroke="#22262e"
                    strokeWidth="1"
                  />
                ))}

                {/* Y=0 and Y=1 key reference lines */}
                <line
                  x1={PAD_L}
                  y1={yToSvg(0)}
                  x2={PAD_L + PLOT_W}
                  y2={yToSvg(0)}
                  stroke="#363c48"
                  strokeWidth="1"
                />
                <line
                  x1={PAD_L}
                  y1={yToSvg(1)}
                  x2={PAD_L + PLOT_W}
                  y2={yToSvg(1)}
                  stroke="#363c48"
                  strokeWidth="1"
                />
                <text x={PAD_L - 5} y={yToSvg(1) + 3} textAnchor="end" fontSize="9" fill="#7c8594" fontFamily="monospace">
                  1
                </text>
                <text x={PAD_L - 5} y={yToSvg(0) + 3} textAnchor="end" fontSize="9" fill="#7c8594" fontFamily="monospace">
                  0
                </text>
                <text x={PAD_L} y={SVG_H - 5} textAnchor="start" fontSize="9" fill="#7c8594" fontFamily="monospace">
                  {k0?.frame}
                </text>
                <text x={PAD_L + PLOT_W} y={SVG_H - 5} textAnchor="end" fontSize="9" fill="#7c8594" fontFamily="monospace">
                  {k1?.frame}
                </text>

                {/* Dashed linear reference */}
                <line
                  x1={originX}
                  y1={originY}
                  x2={endX}
                  y2={endY}
                  stroke="#2f3542"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />

                {/* Playhead vertical cursor */}
                <line
                  x1={xToSvg(localT)}
                  y1={PAD_T}
                  x2={xToSvg(localT)}
                  y2={PAD_T + PLOT_H}
                  stroke="#56a5ff"
                  strokeWidth="1"
                  strokeOpacity="0.65"
                />

                {/* Main eased curve */}
                <path
                  d={mainPathD}
                  fill="none"
                  stroke="#e87a2e"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Start & End Anchor Dots */}
                <circle cx={originX} cy={originY} r="3.5" fill="#e87a2e" stroke="#111317" strokeWidth="1" />
                <circle cx={endX} cy={endY} r="3.5" fill="#56a5ff" stroke="#111317" strokeWidth="1" />

                {/* Draggable Bezier Tangent Handles */}
                <g>
                  <line
                    x1={originX}
                    y1={originY}
                    x2={p1X}
                    y2={p1Y}
                    stroke="#f4a261"
                    strokeWidth="1.2"
                    strokeOpacity={activeEasing === 'custom' ? 0.9 : 0.45}
                  />
                  <line
                    x1={endX}
                    y1={endY}
                    x2={p2X}
                    y2={p2Y}
                    stroke="#f4a261"
                    strokeWidth="1.2"
                    strokeOpacity={activeEasing === 'custom' ? 0.9 : 0.45}
                  />
                  <circle
                    cx={p1X}
                    cy={p1Y}
                    r={draggingHandle === 'p1' ? 7 : 5.5}
                    fill={activeEasing === 'custom' ? '#e87a2e' : '#2a2f3a'}
                    stroke="#ffd1a6"
                    strokeWidth="1.6"
                    className="cursor-grab active:cursor-grabbing"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDraggingHandle('p1');
                      if (k0 && activeEasing !== 'custom') {
                        onUpdateSegmentEasing(k0.frame, 'custom', activeBezier);
                      }
                    }}
                  />
                  <circle
                    cx={p2X}
                    cy={p2Y}
                    r={draggingHandle === 'p2' ? 7 : 5.5}
                    fill={activeEasing === 'custom' ? '#e87a2e' : '#2a2f3a'}
                    stroke="#ffd1a6"
                    strokeWidth="1.6"
                    className="cursor-grab active:cursor-grabbing"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDraggingHandle('p2');
                      if (k0 && activeEasing !== 'custom') {
                        onUpdateSegmentEasing(k0.frame, 'custom', activeBezier);
                      }
                    }}
                  />
                </g>

                {/* Live playhead value dot */}
                <circle
                  cx={xToSvg(localT)}
                  cy={yToSvg(markerY)}
                  r="4.2"
                  fill="#56a5ff"
                  stroke="#ffffff"
                  strokeWidth="1.2"
                />
              </svg>
            </div>

            {/* Horizontal motion indicator & Bezier readout */}
            <div className="flex items-center justify-between gap-2 text-[10px] text-[#8d94a1]">
              <span className="truncate font-mono">
                {activeEasing === 'custom'
                  ? `bezier(${activeBezier.map((v) => v.toFixed(2)).join(', ')})`
                  : gs.customHint}
              </span>
              <span className="shrink-0 font-mono tabular-nums text-[#56a5ff]">
                {markerY.toFixed(2)}
              </span>
            </div>

            <div className="relative h-3 rounded bg-[#111317] border border-[#2d3139] overflow-hidden">
              <div className="absolute inset-y-0 left-[10%] w-px bg-[#2d3139]" />
              <div className="absolute inset-y-0 right-[10%] w-px bg-[#2d3139]" />
              <div
                style={{ left: `${Math.max(2, Math.min(98, previewPct))}%` }}
                className="absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#e87a2e]"
              />
            </div>
          </div>

          {/* Preset Curves Picker */}
          <div className="max-h-[190px] overflow-y-auto studio-scroll pr-1 space-y-2">
            {groups.map(({ key, items }) => (
              <div key={key}>
                <div className="mb-1 text-[9.5px] font-semibold uppercase tracking-wider text-[#747c8a]">
                  {gs.groups[key]}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
                  {items.map((preset) => {
                    const isActive = activeEasing === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPreset(preset.id)}
                        className={`flex items-center gap-1.5 rounded border px-1.5 py-1 text-left text-[10.5px] font-medium transition-colors cursor-pointer ${
                          isActive
                            ? 'border-[#e87a2e] bg-[#e87a2e] text-[#111215]'
                            : 'border-[#2d3139] bg-[#1e2128] text-[#c2c7d0] hover:bg-[#272b34] hover:text-[#eceef2]'
                        }`}
                      >
                        <EasingThumb
                          easing={preset.id}
                          bezier={preset.id === 'custom' && isActive ? activeBezier : undefined}
                          active={isActive}
                        />
                        <span className="truncate">{gs.easingLabels[preset.id]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
