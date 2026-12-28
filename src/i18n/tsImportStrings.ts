import type { LanguageCode } from './translations';

export interface TsImportStrings {
  toastTsImported: string;
  toastTsAnimatedSuffix: string;
  toastTsImportError: string;
  optExportModelsGroup: string;
  optExportCodeGroup: string;
  optExportZip: string;
  optExportSceneJson: string;
  optExportAllHint: string;
}

const EN: TsImportStrings = {
  toastTsImported: 'TypeScript (.ts) imported',
  toastTsAnimatedSuffix: 'with keyframes',
  toastTsImportError: 'Could not import .ts file',
  optExportModelsGroup: '3D Model Formats',
  optExportCodeGroup: 'Code & Data',
  optExportZip: 'ZIP',
  optExportSceneJson: 'Scene JSON',
  optExportAllHint: 'Export the optimized model in any supported format',
};

const PACKS: Partial<Record<LanguageCode, TsImportStrings>> = {
  en: EN,
  az: {
    toastTsImported: 'TypeScript (.ts) idxal edildi',
    toastTsAnimatedSuffix: 'keyframe-lərlə birlikdə',
    toastTsImportError: '.ts faylı idxal edilə bilmədi',
    optExportModelsGroup: '3D Model Formatları',
    optExportCodeGroup: 'Kod və Data',
    optExportZip: 'ZIP',
    optExportSceneJson: 'Səhnə JSON',
    optExportAllHint: 'Optimallaşdırılmış modeli istənilən dəstəklənən formatda ixrac et',
  },
  tr: {
    toastTsImported: 'TypeScript (.ts) içe aktarıldı',
    toastTsAnimatedSuffix: 'anahtar karelerle birlikte',
    toastTsImportError: '.ts dosyası içe aktarılamadı',
    optExportModelsGroup: '3D Model Formatları',
    optExportCodeGroup: 'Kod ve Veri',
    optExportZip: 'ZIP',
    optExportSceneJson: 'Sahne JSON',
    optExportAllHint: 'Optimize edilmiş modeli desteklenen herhangi bir formatta dışa aktar',
  },
  ru: {
    toastTsImported: 'TypeScript (.ts) импортирован',
    toastTsAnimatedSuffix: 'с ключевыми кадрами',
    toastTsImportError: 'Не удалось импортировать файл .ts',
    optExportModelsGroup: 'Форматы 3D моделей',
    optExportCodeGroup: 'Код и данные',
    optExportZip: 'ZIP',
    optExportSceneJson: 'Сцена JSON',
    optExportAllHint: 'Экспортируйте оптимизированную модель в любом поддерживаемом формате',
  },
};

export function getTsImportStrings(lang: LanguageCode): TsImportStrings {
  return PACKS[lang] ?? EN;
}
