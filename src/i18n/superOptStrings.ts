import type { LanguageCode } from './translations';

export interface SuperOptStrings {
  tolerance: string;
  quantizedMesh: string;
  contourSimplify: string;
  compactCode: string;
  drawCalls: string;
  degenerateRemoved: string;
  contourPtsSaved: string;
  quantizedCount: string;
  polyhedraLabel: string;
  tsSize: string;
}

const EN: SuperOptStrings = {
  tolerance: 'Error tolerance',
  quantizedMesh: 'Quantized Base64 meshes',
  contourSimplify: 'RDP contour simplify',
  compactCode: 'Compact output',
  drawCalls: 'Draw calls',
  degenerateRemoved: 'Degenerate tris removed',
  contourPtsSaved: 'Contour pts saved',
  quantizedCount: 'Quantized meshes',
  polyhedraLabel: 'Polyhedra / Knots',
  tsSize: 'TS',
};

const PACKS: Partial<Record<LanguageCode, SuperOptStrings>> = {
  en: EN,
  az: {
    tolerance: 'Xəta həddi',
    quantizedMesh: 'Quantized Base64 mesh',
    contourSimplify: 'RDP kontur sadələşdirmə',
    compactCode: 'Kompakt kod',
    drawCalls: 'Draw call',
    degenerateRemoved: 'Silinən boş üçbucaq',
    contourPtsSaved: 'Sadələşdirilən nöqtə',
    quantizedCount: 'Quantized mesh',
    polyhedraLabel: 'Çoxüzlü / Düyün',
    tsSize: 'TS',
  },
  tr: {
    tolerance: 'Hata sınırı',
    quantizedMesh: 'Quantized Base64 mesh',
    contourSimplify: 'RDP kontur sadeleştirme',
    compactCode: 'Kompakt çıktı',
    drawCalls: 'Çizim çağrısı',
    degenerateRemoved: 'Silinen boş üçgen',
    contourPtsSaved: 'Azaltılan kontur noktası',
    quantizedCount: 'Quantized mesh',
    polyhedraLabel: 'Çok yüzlü / Düğüm',
    tsSize: 'TS',
  },
  ru: {
    tolerance: 'Допуск ошибки',
    quantizedMesh: 'Квантованные Base64 меши',
    contourSimplify: 'Упрощение контуров RDP',
    compactCode: 'Компактный код',
    drawCalls: 'Draw calls',
    degenerateRemoved: 'Удалено вырожд. треуг.',
    contourPtsSaved: 'Сэкономлено точек',
    quantizedCount: 'Квантованных мешей',
    polyhedraLabel: 'Многогранники / Узлы',
    tsSize: 'TS',
  },
};

export function getSuperOptStrings(lang: LanguageCode): SuperOptStrings {
  return PACKS[lang] ?? EN;
}
