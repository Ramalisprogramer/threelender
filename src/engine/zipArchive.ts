import JSZip from 'jszip';
import * as THREE from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { TGALoader } from 'three/examples/jsm/loaders/TGALoader.js';
import {
  applyParsedMTLToObjects,
  exportSceneToOBJAndMTL,
  parse3DSBuffer,
  parseDXFText,
  parseMTLText,
} from './cadFormats';
import { convertObject3DToSceneObjects, sanitizeIdentifier } from './threejsConverter';
import { sanitizeFileStem } from '../i18n/outputFileName';
import { serializeScene } from './sceneModel';
import { buildCameraNodeForExport, buildSceneAnimationClip } from './animationExport';
import type { SceneDocument, SceneObjectData } from '../types/studio';

// ============================================================
// CONSTANTS & SECURITY LIMITS
// ============================================================

export interface ZipSecurityLimits {
  maxArchiveBytes: number;
  maxUncompressedTotalBytes: number;
  maxEntryUncompressedBytes: number;
  maxFileCount: number;
  maxCompressionRatio: number;
}

export const DEFAULT_ZIP_LIMITS: ZipSecurityLimits = {
  maxArchiveBytes: 250 * 1024 * 1024, // 250 MB compressed
  maxUncompressedTotalBytes: 500 * 1024 * 1024, // 500 MB total uncompressed
  maxEntryUncompressedBytes: 150 * 1024 * 1024, // 150 MB single file uncompressed
  maxFileCount: 5000,
  maxCompressionRatio: 100, // reject if ratio > 100:1 for entries > 1 MB
};

/** All 3D model extensions detected inside ZIP archives. */
export const ZIP_DETECTED_MODEL_EXTENSIONS = [
  '.obj',
  '.fbx',
  '.glb',
  '.gltf',
  '.stl',
  '.ply',
  '.3ds',
  '.dae',
  '.blend',
  '.dxf',
  '.c4d',
] as const;

/** Formats backed by a real parser/converter inside Threelender. */
export const ZIP_SUPPORTED_IMPORT_EXTENSIONS = [
  '.obj',
  '.fbx',
  '.glb',
  '.gltf',
  '.stl',
  '.ply',
  '.3ds',
  '.dae',
  '.dxf',
] as const;

/** Detected 3D model formats that cannot be parsed directly in browser. */
export const ZIP_UNSUPPORTED_MODEL_EXTENSIONS = ['.blend', '.c4d'] as const;

export const ZIP_MATERIAL_EXTENSIONS = ['.mtl'] as const;
export const ZIP_BUFFER_EXTENSIONS = ['.bin'] as const;
export const ZIP_TEXTURE_EXTENSIONS = [
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.tga',
  '.hdr',
  '.psd',
  '.bmp',
  '.gif',
  '.svg',
] as const;

/** Potentially executable extensions explicitly ignored/flagged (never auto-executed). */
const DANGEROUS_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.ps1',
  '.js',
  '.mjs',
  '.cjs',
  '.vbs',
  '.scr',
  '.dll',
  '.app',
  '.py',
]);

export const BLENDER_CONVERSION_GUIDE: string[] = [
  'Blender proqramında source/ qovluğundakı .blend faylını açın.',
  'Əgər teksturalar ayrı qovluqdadırsa, File → External Data → Find Missing Files seçib textures/ qovluğunu göstərin.',
  'File → Export → glTF 2.0 (.glb/.gltf) seçin (Format: glTF Binary (.glb) tövsiyə olunur).',
  'Export parametrlərində Include → Visible Objects, Data → Mesh → Apply Modifiers / UVs / Normals və Materials → Export seçili olsun.',
  'Yaranmış .glb faylını (və ya .gltf + textures/ qovluğunu ZIP halında) Threelender-ə sürükləyib atın.',
];

export const C4D_ZIP_CONVERSION_GUIDE: string[] = [
  'Cinema 4D proqramında .c4d faylını açın.',
  'File → Export → glTF 2.0 (.glb / .gltf) və ya FBX (*.fbx) seçin.',
  'Əldə edilən faylı (və varsa teksturaları ZIP arxivinə yığaraq) Threelender-ə idxal edin.',
];

// ============================================================
// ERROR & DATA TYPES
// ============================================================

export type ZipErrorCode =
  | 'CORRUPT'
  | 'EMPTY'
  | 'TOO_LARGE'
  | 'ZIP_BOMB'
  | 'TOO_MANY_FILES'
  | 'PATH_TRAVERSAL'
  | 'CANCELLED'
  | 'UNSUPPORTED'
  | 'PARSE_ERROR';

export class ZipImportError extends Error {
  readonly code: ZipErrorCode;
  constructor(code: ZipErrorCode, message: string) {
    super(message);
    this.name = 'ZipImportError';
    this.code = code;
  }
}

export type ZipEntryCategory =
  | 'model-supported'
  | 'model-unsupported'
  | 'material'
  | 'texture'
  | 'buffer'
  | 'project-json'
  | 'unsupported';

export interface ZipFileEntry {
  /** Normalized, sanitized full archive path (unique key, POSIX slashes). */
  fullPath: string;
  /** Original raw path inside the archive (for audit display only). */
  rawPath: string;
  /** Parent folder path without trailing slash ('' if at root). */
  dirPath: string;
  /** File basename including extension. */
  fileName: string;
  /** Lowercase file basename. */
  lowerName: string;
  /** Lowercase extension including dot (e.g. '.png'). */
  ext: string;
  /** Category detected from extension. */
  category: ZipEntryCategory;
  /** Compressed size from ZIP central directory metadata (if available). */
  compressedSize: number;
  /** Uncompressed size from ZIP central directory metadata (if available). */
  uncompressedSize: number;
  /** True when another entry in a different folder shares the same lowercase basename. */
  hasDuplicateName: boolean;
}

export interface ZipResourceReference {
  /** Original reference string found inside OBJ/MTL/GLTF/DAE/BLEND. */
  rawRef: string;
  /** Kind of resource. */
  kind: 'mtl' | 'texture' | 'normalMap' | 'buffer';
  /** Owner file inside archive (e.g. 'source/model.obj'). */
  sourcePath: string;
  /** Resolved archive path when matched cleanly. */
  resolvedPath?: string;
  /** Resolution strategy used. */
  matchMode: 'relative' | 'textures-folder' | 'basename-unique' | 'ambiguous' | 'missing';
  /** Candidate paths when ambiguous. */
  candidates?: string[];
}

export interface ZipModelInfo {
  fullPath: string;
  dirPath: string;
  fileName: string;
  ext: string;
  sizeBytes: number;
  supported: boolean;
  unsupportedReason?: string;
  conversionGuide?: string[];
  linkedMtlPaths: string[];
  linkedTexturePaths: string[];
  linkedBufferPaths: string[];
  missingResources: ZipResourceReference[];
  ambiguousResources: ZipResourceReference[];
  warnings: string[];
}

export interface ZipProgressEvent {
  percent: number;
  stage: string;
  currentFile?: string;
}

export interface ZipDuplicateGroup {
  fileName: string;
  paths: string[];
}

export interface ZipBlenderProjectInfo {
  detected: boolean;
  blendFiles: string[];
  hasSourceFolder: boolean;
  hasTexturesFolder: boolean;
  texturesInFolder: string[];
  guide: string[];
}

export interface ZipStats {
  totalFiles: number;
  totalFolders: number;
  totalCompressedBytes: number;
  totalUncompressedBytes: number;
  modelCount: number;
  supportedModelCount: number;
  unsupportedModelCount: number;
  textureCount: number;
  materialCount: number;
  bufferCount: number;
  unsupportedFileCount: number;
  missingResourceCount: number;
  duplicateNameCount: number;
}

export interface AnalyzedZipArchive {
  archiveName: string;
  archiveSizeBytes: number;
  zip: JSZip;
  entries: ZipFileEntry[];
  folders: string[];
  models: ZipModelInfo[];
  textures: ZipFileEntry[];
  materials: ZipFileEntry[];
  buffers: ZipFileEntry[];
  unsupportedFiles: ZipFileEntry[];
  missingResources: ZipResourceReference[];
  duplicateGroups: ZipDuplicateGroup[];
  securityWarnings: string[];
  blenderProject: ZipBlenderProjectInfo;
  stats: ZipStats;
  /** Quick lookup maps keyed by normalized lowercase path / basename. */
  entriesByLowerPath: Map<string, ZipFileEntry>;
  entriesByLowerName: Map<string, ZipFileEntry[]>;
  limits: ZipSecurityLimits;
}

export interface ZipImportModelResult {
  modelPath: string;
  fileName: string;
  format: string;
  status: 'imported' | 'unsupported' | 'failed';
  objectCount: number;
  linkedMtlPaths: string[];
  linkedTexturePaths: string[];
  missingResources: string[];
  warnings: string[];
  error?: string;
}

export interface ZipImportExecutionResult {
  objects: SceneObjectData[];
  modelResults: ZipImportModelResult[];
  skippedUnsupported: string[];
  totalImportedObjects: number;
  totalMissingResources: number;
  warnings: string[];
}

// ============================================================
// HELPERS: PATH SANITIZATION, SECURITY, FORMATTING
// ============================================================

export function formatBytesAz(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new ZipImportError('CANCELLED', 'ZIP idxal əməliyyatı istifadəçi tərəfindən ləğv edildi.');
  }
}

export function getExtension(path: string): string {
  const base = path.split('/').pop() ?? path;
  const dot = base.lastIndexOf('.');
  return dot >= 0 ? base.slice(dot).toLowerCase() : '';
}

export function getDirPath(normalizedPath: string): string {
  const idx = normalizedPath.lastIndexOf('/');
  return idx >= 0 ? normalizedPath.slice(0, idx) : '';
}

export function getBaseName(normalizedPath: string): string {
  const idx = normalizedPath.lastIndexOf('/');
  return idx >= 0 ? normalizedPath.slice(idx + 1) : normalizedPath;
}

export function isMacJunkPath(rawPath: string): boolean {
  const p = rawPath.replace(/\\/g, '/');
  return (
    p.startsWith('__MACOSX/') ||
    p.includes('/__MACOSX/') ||
    p.endsWith('.DS_Store') ||
    p.endsWith('/Thumbs.db') ||
    p === 'Thumbs.db'
  );
}

/**
 * Strictly validates and normalizes an archive entry path.
 * Blocks path traversal (`../`, `..\\`), URL-encoded traversal, null bytes,
 * absolute Unix paths (`/etc/...`), and Windows drive letters (`C:\...`).
 */
export function sanitizeArchivePath(rawPath: string): {
  safePath: string | null;
  rejectedReason?: string;
} {
  if (!rawPath || rawPath.includes('\0')) {
    return { safePath: null, rejectedReason: 'Null bayt və ya boş yol aşkarlandı' };
  }

  let decoded = rawPath;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    // Keep raw if not valid URI encoding
  }

  const slashPath = decoded.replace(/\\/g, '/');
  if (slashPath.startsWith('/') || /^[a-zA-Z]:/.test(slashPath)) {
    return { safePath: null, rejectedReason: `Mütləq yol bloklandı: ${rawPath}` };
  }

  const segments = slashPath.split('/');
  const resolved: string[] = [];
  for (const seg of segments) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      return { safePath: null, rejectedReason: `Path traversal (../) bloklandı: ${rawPath}` };
    }
    resolved.push(seg);
  }

  if (resolved.length === 0) {
    return { safePath: null, rejectedReason: 'Boş yol' };
  }

  return { safePath: resolved.join('/') };
}

/**
 * Resolves a relative resource reference (from OBJ/MTL/GLTF/DAE) against an owner's directory.
 * Returns null if the reference escapes archive root via excessive `../`.
 */
export function resolveRelativeArchivePath(ownerDir: string, refPath: string): string | null {
  if (!refPath) return null;
  let cleaned = refPath.trim().replace(/^["']|["']$/g, '');
  if (!cleaned || /^(https?:|data:|blob:)/i.test(cleaned)) return null;

  try {
    cleaned = decodeURIComponent(cleaned);
  } catch {
    // keep cleaned
  }

  // Strip query/hash fragments
  cleaned = cleaned.split(/[?#]/)[0].replace(/\\/g, '/');
  // Strip Windows drive prefix like C:/Users/... when someone exported absolute local paths
  const isAbsWin = /^[a-zA-Z]:\//.test(cleaned);
  if (isAbsWin || cleaned.startsWith('/')) {
    return null;
  }

  const baseParts = ownerDir ? ownerDir.split('/').filter(Boolean) : [];
  const refParts = cleaned.split('/');
  for (const part of refParts) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (baseParts.length === 0) return null;
      baseParts.pop();
    } else {
      baseParts.push(part);
    }
  }
  return baseParts.length > 0 ? baseParts.join('/') : null;
}

function classifyExtension(ext: string): ZipEntryCategory {
  if ((ZIP_SUPPORTED_IMPORT_EXTENSIONS as readonly string[]).includes(ext)) {
    return 'model-supported';
  }
  if ((ZIP_UNSUPPORTED_MODEL_EXTENSIONS as readonly string[]).includes(ext)) {
    return 'model-unsupported';
  }
  if ((ZIP_MATERIAL_EXTENSIONS as readonly string[]).includes(ext)) {
    return 'material';
  }
  if ((ZIP_TEXTURE_EXTENSIONS as readonly string[]).includes(ext)) {
    return 'texture';
  }
  if ((ZIP_BUFFER_EXTENSIONS as readonly string[]).includes(ext)) {
    return 'buffer';
  }
  if (ext === '.json') {
    return 'project-json';
  }
  return 'unsupported';
}

function getZipEntrySizes(obj: JSZip.JSZipObject): { compressed: number; uncompressed: number } {
  const internal = (obj as unknown as {
    _data?: { compressedSize?: number; uncompressedSize?: number };
  })._data;
  return {
    compressed: Math.max(0, Number(internal?.compressedSize) || 0),
    uncompressed: Math.max(0, Number(internal?.uncompressedSize) || 0),
  };
}

function getMimeForTexture(ext: string): string {
  switch (ext) {
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    case '.bmp':
      return 'image/bmp';
    case '.svg':
      return 'image/svg+xml';
    case '.tga':
      return 'image/x-targa';
    case '.hdr':
      return 'application/octet-stream';
    case '.psd':
      return 'image/vnd.adobe.photoshop';
    default:
      return 'application/octet-stream';
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  return `data:${mime};base64,${bytesToBase64(bytes)}`;
}

function dataUrlToUint8(dataUrl: string): { bytes: Uint8Array; mime: string; ext: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const b64 = match[2];
  let bytes: Uint8Array;
  if (typeof Buffer !== 'undefined') {
    bytes = new Uint8Array(Buffer.from(b64, 'base64'));
  } else {
    const bin = atob(b64);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  }
  const ext =
    mime.includes('jpeg') || mime.includes('jpg')
      ? '.jpg'
      : mime.includes('webp')
      ? '.webp'
      : mime.includes('gif')
      ? '.gif'
      : '.png';
  return { bytes, mime, ext };
}

/**
 * Safely reads an archive entry with runtime uncompressed size enforcement
 * so spoofed ZIP central directory headers cannot trigger memory exhaustion.
 */
async function safeReadEntryBytes(
  archive: AnalyzedZipArchive,
  entry: ZipFileEntry,
  signal?: AbortSignal
): Promise<Uint8Array> {
  checkAborted(signal);
  const obj = archive.zip.file(entry.rawPath);
  if (!obj) {
    throw new ZipImportError('PARSE_ERROR', `Arxiv daxilində fayl tapılmadı: ${entry.fullPath}`);
  }
  const bytes = await obj.async('uint8array');
  checkAborted(signal);

  if (bytes.byteLength > archive.limits.maxEntryUncompressedBytes) {
    throw new ZipImportError(
      'ZIP_BOMB',
      `Təhlükəsizlik limiti keçildi: "${entry.fullPath}" açıldıqda ${formatBytesAz(bytes.byteLength)} olur (maks. ${formatBytesAz(archive.limits.maxEntryUncompressedBytes)}).`
    );
  }
  if (
    entry.compressedSize > 0 &&
    bytes.byteLength > 1024 * 1024 &&
    bytes.byteLength / entry.compressedSize > archive.limits.maxCompressionRatio
  ) {
    throw new ZipImportError(
      'ZIP_BOMB',
      `Şübhəli sıxılma nisbəti (ZIP bomb qoruması): "${entry.fullPath}" (${Math.round(bytes.byteLength / entry.compressedSize)}:1).`
    );
  }
  return bytes;
}

async function safeReadEntryText(
  archive: AnalyzedZipArchive,
  entry: ZipFileEntry,
  signal?: AbortSignal
): Promise<string> {
  const bytes = await safeReadEntryBytes(archive, entry, signal);
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

// ============================================================
// RESOURCE RESOLUTION (RELATIVE PATH FIRST, THEN SAFE FALLBACK)
// ============================================================

function resolveResourceInArchive(
  rawRef: string,
  ownerPath: string,
  kind: ZipResourceReference['kind'],
  entriesByLowerPath: Map<string, ZipFileEntry>,
  entriesByLowerName: Map<string, ZipFileEntry[]>,
  preferredCategories?: ZipEntryCategory[]
): ZipResourceReference {
  const ownerDir = getDirPath(ownerPath);
  const matchesCategory = (e: ZipFileEntry) =>
    !preferredCategories || preferredCategories.includes(e.category);

  // 1) Try exact relative path from the owner file's directory
  const relPath = resolveRelativeArchivePath(ownerDir, rawRef);
  if (relPath) {
    const exact = entriesByLowerPath.get(relPath.toLowerCase());
    if (exact && matchesCategory(exact)) {
      return {
        rawRef,
        kind,
        sourcePath: ownerPath,
        resolvedPath: exact.fullPath,
        matchMode: 'relative',
      };
    }
  }

  // Extract normalized basename from rawRef (works for Windows paths like C:\foo\bar.png too)
  const cleanName = rawRef
    .trim()
    .replace(/^["']|["']$/g, '')
    .split(/[?#]/)[0]
    .split(/[\\/]/)
    .pop()
    ?.toLowerCase();

  if (!cleanName) {
    return { rawRef, kind, sourcePath: ownerPath, matchMode: 'missing' };
  }

  // 2) Try textures/ sibling or root folder (common in Blender/Sketchfab exports!)
  const texCandidatePaths = [
    ownerDir ? `${ownerDir}/textures/${cleanName}` : `textures/${cleanName}`,
    ownerDir.includes('/')
      ? `${getDirPath(ownerDir)}/textures/${cleanName}`
      : `textures/${cleanName}`,
    `textures/${cleanName}`,
  ];
  for (const cand of texCandidatePaths) {
    const hit = entriesByLowerPath.get(cand.toLowerCase());
    if (hit && matchesCategory(hit)) {
      return {
        rawRef,
        kind,
        sourcePath: ownerPath,
        resolvedPath: hit.fullPath,
        matchMode: 'textures-folder',
      };
    }
  }

  // 3) Basename fallback — ONLY auto-select if unique (or warn as ambiguous to prevent mixing!)
  const candidates = (entriesByLowerName.get(cleanName) ?? []).filter(matchesCategory);
  if (candidates.length === 1) {
    return {
      rawRef,
      kind,
      sourcePath: ownerPath,
      resolvedPath: candidates[0].fullPath,
      matchMode: 'basename-unique',
    };
  }
  if (candidates.length > 1) {
    // Prefer candidate inside same parent subtree if unique
    const sameDir = candidates.find((c) => c.dirPath === ownerDir);
    if (sameDir) {
      return {
        rawRef,
        kind,
        sourcePath: ownerPath,
        resolvedPath: sameDir.fullPath,
        matchMode: 'relative',
      };
    }
    return {
      rawRef,
      kind,
      sourcePath: ownerPath,
      matchMode: 'ambiguous',
      candidates: candidates.map((c) => c.fullPath),
    };
  }

  return { rawRef, kind, sourcePath: ownerPath, matchMode: 'missing' };
}

// ============================================================
// GLB JSON CHUNK INSPECTOR (for external URI detection)
// ============================================================

function extractGlbJsonChunk(buffer: ArrayBuffer): Record<string, unknown> | null {
  if (buffer.byteLength < 20) return null;
  const dv = new DataView(buffer);
  const magic = dv.getUint32(0, true);
  if (magic !== 0x46546c67) return null; // 'glTF'
  const chunkLength = dv.getUint32(12, true);
  const chunkType = dv.getUint32(16, true);
  if (chunkType !== 0x4e4f534a || 20 + chunkLength > buffer.byteLength) return null;
  try {
    const jsonBytes = new Uint8Array(buffer, 20, chunkLength);
    const text = new TextDecoder('utf-8').decode(jsonBytes);
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}

// ============================================================
// COLLADA (.dae) IMAGE REF EXTRACTOR
// ============================================================

function extractColladaImageRefs(xmlText: string): string[] {
  const refs: string[] = [];
  const regex = /<init_from[^>]*>([^<]+)<\/init_from>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xmlText)) !== null) {
    const val = match[1].trim();
    if (val && !val.startsWith('data:')) {
      refs.push(val);
    }
  }
  return [...new Set(refs)];
}

// ============================================================
// 1. ANALYZE ZIP ARCHIVE (RECURSIVE, SAFE, LAZY RAM USAGE)
// ============================================================

export interface AnalyzeZipOptions {
  archiveName?: string;
  limits?: Partial<ZipSecurityLimits>;
  onProgress?: (progress: ZipProgressEvent) => void;
  signal?: AbortSignal;
}

export async function analyzeZipArchive(
  input: File | Blob | ArrayBuffer | Uint8Array,
  options: AnalyzeZipOptions = {}
): Promise<AnalyzedZipArchive> {
  const limits: ZipSecurityLimits = { ...DEFAULT_ZIP_LIMITS, ...(options.limits ?? {}) };
  const archiveName =
    options.archiveName ??
    (typeof File !== 'undefined' && input instanceof File ? input.name : 'arxiv.zip');

  const archiveSizeBytes =
    input instanceof ArrayBuffer
      ? input.byteLength
      : input instanceof Uint8Array
      ? input.byteLength
      : input.size;

  options.onProgress?.({ percent: 5, stage: 'Arxiv ölçüsü və təhlükəsizlik yoxlanılır...' });
  checkAborted(options.signal);

  if (archiveSizeBytes === 0) {
    throw new ZipImportError('EMPTY', 'ZIP faylı boşdur (0 bayt).');
  }
  if (archiveSizeBytes > limits.maxArchiveBytes) {
    throw new ZipImportError(
      'TOO_LARGE',
      `ZIP arxivi icazə verilən limitdən böyükdür (${formatBytesAz(archiveSizeBytes)} > ${formatBytesAz(limits.maxArchiveBytes)}).`
    );
  }

  let zip: JSZip;
  try {
    options.onProgress?.({ percent: 15, stage: 'ZIP arxivi oxunur...' });
    const data =
      input instanceof ArrayBuffer || input instanceof Uint8Array
        ? input
        : await input.arrayBuffer();
    checkAborted(options.signal);
    zip = await JSZip.loadAsync(data);
  } catch (err) {
    if (err instanceof ZipImportError) throw err;
    throw new ZipImportError(
      'CORRUPT',
      'ZIP arxivi zədələnib və ya etibarlı ZIP formatında deyil.'
    );
  }

  checkAborted(options.signal);

  const rawEntries = Object.values(zip.files);
  if (rawEntries.length > limits.maxFileCount) {
    throw new ZipImportError(
      'TOO_MANY_FILES',
      `ZIP arxivində həddindən artıq fayl var (${rawEntries.length} > ${limits.maxFileCount}).`
    );
  }

  const securityWarnings: string[] = [];
  const entries: ZipFileEntry[] = [];
  const folderSet = new Set<string>();
  const entriesByLowerPath = new Map<string, ZipFileEntry>();
  const entriesByLowerName = new Map<string, ZipFileEntry[]>();

  let totalCompressedBytes = 0;
  let totalUncompressedBytes = 0;
  let dangerousCount = 0;

  options.onProgress?.({ percent: 30, stage: 'Qovluq strukturu analiz edilir...' });

  for (let i = 0; i < rawEntries.length; i++) {
    const obj = rawEntries[i];
    if (i % 50 === 0) checkAborted(options.signal);
    if (isMacJunkPath(obj.name)) continue;

    const { safePath, rejectedReason } = sanitizeArchivePath(obj.name);
    if (!safePath) {
      securityWarnings.push(rejectedReason ?? `Təhlükəli yol bloklandı: ${obj.name}`);
      continue;
    }

    if (obj.dir) {
      folderSet.add(safePath);
      continue;
    }

    // Track every ancestor folder
    const dir = getDirPath(safePath);
    if (dir) {
      const parts = dir.split('/');
      let cur = '';
      for (const p of parts) {
        cur = cur ? `${cur}/${p}` : p;
        folderSet.add(cur);
      }
    }

    const sizes = getZipEntrySizes(obj);
    totalCompressedBytes += sizes.compressed;
    totalUncompressedBytes += sizes.uncompressed;

    if (sizes.uncompressed > limits.maxEntryUncompressedBytes) {
      throw new ZipImportError(
        'ZIP_BOMB',
        `Fayl açılmış ölçü limitini keçir: "${safePath}" (${formatBytesAz(sizes.uncompressed)} > ${formatBytesAz(limits.maxEntryUncompressedBytes)}).`
      );
    }
    if (totalUncompressedBytes > limits.maxUncompressedTotalBytes) {
      throw new ZipImportError(
        'ZIP_BOMB',
        `ZIP arxivi açıldıqda ümumi limitdən böyük olur (${formatBytesAz(totalUncompressedBytes)} > ${formatBytesAz(limits.maxUncompressedTotalBytes)}).`
      );
    }
    if (
      sizes.compressed > 0 &&
      sizes.uncompressed > 1024 * 1024 &&
      sizes.uncompressed / sizes.compressed > limits.maxCompressionRatio
    ) {
      throw new ZipImportError(
        'ZIP_BOMB',
        `ZIP bomb şübhəsi: "${safePath}" faylında həddindən artıq sıxılma nisbəti (${Math.round(sizes.uncompressed / sizes.compressed)}:1).`
      );
    }

    const fileName = getBaseName(safePath);
    const lowerName = fileName.toLowerCase();
    const ext = getExtension(safePath);
    if (DANGEROUS_EXTENSIONS.has(ext)) {
      dangerousCount += 1;
    }

    // Prevent collision if an archive somehow has two identical normalized paths
    if (entriesByLowerPath.has(safePath.toLowerCase())) {
      securityWarnings.push(`Eyni yol təkrarlandı və təhlükəsiz şəkildə ötürüldü: ${safePath}`);
      continue;
    }

    const entry: ZipFileEntry = {
      fullPath: safePath,
      rawPath: obj.name,
      dirPath: dir,
      fileName,
      lowerName,
      ext,
      category: classifyExtension(ext),
      compressedSize: sizes.compressed,
      uncompressedSize: sizes.uncompressed,
      hasDuplicateName: false,
    };

    entries.push(entry);
    entriesByLowerPath.set(safePath.toLowerCase(), entry);
    const list = entriesByLowerName.get(lowerName) ?? [];
    list.push(entry);
    entriesByLowerName.set(lowerName, list);
  }

  if (dangerousCount > 0) {
    securityWarnings.push(
      `${dangerousCount} icra oluna bilən/skript faylı aşkarlandı və təhlükəsizlik üçün ignor edildi (heç vaxt avtomatik icra edilmir).`
    );
  }

  if (entries.length === 0) {
    if (securityWarnings.length > 0 && folderSet.size === 0) {
      throw new ZipImportError('PATH_TRAVERSAL', securityWarnings[0]);
    }
    throw new ZipImportError('EMPTY', 'ZIP arxivində heç bir fayl tapılmadı.');
  }

  // Flag duplicate basenames across different folders
  const duplicateGroups: ZipDuplicateGroup[] = [];
  entriesByLowerName.forEach((group) => {
    if (group.length > 1) {
      group.forEach((e) => {
        e.hasDuplicateName = true;
      });
      duplicateGroups.push({
        fileName: group[0].fileName,
        paths: group.map((g) => g.fullPath),
      });
    }
  });

  const textures = entries.filter((e) => e.category === 'texture');
  const materials = entries.filter((e) => e.category === 'material');
  const buffers = entries.filter((e) => e.category === 'buffer');
  const unsupportedFiles = entries.filter((e) => e.category === 'unsupported');
  const modelEntries = entries.filter(
    (e) => e.category === 'model-supported' || e.category === 'model-unsupported'
  );

  const folders = [...folderSet].sort((a, b) => a.localeCompare(b));

  // Detect Blender project structure (e.g., source/*.blend + textures/*)
  const blendFiles = modelEntries.filter((m) => m.ext === '.blend').map((m) => m.fullPath);
  const hasSourceFolder = folders.some((f) => {
    const lower = f.toLowerCase();
    return lower === 'source' || lower.endsWith('/source');
  });
  const hasTexturesFolder = folders.some((f) => {
    const lower = f.toLowerCase();
    return lower === 'textures' || lower.endsWith('/textures');
  });
  const texturesInFolder = textures
    .filter((t) => t.dirPath.toLowerCase().split('/').includes('textures'))
    .map((t) => t.fullPath);
  const blenderProject: ZipBlenderProjectInfo = {
    detected: blendFiles.length > 0,
    blendFiles,
    hasSourceFolder,
    hasTexturesFolder,
    texturesInFolder,
    guide: BLENDER_CONVERSION_GUIDE,
  };

  // Build partial archive handle for lazy text reads during resource link inspection
  const partialArchive: AnalyzedZipArchive = {
    archiveName,
    archiveSizeBytes,
    zip,
    entries,
    folders,
    models: [],
    textures,
    materials,
    buffers,
    unsupportedFiles,
    missingResources: [],
    duplicateGroups,
    securityWarnings,
    blenderProject,
    stats: {
      totalFiles: entries.length,
      totalFolders: folders.length,
      totalCompressedBytes,
      totalUncompressedBytes,
      modelCount: modelEntries.length,
      supportedModelCount: modelEntries.filter((m) => m.category === 'model-supported').length,
      unsupportedModelCount: modelEntries.filter((m) => m.category === 'model-unsupported').length,
      textureCount: textures.length,
      materialCount: materials.length,
      bufferCount: buffers.length,
      unsupportedFileCount: unsupportedFiles.length,
      missingResourceCount: 0,
      duplicateNameCount: duplicateGroups.length,
    },
    entriesByLowerPath,
    entriesByLowerName,
    limits,
  };

  options.onProgress?.({ percent: 55, stage: '3D modellər və resurs əlaqələri yoxlanılır...' });

  const models: ZipModelInfo[] = [];
  const allMissing: ZipResourceReference[] = [];

  for (let i = 0; i < modelEntries.length; i++) {
    checkAborted(options.signal);
    const me = modelEntries[i];
    const pct = 55 + Math.round(((i + 1) / Math.max(1, modelEntries.length)) * 40);
    options.onProgress?.({
      percent: pct,
      stage: `Analiz edilir: ${me.fileName}`,
      currentFile: me.fullPath,
    });

    const info: ZipModelInfo = {
      fullPath: me.fullPath,
      dirPath: me.dirPath,
      fileName: me.fileName,
      ext: me.ext,
      sizeBytes: me.uncompressedSize,
      supported: me.category === 'model-supported',
      linkedMtlPaths: [],
      linkedTexturePaths: [],
      linkedBufferPaths: [],
      missingResources: [],
      ambiguousResources: [],
      warnings: [],
    };

    if (me.ext === '.blend') {
      info.unsupportedReason =
        'Blender (.blend) binar formatıdır və brauzerdə birbaşa oxuna bilmir. Heç bir saxta çevirmə edilmir — Blender-də GLB/GLTF formatına ixrac edin.';
      info.conversionGuide = BLENDER_CONVERSION_GUIDE;
      if (texturesInFolder.length > 0) {
        info.linkedTexturePaths = [...texturesInFolder];
        info.warnings.push(
          `textures/ qovluğunda ${texturesInFolder.length} xarici tekstura aşkarlandı (Blender-də yenidən əlaqələndirilə bilər).`
        );
      }
      models.push(info);
      continue;
    }

    if (me.ext === '.c4d') {
      info.unsupportedReason =
        'Cinema 4D (.c4d) qapalı Maxon binar formatıdır və brauzerdə birbaşa oxuna bilmir.';
      info.conversionGuide = C4D_ZIP_CONVERSION_GUIDE;
      models.push(info);
      continue;
    }

    // --- Inspect lightweight references for supported models (without keeping textures in RAM) ---
    try {
      if (me.ext === '.obj' && me.uncompressedSize <= 64 * 1024 * 1024) {
        const objText = await safeReadEntryText(partialArchive, me, options.signal);
        const mtlMatches = [...objText.matchAll(/^mtllib\s+(.+)$/gim)];
        const mtlRefs = [...new Set(mtlMatches.map((m) => m[1].trim()).filter(Boolean))];

        const matchedMtlEntries: ZipFileEntry[] = [];
        for (const rawMtl of mtlRefs) {
          const ref = resolveResourceInArchive(
            rawMtl,
            me.fullPath,
            'mtl',
            entriesByLowerPath,
            entriesByLowerName,
            ['material']
          );
          if (ref.resolvedPath) {
            info.linkedMtlPaths.push(ref.resolvedPath);
            const mtlEntry = entriesByLowerPath.get(ref.resolvedPath.toLowerCase());
            if (mtlEntry) matchedMtlEntries.push(mtlEntry);
            if (ref.matchMode !== 'relative') {
              info.warnings.push(
                `MTL "${rawMtl}" nisbi yolla deyil, "${ref.resolvedPath}" ünvanında tapıldı.`
              );
            }
          } else if (ref.matchMode === 'ambiguous') {
            info.ambiguousResources.push(ref);
            info.warnings.push(
              `MTL "${rawMtl}" üçün bir neçə uyğun fayl tapıldı: ${ref.candidates?.join(', ')}`
            );
          } else {
            info.missingResources.push(ref);
            allMissing.push(ref);
          }
        }

        // If OBJ has no mtllib line, check same-stem MTL in same folder
        if (mtlRefs.length === 0) {
          const stem = me.fileName.replace(/\.obj$/i, '').toLowerCase();
          const candidatePath = me.dirPath ? `${me.dirPath}/${stem}.mtl` : `${stem}.mtl`;
          const siblingMtl = entriesByLowerPath.get(candidatePath);
          if (siblingMtl) {
            info.linkedMtlPaths.push(siblingMtl.fullPath);
            matchedMtlEntries.push(siblingMtl);
          }
        }

        // Inspect each matched MTL for texture references
        for (const mtlEntry of matchedMtlEntries) {
          const mtlText = await safeReadEntryText(partialArchive, mtlEntry, options.signal);
          const parsedMtl = parseMTLText(mtlText);
          parsedMtl.forEach((mat) => {
            const refsToCheck: { raw?: string; kind: ZipResourceReference['kind'] }[] = [
              { raw: mat.mapKd, kind: 'texture' },
              { raw: mat.mapBump, kind: 'normalMap' },
              { raw: mat.mapAlpha, kind: 'texture' },
              { raw: mat.mapEmissive, kind: 'texture' },
            ];
            for (const item of refsToCheck) {
              if (!item.raw) continue;
              const tRef = resolveResourceInArchive(
                item.raw,
                mtlEntry.fullPath,
                item.kind,
                entriesByLowerPath,
                entriesByLowerName,
                ['texture']
              );
              if (tRef.resolvedPath) {
                if (!info.linkedTexturePaths.includes(tRef.resolvedPath)) {
                  info.linkedTexturePaths.push(tRef.resolvedPath);
                }
              } else if (tRef.matchMode === 'ambiguous') {
                info.ambiguousResources.push(tRef);
                info.warnings.push(
                  `Tekstura "${item.raw}" bir neçə qovluqda var: ${tRef.candidates?.join(', ')}`
                );
              } else {
                info.missingResources.push(tRef);
                allMissing.push(tRef);
              }
            }
          });
        }
      } else if (me.ext === '.gltf' && me.uncompressedSize <= 32 * 1024 * 1024) {
        const text = await safeReadEntryText(partialArchive, me, options.signal);
        const gltfJson = JSON.parse(text) as {
          buffers?: { uri?: string }[];
          images?: { uri?: string }[];
        };

        for (const buf of gltfJson.buffers ?? []) {
          if (!buf.uri || /^data:/i.test(buf.uri)) continue;
          const bRef = resolveResourceInArchive(
            buf.uri,
            me.fullPath,
            'buffer',
            entriesByLowerPath,
            entriesByLowerName,
            ['buffer']
          );
          if (bRef.resolvedPath) {
            if (!info.linkedBufferPaths.includes(bRef.resolvedPath)) {
              info.linkedBufferPaths.push(bRef.resolvedPath);
            }
          } else if (bRef.matchMode === 'ambiguous') {
            info.ambiguousResources.push(bRef);
          } else {
            info.missingResources.push(bRef);
            allMissing.push(bRef);
          }
        }

        for (const img of gltfJson.images ?? []) {
          if (!img.uri || /^data:/i.test(img.uri)) continue;
          const iRef = resolveResourceInArchive(
            img.uri,
            me.fullPath,
            'texture',
            entriesByLowerPath,
            entriesByLowerName,
            ['texture']
          );
          if (iRef.resolvedPath) {
            if (!info.linkedTexturePaths.includes(iRef.resolvedPath)) {
              info.linkedTexturePaths.push(iRef.resolvedPath);
            }
          } else if (iRef.matchMode === 'ambiguous') {
            info.ambiguousResources.push(iRef);
          } else {
            info.missingResources.push(iRef);
            allMissing.push(iRef);
          }
        }
      } else if (me.ext === '.glb' && me.uncompressedSize <= limits.maxEntryUncompressedBytes) {
        const bytes = await safeReadEntryBytes(partialArchive, me, options.signal);
        const glbJson = extractGlbJsonChunk(
          bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
        );
        if (glbJson) {
          const images = (glbJson.images as { uri?: string }[] | undefined) ?? [];
          for (const img of images) {
            if (!img.uri || /^data:/i.test(img.uri)) continue;
            const iRef = resolveResourceInArchive(
              img.uri,
              me.fullPath,
              'texture',
              entriesByLowerPath,
              entriesByLowerName,
              ['texture']
            );
            if (iRef.resolvedPath) {
              if (!info.linkedTexturePaths.includes(iRef.resolvedPath)) {
                info.linkedTexturePaths.push(iRef.resolvedPath);
              }
            } else {
              info.missingResources.push(iRef);
              allMissing.push(iRef);
            }
          }
          const buffersJson = (glbJson.buffers as { uri?: string }[] | undefined) ?? [];
          for (const b of buffersJson) {
            if (!b.uri || /^data:/i.test(b.uri)) continue;
            const bRef = resolveResourceInArchive(
              b.uri,
              me.fullPath,
              'buffer',
              entriesByLowerPath,
              entriesByLowerName,
              ['buffer']
            );
            if (bRef.resolvedPath) {
              if (!info.linkedBufferPaths.includes(bRef.resolvedPath)) {
                info.linkedBufferPaths.push(bRef.resolvedPath);
              }
            } else {
              info.missingResources.push(bRef);
              allMissing.push(bRef);
            }
          }
        }
      } else if (me.ext === '.dae' && me.uncompressedSize <= 32 * 1024 * 1024) {
        const xml = await safeReadEntryText(partialArchive, me, options.signal);
        const refs = extractColladaImageRefs(xml);
        for (const r of refs) {
          const tRef = resolveResourceInArchive(
            r,
            me.fullPath,
            'texture',
            entriesByLowerPath,
            entriesByLowerName,
            ['texture']
          );
          if (tRef.resolvedPath) {
            if (!info.linkedTexturePaths.includes(tRef.resolvedPath)) {
              info.linkedTexturePaths.push(tRef.resolvedPath);
            }
          } else if (tRef.matchMode === 'ambiguous') {
            info.ambiguousResources.push(tRef);
          } else {
            info.missingResources.push(tRef);
            allMissing.push(tRef);
          }
        }
      } else if (me.ext === '.3ds' || me.ext === '.fbx') {
        // Associate textures from same folder or sibling textures/ folder without preloading them
        const parentDir = getDirPath(me.dirPath);
        const nearby = textures.filter(
          (t) =>
            t.dirPath === me.dirPath ||
            t.dirPath.toLowerCase() === (me.dirPath ? `${me.dirPath}/textures` : 'textures').toLowerCase() ||
            t.dirPath.toLowerCase() === (parentDir ? `${parentDir}/textures` : 'textures').toLowerCase()
        );
        info.linkedTexturePaths = nearby.map((t) => t.fullPath);
      }
    } catch (err) {
      if (err instanceof ZipImportError && err.code === 'CANCELLED') throw err;
      if (err instanceof ZipImportError && err.code === 'ZIP_BOMB') throw err;
      info.warnings.push(`Resurs əlaqələri tam oxunmadı: ${err instanceof Error ? err.message : 'Xəta'}`);
    }

    models.push(info);
  }

  partialArchive.models = models;
  partialArchive.missingResources = allMissing;
  partialArchive.stats.missingResourceCount = allMissing.length;

  options.onProgress?.({ percent: 100, stage: 'Arxiv analizi tamamlandı' });
  return partialArchive;
}

// ============================================================
// 2. SELECTIVE REAL MODEL IMPORT FROM ZIP
// ============================================================

function extractDataUrlFromThreeTexture(tex: THREE.Texture | null | undefined): {
  dataUrl?: string;
  name?: string;
} {
  if (!tex) return {};
  const name = tex.name || undefined;
  const img = tex.image as
    | HTMLImageElement
    | HTMLCanvasElement
    | ImageBitmap
    | { src?: string; width?: number; height?: number }
    | undefined;

  if (!img) return { name };
  if (typeof (img as HTMLImageElement).src === 'string' && (img as HTMLImageElement).src.startsWith('data:')) {
    return { dataUrl: (img as HTMLImageElement).src, name };
  }
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const w = Number((img as { width?: number }).width) || 0;
    const h = Number((img as { height?: number }).height) || 0;
    if (w > 0 && h > 0) {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(w, 2048);
        canvas.height = Math.min(h, 2048);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img as CanvasImageSource, 0, 0, canvas.width, canvas.height);
          return { dataUrl: canvas.toDataURL('image/png'), name };
        }
      } catch {
        // Ignore tainted canvas
      }
    }
  }
  return { name };
}

function attachTexturesFromThreeRoot(
  root: THREE.Object3D,
  objects: SceneObjectData[]
): SceneObjectData[] {
  const meshMats: THREE.Material[] = [];
  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = (child as THREE.Mesh).material;
      const mat = Array.isArray(m) ? m[0] : m;
      if (mat) meshMats.push(mat);
    }
  });
  // Only apply positional fallback if root traversal maps 1:1 to output objects;
  // grouped/merged/split multi-material meshes already extracted their own textures.
  if (meshMats.length === 0 || meshMats.length !== objects.length) return objects;

  return objects.map((obj, idx) => {
    const mat = meshMats[idx] as THREE.MeshStandardMaterial;
    const diff = extractDataUrlFromThreeTexture(mat.map);
    const norm = extractDataUrlFromThreeTexture(mat.normalMap);
    return {
      ...obj,
      material: {
        ...obj.material,
        mapDataUrl: obj.material.mapDataUrl ?? diff.dataUrl,
        mapName: obj.material.mapName ?? diff.name,
        mapFlipY: obj.material.mapFlipY ?? (typeof mat.map?.flipY === 'boolean' ? mat.map.flipY : undefined),
        normalMapDataUrl: obj.material.normalMapDataUrl ?? norm.dataUrl,
        normalMapName: obj.material.normalMapName ?? norm.name,
        normalMapFlipY:
          obj.material.normalMapFlipY ??
          (typeof mat.normalMap?.flipY === 'boolean' ? mat.normalMap.flipY : undefined),
      },
    };
  });
}

async function decodeTgaBytesToDataUrl(bytes: Uint8Array): Promise<string | null> {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null;
  }
  try {
    const loader = new TGALoader();
    const arrBuf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const tex = loader.parse(arrBuf) as {
      image?: { width?: number; height?: number; data?: Uint8Array | Uint8ClampedArray };
      width?: number;
      height?: number;
      data?: Uint8Array | Uint8ClampedArray;
    };
    const width = tex.image?.width ?? tex.width;
    const height = tex.image?.height ?? tex.height;
    const data = tex.image?.data ?? tex.data;
    if (width && height && data) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const imageData = ctx.createImageData(width, height);
        imageData.data.set(data);
        ctx.putImageData(imageData, 0, 0);
        return canvas.toDataURL('image/png');
      }
    }
  } catch {
    // Ignore unsupported TGA variant
  }
  return null;
}

async function textureEntryToDataUrl(
  archive: AnalyzedZipArchive,
  entry: ZipFileEntry,
  signal?: AbortSignal
): Promise<string | null> {
  if (entry.ext === '.hdr' || entry.ext === '.psd') return null;
  const bytes = await safeReadEntryBytes(archive, entry, signal);
  if (entry.ext === '.tga') {
    return decodeTgaBytesToDataUrl(bytes);
  }
  return bytesToDataUrl(bytes, getMimeForTexture(entry.ext));
}

export interface ImportModelsFromZipOptions {
  onProgress?: (progress: ZipProgressEvent) => void;
  signal?: AbortSignal;
}

/**
 * Extracts and imports ONLY the user-selected supported 3D models and their referenced
 * companion files (.mtl, .bin, textures) from an analyzed ZIP archive.
 * Unsupported formats (.blend, .c4d) are NEVER imported or faked as successful.
 */
export async function importModelsFromZip(
  archive: AnalyzedZipArchive,
  selectedModelPaths: string[],
  options: ImportModelsFromZipOptions = {}
): Promise<ZipImportExecutionResult> {
  const objects: SceneObjectData[] = [];
  const modelResults: ZipImportModelResult[] = [];
  const skippedUnsupported: string[] = [];
  const globalWarnings: string[] = [];

  const total = Math.max(1, selectedModelPaths.length);

  for (let i = 0; i < selectedModelPaths.length; i++) {
    checkAborted(options.signal);
    const modelPath = selectedModelPaths[i];
    const modelInfo = archive.models.find((m) => m.fullPath === modelPath);
    const modelEntry = archive.entriesByLowerPath.get(modelPath.toLowerCase());

    if (!modelInfo || !modelEntry) {
      modelResults.push({
        modelPath,
        fileName: getBaseName(modelPath),
        format: getExtension(modelPath).replace('.', '').toUpperCase() || 'UNKNOWN',
        status: 'failed',
        objectCount: 0,
        linkedMtlPaths: [],
        linkedTexturePaths: [],
        missingResources: [],
        warnings: [],
        error: 'Seçilən model arxiv daxilində tapılmadı.',
      });
      continue;
    }

    if (!modelInfo.supported) {
      skippedUnsupported.push(modelInfo.fullPath);
      modelResults.push({
        modelPath: modelInfo.fullPath,
        fileName: modelInfo.fileName,
        format: modelInfo.ext.replace('.', '').toUpperCase(),
        status: 'unsupported',
        objectCount: 0,
        linkedMtlPaths: [],
        linkedTexturePaths: modelInfo.linkedTexturePaths,
        missingResources: [],
        warnings: modelInfo.unsupportedReason ? [modelInfo.unsupportedReason] : [],
      });
      continue;
    }

    const basePct = Math.round((i / total) * 100);
    options.onProgress?.({
      percent: basePct + 5,
      stage: `İdxal edilir (${i + 1}/${total}): ${modelInfo.fileName}`,
      currentFile: modelInfo.fullPath,
    });

    const baseName = modelInfo.fileName.replace(/\.[^.]+$/, '') || 'ZIP_Model';
    const createdBlobUrls: string[] = [];

    try {
      let importedObjs: SceneObjectData[] = [];
      const localWarnings: string[] = [...modelInfo.warnings];

      if (modelInfo.ext === '.obj') {
        const objText = await safeReadEntryText(archive, modelEntry, options.signal);
        const loader = new OBJLoader();
        const group = loader.parse(objText);
        importedObjs = convertObject3DToSceneObjects(group, baseName);

        // Link resolved MTL files (prioritize first matched)
        const mtlPath = modelInfo.linkedMtlPaths[0];
        if (mtlPath) {
          const mtlEntry = archive.entriesByLowerPath.get(mtlPath.toLowerCase());
          if (mtlEntry) {
            const mtlText = await safeReadEntryText(archive, mtlEntry, options.signal);
            const applied = applyParsedMTLToObjects(importedObjs, objText, mtlText);
            importedObjs = applied.objects;

            // Resolve diffuse & normal/bump maps from MTL using full archive paths
            const parsedMtlMap = parseMTLText(mtlText);
            const texDataUrlCache = new Map<string, string | null>();
            const getCachedTexUrl = async (archivePath: string): Promise<string | null> => {
              if (texDataUrlCache.has(archivePath)) return texDataUrlCache.get(archivePath)!;
              const te = archive.entriesByLowerPath.get(archivePath.toLowerCase());
              if (!te) return null;
              const url = await textureEntryToDataUrl(archive, te, options.signal);
              texDataUrlCache.set(archivePath, url);
              return url;
            };

            const matEntries = [...parsedMtlMap.values()];
            for (const obj of importedObjs) {
              // Match diffuse texture reference (map_Kd)
              const targetDiffuseRef = obj.material.mapName;
              const matchedMat =
                matEntries.find((m) => m.mapKd && targetDiffuseRef && m.mapKd === targetDiffuseRef) ??
                (matEntries.length === 1 ? matEntries[0] : undefined);

              let diffuseArchivePath: string | undefined;
              let normalArchivePath: string | undefined;

              if (targetDiffuseRef) {
                const ref = resolveResourceInArchive(
                  targetDiffuseRef,
                  mtlEntry.fullPath,
                  'texture',
                  archive.entriesByLowerPath,
                  archive.entriesByLowerName,
                  ['texture']
                );
                if (ref.resolvedPath) {
                  diffuseArchivePath = ref.resolvedPath;
                  const url = await getCachedTexUrl(ref.resolvedPath);
                  if (url) {
                    obj.material.mapDataUrl = url;
                    obj.material.mapName = getBaseName(ref.resolvedPath);
                  }
                }
              }

              if (matchedMat?.mapBump) {
                const nRef = resolveResourceInArchive(
                  matchedMat.mapBump,
                  mtlEntry.fullPath,
                  'normalMap',
                  archive.entriesByLowerPath,
                  archive.entriesByLowerName,
                  ['texture']
                );
                if (nRef.resolvedPath) {
                  normalArchivePath = nRef.resolvedPath;
                  const nUrl = await getCachedTexUrl(nRef.resolvedPath);
                  if (nUrl) {
                    obj.material.normalMapDataUrl = nUrl;
                    obj.material.normalMapName = getBaseName(nRef.resolvedPath);
                  }
                }
              }

              obj.archiveSource = {
                archiveName: archive.archiveName,
                modelPath: modelInfo.fullPath,
                folderPath: modelInfo.dirPath,
                mtlPath: mtlEntry.fullPath,
                texturePaths:
                  diffuseArchivePath || normalArchivePath
                    ? {
                        diffuse: diffuseArchivePath,
                        normal: normalArchivePath,
                      }
                    : undefined,
              };
            }
          }
        }
      } else if (modelInfo.ext === '.gltf') {
        const gltfText = await safeReadEntryText(archive, modelEntry, options.signal);
        const gltfJson = JSON.parse(gltfText) as {
          buffers?: { uri?: string }[];
          images?: { uri?: string; mimeType?: string }[];
        };

        // Pack external .bin buffers directly into an in-memory binary GLB container
        // (avoids base64 memory bloat and FileLoader data-URI issues across browser & Node.js).
        const clonedJson = structuredClone(gltfJson) as {
          buffers?: { uri?: string; byteLength?: number }[];
          bufferViews?: { buffer?: number; byteOffset?: number; byteLength?: number }[];
          images?: { uri?: string; mimeType?: string }[];
          materials?: Record<string, unknown>[];
          textures?: unknown[];
        };
        const texPathsByIndex: string[] = [];
        const binParts: Uint8Array[] = [];
        const bufferOffsets: number[] = [];
        let runningBinOffset = 0;

        if (clonedJson.buffers && clonedJson.buffers.length > 0) {
          for (const b of clonedJson.buffers) {
            bufferOffsets.push(runningBinOffset);
            let chunkBytes: Uint8Array | null = null;
            if (!b.uri) {
              continue;
            }
            if (/^data:/i.test(b.uri)) {
              const decoded = dataUrlToUint8(b.uri);
              chunkBytes = decoded ? decoded.bytes : null;
            } else {
              const bRef = resolveResourceInArchive(
                b.uri,
                modelInfo.fullPath,
                'buffer',
                archive.entriesByLowerPath,
                archive.entriesByLowerName,
                ['buffer']
              );
              if (bRef.resolvedPath) {
                const be = archive.entriesByLowerPath.get(bRef.resolvedPath.toLowerCase());
                if (be) {
                  chunkBytes = await safeReadEntryBytes(archive, be, options.signal);
                }
              } else {
                throw new ZipImportError(
                  'PARSE_ERROR',
                  `GLTF xarici buffer faylı tapılmadı: "${b.uri}".`
                );
              }
            }
            if (chunkBytes) {
              const pad = (4 - (chunkBytes.byteLength % 4)) % 4;
              binParts.push(chunkBytes);
              if (pad > 0) binParts.push(new Uint8Array(pad));
              runningBinOffset += chunkBytes.byteLength + pad;
            }
          }

          if (runningBinOffset > 0 && clonedJson.bufferViews) {
            for (const bv of clonedJson.bufferViews) {
              const bIdx = bv.buffer ?? 0;
              bv.byteOffset = (bv.byteOffset ?? 0) + (bufferOffsets[bIdx] ?? 0);
              bv.buffer = 0;
            }
            clonedJson.buffers = [{ byteLength: runningBinOffset }];
          }
        }

        const resolvedImageDataUrls = new Map<string, string>();
        if (clonedJson.images) {
          for (const img of clonedJson.images) {
            if (!img.uri || /^data:/i.test(img.uri)) continue;
            const iRef = resolveResourceInArchive(
              img.uri,
              modelInfo.fullPath,
              'texture',
              archive.entriesByLowerPath,
              archive.entriesByLowerName,
              ['texture']
            );
            if (iRef.resolvedPath) {
              texPathsByIndex.push(iRef.resolvedPath);
              const ie = archive.entriesByLowerPath.get(iRef.resolvedPath.toLowerCase());
              if (ie) {
                const url = await textureEntryToDataUrl(archive, ie, options.signal);
                if (url) {
                  img.uri = url;
                  resolvedImageDataUrls.set(iRef.resolvedPath, url);
                }
              }
            }
          }
        }

        // In headless Node.js environments without DOM Image/createImageBitmap, Three.js
        // cannot decode raster textures inside GLTFLoader.parse.
        // We already captured every resolved archive data URL in resolvedImageDataUrls and attach
        // them cleanly right after parsing.
        const isHeadlessNoImage =
          typeof Image === 'undefined' && typeof createImageBitmap === 'undefined';
        if (isHeadlessNoImage && clonedJson.images) {
          delete clonedJson.images;
          if (Array.isArray(clonedJson.materials)) {
            for (const mat of clonedJson.materials) {
              delete mat.normalTexture;
              delete mat.occlusionTexture;
              delete mat.emissiveTexture;
              const pbr = mat.pbrMetallicRoughness as Record<string, unknown> | undefined;
              if (pbr) {
                delete pbr.baseColorTexture;
                delete pbr.metallicRoughnessTexture;
              }
            }
          }
          delete clonedJson.textures;
        }

        // Load via GLTFLoader with safe LoadingManager
        const manager = new THREE.LoadingManager();
        manager.setURLModifier((url) => {
          if (url.startsWith('data:') || url.startsWith('blob:')) return url;
          const ref = resolveResourceInArchive(
            url,
            modelInfo.fullPath,
            'texture',
            archive.entriesByLowerPath,
            archive.entriesByLowerName
          );
          if (ref.resolvedPath && resolvedImageDataUrls.has(ref.resolvedPath)) {
            return resolvedImageDataUrls.get(ref.resolvedPath)!;
          }
          return '';
        });
        const loader = new GLTFLoader(manager);

        let parseInput: string | ArrayBuffer = JSON.stringify(clonedJson);
        if (runningBinOffset > 0) {
          const jsonBytesRaw = new TextEncoder().encode(JSON.stringify(clonedJson));
          const jsonPad = (4 - (jsonBytesRaw.byteLength % 4)) % 4;
          const jsonChunkLen = jsonBytesRaw.byteLength + jsonPad;
          const totalGlbLen = 12 + 8 + jsonChunkLen + 8 + runningBinOffset;
          const glbBytes = new Uint8Array(totalGlbLen);
          const dv = new DataView(glbBytes.buffer);
          dv.setUint32(0, 0x46546c67, true); // 'glTF'
          dv.setUint32(4, 2, true);
          dv.setUint32(8, totalGlbLen, true);
          dv.setUint32(12, jsonChunkLen, true);
          dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
          glbBytes.set(jsonBytesRaw, 20);
          for (let p = 0; p < jsonPad; p++) glbBytes[20 + jsonBytesRaw.byteLength + p] = 0x20;
          const binHeaderOff = 20 + jsonChunkLen;
          dv.setUint32(binHeaderOff, runningBinOffset, true);
          dv.setUint32(binHeaderOff + 4, 0x004e4942, true); // 'BIN\0'
          let cursor = binHeaderOff + 8;
          for (const part of binParts) {
            glbBytes.set(part, cursor);
            cursor += part.byteLength;
          }
          parseInput = glbBytes.buffer;
        }

        const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
          loader.parse(
            parseInput,
            '',
            (res) => resolve(res),
            (err) => reject(err)
          );
        });

        importedObjs = convertObject3DToSceneObjects(gltf.scene, baseName);
        importedObjs = attachTexturesFromThreeRoot(gltf.scene, importedObjs);

        // If running headless or loader didn't expose image dataUrl, attach linked diffuse/normal from archive JSON
        if (importedObjs.length > 0 && resolvedImageDataUrls.size > 0) {
          const firstDiffusePath =
            texPathsByIndex.find((p) => !/normal|bump|nrm/i.test(p)) ?? texPathsByIndex[0];
          const firstNormalPath = texPathsByIndex.find((p) => /normal|bump|nrm/i.test(p));
          importedObjs.forEach((o) => {
            if (!o.material.mapDataUrl && firstDiffusePath && resolvedImageDataUrls.has(firstDiffusePath)) {
              o.material.mapDataUrl = resolvedImageDataUrls.get(firstDiffusePath);
              o.material.mapName = getBaseName(firstDiffusePath);
              o.material.mapFlipY = false;
            }
            if (!o.material.normalMapDataUrl && firstNormalPath && resolvedImageDataUrls.has(firstNormalPath)) {
              o.material.normalMapDataUrl = resolvedImageDataUrls.get(firstNormalPath);
              o.material.normalMapName = getBaseName(firstNormalPath);
              o.material.normalMapFlipY = false;
            }
            o.archiveSource = {
              archiveName: archive.archiveName,
              modelPath: modelInfo.fullPath,
              folderPath: modelInfo.dirPath,
              texturePaths: {
                diffuse: firstDiffusePath,
                normal: firstNormalPath,
              },
            };
          });
        }
      } else if (modelInfo.ext === '.glb') {
        const bytes = await safeReadEntryBytes(archive, modelEntry, options.signal);
        const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        const loader = new GLTFLoader();
        const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
          loader.parse(
            buf,
            '',
            (res) => resolve(res),
            (err) => reject(err)
          );
        });
        importedObjs = convertObject3DToSceneObjects(gltf.scene, baseName);
        importedObjs = attachTexturesFromThreeRoot(gltf.scene, importedObjs);
      } else if (modelInfo.ext === '.stl') {
        const bytes = await safeReadEntryBytes(archive, modelEntry, options.signal);
        const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        const geo = new STLLoader().parse(buf);
        const hasColors = Boolean(geo.getAttribute('color'));
        const mesh = new THREE.Mesh(
          geo,
          new THREE.MeshStandardMaterial({
            color: hasColors ? '#ffffff' : '#cbd2dc',
            vertexColors: hasColors,
            roughness: 0.42,
            metalness: 0.12,
          })
        );
        mesh.name = baseName;
        importedObjs = convertObject3DToSceneObjects(mesh, baseName);
        geo.dispose();
        (mesh.material as THREE.Material).dispose();
      } else if (modelInfo.ext === '.ply') {
        const bytes = await safeReadEntryBytes(archive, modelEntry, options.signal);
        const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        const geo = new PLYLoader().parse(buf);
        if (!geo.getAttribute('normal')) geo.computeVertexNormals();
        const hasColors = Boolean(geo.getAttribute('color'));
        const mesh = new THREE.Mesh(
          geo,
          new THREE.MeshStandardMaterial({
            color: hasColors ? '#ffffff' : '#d0d7e2',
            vertexColors: hasColors,
            roughness: 0.48,
            metalness: 0.08,
          })
        );
        mesh.name = baseName;
        importedObjs = convertObject3DToSceneObjects(mesh, baseName);
        geo.dispose();
        (mesh.material as THREE.Material).dispose();
      } else if (modelInfo.ext === '.3ds') {
        const bytes = await safeReadEntryBytes(archive, modelEntry, options.signal);
        const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        const texUrlMap = new Map<string, string>();
        for (const tp of modelInfo.linkedTexturePaths) {
          const te = archive.entriesByLowerPath.get(tp.toLowerCase());
          if (!te) continue;
          const url = await textureEntryToDataUrl(archive, te, options.signal);
          if (url) texUrlMap.set(te.lowerName, url);
        }
        const res = parse3DSBuffer(buf, baseName, { textureUrlMap: texUrlMap });
        importedObjs = res.objects;
        localWarnings.push(...res.warnings);
      } else if (modelInfo.ext === '.dxf') {
        const text = await safeReadEntryText(archive, modelEntry, options.signal);
        const res = parseDXFText(text, baseName);
        importedObjs = res.objects;
        localWarnings.push(...res.warnings);
      } else if (modelInfo.ext === '.fbx') {
        const bytes = await safeReadEntryBytes(archive, modelEntry, options.signal);
        const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        const manager = new THREE.LoadingManager();
        const texCache = new Map<string, string>();
        for (const tp of modelInfo.linkedTexturePaths) {
          const te = archive.entriesByLowerPath.get(tp.toLowerCase());
          if (!te) continue;
          const url = await textureEntryToDataUrl(archive, te, options.signal);
          if (url) texCache.set(te.fullPath.toLowerCase(), url);
        }
        manager.setURLModifier((url) => {
          const ref = resolveResourceInArchive(
            url,
            modelInfo.fullPath,
            'texture',
            archive.entriesByLowerPath,
            archive.entriesByLowerName,
            ['texture']
          );
          if (ref.resolvedPath && texCache.has(ref.resolvedPath.toLowerCase())) {
            return texCache.get(ref.resolvedPath.toLowerCase())!;
          }
          return '';
        });
        const loader = new FBXLoader(manager);
        const group = loader.parse(buf, '');
        importedObjs = convertObject3DToSceneObjects(group, baseName);
        importedObjs = attachTexturesFromThreeRoot(group, importedObjs);
      } else if (modelInfo.ext === '.dae') {
        const xmlText = await safeReadEntryText(archive, modelEntry, options.signal);
        const manager = new THREE.LoadingManager();
        const texCache = new Map<string, string>();
        for (const tp of modelInfo.linkedTexturePaths) {
          const te = archive.entriesByLowerPath.get(tp.toLowerCase());
          if (!te) continue;
          const url = await textureEntryToDataUrl(archive, te, options.signal);
          if (url) texCache.set(te.fullPath.toLowerCase(), url);
        }
        manager.setURLModifier((url) => {
          const ref = resolveResourceInArchive(
            url,
            modelInfo.fullPath,
            'texture',
            archive.entriesByLowerPath,
            archive.entriesByLowerName,
            ['texture']
          );
          if (ref.resolvedPath && texCache.has(ref.resolvedPath.toLowerCase())) {
            return texCache.get(ref.resolvedPath.toLowerCase())!;
          }
          return '';
        });
        const loader = new ColladaLoader(manager);
        const collada = loader.parse(xmlText, '');
        if (collada?.scene) {
          importedObjs = convertObject3DToSceneObjects(collada.scene, baseName);
          importedObjs = attachTexturesFromThreeRoot(collada.scene, importedObjs);
        }
      }

      // Ensure archiveSource is populated even for STL/PLY/GLB/DXF so ZIP export preserves folder structure
      for (const obj of importedObjs) {
        if (!obj.archiveSource) {
          obj.archiveSource = {
            archiveName: archive.archiveName,
            modelPath: modelInfo.fullPath,
            folderPath: modelInfo.dirPath,
          };
        }
      }

      objects.push(...importedObjs);
      modelResults.push({
        modelPath: modelInfo.fullPath,
        fileName: modelInfo.fileName,
        format: modelInfo.ext.replace('.', '').toUpperCase(),
        status: importedObjs.length > 0 ? 'imported' : 'failed',
        objectCount: importedObjs.length,
        linkedMtlPaths: modelInfo.linkedMtlPaths,
        linkedTexturePaths: modelInfo.linkedTexturePaths,
        missingResources: modelInfo.missingResources.map((r) => r.rawRef),
        warnings: localWarnings,
        error: importedObjs.length === 0 ? 'Faylda 3D mesh tapılmadı.' : undefined,
      });
    } catch (err) {
      if (err instanceof ZipImportError && err.code === 'CANCELLED') throw err;
      const msg = err instanceof Error ? err.message : 'Model idxal edilərkən xəta baş verdi.';
      globalWarnings.push(`${modelInfo.fileName}: ${msg}`);
      modelResults.push({
        modelPath: modelInfo.fullPath,
        fileName: modelInfo.fileName,
        format: modelInfo.ext.replace('.', '').toUpperCase(),
        status: 'failed',
        objectCount: 0,
        linkedMtlPaths: modelInfo.linkedMtlPaths,
        linkedTexturePaths: modelInfo.linkedTexturePaths,
        missingResources: modelInfo.missingResources.map((r) => r.rawRef),
        warnings: [],
        error: msg,
      });
    } finally {
      createdBlobUrls.forEach((u) => {
        if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(u);
        }
      });
    }
  }

  options.onProgress?.({ percent: 100, stage: 'İdxal tamamlandı' });

  return {
    objects,
    modelResults,
    skippedUnsupported,
    totalImportedObjects: objects.length,
    totalMissingResources: modelResults.reduce((acc, r) => acc + r.missingResources.length, 0),
    warnings: globalWarnings,
  };
}

// ============================================================
// 3. PROJECT ZIP EXPORT (MODELS + MTL + TEXTURES + STRUCTURE)
// ============================================================

export type ZipExportModelFormat = 'obj-mtl' | 'glb' | 'both';

export interface ZipExportOptions {
  format: ZipExportModelFormat;
  includeTextures: boolean;
  includeProjectJson: boolean;
  preserveFolderStructure: boolean;
  baseName?: string;
}

export interface ZipExportSummary {
  fileName: string;
  fileList: string[];
  textureCount: number;
  sizeBytes: number;
  blob: Blob;
}

export async function exportSceneToZipBlob(
  exportRoot: THREE.Object3D,
  sceneDoc: SceneDocument,
  options: ZipExportOptions
): Promise<ZipExportSummary> {
  const zip = new JSZip();
  const safeBase = sanitizeFileStem(options.baseName || sceneDoc.name, 'threelender-project');
  const fileList: string[] = [];

  // Determine source/texture folder preserving imported ZIP structure when available
  const firstWithSource = sceneDoc.objects.find((o) => o.visible && o.archiveSource?.folderPath);
  const modelFolder =
    options.preserveFolderStructure && firstWithSource?.archiveSource?.folderPath
      ? firstWithSource.archiveSource.folderPath
      : 'source';

  const usedTexPaths = new Set<string>();
  const textureRelByObjectId = new Map<string, { diffuse?: string; normal?: string }>();
  let textureCount = 0;

  // 1) Pack textures into textures/ (or original archive texture folder)
  if (options.includeTextures) {
    for (const obj of sceneDoc.objects) {
      if (!obj.visible) continue;
      const entryMeta: { diffuse?: string; normal?: string } = {};

      if (obj.material.mapDataUrl) {
        const decoded = dataUrlToUint8(obj.material.mapDataUrl);
        if (decoded) {
          const origPath =
            options.preserveFolderStructure && obj.archiveSource?.texturePaths?.diffuse
              ? sanitizeArchivePath(obj.archiveSource.texturePaths.diffuse).safePath
              : null;
          const baseTex = sanitizeIdentifier(
            (obj.material.mapName || `${obj.name}_diffuse`).replace(/\.[^.]+$/, ''),
            'diffuse'
          ).toLowerCase();
          let targetPath = origPath || `textures/${baseTex}${decoded.ext}`;
          let c = 1;
          while (usedTexPaths.has(targetPath.toLowerCase())) {
            const d = getDirPath(targetPath) || 'textures';
            targetPath = `${d}/${baseTex}_${c++}${decoded.ext}`;
          }
          usedTexPaths.add(targetPath.toLowerCase());
          zip.file(targetPath, decoded.bytes);
          fileList.push(targetPath);
          entryMeta.diffuse = targetPath;
          textureCount += 1;
        }
      }

      if (obj.material.normalMapDataUrl) {
        const decoded = dataUrlToUint8(obj.material.normalMapDataUrl);
        if (decoded) {
          const origPath =
            options.preserveFolderStructure && obj.archiveSource?.texturePaths?.normal
              ? sanitizeArchivePath(obj.archiveSource.texturePaths.normal).safePath
              : null;
          const baseNorm = sanitizeIdentifier(
            (obj.material.normalMapName || `${obj.name}_normal`).replace(/\.[^.]+$/, ''),
            'normal'
          ).toLowerCase();
          let targetPath = origPath || `textures/${baseNorm}${decoded.ext}`;
          let c = 1;
          while (usedTexPaths.has(targetPath.toLowerCase())) {
            const d = getDirPath(targetPath) || 'textures';
            targetPath = `${d}/${baseNorm}_${c++}${decoded.ext}`;
          }
          usedTexPaths.add(targetPath.toLowerCase());
          zip.file(targetPath, decoded.bytes);
          fileList.push(targetPath);
          entryMeta.normal = targetPath;
          textureCount += 1;
        }
      }

      if (entryMeta.diffuse || entryMeta.normal) {
        textureRelByObjectId.set(obj.id, entryMeta);
      }
    }
  }

  // Compute relative path from modelFolder -> target texture path (e.g. '../textures/wood.png')
  const makeRelativeFromModel = (targetPath: string): string => {
    if (!modelFolder) return targetPath;
    const fromParts = modelFolder.split('/').filter(Boolean);
    const toParts = targetPath.split('/').filter(Boolean);
    let common = 0;
    while (common < fromParts.length && common < toParts.length && fromParts[common] === toParts[common]) {
      common += 1;
    }
    const ups = Array(fromParts.length - common).fill('..');
    return [...ups, ...toParts.slice(common)].join('/');
  };

  // 2) Export OBJ + MTL with linked relative texture paths
  if (options.format === 'obj-mtl' || options.format === 'both') {
    const objRes = exportSceneToOBJAndMTL(exportRoot, safeBase);
    let mtlText = objRes.mtlText;

    // Append real map_Kd / map_Bump lines pointing to textures inside the ZIP
    if (options.includeTextures && textureRelByObjectId.size > 0) {
      for (const obj of sceneDoc.objects) {
        if (!obj.visible) continue;
        const tMeta = textureRelByObjectId.get(obj.id);
        if (!tMeta) continue;
        const matKey = `newmtl mat_${sanitizeIdentifier(obj.name || 'material', 'material')}`;
        const linesToAdd: string[] = [];
        if (tMeta.diffuse) linesToAdd.push(`map_Kd ${makeRelativeFromModel(tMeta.diffuse)}`);
        if (tMeta.normal) linesToAdd.push(`map_Bump ${makeRelativeFromModel(tMeta.normal)}`);
        if (linesToAdd.length > 0 && mtlText.includes(matKey)) {
          const idx = mtlText.indexOf(matKey);
          const nextBlank = mtlText.indexOf('\n\n', idx);
          if (nextBlank >= 0) {
            mtlText =
              mtlText.slice(0, nextBlank) +
              '\n' +
              linesToAdd.join('\n') +
              mtlText.slice(nextBlank);
          }
        }
      }
    }

    const objPath = `${modelFolder}/${objRes.objFilename}`;
    const mtlPath = `${modelFolder}/${objRes.mtlFilename}`;
    zip.file(objPath, objRes.objText);
    zip.file(mtlPath, mtlText);
    fileList.push(objPath, mtlPath);
  }

  // 3) Export GLB
  if (options.format === 'glb' || options.format === 'both') {
    try {
      const clip = buildSceneAnimationClip(
        sceneDoc.objects,
        sceneDoc.fps,
        'Threelender_Animation',
        sceneDoc.cameraKeyframes
      );
      const gltfOpts: Record<string, unknown> = { binary: true };
      if (clip) gltfOpts.animations = [clip];
      let glbRoot: THREE.Object3D = exportRoot;
      const camNode = buildCameraNodeForExport(undefined, sceneDoc.cameraKeyframes, 'Threelender_Camera');
      if (camNode) {
        const wrapper = new THREE.Group();
        wrapper.name = exportRoot.name || 'Threelender_Scene';
        exportRoot.children.forEach((child) => wrapper.add(child.clone(true)));
        wrapper.add(camNode);
        glbRoot = wrapper;
      }
      const glbData = await new Promise<ArrayBuffer | Record<string, unknown>>((resolve, reject) => {
        const exporter = new GLTFExporter();
        exporter.parse(
          glbRoot,
          (result) => resolve(result as ArrayBuffer | Record<string, unknown>),
          (err) => reject(err),
          gltfOpts
        );
      });
      if (glbData instanceof ArrayBuffer) {
        const glbPath = `${modelFolder}/${safeBase}.glb`;
        zip.file(glbPath, glbData);
        fileList.push(glbPath);
      } else {
        const gltfPath = `${modelFolder}/${safeBase}.gltf`;
        zip.file(gltfPath, JSON.stringify(glbData, null, 2));
        fileList.push(gltfPath);
      }
    } catch {
      // Fallback: if GLTFExporter fails in headless env, still provide valid OBJ/MTL or JSON
      const fallbackPath = `${modelFolder}/${safeBase}.export-note.txt`;
      zip.file(fallbackPath, 'GLB binary ixracı bu mühitdə mövcud olmadı.');
      fileList.push(fallbackPath);
    }
  }

  // 4) Optional Threelender project JSON & Custom Skybox image file
  if (sceneDoc.world.skyEnabled && sceneDoc.world.skyImageDataUrl) {
    const skyDecoded = dataUrlToUint8(sceneDoc.world.skyImageDataUrl);
    if (skyDecoded) {
      const skyBase = sanitizeIdentifier(
        (sceneDoc.world.skyImageName || 'custom_sky').replace(/\.[^.]+$/, ''),
        'custom_sky'
      ).toLowerCase();
      const skyPath = `skybox/${skyBase}${skyDecoded.ext}`;
      zip.file(skyPath, skyDecoded.bytes);
      fileList.push(skyPath);
    }
  }

  if (options.includeProjectJson) {
    const projectPath = 'project.json';
    zip.file(projectPath, serializeScene(sceneDoc));
    fileList.push(projectPath);
  }

  // 5) Archive manifest metadata
  const manifestPath = 'manifest.json';
  zip.file(
    manifestPath,
    JSON.stringify(
      {
        generator: 'Threelender',
        sceneName: sceneDoc.name,
        exportedAt: new Date().toISOString(),
        format: options.format,
        modelFolder,
        textureCount,
        files: fileList,
      },
      null,
      2
    )
  );
  fileList.push(manifestPath);

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    fileName: `${safeBase}.zip`,
    fileList,
    textureCount,
    sizeBytes: blob.size,
    blob,
  };
}

export function triggerZipDownload(summary: ZipExportSummary): void {
  const url = URL.createObjectURL(summary.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = summary.fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
