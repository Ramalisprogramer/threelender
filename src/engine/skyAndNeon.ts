import * as THREE from 'three';
import type { SkyPresetId, SkySourceMode, WorldSettings } from '../types/studio';

export type CanonicalSkyPresetId =
  | 'clear_day'
  | 'golden_sunset'
  | 'starry_night'
  | 'cyber_dusk'
  | 'overcast'
  | 'deep_space';

export interface SkyPresetPalette {
  id: CanonicalSkyPresetId;
  label: string;
  zenith: string;
  midSky: string;
  horizon: string;
  sunDir: [number, number, number];
  sunColor: string;
  haloColor: string;
  cloudDark: string;
  cloudLit: string;
  cloudOpacity: number;
  starIntensity: number;
  horizonGlowColor: string;
  horizonGlowIntensity: number;
}

export const SKY_PRESETS: Record<CanonicalSkyPresetId, SkyPresetPalette> = {
  clear_day: {
    id: 'clear_day',
    label: 'Clear Day',
    zenith: '#1e57a8',
    midSky: '#5ca0e3',
    horizon: '#c8e4fb',
    sunDir: [0.48, 0.68, 0.38],
    sunColor: '#fffde8',
    haloColor: '#b8dcff',
    cloudDark: '#9cb6d1',
    cloudLit: '#ffffff',
    cloudOpacity: 0.54,
    starIntensity: 0.0,
    horizonGlowColor: '#e8f4ff',
    horizonGlowIntensity: 0.2,
  },
  golden_sunset: {
    id: 'golden_sunset',
    label: 'Golden Sunset',
    zenith: '#182442',
    midSky: '#7d3a4b',
    horizon: '#e87a38',
    sunDir: [0.55, 0.16, -0.62],
    sunColor: '#fff2cc',
    haloColor: '#ff944d',
    cloudDark: '#3b2434',
    cloudLit: '#ffad66',
    cloudOpacity: 0.58,
    starIntensity: 0.12,
    horizonGlowColor: '#ff6a1a',
    horizonGlowIntensity: 0.48,
  },
  starry_night: {
    id: 'starry_night',
    label: 'Starry Night',
    zenith: '#060c1a',
    midSky: '#122642',
    horizon: '#1e3e60',
    sunDir: [0.42, 0.48, 0.45],
    sunColor: '#e2f1ff',
    haloColor: '#5688ba',
    cloudDark: '#0b1424',
    cloudLit: '#2d4d70',
    cloudOpacity: 0.55,
    starIntensity: 0.88,
    horizonGlowColor: '#ff7b24',
    horizonGlowIntensity: 0.32,
  },
  cyber_dusk: {
    id: 'cyber_dusk',
    label: 'Cyber Dusk',
    zenith: '#09061a',
    midSky: '#1c1238',
    horizon: '#351c54',
    sunDir: [-0.35, 0.32, -0.58],
    sunColor: '#f5d0fe',
    haloColor: '#a855f7',
    cloudDark: '#100a24',
    cloudLit: '#4c1d95',
    cloudOpacity: 0.62,
    starIntensity: 0.85,
    horizonGlowColor: '#06b6d4',
    horizonGlowIntensity: 0.52,
  },
  overcast: {
    id: 'overcast',
    label: 'Overcast',
    zenith: '#4b5563',
    midSky: '#6b7280',
    horizon: '#9ca3af',
    sunDir: [0.25, 0.72, 0.35],
    sunColor: '#e5e7eb',
    haloColor: '#cbd5e1',
    cloudDark: '#4b5563',
    cloudLit: '#d1d5db',
    cloudOpacity: 0.78,
    starIntensity: 0.0,
    horizonGlowColor: '#cbd5e1',
    horizonGlowIntensity: 0.16,
  },
  deep_space: {
    id: 'deep_space',
    label: 'Deep Space',
    zenith: '#02040a',
    midSky: '#060b18',
    horizon: '#0d152b',
    sunDir: [-0.5, 0.45, 0.4],
    sunColor: '#c7d2fe',
    haloColor: '#4f46e5',
    cloudDark: '#070a18',
    cloudLit: '#312e81',
    cloudOpacity: 0.22,
    starIntensity: 1.0,
    horizonGlowColor: '#6366f1',
    horizonGlowIntensity: 0.22,
  },
};

export function resolveSkyPreset(preset?: SkyPresetId): CanonicalSkyPresetId {
  switch (preset) {
    case 'blacksite':
    case 'starry_night':
      return 'starry_night';
    case 'cyberpunk':
    case 'cyber_dusk':
      return 'cyber_dusk';
    case 'sunset':
    case 'golden_sunset':
      return 'golden_sunset';
    case 'daylight':
    case 'clear_day':
      return 'clear_day';
    case 'overcast':
      return 'overcast';
    case 'deep_space':
      return 'deep_space';
    default:
      return 'clear_day';
  }
}

export interface ProceduralSkyDome {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  applyWorld: (world: WorldSettings, onTextureLoaded?: () => void) => void;
  setCustomHdrTexture: (tex: THREE.Texture | null) => void;
  setTime: (timeSec: number) => void;
  dispose: () => void;
}

/**
 * Universal Sky Dome supporting BOTH built-in procedural templates (Clear Day,
 * Golden Sunset, Starry Night, Cyber Dusk, Overcast, Deep Space) AND user-imported
 * custom 360° equirectangular sky images (.png/.jpg/.webp/.hdr) with 360° rotation
 * and brightness control.
 */
export function createProceduralSkyDome(): ProceduralSkyDome {
  const geometry = new THREE.SphereGeometry(185, 40, 26);
  const defaultP = SKY_PRESETS.clear_day;

  const proceduralMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    toneMapped: true,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(...defaultP.sunDir).normalize() },
      uZenith: { value: new THREE.Color(defaultP.zenith) },
      uMidSky: { value: new THREE.Color(defaultP.midSky) },
      uHorizon: { value: new THREE.Color(defaultP.horizon) },
      uSunColor: { value: new THREE.Color(defaultP.sunColor) },
      uHaloColor: { value: new THREE.Color(defaultP.haloColor) },
      uCloudDark: { value: new THREE.Color(defaultP.cloudDark) },
      uCloudLit: { value: new THREE.Color(defaultP.cloudLit) },
      uCloudOpacity: { value: defaultP.cloudOpacity },
      uStarIntensity: { value: defaultP.starIntensity },
      uHorizonGlowColor: { value: new THREE.Color(defaultP.horizonGlowColor) },
      uHorizonGlowIntensity: { value: defaultP.horizonGlowIntensity },
      uBrightness: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocalDir;
      void main() {
        vLocalDir = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vLocalDir;
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uZenith;
      uniform vec3 uMidSky;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      uniform vec3 uHaloColor;
      uniform vec3 uCloudDark;
      uniform vec3 uCloudLit;
      uniform float uCloudOpacity;
      uniform float uStarIntensity;
      uniform vec3 uHorizonGlowColor;
      uniform float uHorizonGlowIntensity;
      uniform float uBrightness;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec3 d = normalize(vLocalDir);
        float h = clamp(d.y, 0.0, 1.0);

        // 3-stop Rayleigh atmospheric gradient
        vec3 col = mix(uHorizon, uMidSky, smoothstep(0.0, 0.28, h));
        col = mix(col, uZenith, smoothstep(0.20, 0.86, h));

        // Ground hemisphere smooth dark fade below horizon
        if (d.y < 0.0) {
          col = mix(uHorizon * 0.72, uZenith * 0.45, smoothstep(0.0, -0.45, d.y));
        }

        // Crisp pinpoint procedural night starfield (round spherical-coord stars)
        if (uStarIntensity > 0.01 && d.y > 0.05) {
          vec2 sphereUv = vec2(atan(d.z, d.x) * 38.0, asin(clamp(d.y, -1.0, 1.0)) * 76.0);
          vec2 cell = floor(sphereUv);
          vec2 local = fract(sphereUv) - 0.5;
          float rnd = hash21(cell);
          if (rnd > 0.968) {
            vec2 jitter = (vec2(hash21(cell + 13.7), hash21(cell + 29.1)) - 0.5) * 0.55;
            float dist = length(local - jitter);
            float starDot = smoothstep(0.16, 0.02, dist);
            float twinkle = 0.65 + 0.35 * sin(uTime * 2.2 + rnd * 90.0);
            float starVis = smoothstep(0.06, 0.32, d.y) * uStarIntensity * twinkle * starDot;
            col += vec3(0.75, 0.88, 1.0) * starVis * 0.78;
          }
        }

        // Mie sun / moon halo and celestial disc
        vec3 sDir = normalize(uSunDir);
        float sunDot = max(0.0, dot(d, sDir));
        col += uHaloColor * pow(sunDot, 12.0) * 0.40;
        col += uSunColor * pow(sunDot, 220.0) * 0.92;

        // Multi-octave drifting atmospheric clouds
        if (d.y > 0.025 && uCloudOpacity > 0.01) {
          vec2 cloudUv = d.xz / (d.y + 0.20) * 1.3 + vec2(uTime * 0.016, uTime * 0.008);
          float c1 = noise2(cloudUv * 2.1);
          float c2 = noise2(cloudUv * 4.7 + 7.3);
          float c3 = noise2(cloudUv * 9.2 - 3.1);
          float cloudVal = c1 * 0.58 + c2 * 0.29 + c3 * 0.13;
          float cloudMask = smoothstep(0.45, 0.82, cloudVal) * smoothstep(0.025, 0.24, d.y);
          vec3 cloudCol = mix(uCloudDark, uCloudLit, pow(sunDot, 3.0) * 0.85 + 0.15);
          col = mix(col, cloudCol, cloudMask * uCloudOpacity);
        }

        // Subtle atmospheric horizon glow
        float azGlow = sin(atan(d.z, d.x) * 6.0 + 0.8) * 0.5 + 0.5;
        float horizMask = exp(-abs(d.y) * 15.0);
        col += uHorizonGlowColor * (0.45 + 0.55 * azGlow) * horizMask * uHorizonGlowIntensity;

        gl_FragColor = vec4(col * uBrightness, 1.0);
      }
    `,
  });

  // Dedicated material for custom user-imported 360° sky images & HDR panoramas
  const customImageMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffffff'),
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    toneMapped: true,
  });

  const mesh = new THREE.Mesh<THREE.SphereGeometry, THREE.Material>(geometry, proceduralMat);
  mesh.name = '__threelender_sky_dome__';
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  mesh.visible = false;

  let loadedUrl: string | null = null;
  let loadedImageTex: THREE.Texture | null = null;
  let customHdrTex: THREE.Texture | null = null;

  const setCustomHdrTexture = (tex: THREE.Texture | null) => {
    customHdrTex = tex;
    if (tex) {
      customImageMat.map = tex;
      customImageMat.needsUpdate = true;
    }
  };

  const applyWorld = (world: WorldSettings, onTextureLoaded?: () => void) => {
    const enabled = Boolean(world.skyEnabled);
    mesh.visible = enabled;
    if (!enabled) return;

    const rotDeg = typeof world.skyRotation === 'number' && Number.isFinite(world.skyRotation) ? world.skyRotation : 0;
    mesh.rotation.y = THREE.MathUtils.degToRad(rotDeg);

    const brightness =
      typeof world.skyBrightness === 'number' && Number.isFinite(world.skyBrightness)
        ? Math.max(0.15, Math.min(2.5, world.skyBrightness))
        : 1.0;

    const isCustomMode =
      world.skyMode === 'custom_image' ||
      world.skyPreset === 'custom_image' ||
      Boolean(world.skyImageDataUrl && world.skyMode !== 'preset');

    if (isCustomMode && (world.skyImageDataUrl || customHdrTex)) {
      if (world.skyImageDataUrl) {
        if (loadedUrl !== world.skyImageDataUrl) {
          loadedImageTex?.dispose();
          loadedUrl = world.skyImageDataUrl;
          const loader = new THREE.TextureLoader();
          loadedImageTex = loader.load(world.skyImageDataUrl, () => {
            customImageMat.needsUpdate = true;
            onTextureLoaded?.();
          });
          loadedImageTex.colorSpace = THREE.SRGBColorSpace;
          loadedImageTex.mapping = THREE.EquirectangularReflectionMapping;
          loadedImageTex.wrapS = THREE.RepeatWrapping;
          loadedImageTex.wrapT = THREE.ClampToEdgeWrapping;
        }
        customImageMat.map = loadedImageTex;
      } else if (customHdrTex) {
        customImageMat.map = customHdrTex;
      }
      customImageMat.color.setRGB(brightness, brightness, brightness);
      customImageMat.needsUpdate = true;
      if (mesh.material !== customImageMat) {
        mesh.material = customImageMat;
      }
      return;
    }

    if (mesh.material !== proceduralMat) {
      mesh.material = proceduralMat;
    }

    const presetKey = resolveSkyPreset(world.skyPreset);
    const p = SKY_PRESETS[presetKey];
    const zenithHex = world.skyZenithColor || p.zenith;
    const horizonHex = world.skyHorizonColor || p.horizon;

    const zCol = new THREE.Color(zenithHex);
    const hCol = new THREE.Color(horizonHex);
    const midCol =
      world.skyZenithColor || world.skyHorizonColor
        ? zCol.clone().lerp(hCol, 0.48)
        : new THREE.Color(p.midSky);

    proceduralMat.uniforms.uZenith.value.copy(zCol);
    proceduralMat.uniforms.uMidSky.value.copy(midCol);
    proceduralMat.uniforms.uHorizon.value.copy(hCol);
    proceduralMat.uniforms.uSunDir.value.set(...p.sunDir).normalize();
    proceduralMat.uniforms.uSunColor.value.set(p.sunColor);
    proceduralMat.uniforms.uHaloColor.value.set(p.haloColor);
    proceduralMat.uniforms.uCloudDark.value.set(p.cloudDark);
    proceduralMat.uniforms.uCloudLit.value.set(p.cloudLit);
    proceduralMat.uniforms.uCloudOpacity.value =
      typeof world.skyCloudOpacity === 'number' ? world.skyCloudOpacity : p.cloudOpacity;
    proceduralMat.uniforms.uStarIntensity.value =
      typeof world.skyStarIntensity === 'number' ? world.skyStarIntensity : p.starIntensity;
    proceduralMat.uniforms.uHorizonGlowColor.value.set(p.horizonGlowColor);
    proceduralMat.uniforms.uHorizonGlowIntensity.value = p.horizonGlowIntensity;
    proceduralMat.uniforms.uBrightness.value = brightness;
  };

  const setTime = (timeSec: number) => {
    proceduralMat.uniforms.uTime.value = timeSec;
  };

  const dispose = () => {
    geometry.dispose();
    proceduralMat.dispose();
    customImageMat.dispose();
    loadedImageTex?.dispose();
  };

  return { mesh, material: proceduralMat, applyWorld, setCustomHdrTexture, setTime, dispose };
}

/**
 * Enhances a MeshStandardMaterial into a crisp physical Neon Glass Tube shader:
 * bright luminous core along view center, vivid saturated neon hue along curved
 * edges and silhouette, and soft HDR compression so it glows cleanly without
 * blowing out into a flat white blob or screen-wide fog cloud.
 */
export function applyNeonMaterialShader(
  mat: THREE.MeshStandardMaterial,
  neonColor: THREE.Color,
  intensityUniform: { value: number }
): void {
  const colorUniform = { value: neonColor.clone() };
  mat.userData.neonIntensityUniform = intensityUniform;
  mat.userData.neonColorUniform = colorUniform;
  mat.customProgramCacheKey = () => 'threelender_neon_tube_v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNeonColor = colorUniform;
    shader.uniforms.uNeonIntensity = intensityUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vNeonWorldPos;
        varying vec3 vNeonWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vNeonWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vNeonWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vNeonWorldPos;
        varying vec3 vNeonWorldNormal;
        uniform vec3 uNeonColor;
        uniform float uNeonIntensity;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 neonV = normalize(cameraPosition - vNeonWorldPos);
        float neonNdotV = clamp(abs(dot(normalize(vNeonWorldNormal), neonV)), 0.0, 1.0);
        float neonCore = pow(neonNdotV, 2.4);
        float neonRim = pow(1.0 - neonNdotV, 1.5);
        float neonEff = uNeonIntensity <= 1.2
          ? max(0.0, uNeonIntensity)
          : 1.2 + log2(1.0 + (uNeonIntensity - 1.2) * 0.85) * 0.78;
        vec3 neonCol = mix(uNeonColor * 0.96, mix(uNeonColor, vec3(1.0), 0.22), neonCore);
        totalEmissiveRadiance = neonCol * neonEff * (0.98 + 0.36 * neonCore) + uNeonColor * neonRim * neonEff * 0.42;`
      );
  };
}

/**
 * Enhances a MeshStandardMaterial with animated Fresnel rim + horizontal scanlines
 * for per-object Hologram luminous mode.
 */
export function applyHologramMaterialShader(
  mat: THREE.MeshStandardMaterial,
  timeUniform: { value: number }
): void {
  mat.customProgramCacheKey = () => 'threelender_hologram_v2';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHoloTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vHoloWorldPos;
        varying vec3 vHoloWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vHoloWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vHoloWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vHoloWorldPos;
        varying vec3 vHoloWorldNormal;
        uniform float uHoloTime;`
      )
      .replace(
        '#include <dithering_fragment>',
        `vec3 holoV = normalize(cameraPosition - vHoloWorldPos);
        float holoRim = pow(1.0 - clamp(abs(dot(normalize(vHoloWorldNormal), holoV)), 0.0, 1.0), 2.0);
        float holoScan = 0.70 + 0.30 * sin(vHoloWorldPos.y * 46.0 - uHoloTime * 5.0);
        gl_FragColor.rgb = gl_FragColor.rgb * holoScan * (0.72 + 0.95 * holoRim);
        gl_FragColor.a = clamp(gl_FragColor.a * (0.48 + 0.72 * holoRim) * holoScan, 0.12, 0.92);
        #include <dithering_fragment>`
      );
  };
}

export interface SerializedSkyConfig {
  skyEnabled: boolean;
  skyMode: SkySourceMode;
  skyPreset: SkyPresetId;
  skyZenithColor?: string;
  skyHorizonColor?: string;
  skyCloudOpacity?: number;
  skyStarIntensity?: number;
  skyRotation?: number;
  skyBrightness?: number;
  skyImageName?: string;
  skyImageDataUrl?: string;
}

/**
 * Extracts a clean, serializable Skybox / Custom Skybox snapshot from WorldSettings.
 */
export function extractSkyConfigFromWorld(world?: WorldSettings): SerializedSkyConfig | null {
  if (!world || !world.skyEnabled) return null;
  const isCustom =
    world.skyMode === 'custom_image' ||
    world.skyPreset === 'custom_image' ||
    Boolean(world.skyImageDataUrl && world.skyMode !== 'preset');
  const presetKey = resolveSkyPreset(world.skyPreset);
  const p = SKY_PRESETS[presetKey];
  return {
    skyEnabled: true,
    skyMode: isCustom ? 'custom_image' : 'preset',
    skyPreset: isCustom ? 'custom_image' : presetKey,
    skyZenithColor: world.skyZenithColor ?? p.zenith,
    skyHorizonColor: world.skyHorizonColor ?? p.horizon,
    skyCloudOpacity:
      typeof world.skyCloudOpacity === 'number' ? world.skyCloudOpacity : p.cloudOpacity,
    skyStarIntensity:
      typeof world.skyStarIntensity === 'number' ? world.skyStarIntensity : p.starIntensity,
    skyRotation: typeof world.skyRotation === 'number' ? world.skyRotation : 0,
    skyBrightness: typeof world.skyBrightness === 'number' ? world.skyBrightness : 1.0,
    ...(isCustom && world.skyImageName ? { skyImageName: world.skyImageName } : {}),
    ...(isCustom && world.skyImageDataUrl ? { skyImageDataUrl: world.skyImageDataUrl } : {}),
  };
}

/**
 * Generates standalone Three.js JS/TS code for Threelender's Sky Dome (both procedural
 * templates and user-imported Custom Skybox 360° images), plus `export const skyConfig`
 * so re-importing the exported module back into Threelender restores the exact Skybox.
 */
export function buildSkyExportCode(
  format: 'js' | 'ts',
  world?: WorldSettings,
  compact = false
): { declarations: string[]; sceneLines: string[] } {
  const cfg = extractSkyConfigFromWorld(world);
  if (!cfg) return { declarations: [], sceneLines: [] };

  const isTs = format === 'ts';
  const ind = compact ? '' : '  ';
  const typeAnn = isTs
    ? ': { skyEnabled: boolean; skyMode: string; skyPreset: string; skyZenithColor?: string; skyHorizonColor?: string; skyCloudOpacity?: number; skyStarIntensity?: number; skyRotation?: number; skyBrightness?: number; skyImageName?: string; skyImageDataUrl?: string }'
    : '';
  const declarations = [`export const skyConfig${typeAnn} = ${JSON.stringify(cfg)};`];

  const rotRad = Number(THREE.MathUtils.degToRad(cfg.skyRotation ?? 0).toFixed(5));
  const bright = Number(Math.max(0.15, Math.min(2.5, cfg.skyBrightness ?? 1.0)).toFixed(3));
  const sceneLines: string[] = [];

  if (cfg.skyMode === 'custom_image' && cfg.skyImageDataUrl) {
    const imgExpr = isTs ? 'skyConfig.skyImageDataUrl!' : 'skyConfig.skyImageDataUrl';
    sceneLines.push(
      `${ind}const _skyGeo=new THREE.SphereGeometry(185,40,26);` +
        `const _skyTex=(typeof document!=='undefined'&&typeof document.createElementNS==='function')?new THREE.TextureLoader().load(${imgExpr}):null;` +
        `if(_skyTex){_skyTex.colorSpace=THREE.SRGBColorSpace;_skyTex.mapping=THREE.EquirectangularReflectionMapping;}` +
        `const _skyMat=new THREE.MeshBasicMaterial({map:_skyTex,color:new THREE.Color(${bright},${bright},${bright}),side:THREE.BackSide,depthWrite:false,fog:false});` +
        `const _skyDome=new THREE.Mesh(_skyGeo,_skyMat);_skyDome.name='__threelender_sky_dome__';_skyDome.rotation.y=${rotRad};_skyDome.renderOrder=-100;scene.add(_skyDome);`
    );
    return { declarations, sceneLines };
  }

  const presetKey = resolveSkyPreset(cfg.skyPreset);
  const p = SKY_PRESETS[presetKey];
  const zHex = cfg.skyZenithColor || p.zenith;
  const hHex = cfg.skyHorizonColor || p.horizon;
  const midHex = `#${new THREE.Color(zHex).lerp(new THREE.Color(hHex), 0.48).getHexString()}`;
  const clouds = Number((cfg.skyCloudOpacity ?? p.cloudOpacity).toFixed(3));
  const stars = Number((cfg.skyStarIntensity ?? p.starIntensity).toFixed(3));
  const sunDir = new THREE.Vector3(...p.sunDir).normalize();

  const vert = `varying vec3 vD;void main(){vD=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`;
  const frag = `varying vec3 vD;uniform vec3 uZ,uM,uH,uSD,uSC,uHC,uCD,uCL,uHG;uniform float uCO,uSI,uHGI,uB;float h2(vec2 p){p=fract(p*vec2(127.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float n2(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f);return mix(mix(h2(i),h2(i+vec2(1,0)),u.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),u.x),u.y);}void main(){vec3 d=normalize(vD);float h=clamp(d.y,0.0,1.0);vec3 c=mix(uH,uM,smoothstep(0.0,0.28,h));c=mix(c,uZ,smoothstep(0.20,0.86,h));if(d.y<0.0)c=mix(uH*0.72,uZ*0.45,smoothstep(0.0,-0.45,d.y));if(uSI>0.01&&d.y>0.05){vec2 uv=vec2(atan(d.z,d.x)*38.0,asin(clamp(d.y,-1.0,1.0))*76.0);vec2 cl=floor(uv),lc=fract(uv)-0.5;float r=h2(cl);if(r>0.968){vec2 j=(vec2(h2(cl+13.7),h2(cl+29.1))-0.5)*0.55;c+=vec3(0.75,0.88,1.0)*smoothstep(0.06,0.32,d.y)*uSI*smoothstep(0.16,0.02,length(lc-j))*0.78;}}float sd=max(0.0,dot(d,normalize(uSD)));c+=uHC*pow(sd,12.0)*0.40+uSC*pow(sd,220.0)*0.92;if(d.y>0.025&&uCO>0.01){vec2 cu=d.xz/(d.y+0.20)*1.3;float cv=n2(cu*2.1)*0.58+n2(cu*4.7+7.3)*0.29+n2(cu*9.2-3.1)*0.13;c=mix(c,mix(uCD,uCL,pow(sd,3.0)*0.85+0.15),smoothstep(0.45,0.82,cv)*smoothstep(0.025,0.24,d.y)*uCO);}c+=uHG*(0.45+0.55*(sin(atan(d.z,d.x)*6.0+0.8)*0.5+0.5))*exp(-abs(d.y)*15.0)*uHGI;gl_FragColor=vec4(c*uB,1.0);}`;

  sceneLines.push(
    `${ind}const _skyMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:{` +
      `uZ:{value:new THREE.Color('${zHex}')},uM:{value:new THREE.Color('${midHex}')},uH:{value:new THREE.Color('${hHex}')},` +
      `uSD:{value:new THREE.Vector3(${sunDir.x.toFixed(4)},${sunDir.y.toFixed(4)},${sunDir.z.toFixed(4)})},` +
      `uSC:{value:new THREE.Color('${p.sunColor}')},uHC:{value:new THREE.Color('${p.haloColor}')},` +
      `uCD:{value:new THREE.Color('${p.cloudDark}')},uCL:{value:new THREE.Color('${p.cloudLit}')},` +
      `uHG:{value:new THREE.Color('${p.horizonGlowColor}')},uCO:{value:${clouds}},uSI:{value:${stars}},` +
      `uHGI:{value:${p.horizonGlowIntensity}},uB:{value:${bright}}},` +
      `vertexShader:${JSON.stringify(vert)},fragmentShader:${JSON.stringify(frag)}});` +
      `const _skyDome=new THREE.Mesh(new THREE.SphereGeometry(185,40,26),_skyMat);_skyDome.name='__threelender_sky_dome__';_skyDome.rotation.y=${rotRad};_skyDome.renderOrder=-100;scene.add(_skyDome);`
  );

  return { declarations, sceneLines };
}
