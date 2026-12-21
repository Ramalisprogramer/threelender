import type { BezierControlPoints, KeyframeEasingType } from '../types/studio';

export interface EasingPresetMeta {
  id: KeyframeEasingType;
  group: 'basic' | 'smooth' | 'back' | 'elastic' | 'bounce' | 'custom';
  label: string;
  /** Representative bezier points used when switching from a preset to editable custom handles. */
  approxBezier: BezierControlPoints;
}

export const DEFAULT_EASING: KeyframeEasingType = 'easeInOutQuad';
export const DEFAULT_BEZIER: BezierControlPoints = [0.42, 0, 0.58, 1];

export const EASING_PRESETS: EasingPresetMeta[] = [
  { id: 'linear', group: 'basic', label: 'Linear', approxBezier: [0, 0, 1, 1] },
  { id: 'step', group: 'basic', label: 'Step', approxBezier: [0, 0, 1, 0] },

  { id: 'easeInQuad', group: 'smooth', label: 'Ease In', approxBezier: [0.11, 0, 0.5, 0] },
  { id: 'easeOutQuad', group: 'smooth', label: 'Ease Out', approxBezier: [0.5, 1, 0.89, 1] },
  { id: 'easeInOutQuad', group: 'smooth', label: 'Ease In/Out', approxBezier: [0.45, 0, 0.55, 1] },

  { id: 'easeInCubic', group: 'smooth', label: 'Cubic In', approxBezier: [0.32, 0, 0.67, 0] },
  { id: 'easeOutCubic', group: 'smooth', label: 'Cubic Out', approxBezier: [0.33, 1, 0.68, 1] },
  { id: 'easeInOutCubic', group: 'smooth', label: 'Cubic In/Out', approxBezier: [0.65, 0, 0.35, 1] },

  { id: 'easeInBack', group: 'back', label: 'Back In', approxBezier: [0.36, 0, 0.66, -0.56] },
  { id: 'easeOutBack', group: 'back', label: 'Back Out', approxBezier: [0.34, 1.56, 0.64, 1] },
  { id: 'easeInOutBack', group: 'back', label: 'Back In/Out', approxBezier: [0.68, -0.6, 0.32, 1.6] },

  { id: 'easeInElastic', group: 'elastic', label: 'Elastic In', approxBezier: [0.6, -0.4, 0.8, -0.2] },
  { id: 'easeOutElastic', group: 'elastic', label: 'Elastic Out', approxBezier: [0.2, 1.2, 0.4, 1.4] },
  { id: 'easeInOutElastic', group: 'elastic', label: 'Elastic In/Out', approxBezier: [0.5, -0.3, 0.5, 1.3] },

  { id: 'easeInBounce', group: 'bounce', label: 'Bounce In', approxBezier: [0.5, 0, 0.9, 0.4] },
  { id: 'easeOutBounce', group: 'bounce', label: 'Bounce Out', approxBezier: [0.1, 0.6, 0.5, 1] },
  { id: 'easeInOutBounce', group: 'bounce', label: 'Bounce In/Out', approxBezier: [0.45, 0, 0.55, 1] },

  { id: 'custom', group: 'custom', label: 'Custom Bezier', approxBezier: DEFAULT_BEZIER },
];

export function clampBezier(bezier: BezierControlPoints): BezierControlPoints {
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  const round = (v: number) => Math.round(v * 100) / 100;
  return [
    round(clamp(Number.isFinite(bezier[0]) ? bezier[0] : 0.42, 0, 1)),
    round(clamp(Number.isFinite(bezier[1]) ? bezier[1] : 0, -0.65, 1.65)),
    round(clamp(Number.isFinite(bezier[2]) ? bezier[2] : 0.58, 0, 1)),
    round(clamp(Number.isFinite(bezier[3]) ? bezier[3] : 1, -0.65, 1.65)),
  ];
}

export function getEasingBezierPreset(easing: KeyframeEasingType): BezierControlPoints {
  const found = EASING_PRESETS.find((p) => p.id === easing);
  return found ? ([...found.approxBezier] as BezierControlPoints) : ([...DEFAULT_BEZIER] as BezierControlPoints);
}

/** Evaluates a cubic-bezier(x1, y1, x2, y2) curve at normalized progress x in [0, 1]. */
export function evaluateCubicBezier(x: number, bezier: BezierControlPoints): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const [x1, y1, x2, y2] = clampBezier(bezier);
  if (x1 === y1 && x2 === y2) return x;

  const sampleX = (u: number) => {
    const inv = 1 - u;
    return 3 * inv * inv * u * x1 + 3 * inv * u * u * x2 + u * u * u;
  };
  const sampleDX = (u: number) => {
    const inv = 1 - u;
    return 3 * inv * inv * x1 + 6 * inv * u * (x2 - x1) + 3 * u * u * (1 - x2);
  };
  const sampleY = (u: number) => {
    const inv = 1 - u;
    return 3 * inv * inv * u * y1 + 3 * inv * u * u * y2 + u * u * u;
  };

  // Newton-Raphson first for fast convergence
  let u = x;
  for (let i = 0; i < 6; i++) {
    const err = sampleX(u) - x;
    if (Math.abs(err) < 1e-6) return sampleY(u);
    const d = sampleDX(u);
    if (Math.abs(d) < 1e-6) break;
    u -= err / d;
    if (u < 0 || u > 1) break;
  }

  // Guaranteed monotonic binary-search fallback
  let lo = 0;
  let hi = 1;
  u = x;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) * 0.5;
    const val = sampleX(mid);
    if (Math.abs(val - x) < 1e-6) return sampleY(mid);
    if (val < x) lo = mid;
    else hi = mid;
    u = mid;
  }
  return sampleY(u);
}

function easeOutBounce(x: number): number {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (x < 1 / d1) {
    return n1 * x * x;
  } else if (x < 2 / d1) {
    const t = x - 1.5 / d1;
    return n1 * t * t + 0.75;
  } else if (x < 2.5 / d1) {
    const t = x - 2.25 / d1;
    return n1 * t * t + 0.9375;
  } else {
    const t = x - 2.625 / d1;
    return n1 * t * t + 0.984375;
  }
}

export function evaluateEasing(
  rawT: number,
  easing: KeyframeEasingType = DEFAULT_EASING,
  bezier?: BezierControlPoints
): number {
  const t = Math.max(0, Math.min(1, rawT));
  if (t <= 0) return 0;
  if (t >= 1) return 1;

  const c1 = 1.70158;
  const c2 = c1 * 1.525;
  const c3 = c1 + 1;
  const c4 = (2 * Math.PI) / 3;
  const c5 = (2 * Math.PI) / 4.5;

  switch (easing) {
    case 'linear':
      return t;
    case 'step':
      return 0;

    case 'easeInQuad':
      return t * t;
    case 'easeOutQuad':
      return 1 - (1 - t) * (1 - t);
    case 'easeInOutQuad':
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

    case 'easeInCubic':
      return t * t * t;
    case 'easeOutCubic':
      return 1 - Math.pow(1 - t, 3);
    case 'easeInOutCubic':
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    case 'easeInBack':
      return c3 * t * t * t - c1 * t * t;
    case 'easeOutBack':
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    case 'easeInOutBack':
      return t < 0.5
        ? (Math.pow(2 * t, 2) * ((c2 + 1) * 2 * t - c2)) / 2
        : (Math.pow(2 * t - 2, 2) * ((c2 + 1) * (t * 2 - 2) + c2) + 2) / 2;

    case 'easeInElastic':
      return -Math.pow(2, 10 * t - 10) * Math.sin((t * 10 - 10.75) * c4);
    case 'easeOutElastic':
      return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
    case 'easeInOutElastic':
      return t < 0.5
        ? -(Math.pow(2, 20 * t - 10) * Math.sin((20 * t - 11.125) * c5)) / 2
        : (Math.pow(2, -20 * t + 10) * Math.sin((20 * t - 11.125) * c5)) / 2 + 1;

    case 'easeInBounce':
      return 1 - easeOutBounce(1 - t);
    case 'easeOutBounce':
      return easeOutBounce(t);
    case 'easeInOutBounce':
      return t < 0.5
        ? (1 - easeOutBounce(1 - 2 * t)) / 2
        : (1 + easeOutBounce(2 * t - 1)) / 2;

    case 'custom':
      return evaluateCubicBezier(t, bezier ?? DEFAULT_BEZIER);

    default:
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }
}

export function sampleEasingCurve(
  easing: KeyframeEasingType = DEFAULT_EASING,
  bezier?: BezierControlPoints,
  steps = 64
): [number, number][] {
  if (easing === 'step') {
    return [
      [0, 0],
      [0.999, 0],
      [1, 1],
    ];
  }
  const pts: [number, number][] = [];
  const count = Math.max(8, steps);
  for (let i = 0; i <= count; i++) {
    const x = i / count;
    pts.push([x, evaluateEasing(x, easing, bezier)]);
  }
  return pts;
}
