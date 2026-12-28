import { transform as sucraseTransform } from 'sucrase';
import type {
  BezierControlPoints,
  CameraKeyframe,
  KeyframeEasingType,
  KeyframeTrackPoint,
  SceneObjectData,
  Vec3,
  WorldSettings,
} from '../types/studio';

export interface ExtractedKeyframeEntry {
  name: string;
  keyframes: KeyframeTrackPoint[];
}

export interface PreparedTsModule {
  code: string;
  keyframes: ExtractedKeyframeEntry[];
  cameraKeyframes: CameraKeyframe[];
  skyPatch?: Partial<WorldSettings>;
  fps?: number;
  entryFunction: string | null;
}

const VALID_EASING = new Set<string>([
  'linear',
  'step',
  'easeInQuad',
  'easeOutQuad',
  'easeInOutQuad',
  'easeInCubic',
  'easeOutCubic',
  'easeInOutCubic',
  'easeInBack',
  'easeOutBack',
  'easeInOutBack',
  'easeInElastic',
  'easeOutElastic',
  'easeInOutElastic',
  'easeInBounce',
  'easeOutBounce',
  'easeInOutBounce',
  'custom',
]);

function isVec3(v: unknown): v is Vec3 {
  return (
    Array.isArray(v) &&
    v.length === 3 &&
    typeof v[0] === 'number' &&
    typeof v[1] === 'number' &&
    typeof v[2] === 'number' &&
    Number.isFinite(v[0]) &&
    Number.isFinite(v[1]) &&
    Number.isFinite(v[2])
  );
}

function extractBracketArrayJson(source: string, varRegex: RegExp): unknown[] | null {
  const match = varRegex.exec(source);
  if (!match) return null;

  const startIdx = match.index + match[0].length - 1;
  if (startIdx < 0) return null;

  let depth = 0;
  let inStr: string | null = null;
  let escaped = false;
  let endIdx = -1;

  for (let i = startIdx; i < source.length; i++) {
    const ch = source[i];
    if (inStr) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === inStr) {
        inStr = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inStr = ch;
      continue;
    }
    if (ch === '[') depth += 1;
    else if (ch === ']') {
      depth -= 1;
      if (depth === 0) {
        endIdx = i;
        break;
      }
    }
  }

  if (endIdx < 0) return null;

  try {
    const raw = JSON.parse(source.slice(startIdx, endIdx + 1)) as unknown;
    return Array.isArray(raw) ? raw : null;
  } catch {
    return null;
  }
}

/**
 * Extracts `keyframesData = [...]` JSON array from an exported Threelender .ts/.js module.
 */
export function extractKeyframesFromSource(source: string): ExtractedKeyframeEntry[] {
  const raw = extractBracketArrayJson(
    source,
    /(?:export\s+)?(?:const|let|var)\s+keyframesData\s*(?::[^=]+)?=\s*\[/
  );
  if (!raw) return [];

  const entries: ExtractedKeyframeEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.name !== 'string' || !Array.isArray(rec.keyframes)) continue;
    const kfs: KeyframeTrackPoint[] = [];
    for (const k of rec.keyframes) {
      if (!k || typeof k !== 'object') continue;
      const kr = k as Record<string, unknown>;
      if (typeof kr.frame !== 'number' || !Number.isFinite(kr.frame)) continue;
      if (!isVec3(kr.position) || !isVec3(kr.rotation) || !isVec3(kr.scale)) continue;
      const kf: KeyframeTrackPoint = {
        frame: Math.round(kr.frame),
        position: [...kr.position] as Vec3,
        rotation: [...kr.rotation] as Vec3,
        scale: [...kr.scale] as Vec3,
      };
      if (typeof kr.easing === 'string' && VALID_EASING.has(kr.easing)) {
        kf.easing = kr.easing as KeyframeEasingType;
      }
      if (
        Array.isArray(kr.bezier) &&
        kr.bezier.length === 4 &&
        kr.bezier.every((n) => typeof n === 'number' && Number.isFinite(n))
      ) {
        kf.bezier = [...kr.bezier] as BezierControlPoints;
      }
      kfs.push(kf);
    }
    if (kfs.length > 0) {
      kfs.sort((a, b) => a.frame - b.frame);
      entries.push({ name: rec.name, keyframes: kfs });
    }
  }
  return entries;
}

/**
 * Extracts `cameraKeyframesData = [...]` JSON array from an exported Threelender .ts/.js module.
 */
export function extractCameraKeyframesFromSource(source: string): CameraKeyframe[] {
  const raw = extractBracketArrayJson(
    source,
    /(?:export\s+)?(?:const|let|var)\s+cameraKeyframesData\s*(?::[^=]+)?=\s*\[/
  );
  if (!raw) return [];

  const out: CameraKeyframe[] = [];
  for (const k of raw) {
    if (!k || typeof k !== 'object') continue;
    const kr = k as Record<string, unknown>;
    if (typeof kr.frame !== 'number' || !Number.isFinite(kr.frame)) continue;
    if (!isVec3(kr.position) || !isVec3(kr.target)) continue;
    const ck: CameraKeyframe = {
      frame: Math.round(kr.frame),
      position: [...kr.position] as Vec3,
      target: [...kr.target] as Vec3,
    };
    if (typeof kr.fov === 'number' && Number.isFinite(kr.fov)) {
      ck.fov = kr.fov;
    }
    if (typeof kr.easing === 'string' && VALID_EASING.has(kr.easing)) {
      ck.easing = kr.easing as KeyframeEasingType;
    }
    if (
      Array.isArray(kr.bezier) &&
      kr.bezier.length === 4 &&
      kr.bezier.every((n) => typeof n === 'number' && Number.isFinite(n))
    ) {
      ck.bezier = [...kr.bezier] as BezierControlPoints;
    }
    out.push(ck);
  }
  out.sort((a, b) => a.frame - b.frame);
  return out;
}

/**
 * Extracts `animationFps = <number>` from an exported Threelender .ts/.js module.
 */
export function extractFpsFromSource(source: string): number | undefined {
  const m = /(?:export\s+)?(?:const|let|var)\s+animationFps\s*(?::[^=]+)?=\s*(\d+(?:\.\d+)?)/.exec(
    source
  );
  if (!m) return undefined;
  const val = Math.round(Number(m[1]));
  return Number.isFinite(val) && val >= 1 && val <= 120 ? val : undefined;
}

/**
 * Extracts `skyConfig = { ... }` JSON object from an exported Threelender .ts/.js module
 * so re-importing restores both template skyboxes and embedded custom 360° skyboxes.
 */
export function extractSkyConfigFromSource(source: string): Partial<WorldSettings> | undefined {
  const match = /(?:export\s+)?(?:const|let|var)\s+skyConfig\s*(?::[^=]+)?=\s*\{/.exec(source);
  if (!match) return undefined;
  const startIdx = match.index + match[0].length - 1;
  let depth = 0;
  let inStr: string | null = null;
  let escaped = false;
  let endIdx = -1;
  for (let i = startIdx; i < source.length; i++) {
    const ch = source[i];
    if (inStr) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inStr = ch;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        endIdx = i;
        break;
      }
    }
  }
  if (endIdx < 0) return undefined;
  try {
    const parsed = JSON.parse(source.slice(startIdx, endIdx + 1)) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return undefined;
    const patch: Partial<WorldSettings> = {};
    if (typeof parsed.skyEnabled === 'boolean') patch.skyEnabled = parsed.skyEnabled;
    if (parsed.skyMode === 'preset' || parsed.skyMode === 'custom_image') {
      patch.skyMode = parsed.skyMode;
    }
    if (typeof parsed.skyPreset === 'string') {
      patch.skyPreset = parsed.skyPreset as WorldSettings['skyPreset'];
    }
    if (typeof parsed.skyZenithColor === 'string') patch.skyZenithColor = parsed.skyZenithColor;
    if (typeof parsed.skyHorizonColor === 'string') patch.skyHorizonColor = parsed.skyHorizonColor;
    if (typeof parsed.skyCloudOpacity === 'number' && Number.isFinite(parsed.skyCloudOpacity)) {
      patch.skyCloudOpacity = parsed.skyCloudOpacity;
    }
    if (typeof parsed.skyStarIntensity === 'number' && Number.isFinite(parsed.skyStarIntensity)) {
      patch.skyStarIntensity = parsed.skyStarIntensity;
    }
    if (typeof parsed.skyRotation === 'number' && Number.isFinite(parsed.skyRotation)) {
      patch.skyRotation = parsed.skyRotation;
    }
    if (typeof parsed.skyBrightness === 'number' && Number.isFinite(parsed.skyBrightness)) {
      patch.skyBrightness = parsed.skyBrightness;
    }
    if (typeof parsed.skyImageName === 'string') patch.skyImageName = parsed.skyImageName;
    if (typeof parsed.skyImageDataUrl === 'string') patch.skyImageDataUrl = parsed.skyImageDataUrl;
    return Object.keys(patch).length > 0 ? patch : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Attaches extracted keyframe tracks onto imported SceneObjectData items matching by name.
 */
export function applyExtractedKeyframes(
  objects: SceneObjectData[],
  entries: ExtractedKeyframeEntry[]
): SceneObjectData[] {
  if (entries.length === 0 || objects.length === 0) return objects;
  const exactMap = new Map<string, KeyframeTrackPoint[]>();
  const lowerMap = new Map<string, KeyframeTrackPoint[]>();
  for (const e of entries) {
    exactMap.set(e.name.trim(), e.keyframes);
    lowerMap.set(e.name.trim().toLowerCase(), e.keyframes);
  }
  let matchedCount = 0;
  const mapped = objects.map((obj) => {
    const kfs =
      exactMap.get(obj.name.trim()) ?? lowerMap.get(obj.name.trim().toLowerCase());
    if (!kfs) return obj;
    matchedCount += 1;
    return {
      ...obj,
      keyframes: kfs.map((k) => ({
        ...k,
        position: [...k.position] as Vec3,
        rotation: [...k.rotation] as Vec3,
        scale: [...k.scale] as Vec3,
        ...(k.bezier ? { bezier: [...k.bezier] as BezierControlPoints } : {}),
      })),
    };
  });

  // Single-object exports may be renamed to the file stem during mesh conversion
  if (matchedCount === 0 && objects.length === 1 && entries.length === 1) {
    const entry = entries[0];
    return [
      {
        ...objects[0],
        name: entry.name.trim() || objects[0].name,
        keyframes: entry.keyframes.map((k) => ({
          ...k,
          position: [...k.position] as Vec3,
          rotation: [...k.rotation] as Vec3,
          scale: [...k.scale] as Vec3,
          ...(k.bezier ? { bezier: [...k.bezier] as BezierControlPoints } : {}),
        })),
      },
    ];
  }

  return mapped;
}

function maskStringsAndComments(src: string): { masked: string; tokens: string[] } {
  const tokens: string[] = [];
  let out = '';
  let i = 0;

  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];

    // Line comment
    if (ch === '/' && next === '/') {
      const start = i;
      i += 2;
      while (i < src.length && src[i] !== '\n') i += 1;
      const idx = tokens.push(src.slice(start, i)) - 1;
      out += `__TL_CMT_${idx}__`;
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      const start = i;
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i += 1;
      i = Math.min(src.length, i + 2);
      const idx = tokens.push(src.slice(start, i)) - 1;
      out += `__TL_CMT_${idx}__`;
      continue;
    }

    // Single / double quoted string or template literal
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      const start = i;
      i += 1;
      let escaped = false;
      while (i < src.length) {
        const c = src[i];
        if (escaped) {
          escaped = false;
        } else if (c === '\\') {
          escaped = true;
        } else if (c === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      const idx = tokens.push(src.slice(start, i)) - 1;
      out += `__TL_STR_${idx}__`;
      continue;
    }

    out += ch;
    i += 1;
  }

  return { masked: out, tokens };
}

function unmaskStringsAndComments(masked: string, tokens: string[]): string {
  return masked.replace(/__TL_(?:STR|CMT)_(\d+)__/g, (_, idxStr: string) => {
    const idx = Number(idxStr);
    return tokens[idx] ?? '';
  });
}

function hasTopLevelReturn(src: string): boolean {
  let depth = 0;
  const re = /[{}]|\breturn\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    if (m[0] === '{') depth += 1;
    else if (m[0] === '}') depth = Math.max(0, depth - 1);
    else if (m[0] === 'return' && depth === 0) return true;
  }
  return false;
}

function detectSceneTypedFunctions(rawTsSource: string): Set<string> {
  const result = new Set<string>();
  const re =
    /\bexport\s+(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*:\s*THREE\.(Scene|Group|Object3D|Mesh)\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rawTsSource)) !== null) {
    result.add(m[1]);
  }
  return result;
}

function pickEntryFunction(
  defaultFnName: string | null,
  exportedFns: string[],
  sceneTypedFns: Set<string>
): string | null {
  if (defaultFnName) return defaultFnName;

  const isExcluded = (fn: string) =>
    /animation|clip|camera|sample|dispose|coords?|label|clamp|isinside|tothree|to[a-z]+coords?/i.test(
      fn
    );

  // 0. Strongest signal: exported function explicitly typed to return THREE.Scene / Group / Mesh
  const typedSceneBuilder = exportedFns.find((fn) => sceneTypedFns.has(fn) && !isExcluded(fn));
  if (typedSceneBuilder) return typedSceneBuilder;

  // 1. Strongly prefer factory functions that clearly build a 3D model/scene/group/super-export
  const modelBuilder = exportedFns.find(
    (fn) =>
      /^(?:create|build|make|generate)/i.test(fn) &&
      /(?:^createSuper|^createOptimized|model|scene|group|object|mesh|world|city|room|character|corridor|building|house|vehicle|car|robot|tree|asset)/i.test(
        fn
      ) &&
      !isExcluded(fn)
  );
  if (modelBuilder) return modelBuilder;

  // 2. Any create*/build*/make*/generate* builder (skipping camera/sample/animation helpers)
  const genericBuilder = exportedFns.find(
    (fn) => /^(?:create|build|make|generate)/i.test(fn) && !isExcluded(fn)
  );
  if (genericBuilder) return genericBuilder;

  // 3. Fallback to first non-helper exported function
  const nonHelper = exportedFns.find((fn) => !isExcluded(fn));
  return nonHelper ?? exportedFns[0] ?? null;
}

/**
 * Transpiles a standalone Three.js TypeScript (`.ts`) module or script to clean
 * sandbox-ready JavaScript using Sucrase (handling full TS syntax including
 * interfaces, types, generics, class fields, enums, `as const`, `satisfies`,
 * multi-line object type annotations, and non-null assertions), strips ES
 * module imports/exports safely, extracts optional `keyframesData`,
 * `cameraKeyframesData`, and `animationFps`, and auto-invokes the exported
 * model/scene builder when no top-level `return` exists.
 */
export function prepareThreeJsTypeScript(source: string): PreparedTsModule {
  const keyframes = extractKeyframesFromSource(source);
  const cameraKeyframes = extractCameraKeyframesFromSource(source);
  const skyPatch = extractSkyConfigFromSource(source);
  const fps = extractFpsFromSource(source);
  const sceneTypedFns = detectSceneTypedFunctions(source);

  // 1. Strip ALL TypeScript syntax accurately via Sucrase (zero regex edge-cases)
  const transpiled = sucraseTransform(source, {
    transforms: ['typescript'],
    disableESTransforms: true,
    keepUnusedImports: false,
  }).code;

  // 2. Mask strings and comments so import/export rewrites never touch comments or text literals
  const { masked, tokens } = maskStringsAndComments(transpiled);
  let code = masked;

  // 3. Strip ES import statements (single or multi-line, side-effect or named)
  code = code.replace(
    /(?:^|\n)[ \t]*import\s+(?:[\s\S]*?\s+from\s+)?__TL_STR_\d+__\s*;?/g,
    '\n'
  );

  // 4. Track exported builder functions and rewrite export keywords
  let defaultFnName: string | null = null;
  const exportedFns: string[] = [];

  code = code.replace(
    /\bexport\s+default\s+(?:async\s+)?function\s*([A-Za-z_$][\w$]*)?/g,
    (_, fnName: string | undefined) => {
      const name = fnName && fnName.length > 0 ? fnName : '__tlDefaultExport';
      defaultFnName = name;
      return `function ${name}`;
    }
  );

  code = code.replace(
    /\bexport\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g,
    (_, fnName: string) => {
      exportedFns.push(fnName);
      return `function ${fnName}`;
    }
  );

  code = code.replace(
    /\bexport\s+const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>|function\b)/g,
    (full, name: string) => {
      exportedFns.push(name);
      return full.replace(/^export\s+/, '');
    }
  );

  // Strip `export { ... };`, `export default <expr>`, and remaining `export ` declarations
  code = code.replace(/(?:^|\n)[ \t]*export\s*\{[^}]*\}\s*;?/g, '\n');
  code = code.replace(/\bexport\s+default\s+/g, 'return ');
  code = code.replace(/\bexport\s+(?=(?:const|let|var|class|async|function)\b)/g, '');

  // 5. Restore original strings and comments
  let finalCode = unmaskStringsAndComments(code, tokens).trim();

  // 6. Auto-invoke exported scene/model builder function if no top-level return exists
  let entryFunction: string | null = null;
  if (!hasTopLevelReturn(code)) {
    entryFunction = pickEntryFunction(defaultFnName, exportedFns, sceneTypedFns);
    if (entryFunction) {
      finalCode = `${finalCode}\n\nif (typeof ${entryFunction} === 'function') {\n  return ${entryFunction}();\n}`;
    } else {
      // Fallback: if the file declared a top-level `scene`, `group`, or `root` variable, return it
      const topVarMatch = /\b(?:const|let|var)\s+(scene|group|root)\s*=\s*new\s+THREE\.(?:Scene|Group)\b/.exec(
        code
      );
      if (topVarMatch) {
        finalCode = `${finalCode}\n\nreturn ${topVarMatch[1]};`;
      }
    }
  }

  return {
    code: finalCode,
    keyframes,
    cameraKeyframes,
    ...(skyPatch ? { skyPatch } : {}),
    fps,
    entryFunction,
  };
}
