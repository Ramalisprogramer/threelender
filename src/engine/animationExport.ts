import * as THREE from 'three';
import { DEFAULT_EASING } from './easing';
import { sampleCameraAtFrame, sampleObjectTransformAtFrame } from './sceneModel';
import type { CameraKeyframe, KeyframeTrackPoint, SceneObjectData, Vec3 } from '../types/studio';

export interface CameraExportState {
  position: Vec3;
  target: Vec3;
  fov: number;
}

export function roundExportNumber(v: number, digits = 4): number {
  const f = Math.pow(10, digits);
  const r = Math.round(v * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

export function roundExportVec3(v: Vec3, digits = 4): Vec3 {
  return [
    roundExportNumber(v[0], digits),
    roundExportNumber(v[1], digits),
    roundExportNumber(v[2], digits),
  ];
}

export function roundCameraState(cam: CameraExportState): CameraExportState {
  return {
    position: roundExportVec3(cam.position, 4),
    target: roundExportVec3(cam.target, 4),
    fov: roundExportNumber(cam.fov, 2),
  };
}

export function roundKeyframesForExport(
  entries: { name: string; keyframes: SceneObjectData['keyframes'] }[]
) {
  return entries.map((entry) => ({
    name: entry.name,
    keyframes: [...entry.keyframes]
      .sort((a, b) => a.frame - b.frame)
      .map((k) => {
        const out: {
          frame: number;
          position: Vec3;
          rotation: Vec3;
          scale: Vec3;
          easing?: string;
          bezier?: [number, number, number, number];
        } = {
          frame: roundExportNumber(k.frame, 3),
          position: roundExportVec3(k.position, 4),
          rotation: roundExportVec3(k.rotation, 4),
          scale: roundExportVec3(k.scale, 4),
        };
        if (k.easing) out.easing = k.easing;
        if (k.bezier) {
          out.bezier = [
            roundExportNumber(k.bezier[0], 4),
            roundExportNumber(k.bezier[1], 4),
            roundExportNumber(k.bezier[2], 4),
            roundExportNumber(k.bezier[3], 4),
          ];
        }
        return out;
      }),
  }));
}

export function roundCameraKeyframesForExport(kfs: CameraKeyframe[]) {
  return [...kfs]
    .sort((a, b) => a.frame - b.frame)
    .map((k) => {
      const out: {
        frame: number;
        position: Vec3;
        target: Vec3;
        fov: number;
        easing?: string;
        bezier?: [number, number, number, number];
      } = {
        frame: roundExportNumber(k.frame, 3),
        position: roundExportVec3(k.position, 4),
        target: roundExportVec3(k.target, 4),
        fov: roundExportNumber(k.fov ?? 42, 2),
      };
      if (k.easing) out.easing = k.easing;
      if (k.bezier) {
        out.bezier = [
          roundExportNumber(k.bezier[0], 4),
          roundExportNumber(k.bezier[1], 4),
          roundExportNumber(k.bezier[2], 4),
          roundExportNumber(k.bezier[3], 4),
        ];
      }
      return out;
    });
}

export function resolveExportCamera(
  camera?: CameraExportState,
  cameraKeyframes?: CameraKeyframe[]
): CameraExportState | null {
  if (camera) return roundCameraState(camera);
  if (cameraKeyframes && cameraKeyframes.length > 0) {
    const sorted = [...cameraKeyframes].sort((a, b) => a.frame - b.frame);
    return {
      position: roundExportVec3(sorted[0].position, 4),
      target: roundExportVec3(sorted[0].target, 4),
      fov: roundExportNumber(sorted[0].fov ?? 42, 2),
    };
  }
  return null;
}

export function buildCameraNodeForExport(
  camera?: CameraExportState,
  cameraKeyframes?: CameraKeyframe[],
  name = 'Threelender_Camera'
): THREE.PerspectiveCamera | null {
  const resolved = resolveExportCamera(camera, cameraKeyframes);
  if (!resolved) return null;
  const cam = new THREE.PerspectiveCamera(resolved.fov, 16 / 9, 0.1, 1000);
  cam.name = name;
  cam.position.set(resolved.position[0], resolved.position[1], resolved.position[2]);
  cam.lookAt(resolved.target[0], resolved.target[1], resolved.target[2]);
  cam.updateMatrixWorld(true);
  return cam;
}

function samplesForCameraSegment(k0: CameraKeyframe): number {
  const easing = k0.easing ?? DEFAULT_EASING;
  if (easing === 'linear') return 1;
  if (easing === 'step') return 1;
  if (easing.includes('Elastic') || easing.includes('Bounce')) return 28;
  if (easing.includes('Back') || easing === 'custom') return 18;
  return 12;
}

function samplesForSegment(k0: KeyframeTrackPoint): number {
  const easing = k0.easing ?? DEFAULT_EASING;
  if (easing === 'linear') return 1;
  if (easing === 'step') return 1;
  if (easing.includes('Elastic') || easing.includes('Bounce')) return 28;
  if (easing.includes('Back') || easing === 'custom') return 18;
  return 12;
}

function appendUniqueTimeSample(
  times: number[],
  positions: number[],
  quats: number[],
  scales: number[],
  t: number,
  pos: [number, number, number],
  euler: [number, number, number],
  sc: [number, number, number],
  tmpEuler: THREE.Euler,
  tmpQuat: THREE.Quaternion,
  prevQuat: THREE.Quaternion | null
): THREE.Quaternion {
  // Keep times strictly non-decreasing and avoid exact duplicate timestamps unless step-hold
  const safeT = times.length > 0 && t <= times[times.length - 1] ? times[times.length - 1] + 1e-4 : t;
  tmpEuler.set(euler[0], euler[1], euler[2], 'XYZ');
  tmpQuat.setFromEuler(tmpEuler);

  // Enforce shortest-path quaternion sign continuity so animated rotations never flip unexpectedly
  if (prevQuat && prevQuat.dot(tmpQuat) < 0) {
    tmpQuat.set(-tmpQuat.x, -tmpQuat.y, -tmpQuat.z, -tmpQuat.w);
  }

  times.push(Number(safeT.toFixed(5)));
  positions.push(pos[0], pos[1], pos[2]);
  quats.push(tmpQuat.x, tmpQuat.y, tmpQuat.z, tmpQuat.w);
  scales.push(sc[0], sc[1], sc[2]);

  return prevQuat ? prevQuat.copy(tmpQuat) : tmpQuat.clone();
}

/**
 * Builds a single Three.js AnimationClip containing baked position, quaternion, and scale
 * keyframe tracks for every visible object that has at least 2 keyframes.
 * Easing curves (Quad, Cubic, Back, Elastic, Bounce, Step, Custom Bezier) are faithfully
 * baked so GLB, GLTF, Three.js ObjectLoader JSON, Blender, Unity, and Godot play them identically.
 */
export function buildSceneAnimationClip(
  objects: SceneObjectData[],
  fps = 24,
  clipName = 'Threelender_Animation',
  cameraKeyframes?: CameraKeyframe[],
  cameraName = 'Threelender_Camera'
): THREE.AnimationClip | null {
  const safeFps = Math.max(1, Number.isFinite(fps) ? fps : 24);
  const animated = objects.filter((o) => o.visible !== false && o.keyframes && o.keyframes.length >= 2);
  const hasCamAnim = Boolean(cameraKeyframes && cameraKeyframes.length >= 2);
  if (animated.length === 0 && !hasCamAnim) return null;

  // Normalize start time to 0s relative to the earliest keyframe across objects and camera
  let minFrame = Infinity;
  for (const obj of animated) {
    for (const k of obj.keyframes) {
      if (k.frame < minFrame) minFrame = k.frame;
    }
  }
  if (hasCamAnim && cameraKeyframes) {
    for (const k of cameraKeyframes) {
      if (k.frame < minFrame) minFrame = k.frame;
    }
  }
  if (!Number.isFinite(minFrame)) return null;

  const tracks: THREE.KeyframeTrack[] = [];
  const tmpEuler = new THREE.Euler();
  const tmpQuat = new THREE.Quaternion();

  for (const obj of animated) {
    const sorted = [...obj.keyframes].sort((a, b) => a.frame - b.frame);
    if (sorted.length < 2) continue;

    const times: number[] = [];
    const positions: number[] = [];
    const quats: number[] = [];
    const scales: number[] = [];
    let prevQuat: THREE.Quaternion | null = null;

    prevQuat = appendUniqueTimeSample(
      times,
      positions,
      quats,
      scales,
      (sorted[0].frame - minFrame) / safeFps,
      sorted[0].position,
      sorted[0].rotation,
      sorted[0].scale,
      tmpEuler,
      tmpQuat,
      prevQuat
    );

    for (let i = 0; i < sorted.length - 1; i++) {
      const k0 = sorted[i];
      const k1 = sorted[i + 1];
      if (k1.frame <= k0.frame) continue;

      const easing = k0.easing ?? DEFAULT_EASING;
      if (easing === 'step') {
        const holdFrame = Math.max(k0.frame, k1.frame - 0.01);
        prevQuat = appendUniqueTimeSample(
          times,
          positions,
          quats,
          scales,
          (holdFrame - minFrame) / safeFps,
          k0.position,
          k0.rotation,
          k0.scale,
          tmpEuler,
          tmpQuat,
          prevQuat
        );
        prevQuat = appendUniqueTimeSample(
          times,
          positions,
          quats,
          scales,
          (k1.frame - minFrame) / safeFps,
          k1.position,
          k1.rotation,
          k1.scale,
          tmpEuler,
          tmpQuat,
          prevQuat
        );
        continue;
      }

      const segSteps = samplesForSegment(k0);
      for (let s = 1; s <= segSteps; s++) {
        const u = s / segSteps;
        const f = k0.frame + (k1.frame - k0.frame) * u;
        const sampled =
          s === segSteps
            ? { position: k1.position, rotation: k1.rotation, scale: k1.scale }
            : sampleObjectTransformAtFrame(obj, f);
        prevQuat = appendUniqueTimeSample(
          times,
          positions,
          quats,
          scales,
          (f - minFrame) / safeFps,
          sampled.position,
          sampled.rotation,
          sampled.scale,
          tmpEuler,
          tmpQuat,
          prevQuat
        );
      }
    }

    if (times.length < 2) continue;
    const nodeName = obj.name || obj.id;
    tracks.push(new THREE.VectorKeyframeTrack(`${nodeName}.position`, times, positions));
    tracks.push(new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, quats));
    tracks.push(new THREE.VectorKeyframeTrack(`${nodeName}.scale`, times, scales));
  }

  // Bake camera position & lookAt quaternion tracks when camera has >= 2 keyframes
  if (hasCamAnim && cameraKeyframes) {
    const sortedCam = [...cameraKeyframes].sort((a, b) => a.frame - b.frame);
    const camTimes: number[] = [];
    const camPos: number[] = [];
    const camQuat: number[] = [];
    const eye = new THREE.Vector3();
    const tgt = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();
    const lookMat = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    let prevCamQ: THREE.Quaternion | null = null;

    const pushCam = (t: number, pos: Vec3, target: Vec3) => {
      const safeT = camTimes.length > 0 && t <= camTimes[camTimes.length - 1] ? camTimes[camTimes.length - 1] + 1e-4 : t;
      eye.set(pos[0], pos[1], pos[2]);
      tgt.set(target[0], target[1], target[2]);
      dir.subVectors(eye, tgt);
      if (dir.lengthSq() > 1e-8) {
        dir.normalize();
        if (Math.abs(dir.y) > 0.999) up.set(0, 0, 1);
        else up.set(0, 1, 0);
      }
      lookMat.lookAt(eye, tgt, up);
      q.setFromRotationMatrix(lookMat);
      if (prevCamQ && prevCamQ.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      prevCamQ = prevCamQ ? prevCamQ.copy(q) : q.clone();
      camTimes.push(Number(safeT.toFixed(5)));
      camPos.push(pos[0], pos[1], pos[2]);
      camQuat.push(q.x, q.y, q.z, q.w);
    };

    pushCam((sortedCam[0].frame - minFrame) / safeFps, sortedCam[0].position, sortedCam[0].target);
    for (let i = 0; i < sortedCam.length - 1; i++) {
      const k0 = sortedCam[i];
      const k1 = sortedCam[i + 1];
      if (k1.frame <= k0.frame) continue;
      const easing = k0.easing ?? DEFAULT_EASING;
      if (easing === 'step') {
        const holdFrame = Math.max(k0.frame, k1.frame - 0.01);
        pushCam((holdFrame - minFrame) / safeFps, k0.position, k0.target);
        pushCam((k1.frame - minFrame) / safeFps, k1.position, k1.target);
        continue;
      }
      const segSteps = samplesForCameraSegment(k0);
      for (let s = 1; s <= segSteps; s++) {
        const u = s / segSteps;
        const f = k0.frame + (k1.frame - k0.frame) * u;
        const sample =
          s === segSteps
            ? { position: k1.position, target: k1.target }
            : sampleCameraAtFrame(sortedCam, f);
        if (sample) pushCam((f - minFrame) / safeFps, sample.position, sample.target);
      }
    }
    if (camTimes.length >= 2) {
      tracks.push(new THREE.VectorKeyframeTrack(`${cameraName}.position`, camTimes, camPos));
      tracks.push(new THREE.QuaternionKeyframeTrack(`${cameraName}.quaternion`, camTimes, camQuat));
    }
  }

  if (tracks.length === 0) return null;
  return new THREE.AnimationClip(clipName, -1, tracks);
}

/**
 * Generates a self-contained Three.js `createAnimationClip(root?)` helper module snippet
 * supporting all 18 easing curves (Quad, Cubic, Back, Elastic, Bounce, Step, Linear, Custom Bezier)
 * directly from exported `keyframesData`.
 */
export function buildEasingCodeHelper(format: 'js' | 'ts'): string {
  const isTs = format === 'ts';
  const numT = isTs ? ': number' : '';
  const numArrT = isTs ? ': number[]' : '';
  return [
    `function _evalBezier(x${numT}, b${numArrT})${numT} {`,
    `  if (x <= 0) return 0; if (x >= 1) return 1;`,
    `  const [x1, y1, x2, y2] = b;`,
    `  const sx = (u${numT}) => { const i = 1 - u; return 3*i*i*u*x1 + 3*i*u*u*x2 + u*u*u; };`,
    `  const sy = (u${numT}) => { const i = 1 - u; return 3*i*i*u*y1 + 3*i*u*u*y2 + u*u*u; };`,
    `  let lo = 0, hi = 1, u = x;`,
    `  for (let i = 0; i < 16; i++) { u = (lo + hi) * 0.5; const v = sx(u); if (Math.abs(v - x) < 1e-5) break; if (v < x) lo = u; else hi = u; }`,
    `  return sy(u);`,
    `}`,
    `function _outBounce(x${numT})${numT} {`,
    `  const n1 = 7.5625, d1 = 2.75;`,
    `  if (x < 1/d1) return n1*x*x;`,
    `  if (x < 2/d1) { const t = x - 1.5/d1; return n1*t*t + 0.75; }`,
    `  if (x < 2.5/d1) { const t = x - 2.25/d1; return n1*t*t + 0.9375; }`,
    `  const t = x - 2.625/d1; return n1*t*t + 0.984375;`,
    `}`,
    `function _evalEase(t${numT}, e${isTs ? ' = "easeInOutQuad"' : ' = "easeInOutQuad"'}, b${isTs ? '?: number[]' : ''})${numT} {`,
    `  if (t <= 0) return 0; if (t >= 1) return 1;`,
    `  const c1 = 1.70158, c2 = c1 * 1.525, c3 = c1 + 1, c4 = (2*Math.PI)/3, c5 = (2*Math.PI)/4.5;`,
    `  switch (e) {`,
    `    case 'linear': return t;`,
    `    case 'step': return 0;`,
    `    case 'easeInQuad': return t*t;`,
    `    case 'easeOutQuad': return 1 - (1-t)*(1-t);`,
    `    case 'easeInOutQuad': return t < 0.5 ? 2*t*t : 1 - Math.pow(-2*t+2,2)/2;`,
    `    case 'easeInCubic': return t*t*t;`,
    `    case 'easeOutCubic': return 1 - Math.pow(1-t,3);`,
    `    case 'easeInOutCubic': return t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t+2,3)/2;`,
    `    case 'easeInBack': return c3*t*t*t - c1*t*t;`,
    `    case 'easeOutBack': return 1 + c3*Math.pow(t-1,3) + c1*Math.pow(t-1,2);`,
    `    case 'easeInOutBack': return t < 0.5 ? (Math.pow(2*t,2)*((c2+1)*2*t - c2))/2 : (Math.pow(2*t-2,2)*((c2+1)*(t*2-2)+c2)+2)/2;`,
    `    case 'easeInElastic': return -Math.pow(2,10*t-10)*Math.sin((t*10-10.75)*c4);`,
    `    case 'easeOutElastic': return Math.pow(2,-10*t)*Math.sin((t*10-0.75)*c4)+1;`,
    `    case 'easeInOutElastic': return t < 0.5 ? -(Math.pow(2,20*t-10)*Math.sin((20*t-11.125)*c5))/2 : (Math.pow(2,-20*t+10)*Math.sin((20*t-11.125)*c5))/2+1;`,
    `    case 'easeInBounce': return 1 - _outBounce(1 - t);`,
    `    case 'easeOutBounce': return _outBounce(t);`,
    `    case 'easeInOutBounce': return t < 0.5 ? (1 - _outBounce(1 - 2*t))/2 : (1 + _outBounce(2*t - 1))/2;`,
    `    case 'custom': return _evalBezier(t, b || [0.42, 0, 0.58, 1]);`,
    `    default: return t < 0.5 ? 2*t*t : 1 - Math.pow(-2*t+2,2)/2;`,
    `  }`,
    `}`,
  ].join('\n');
}

export function buildAnimationCodeHelper(
  format: 'js' | 'ts',
  fps = 24,
  opts?: { includeFps?: boolean; includeEasing?: boolean; includeUsageComment?: boolean }
): string {
  const isTs = format === 'ts';
  const safeFps = Math.max(1, Number.isFinite(fps) ? Math.round(fps) : 24);
  const numT = isTs ? ': number' : '';
  const numArrT = isTs ? ': number[]' : '';
  const includeFps = opts?.includeFps ?? true;
  const includeEasing = opts?.includeEasing ?? true;
  const includeUsageComment = opts?.includeUsageComment ?? true;
  const lines: string[] = [];
  if (includeFps) {
    lines.push(`export const animationFps = ${safeFps};`, '');
  }
  if (includeEasing) {
    lines.push(buildEasingCodeHelper(format));
  }
  lines.push(
    `export function createAnimationClip(fps${numT} = animationFps)${isTs ? ': THREE.AnimationClip | null' : ''} {`,
    `  let minFrame = Infinity;`,
    `  for (const item of keyframesData) for (const k of item.keyframes) if (k.frame < minFrame) minFrame = k.frame;`,
    `  if (!Number.isFinite(minFrame)) return null;`,
    `  const tracks${isTs ? ': THREE.KeyframeTrack[]' : ''} = [];`,
    `  const eul = new THREE.Euler(); const q = new THREE.Quaternion();`,
    `  for (const item of keyframesData) {`,
    `    const kfs = [...item.keyframes].sort((a, b) => a.frame - b.frame);`,
    `    if (kfs.length < 2) continue;`,
    `    const times${numArrT} = [], pos${numArrT} = [], quat${numArrT} = [], scl${numArrT} = [];`,
    `    let pq${isTs ? ': THREE.Quaternion | null' : ''} = null;`,
    `    const push = (t${numT}, p${numArrT}, r${numArrT}, s${numArrT}) => {`,
    `      const st = times.length && t <= times[times.length - 1] ? times[times.length - 1] + 1e-4 : t;`,
    `      eul.set(r[0], r[1], r[2], 'XYZ'); q.setFromEuler(eul);`,
    `      if (pq && pq.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);`,
    `      pq = pq ? pq.copy(q) : q.clone();`,
    `      times.push(st); pos.push(p[0], p[1], p[2]); quat.push(q.x, q.y, q.z, q.w); scl.push(s[0], s[1], s[2]);`,
    `    };`,
    `    push((kfs[0].frame - minFrame) / fps, kfs[0].position, kfs[0].rotation, kfs[0].scale);`,
    `    for (let i = 0; i < kfs.length - 1; i++) {`,
    `      const a = kfs[i], b = kfs[i + 1];`,
    `      if (b.frame <= a.frame) continue;`,
    `      const es = a.easing || 'easeInOutQuad';`,
    `      if (es === 'step') {`,
    `        push((Math.max(a.frame, b.frame - 0.01) - minFrame) / fps, a.position, a.rotation, a.scale);`,
    `        push((b.frame - minFrame) / fps, b.position, b.rotation, b.scale);`,
    `        continue;`,
    `      }`,
    `      const steps = es === 'linear' ? 1 : (es.includes('Elastic') || es.includes('Bounce') ? 28 : 16);`,
    `      for (let s = 1; s <= steps; s++) {`,
    `        const u = s / steps, k = _evalEase(u, es, a.bezier);`,
    `        const lerp = (x${numArrT}, y${numArrT}) => [x[0]+(y[0]-x[0])*k, x[1]+(y[1]-x[1])*k, x[2]+(y[2]-x[2])*k];`,
    `        push((a.frame + (b.frame - a.frame) * u - minFrame) / fps, lerp(a.position, b.position), lerp(a.rotation, b.rotation), lerp(a.scale, b.scale));`,
    `      }`,
    `    }`,
    `    tracks.push(new THREE.VectorKeyframeTrack(\`\${item.name}.position\`, times, pos));`,
    `    tracks.push(new THREE.QuaternionKeyframeTrack(\`\${item.name}.quaternion\`, times, quat));`,
    `    tracks.push(new THREE.VectorKeyframeTrack(\`\${item.name}.scale\`, times, scl));`,
    `  }`,
    `  return tracks.length ? new THREE.AnimationClip('Threelender_Animation', -1, tracks) : null;`,
    `}`,
  );
  if (includeUsageComment) {
    lines.push(
      `// Usage: const mixer = new THREE.AnimationMixer(root); const clip = createAnimationClip(); if (clip) mixer.clipAction(clip).play();`
    );
  }
  return lines.join('\n');
}

export function buildCameraDeclarationsCode(
  format: 'js' | 'ts',
  resolvedCam: CameraExportState | null,
  roundedCamKfs: ReturnType<typeof roundCameraKeyframesForExport>
): string[] {
  const isTs = format === 'ts';
  const lines: string[] = [];
  if (resolvedCam) {
    const camType = isTs
      ? ': { position: [number, number, number]; target: [number, number, number]; fov: number }'
      : '';
    lines.push(`export const cameraConfig${camType}=${JSON.stringify(resolvedCam)};`);
    lines.push(
      `export function createCamera(aspect${isTs ? ': number' : ''} = 16/9)${isTs ? ': THREE.PerspectiveCamera' : ''} {` +
        `const c=new THREE.PerspectiveCamera(cameraConfig.fov,aspect,0.1,1000);` +
        `c.position.set(cameraConfig.position[0],cameraConfig.position[1],cameraConfig.position[2]);` +
        `c.lookAt(cameraConfig.target[0],cameraConfig.target[1],cameraConfig.target[2]);return c;}`
    );
  }
  if (roundedCamKfs.length > 0) {
    const camKfType = isTs
      ? ': { frame: number; position: [number, number, number]; target: [number, number, number]; fov: number; easing?: string; bezier?: number[] }[]'
      : '';
    lines.push(`export const cameraKeyframesData${camKfType}=${JSON.stringify(roundedCamKfs)};`);
  }
  return lines;
}

export function buildCameraSampleHelper(format: 'js' | 'ts'): string {
  const isTs = format === 'ts';
  const retT = isTs
    ? ': { position: [number, number, number]; target: [number, number, number]; fov: number } | null'
    : '';
  const numT = isTs ? ': number' : '';
  const v3T = isTs ? ': [number, number, number]' : '';
  const asV3 = isTs ? ' as [number, number, number]' : '';
  return [
    `export function sampleCameraAtFrame(frame${numT})${retT} {`,
    `  if (!cameraKeyframesData.length) return null;`,
    `  const s = [...cameraKeyframesData].sort((a, b) => a.frame - b.frame);`,
    `  if (frame <= s[0].frame) return { position: [...s[0].position]${asV3}, target: [...s[0].target]${asV3}, fov: s[0].fov };`,
    `  const last = s[s.length - 1];`,
    `  if (frame >= last.frame) return { position: [...last.position]${asV3}, target: [...last.target]${asV3}, fov: last.fov };`,
    `  for (let i = 0; i < s.length - 1; i++) {`,
    `    const a = s[i], b = s[i + 1];`,
    `    if (frame >= a.frame && frame <= b.frame) {`,
    `      const t = _evalEase((frame - a.frame) / Math.max(1e-6, b.frame - a.frame), a.easing || 'easeInOutQuad', a.bezier);`,
    `      const lerp = (x${v3T}, y${v3T})${v3T} => [x[0]+(y[0]-x[0])*t, x[1]+(y[1]-x[1])*t, x[2]+(y[2]-x[2])*t];`,
    `      return { position: lerp(a.position, b.position), target: lerp(a.target, b.target), fov: a.fov + (b.fov - a.fov) * t };`,
    `    }`,
    `  }`,
    `  return { position: [...s[0].position]${asV3}, target: [...s[0].target]${asV3}, fov: s[0].fov };`,
    `}`,
  ].join('\n');
}

export function buildAnimationUsageComment(
  fnName: string,
  hasCam: boolean,
  hasObjectKfs: boolean,
  hasCamKfs: boolean
): string {
  const parts: string[] = [`const scene = ${fnName}();`];
  if (hasCam) parts.push(`const camera = createCamera(width / height);`);
  if (hasObjectKfs) {
    parts.push(
      `const mixer = new THREE.AnimationMixer(scene); const clip = createAnimationClip(); if (clip) mixer.clipAction(clip).play();`
    );
  }
  if (hasCamKfs) {
    parts.push(
      `const camState = sampleCameraAtFrame(frame); if (camState) { camera.position.set(...camState.position); camera.lookAt(...camState.target); camera.fov = camState.fov; camera.updateProjectionMatrix(); }`
    );
  }
  return `// Usage: ${parts.join(' ')}`;
}
