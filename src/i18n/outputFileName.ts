import type { LanguageCode } from './translations';
import { localizeEntityName } from './names';

const OUTPUT_FILE_LABELS: Record<LanguageCode, string> = {
  en: 'Output file',
  az: 'Çıxış faylı',
  tr: 'Çıktı dosyası',
  ru: 'Имя файла',
  de: 'Ausgabedatei',
  fr: 'Fichier de sortie',
  es: 'Archivo de salida',
  it: 'File di output',
  pt: 'Arquivo de saída',
  nl: 'Uitvoerbestand',
  pl: 'Plik wyjściowy',
  uk: 'Вихідний файл',
  zh: '输出文件',
  ja: '出力ファイル',
  ko: '출력 파일',
  ar: 'ملف الإخراج',
  kk: 'Шығыс файлы',
  uz: 'Chiqish fayli',
  ka: 'გამომავალი ფაილი',
  fa: 'فایل خروجی',
  hi: 'आउटपुट फ़ाइल',
  id: 'File keluaran',
  ms: 'Fail output',
  vi: 'Tệp đầu ra',
  th: 'ไฟล์เอาต์พุต',
  sv: 'Utdatafil',
  cs: 'Výstupní soubor',
  ro: 'Fișier ieșire',
  hu: 'Kimeneti fájl',
  el: 'Αρχείο εξόδου',
};

export function getOutputFileLabel(lang: LanguageCode): string {
  return OUTPUT_FILE_LABELS[lang] ?? OUTPUT_FILE_LABELS.en;
}

const KNOWN_EXT_RE = /\.(three\.json|optimized\.js|optimized\.ts|super\.js|super\.ts|glb|gltf|obj|mtl|stl|ply|fbx|dae|3ds|dxf|zip|json|png|js|ts|f3db)$/i;

/**
 * Sanitizes a user-supplied or localized name into a safe cross-platform filename stem.
 * Preserves Unicode letters/digits (Azerbaijani, Turkish, Russian, CJK, Arabic, etc.)
 * while removing forbidden filesystem characters and collapsing whitespace to hyphens.
 */
export function sanitizeFileStem(raw: string, fallback = 'threelender-scene'): string {
  const withoutExt = raw.trim().replace(KNOWN_EXT_RE, '');
  const cleaned = withoutExt
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.\-_]+|[.\-_]+$/g, '')
    .toLowerCase();
  if (!cleaned) return fallback;
  return cleaned.slice(0, 64).replace(/[.\-_]+$/g, '') || fallback;
}

/**
 * Returns a localized, filesystem-safe filename stem for a scene or object name.
 */
export function getLocalizedFileStem(
  rawName: string,
  lang: LanguageCode,
  fallback = 'threelender-scene'
): string {
  return sanitizeFileStem(localizeEntityName(rawName, lang), fallback);
}

/**
 * Resolves the final export filename stem from an optional user override or localized default.
 */
export function resolveExportStem(
  customName: string | undefined,
  rawDefaultName: string,
  lang: LanguageCode,
  fallback = 'threelender-scene'
): string {
  const trimmed = customName?.trim();
  if (trimmed) {
    return sanitizeFileStem(trimmed, getLocalizedFileStem(rawDefaultName, lang, fallback));
  }
  return getLocalizedFileStem(rawDefaultName, lang, fallback);
}
