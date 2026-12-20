import * as THREE from 'three';
import { initializeCanvas, readPsd, type Layer } from 'ag-psd';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

// ============================================================
// 1. PHOTOSHOP PSD (.psd) — LAYER & COMPOSITE READER + PNG CONVERSION
// ============================================================

export interface PSDLayerSummary {
  name: string;
  hidden: boolean;
  opacity: number;
  blendMode: string;
  hasChildren: boolean;
  width: number;
  height: number;
}

export interface ParsedPSDResult {
  filename: string;
  width: number;
  height: number;
  colorMode: number;
  bitsPerChannel: number;
  layers: PSDLayerSummary[];
  compositePngDataUrl: string | null;
  compositeRgba?: Uint8ClampedArray;
  warnings: string[];
}

function summarizeLayers(layers: Layer[] | undefined, out: PSDLayerSummary[], depth = 0): void {
  if (!layers) return;
  for (const l of layers) {
    out.push({
      name: `${'  '.repeat(depth)}${l.name ?? 'Layer'}`,
      hidden: Boolean(l.hidden),
      opacity: typeof l.opacity === 'number' ? Math.round(l.opacity * 100) / 100 : 1,
      blendMode: l.blendMode ?? 'normal',
      hasChildren: Boolean(l.children && l.children.length > 0),
      width: l.right !== undefined && l.left !== undefined ? Math.max(0, l.right - l.left) : 0,
      height: l.bottom !== undefined && l.top !== undefined ? Math.max(0, l.bottom - l.top) : 0,
    });
    if (l.children) summarizeLayers(l.children, out, depth + 1);
  }
}

let headlessCanvasReady = false;
function ensureHeadlessCanvasForAgPsd(): void {
  if (headlessCanvasReady || (typeof document !== 'undefined' && typeof document.createElement === 'function')) {
    return;
  }
  initializeCanvas(
    (w, h) => ({ width: w, height: h, getContext: () => null } as unknown as HTMLCanvasElement),
    (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) } as unknown as ImageData)
  );
  headlessCanvasReady = true;
}

export function parsePSDBuffer(buffer: ArrayBuffer, filename: string): ParsedPSDResult {
  const warnings: string[] = [];
  const hasDomCanvas = typeof document !== 'undefined' && typeof document.createElement === 'function';
  if (!hasDomCanvas) ensureHeadlessCanvasForAgPsd();

  const psd = readPsd(buffer, {
    skipLayerImageData: true,
    skipCompositeImageData: false,
    skipThumbnail: true,
    useImageData: !hasDomCanvas,
  });

  const layers: PSDLayerSummary[] = [];
  summarizeLayers(psd.children, layers);

  let compositePngDataUrl: string | null = null;
  let compositeRgba: Uint8ClampedArray | undefined;

  if (hasDomCanvas && psd.canvas && typeof (psd.canvas as HTMLCanvasElement).toDataURL === 'function') {
    compositePngDataUrl = (psd.canvas as HTMLCanvasElement).toDataURL('image/png');
  } else if (psd.imageData?.data) {
    const raw = psd.imageData.data;
    if (raw instanceof Uint8ClampedArray) {
      compositeRgba = raw;
    } else {
      const conv = new Uint8ClampedArray(raw.length);
      for (let i = 0; i < raw.length; i++) {
        conv[i] =
          raw instanceof Uint16Array
            ? Math.round((raw[i] / 65535) * 255)
            : Math.round(Math.max(0, Math.min(1, raw[i])) * 255);
      }
      compositeRgba = conv;
    }
    if (hasDomCanvas) {
      const canvas = document.createElement('canvas');
      canvas.width = psd.width;
      canvas.height = psd.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const img = ctx.createImageData(psd.width, psd.height);
        img.data.set(compositeRgba);
        ctx.putImageData(img, 0, 0);
        compositePngDataUrl = canvas.toDataURL('image/png');
      }
    }
  } else {
    warnings.push(
      'PSD faylında hazır kompozisiya şəkli (Maximize Compatibility) tapılmadı — Photoshop-da "Maximize Compatibility" aktivləşdirərək saxlayın.'
    );
  }

  if (psd.bitsPerChannel && psd.bitsPerChannel > 8) {
    warnings.push(`PSD ${psd.bitsPerChannel}-bit rəng dərinliyinə malikdir — PNG tekstura üçün 8-bitə endirildi.`);
  }
  if (psd.colorMode && psd.colorMode !== 3) {
    warnings.push('PSD RGB rejimində deyil (məs. CMYK/Grayscale) — rənglər 3D materialda fərqlənə bilər.');
  }
  if (layers.some((l) => l.blendMode !== 'normal')) {
    warnings.push('Bəzi PSD layer blend rejimləri və effektləri tək PNG teksturaya birləşdirildi.');
  }

  return {
    filename,
    width: psd.width,
    height: psd.height,
    colorMode: psd.colorMode ?? 3,
    bitsPerChannel: psd.bitsPerChannel ?? 8,
    layers,
    compositePngDataUrl,
    compositeRgba,
    warnings,
  };
}

// ============================================================
// 2. PNG / JPG / JPEG — IMAGE TEXTURE IMPORT & EXPORT
// ============================================================

export interface ImageTextureInfo {
  name: string;
  format: 'png' | 'jpg';
  mime: 'image/png' | 'image/jpeg';
  width: number;
  height: number;
  dataUrl: string;
  sizeBytes: number;
}

export function detectImageFormatFromBytes(buffer: ArrayBuffer): 'png' | 'jpg' | null {
  const b = new Uint8Array(buffer.slice(0, 8));
  if (b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return 'png';
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return 'jpg';
  }
  return null;
}

export function readImageTextureFile(file: File): Promise<ImageTextureInfo> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const isPng = file.name.toLowerCase().endsWith('.png') || file.type === 'image/png';
      const img = new Image();
      img.onload = () => {
        resolve({
          name: file.name,
          format: isPng ? 'png' : 'jpg',
          mime: isPng ? 'image/png' : 'image/jpeg',
          width: img.naturalWidth,
          height: img.naturalHeight,
          dataUrl,
          sizeBytes: file.size,
        });
      };
      img.onerror = () => reject(new Error('Şəkil faylı oxunmadı.'));
      img.src = dataUrl;
    };
    reader.onerror = () => reject(new Error('Fayl oxuma xətası.'));
    reader.readAsDataURL(file);
  });
}

export function convertDataUrlToTextureFormat(
  dataUrl: string,
  target: 'png' | 'jpg',
  quality = 0.92
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 512;
      canvas.height = img.naturalHeight || 512;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('Canvas konteksti yaradılmadı.'));
      if (target === 'jpg') {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0);
      resolve(canvas.toDataURL(target === 'png' ? 'image/png' : 'image/jpeg', quality));
    };
    img.onerror = () => reject(new Error('Tekstura konversiyası alınmadı.'));
    img.src = dataUrl;
  });
}

// ============================================================
// 3. RADIANCE HDR (.hdr) — ENVIRONMENT MAP IMPORT (HDRLoader)
// ============================================================

export interface ParsedHDRResult {
  texture: THREE.DataTexture;
  width: number;
  height: number;
  isValidHeader: boolean;
  minLuminance: number;
  maxLuminance: number;
  warnings: string[];
}

export function hasValidHDRHeader(buffer: ArrayBuffer): boolean {
  const head = new TextDecoder('ascii').decode(buffer.slice(0, Math.min(32, buffer.byteLength)));
  return head.startsWith('#?RADIANCE') || head.startsWith('#?RGBE');
}

export function parseHDRBuffer(buffer: ArrayBuffer): ParsedHDRResult {
  const warnings: string[] = [];
  const valid = hasValidHDRHeader(buffer);
  if (!valid) {
    throw new Error('Etibarsız HDR faylı (#?RADIANCE və ya #?RGBE başlığı tapılmadı).');
  }

  const loader = new HDRLoader();
  loader.setDataType(THREE.FloatType);
  const parsed = loader.parse(buffer);
  const tex = new THREE.DataTexture(
    parsed.data,
    parsed.width,
    parsed.height,
    THREE.RGBAFormat,
    THREE.FloatType
  );
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.needsUpdate = true;

  let minLum = Infinity;
  let maxLum = 0;
  const arr = parsed.data as Float32Array;
  const step = Math.max(4, Math.floor(arr.length / 4 / 2000) * 4);
  for (let i = 0; i + 2 < arr.length; i += step) {
    const lum = 0.2126 * arr[i] + 0.7152 * arr[i + 1] + 0.0722 * arr[i + 2];
    if (Number.isFinite(lum)) {
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;
    }
  }
  if (!Number.isFinite(minLum)) minLum = 0;

  return {
    texture: tex,
    width: parsed.width ?? 0,
    height: parsed.height ?? 0,
    isValidHeader: valid,
    minLuminance: Math.round(minLum * 1000) / 1000,
    maxLuminance: Math.round(maxLum * 1000) / 1000,
    warnings,
  };
}

/**
 * Creates a small valid uncompressed Radiance RGBE .hdr buffer (useful for unit tests).
 */
export function createSyntheticHDRBuffer(width = 4, height = 2): ArrayBuffer {
  const header = `#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`;
  const headerBytes = new TextEncoder().encode(header);
  // Write raw uncompressed RGBE pixels (4 bytes per pixel; HDRLoader accepts raw when width < 8 or non-RLE)
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      pixels[idx] = 180;     // R mantissa
      pixels[idx + 1] = 160; // G mantissa
      pixels[idx + 2] = 140; // B mantissa
      pixels[idx + 3] = 128 + y; // exponent (brighter top row)
    }
  }
  const out = new Uint8Array(headerBytes.byteLength + pixels.byteLength);
  out.set(headerBytes, 0);
  out.set(pixels, headerBytes.byteLength);
  return out.buffer;
}
