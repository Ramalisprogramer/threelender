import type {
  BezierControlPoints,
  KeyframeEasingType,
  KeyframeTrackPoint,
  MaterialConfig,
  MaterialPreset,
  ModifierConfig,
  ModifierType,
  PrimitiveKind,
  SceneDocument,
  SceneLightData,
  SceneObjectData,
  ScenePresetId,
  Vec3,
  WorldSettings,
} from '../types/studio';
import { DEFAULT_EASING, evaluateEasing } from './easing';

export const SCENE_SCHEMA_VERSION = 1;
export const STORAGE_KEY = 'forma3d_studio_scene_v1';

let idCounter = 1;
export function generateId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export const DEFAULT_MATERIAL: MaterialConfig = {
  color: '#d4d8df',
  roughness: 0.42,
  metalness: 0.08,
  emissive: '#000000',
  emissiveIntensity: 0,
  opacity: 1,
  clearcoat: 0,
  transmission: 0,
  wireframe: false,
  flatShading: false,
  doubleSided: false,
};

export const MATERIAL_PRESETS: MaterialPreset[] = [
  {
    id: 'clay',
    name: 'Gil',
    config: { color: '#c48f72', roughness: 0.85, metalness: 0.0, clearcoat: 0, transmission: 0, opacity: 1 },
  },
  {
    id: 'ceramic',
    name: 'Keramika',
    config: { color: '#e6e2dc', roughness: 0.22, metalness: 0.02, clearcoat: 0.85, transmission: 0, opacity: 1 },
  },
  {
    id: 'brass',
    name: 'Bürünc',
    config: { color: '#d4a34a', roughness: 0.24, metalness: 0.94, clearcoat: 0.15, transmission: 0, opacity: 1 },
  },
  {
    id: 'steel',
    name: 'Polad',
    config: { color: '#b7c0cc', roughness: 0.18, metalness: 0.96, clearcoat: 0, transmission: 0, opacity: 1 },
  },
  {
    id: 'obsidian',
    name: 'Obsidian',
    config: { color: '#1b1d22', roughness: 0.16, metalness: 0.15, clearcoat: 1.0, transmission: 0, opacity: 1 },
  },
  {
    id: 'glass',
    name: 'Şüşə',
    config: { color: '#dceeff', roughness: 0.06, metalness: 0.0, clearcoat: 1.0, transmission: 0.9, opacity: 0.45 },
  },
  {
    id: 'carpaint',
    name: 'Ləkəli Boya',
    config: { color: '#b83227', roughness: 0.34, metalness: 0.62, clearcoat: 1.0, transmission: 0, opacity: 1 },
  },
  {
    id: 'emit',
    name: 'İşıqlı',
    config: { color: '#ffd9b0', roughness: 0.3, metalness: 0.0, emissive: '#ff8a2e', emissiveIntensity: 1.6, transmission: 0, opacity: 1 },
  },
];

export const PRIMITIVE_LABELS: Record<PrimitiveKind, string> = {
  cube: 'Kub',
  sphere: 'Sfer',
  cylinder: 'Silindr',
  cone: 'Konus',
  torus: 'Halqa (Torus)',
  torusKnot: 'Düyün (Knot)',
  plane: 'Müstəvi',
  capsule: 'Kapsul',
  icosahedron: 'İkosaedr',
  vase: 'Vaza (Lathe)',
  gear: 'Dişli Çarx',
  arch: 'Tağ (Arch)',
  monkey: 'Büst (Heykəl)',
  imported: 'İdxal Edilmiş',
};

export const MODIFIER_LABELS: Record<ModifierType, string> = {
  subdivision: 'Bölmə (Subdivision)',
  smooth: 'Hamarlama (Smooth)',
  twist: 'Burulma (Twist)',
  bend: 'Əymə (Bend)',
  taper: 'Daralma (Taper)',
  noise: 'Səs/Reliyef (Noise)',
  mirror: 'Güzgü (Mirror)',
  array: 'Massiv (Array)',
  spherify: 'Sferləşdirmə',
};

export function createDefaultModifier(type: ModifierType): ModifierConfig {
  const id = generateId('mod');
  switch (type) {
    case 'subdivision':
      return { id, type, enabled: true, levels: 1 };
    case 'smooth':
      return { id, type, enabled: true, iterations: 2, factor: 0.5 };
    case 'twist':
      return { id, type, enabled: true, angle: 90, axis: 'y' };
    case 'bend':
      return { id, type, enabled: true, angle: 45, axis: 'y' };
    case 'taper':
      return { id, type, enabled: true, factor: -0.35, axis: 'y' };
    case 'noise':
      return { id, type, enabled: true, amplitude: 0.14, frequency: 2.4, seed: 7 };
    case 'mirror':
      return { id, type, enabled: true, axis: 'x' };
    case 'array':
      return { id, type, enabled: true, count: 3, offset: [1.8, 0, 0] };
    case 'spherify':
      return { id, type, enabled: true, factor: 0.6 };
  }
}

export function createSceneObject(
  kind: PrimitiveKind,
  overrides: Partial<SceneObjectData> = {}
): SceneObjectData {
  const baseName = overrides.name ?? PRIMITIVE_LABELS[kind];
  const defaultY =
    kind === 'plane'
      ? 0.01
      : kind === 'vase' || kind === 'arch' || kind === 'monkey'
      ? 0
      : 0.6;
  return {
    id: overrides.id ?? generateId('obj'),
    name: baseName,
    kind,
    position: overrides.position ?? [0, defaultY, 0],
    rotation: overrides.rotation ?? [0, 0, 0],
    scale: overrides.scale ?? [1, 1, 1],
    visible: overrides.visible ?? true,
    locked: overrides.locked ?? false,
    castShadow: overrides.castShadow ?? kind !== 'plane',
    receiveShadow: overrides.receiveShadow ?? true,
    material: { ...DEFAULT_MATERIAL, ...(overrides.material ?? {}) },
    modifiers: overrides.modifiers ? overrides.modifiers.map((m) => ({ ...m })) : [],
    keyframes: overrides.keyframes
      ? overrides.keyframes.map((k) => ({
          frame: k.frame,
          position: [...k.position] as Vec3,
          rotation: [...k.rotation] as Vec3,
          scale: [...k.scale] as Vec3,
        }))
      : [],
    customGeometry: overrides.customGeometry,
    params: overrides.params ? { ...overrides.params } : undefined,
  };
}

export function createDefaultWorld(): WorldSettings {
  return {
    background: '#17191e',
    environmentIntensity: 0.9,
    fogEnabled: true,
    fogColor: '#17191e',
    fogDensity: 0.022,
    showGrid: true,
    showAxes: true,
    showLightHelpers: false,
    exposure: 1.08,
  };
}

export function createDefaultLights(): SceneLightData[] {
  return [
    {
      id: 'light_key',
      name: 'Əsas İşıq (Key)',
      kind: 'directional',
      color: '#fff3df',
      intensity: 2.35,
      position: [6, 9, 5],
      target: [0, 0.8, 0],
      visible: true,
      castShadow: true,
    },
    {
      id: 'light_rim',
      name: 'Kontur İşığı (Rim)',
      kind: 'point',
      color: '#8ab8ff',
      intensity: 18,
      position: [-5, 4.2, -5.2],
      target: [0, 1, 0],
      visible: true,
      castShadow: false,
    },
    {
      id: 'light_warm',
      name: 'Doldurma İşığı',
      kind: 'spot',
      color: '#ffd0a1',
      intensity: 14,
      position: [4.5, 3.8, -3.5],
      target: [0, 0.6, 0],
      visible: true,
      castShadow: false,
      angle: Math.PI / 4,
      penumbra: 0.6,
    },
  ];
}

export function createDefaultScene(): SceneDocument {
  const pedestal = createSceneObject('cylinder', {
    id: 'obj_pedestal',
    name: 'Studia Podiumu',
    position: [0, 0.14, 0],
    scale: [1, 1, 1],
    params: { radius: 2.95, height: 0.28, segments: 56 },
    material: {
      ...DEFAULT_MATERIAL,
      color: '#282b33',
      roughness: 0.84,
      metalness: 0.06,
    },
    castShadow: false,
    receiveShadow: true,
  });

  const vase = createSceneObject('vase', {
    id: 'obj_vase',
    name: 'Keramik Vaza',
    position: [-0.2, 0.28, 0.2],
    scale: [1.05, 1.05, 1.05],
    material: {
      ...DEFAULT_MATERIAL,
      color: '#dfd8cf',
      roughness: 0.26,
      metalness: 0.02,
      clearcoat: 0.72,
    },
    keyframes: [
      { frame: 1, position: [-0.2, 0.28, 0.2], rotation: [0, 0, 0], scale: [1.05, 1.05, 1.05] },
      { frame: 60, position: [-0.2, 0.34, 0.2], rotation: [0, Math.PI, 0], scale: [1.05, 1.05, 1.05] },
      { frame: 120, position: [-0.2, 0.28, 0.2], rotation: [0, Math.PI * 2, 0], scale: [1.05, 1.05, 1.05] },
    ],
  });

  const ring = createSceneObject('torus', {
    id: 'obj_ring',
    name: 'Bürünc Halqa',
    position: [1.32, 1.38, 0.28],
    rotation: [Math.PI * 0.12, -0.52, Math.PI * 0.08],
    scale: [0.85, 0.85, 0.85],
    params: { radius: 0.62, tube: 0.14, segments: 32 },
    material: {
      ...DEFAULT_MATERIAL,
      color: '#d4a34a',
      roughness: 0.22,
      metalness: 0.94,
      clearcoat: 0.2,
    },
    keyframes: [
      { frame: 1, position: [1.32, 1.38, 0.28], rotation: [Math.PI * 0.12, -0.52, Math.PI * 0.08], scale: [0.85, 0.85, 0.85] },
      { frame: 60, position: [1.32, 1.66, 0.28], rotation: [Math.PI * 0.12, Math.PI - 0.52, Math.PI * 0.08], scale: [0.85, 0.85, 0.85] },
      { frame: 120, position: [1.32, 1.38, 0.28], rotation: [Math.PI * 0.12, Math.PI * 2 - 0.52, Math.PI * 0.08], scale: [0.85, 0.85, 0.85] },
    ],
  });

  const gear = createSceneObject('gear', {
    id: 'obj_gear',
    name: 'Polad Çarx',
    position: [1.3, 0.42, -0.65],
    rotation: [-Math.PI / 2, 0, 0.4],
    scale: [0.82, 0.82, 0.82],
    params: { radius: 0.72, depth: 0.26, teeth: 10 },
    material: {
      ...DEFAULT_MATERIAL,
      color: '#8e97a6',
      roughness: 0.28,
      metalness: 0.92,
    },
    keyframes: [
      { frame: 1, position: [1.3, 0.42, -0.65], rotation: [-Math.PI / 2, 0, 0.4], scale: [0.82, 0.82, 0.82] },
      { frame: 120, position: [1.3, 0.42, -0.65], rotation: [-Math.PI / 2, 0, 0.4 + Math.PI * 2], scale: [0.82, 0.82, 0.82] },
    ],
  });

  const orb = createSceneObject('sphere', {
    id: 'obj_orb',
    name: 'Kəhrəba Sfer',
    position: [-1.18, 0.68, 1.15],
    scale: [0.42, 0.42, 0.42],
    material: {
      ...DEFAULT_MATERIAL,
      color: '#e87a2e',
      roughness: 0.16,
      metalness: 0.12,
      clearcoat: 0.9,
      emissive: '#592004',
      emissiveIntensity: 0.25,
    },
  });

  const arch = createSceneObject('arch', {
    id: 'obj_arch',
    name: 'Memarlıq Tağı',
    position: [-1.42, 0.28, -0.82],
    rotation: [0, 0.68, 0],
    scale: [0.88, 0.88, 0.88],
    material: {
      ...DEFAULT_MATERIAL,
      color: '#5c6472',
      roughness: 0.72,
      metalness: 0.08,
    },
  });

  return {
    version: SCENE_SCHEMA_VERSION,
    name: 'Studia Səhnəsi',
    objects: [pedestal, vase, ring, gear, orb, arch],
    lights: createDefaultLights(),
    world: createDefaultWorld(),
    startFrame: 1,
    endFrame: 120,
    fps: 24,
  };
}

export function createDefaultCubeScene(): SceneDocument {
  return {
    version: SCENE_SCHEMA_VERSION,
    name: 'Standart Kub',
    objects: [
      createSceneObject('cube', {
        id: 'obj_default_cube',
        name: 'Kub',
        position: [0, 0.7, 0],
        scale: [1.4, 1.4, 1.4],
        material: {
          ...DEFAULT_MATERIAL,
          color: '#c9cdd4',
          roughness: 0.5,
          metalness: 0.05,
        },
      }),
    ],
    lights: createDefaultLights(),
    world: createDefaultWorld(),
    startFrame: 1,
    endFrame: 120,
    fps: 24,
  };
}

export function createMechBotScene(): SceneDocument {
  const parts: SceneObjectData[] = [
    createSceneObject('cube', {
      id: 'bot_torso',
      name: 'Gövdə',
      position: [0, 1.45, 0],
      scale: [1.1, 1.2, 0.78],
      material: { ...DEFAULT_MATERIAL, color: '#d0d5dd', roughness: 0.34, metalness: 0.65 },
    }),
    createSceneObject('monkey', {
      id: 'bot_head',
      name: 'Baş (Heykəl)',
      position: [0, 2.38, 0.02],
      scale: [0.58, 0.58, 0.58],
      material: { ...DEFAULT_MATERIAL, color: '#e87a2e', roughness: 0.28, metalness: 0.25, clearcoat: 0.7 },
    }),
    createSceneObject('cylinder', {
      id: 'bot_neck',
      name: 'Boyun',
      position: [0, 2.08, 0],
      scale: [0.22, 0.24, 0.22],
      material: { ...DEFAULT_MATERIAL, color: '#3b4049', roughness: 0.55, metalness: 0.85 },
    }),
    createSceneObject('capsule', {
      id: 'bot_arm_l',
      name: 'Sol Qol',
      position: [-0.82, 1.45, 0],
      rotation: [0, 0, 0.14],
      scale: [0.3, 0.82, 0.3],
      material: { ...DEFAULT_MATERIAL, color: '#7d8594', roughness: 0.36, metalness: 0.75 },
    }),
    createSceneObject('capsule', {
      id: 'bot_arm_r',
      name: 'Sağ Qol',
      position: [0.82, 1.45, 0],
      rotation: [0, 0, -0.14],
      scale: [0.3, 0.82, 0.3],
      material: { ...DEFAULT_MATERIAL, color: '#7d8594', roughness: 0.36, metalness: 0.75 },
    }),
    createSceneObject('cube', {
      id: 'bot_leg_l',
      name: 'Sol Ayaq',
      position: [-0.32, 0.45, 0],
      scale: [0.34, 0.9, 0.44],
      material: { ...DEFAULT_MATERIAL, color: '#3f4550', roughness: 0.5, metalness: 0.7 },
    }),
    createSceneObject('cube', {
      id: 'bot_leg_r',
      name: 'Sağ Ayaq',
      position: [0.32, 0.45, 0],
      scale: [0.34, 0.9, 0.44],
      material: { ...DEFAULT_MATERIAL, color: '#3f4550', roughness: 0.5, metalness: 0.7 },
    }),
    createSceneObject('torus', {
      id: 'bot_core',
      name: 'Reaktor Halqası',
      position: [0, 1.52, 0.42],
      scale: [0.28, 0.28, 0.28],
      material: { ...DEFAULT_MATERIAL, color: '#ffb870', emissive: '#e87a2e', emissiveIntensity: 1.5, roughness: 0.2, metalness: 0.1 },
    }),
  ];

  return {
    version: SCENE_SCHEMA_VERSION,
    name: 'Mexaniki Robot',
    objects: parts,
    lights: createDefaultLights(),
    world: createDefaultWorld(),
    startFrame: 1,
    endFrame: 120,
    fps: 24,
  };
}

export function createEmptyScene(): SceneDocument {
  return {
    version: SCENE_SCHEMA_VERSION,
    name: 'Boş Səhnə',
    objects: [],
    lights: createDefaultLights(),
    world: createDefaultWorld(),
    startFrame: 1,
    endFrame: 120,
    fps: 24,
  };
}

export function createPresetScene(preset: ScenePresetId): SceneDocument {
  switch (preset) {
    case 'studio':
      return createDefaultScene();
    case 'cube':
      return createDefaultCubeScene();
    case 'bot':
      return createMechBotScene();
    case 'empty':
      return createEmptyScene();
  }
}

export function duplicateObject(obj: SceneObjectData): SceneObjectData {
  return {
    ...obj,
    id: generateId('obj'),
    name: `${obj.name} (Surət)`,
    position: [obj.position[0] + 0.65, obj.position[1], obj.position[2] + 0.35],
    rotation: [...obj.rotation] as Vec3,
    scale: [...obj.scale] as Vec3,
    material: { ...obj.material },
    modifiers: obj.modifiers.map((m) => ({
      ...m,
      id: generateId('mod'),
      offset: m.offset ? ([...m.offset] as Vec3) : undefined,
    })),
    keyframes: obj.keyframes.map((k) => ({
      frame: k.frame,
      position: [...k.position] as Vec3,
      rotation: [...k.rotation] as Vec3,
      scale: [...k.scale] as Vec3,
      easing: k.easing,
      bezier: k.bezier ? ([...k.bezier] as BezierControlPoints) : undefined,
    })),
    customGeometry: obj.customGeometry
      ? {
          positions: [...obj.customGeometry.positions],
          normals: obj.customGeometry.normals ? [...obj.customGeometry.normals] : undefined,
          uvs: obj.customGeometry.uvs ? [...obj.customGeometry.uvs] : undefined,
          indices: obj.customGeometry.indices ? [...obj.customGeometry.indices] : undefined,
        }
      : undefined,
    params: obj.params ? { ...obj.params } : undefined,
  };
}

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export function sampleObjectTransformAtFrame(
  obj: SceneObjectData,
  frame: number
): { position: Vec3; rotation: Vec3; scale: Vec3 } {
  if (!obj.keyframes || obj.keyframes.length === 0) {
    return {
      position: [...obj.position] as Vec3,
      rotation: [...obj.rotation] as Vec3,
      scale: [...obj.scale] as Vec3,
    };
  }

  const sorted = [...obj.keyframes].sort((a, b) => a.frame - b.frame);
  if (frame <= sorted[0].frame) {
    return {
      position: [...sorted[0].position] as Vec3,
      rotation: [...sorted[0].rotation] as Vec3,
      scale: [...sorted[0].scale] as Vec3,
    };
  }
  const last = sorted[sorted.length - 1];
  if (frame >= last.frame) {
    return {
      position: [...last.position] as Vec3,
      rotation: [...last.rotation] as Vec3,
      scale: [...last.scale] as Vec3,
    };
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (frame >= k0.frame && frame <= k1.frame) {
      const span = Math.max(1e-6, k1.frame - k0.frame);
      const t = evaluateEasing((frame - k0.frame) / span, k0.easing ?? DEFAULT_EASING, k0.bezier);
      return {
        position: lerpVec3(k0.position, k1.position, t),
        rotation: lerpVec3(k0.rotation, k1.rotation, t),
        scale: lerpVec3(k0.scale, k1.scale, t),
      };
    }
  }

  return {
    position: [...obj.position] as Vec3,
    rotation: [...obj.rotation] as Vec3,
    scale: [...obj.scale] as Vec3,
  };
}

export function upsertKeyframe(
  keyframes: KeyframeTrackPoint[],
  frame: number,
  position: Vec3,
  rotation: Vec3,
  scale: Vec3,
  easing?: KeyframeEasingType,
  bezier?: BezierControlPoints
): KeyframeTrackPoint[] {
  const rounded = Math.round(frame);
  const existing = keyframes.find((k) => k.frame === rounded);
  const next = keyframes.filter((k) => k.frame !== rounded);
  const resolvedEasing = easing ?? existing?.easing;
  const resolvedBezier =
    bezier !== undefined
      ? ([...bezier] as BezierControlPoints)
      : resolvedEasing === 'custom' && existing?.bezier
      ? ([...existing.bezier] as BezierControlPoints)
      : undefined;
  next.push({
    frame: rounded,
    position: [...position] as Vec3,
    rotation: [...rotation] as Vec3,
    scale: [...scale] as Vec3,
    ...(resolvedEasing ? { easing: resolvedEasing } : {}),
    ...(resolvedBezier ? { bezier: resolvedBezier } : {}),
  });
  next.sort((a, b) => a.frame - b.frame);
  return next;
}

export function cloneSceneDocument(doc: SceneDocument): SceneDocument {
  return JSON.parse(JSON.stringify(doc)) as SceneDocument;
}

export class HistoryManager<T> {
  private past: T[] = [];
  private future: T[] = [];
  private readonly limit: number;

  constructor(limit = 40) {
    this.limit = limit;
  }

  push(snapshot: T): void {
    this.past.push(snapshot);
    if (this.past.length > this.limit) {
      this.past.shift();
    }
    this.future = [];
  }

  undo(current: T): T | null {
    if (this.past.length === 0) return null;
    const prev = this.past.pop()!;
    this.future.push(current);
    return prev;
  }

  redo(current: T): T | null {
    if (this.future.length === 0) return null;
    const next = this.future.pop()!;
    this.past.push(current);
    return next;
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }

  canRedo(): boolean {
    return this.future.length > 0;
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }
}

export function serializeScene(doc: SceneDocument): string {
  return JSON.stringify(doc, null, 2);
}

function isVec3(value: unknown): value is Vec3 {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((n) => typeof n === 'number' && Number.isFinite(n))
  );
}

export function deserializeScene(raw: string): SceneDocument | null {
  try {
    const parsed = JSON.parse(raw) as Partial<SceneDocument>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!Array.isArray(parsed.objects) || !Array.isArray(parsed.lights)) return null;
    if (!parsed.world || typeof parsed.world !== 'object') return null;

    const validObjects = parsed.objects.filter((o) => {
      return (
        o &&
        typeof o.id === 'string' &&
        typeof o.name === 'string' &&
        typeof o.kind === 'string' &&
        isVec3(o.position) &&
        isVec3(o.rotation) &&
        isVec3(o.scale) &&
        o.material &&
        typeof o.material.color === 'string'
      );
    });

    const validLights = parsed.lights.filter((l) => {
      return (
        l &&
        typeof l.id === 'string' &&
        typeof l.name === 'string' &&
        (l.kind === 'directional' || l.kind === 'point' || l.kind === 'spot') &&
        isVec3(l.position) &&
        typeof l.intensity === 'number'
      );
    });

    const worldDefaults = createDefaultWorld();
    return {
      version: typeof parsed.version === 'number' ? parsed.version : SCENE_SCHEMA_VERSION,
      name: typeof parsed.name === 'string' ? parsed.name : 'Səhnə',
      objects: validObjects,
      lights: validLights.length > 0 ? validLights : createDefaultLights(),
      world: { ...worldDefaults, ...parsed.world },
      startFrame: typeof parsed.startFrame === 'number' ? parsed.startFrame : 1,
      endFrame: typeof parsed.endFrame === 'number' ? parsed.endFrame : 120,
      fps: typeof parsed.fps === 'number' ? parsed.fps : 24,
    };
  } catch {
    return null;
  }
}
