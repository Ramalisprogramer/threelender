export type Vec3 = [number, number, number];

export type PrimitiveKind =
  | 'cube'
  | 'sphere'
  | 'cylinder'
  | 'cone'
  | 'torus'
  | 'torusKnot'
  | 'plane'
  | 'capsule'
  | 'icosahedron'
  | 'vase'
  | 'gear'
  | 'arch'
  | 'monkey'
  | 'imported';

export type EditorMode = 'object' | 'edit' | 'sculpt';

export type TransformTool = 'select' | 'translate' | 'rotate' | 'scale';

export type TransformSpace = 'world' | 'local';

export type EditSubMode = 'vertex' | 'face';

export type SculptBrushType =
  | 'draw'
  | 'inflate'
  | 'smooth'
  | 'flatten'
  | 'pinch'
  | 'crease';

export type ShadingMode =
  | 'solid'
  | 'wireframe'
  | 'material'
  | 'rendered'
  | 'normals'
  | 'xray';

export type Axis = 'x' | 'y' | 'z';

export type ModifierType =
  | 'subdivision'
  | 'twist'
  | 'bend'
  | 'taper'
  | 'noise'
  | 'smooth'
  | 'mirror'
  | 'array'
  | 'spherify';

export interface ModifierConfig {
  id: string;
  type: ModifierType;
  enabled: boolean;
  // Subdivision
  levels?: number;
  // Twist / Bend (degrees)
  angle?: number;
  axis?: Axis;
  // Taper / Spherify / Smooth factor
  factor?: number;
  iterations?: number;
  // Noise
  amplitude?: number;
  frequency?: number;
  seed?: number;
  // Array
  count?: number;
  offset?: Vec3;
}

export interface MaterialConfig {
  color: string;
  roughness: number;
  metalness: number;
  emissive: string;
  emissiveIntensity: number;
  opacity: number;
  clearcoat: number;
  transmission: number;
  wireframe: boolean;
  flatShading: boolean;
  doubleSided: boolean;
  mapDataUrl?: string;
  mapName?: string;
  mapFlipY?: boolean;
  normalMapDataUrl?: string;
  normalMapName?: string;
  normalMapFlipY?: boolean;
}

export type KeyframeEasingType =
  | 'linear'
  | 'step'
  | 'easeInQuad'
  | 'easeOutQuad'
  | 'easeInOutQuad'
  | 'easeInCubic'
  | 'easeOutCubic'
  | 'easeInOutCubic'
  | 'easeInBack'
  | 'easeOutBack'
  | 'easeInOutBack'
  | 'easeInElastic'
  | 'easeOutElastic'
  | 'easeInOutElastic'
  | 'easeInBounce'
  | 'easeOutBounce'
  | 'easeInOutBounce'
  | 'custom';

/** Cubic bezier control points: [x1, y1, x2, y2], with x1/x2 in [0, 1] and y1/y2 allowed to overshoot. */
export type BezierControlPoints = [number, number, number, number];

export interface KeyframeTrackPoint {
  frame: number;
  position: Vec3;
  rotation: Vec3; // radians
  scale: Vec3;
  /** Interpolation curve leaving this keyframe toward the next keyframe. Defaults to easeInOutQuad. */
  easing?: KeyframeEasingType;
  /** Used when easing is 'custom'. */
  bezier?: BezierControlPoints;
}

export interface CustomGeometryData {
  positions: number[];
  normals?: number[];
  uvs?: number[];
  colors?: number[];
  indices?: number[];
}

export interface SceneObjectData {
  id: string;
  name: string;
  kind: PrimitiveKind;
  position: Vec3;
  rotation: Vec3; // radians
  scale: Vec3;
  visible: boolean;
  locked: boolean;
  castShadow: boolean;
  receiveShadow: boolean;
  material: MaterialConfig;
  modifiers: ModifierConfig[];
  keyframes: KeyframeTrackPoint[];
  /** Stored when geometry has been directly edited via Edit Mode, Sculpt Mode, or Import. */
  customGeometry?: CustomGeometryData;
  /** Optional parametric overrides for primitive creation. */
  params?: {
    radius?: number;
    height?: number;
    width?: number;
    depth?: number;
    segments?: number;
    tube?: number;
    teeth?: number;
  };
  /** Optional metadata preserving original ZIP archive paths for export. */
  archiveSource?: {
    archiveName?: string;
    modelPath: string;
    folderPath: string;
    mtlPath?: string;
    texturePaths?: {
      diffuse?: string;
      normal?: string;
    };
  };
}

export type LightKind = 'directional' | 'point' | 'spot';

export interface SceneLightData {
  id: string;
  name: string;
  kind: LightKind;
  color: string;
  intensity: number;
  position: Vec3;
  target: Vec3;
  visible: boolean;
  castShadow: boolean;
  angle?: number;
  penumbra?: number;
}

export interface WorldSettings {
  background: string;
  environmentIntensity: number;
  fogEnabled: boolean;
  fogColor: string;
  fogDensity: number;
  showGrid: boolean;
  showAxes: boolean;
  showLightHelpers: boolean;
  exposure: number;
  envMapName?: string;
}

export interface TimelineSettings {
  frame: number;
  startFrame: number;
  endFrame: number;
  fps: number;
  playing: boolean;
  loop: boolean;
}

export interface SceneDocument {
  version: number;
  name: string;
  objects: SceneObjectData[];
  lights: SceneLightData[];
  world: WorldSettings;
  startFrame: number;
  endFrame: number;
  fps: number;
}

export interface MeshStats {
  vertices: number;
  triangles: number;
  edges: number;
}

export type CameraPreset =
  | 'perspective'
  | 'front'
  | 'back'
  | 'left'
  | 'right'
  | 'top'
  | 'iso';

export type InspectorTab = 'object' | 'modifiers' | 'material' | 'world';

export type ScenePresetId = 'studio' | 'cube' | 'bot' | 'empty';

export interface MaterialPreset {
  id: string;
  name: string;
  config: Partial<MaterialConfig>;
}
