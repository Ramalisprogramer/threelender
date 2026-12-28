import type { LanguageCode } from './translations';

export interface FeatureStrings {
  // Recents
  recentsSection: string;
  recentsEmpty: string;
  recentsClear: string;
  recentsObjectsUnit: string;
  recentsReopenHint: string;
  // .tlndr Export & Menu
  exportTlndrMenu: string;
  tlndrModalTitle: string;
  tlndrFileName: string;
  tlndrOptLevel: string;
  tlndrLosslessLabel: string;
  tlndrLosslessDesc: string;
  tlndrBalancedLabel: string;
  tlndrBalancedDesc: string;
  tlndrMaximumLabel: string;
  tlndrMaximumDesc: string;
  tlndrSuperLabel: string;
  tlndrSuperDesc: string;
  tlndrExportBtn: string;
  tlndrCancelBtn: string;
  // Shapes Panel
  shapesToggleOpen: string;
  shapesToggleClose: string;
  // Audio
  audioAddBtn: string;
  audioMuteLabel: string;
  audioUnmuteLabel: string;
  audioRemoveLabel: string;
  audioTooLargeToast: string;
  audioUnsupportedToast: string;
  audioAddedToast: string;
}

const EN_FEATURES: FeatureStrings = {
  recentsSection: 'Recents',
  recentsEmpty: 'No recent files yet',
  recentsClear: 'Clear recents',
  recentsObjectsUnit: 'objs',
  recentsReopenHint: 'Select the file from disk to reload this project',
  exportTlndrMenu: 'Threelender Native (.tlndr) ★',
  tlndrModalTitle: 'Export Threelender Native (.tlndr)',
  tlndrFileName: 'File name',
  tlndrOptLevel: 'Optimization Level',
  tlndrLosslessLabel: 'Lossless',
  tlndrLosslessDesc: '100% original Float32 vertices, normals & exact geometry.',
  tlndrBalancedLabel: 'Balanced',
  tlndrBalancedDesc: 'Restores simple primitives, welds vertices & strips zero UVs.',
  tlndrMaximumLabel: 'Maximum',
  tlndrMaximumDesc: 'Adds Uint16 position quantization for compact archives.',
  tlndrSuperLabel: 'Super',
  tlndrSuperDesc:
    'Delta-SoA positions + varint indices + color palette + binary SoA keyframes (all scene data preserved).',
  tlndrExportBtn: 'Export .tlndr',
  tlndrCancelBtn: 'Cancel',
  shapesToggleOpen: 'Geometric Shapes Panel (Drag & Drop)',
  shapesToggleClose: 'Hide Shapes Panel',
  audioAddBtn: '+ Audio',
  audioMuteLabel: 'Mute audio',
  audioUnmuteLabel: 'Unmute audio',
  audioRemoveLabel: 'Remove audio track',
  audioTooLargeToast: 'Audio file is too large (max 32 MB)',
  audioUnsupportedToast: 'Unsupported audio format (use MP3, WAV, OGG, M4A, or WebM)',
  audioAddedToast: 'Audio track added to timeline',
};

const AZ_FEATURES: FeatureStrings = {
  recentsSection: 'Son Açılanlar (Recents)',
  recentsEmpty: 'Hələ son açılan fayl yoxdur',
  recentsClear: 'Siyahını təmizlə',
  recentsObjectsUnit: 'obyekt',
  recentsReopenHint: 'Bu layihəni yenidən yükləmək üçün faylı diskdən seçin',
  exportTlndrMenu: 'Threelender Layihə (.tlndr) ★',
  tlndrModalTitle: 'Threelender Layihə Eksportu (.tlndr)',
  tlndrFileName: 'Fayl adı',
  tlndrOptLevel: 'Optimizasiya Səviyyəsi',
  tlndrLosslessLabel: 'İtkisiz',
  tlndrLosslessDesc: '100% orijinal Float32 koordinatlar, normallar və dəyişməz həndəsə.',
  tlndrBalancedLabel: 'Balanslı',
  tlndrBalancedDesc: 'Sadə fiqurları parametrik saxlayır, vertex weld və boş UV təmizləmə.',
  tlndrMaximumLabel: 'Maksimum',
  tlndrMaximumDesc: 'Uint16 koordinat kvantlaşdırması ilə daha kiçik arxiv.',
  tlndrSuperLabel: 'Super',
  tlndrSuperDesc:
    'Delta-SoA pozisiyalar + varint indekslər + rəng palitrası + binar SoA keyframe-lər (bütün səhnə məlumatları qorunur).',
  tlndrExportBtn: 'İxrac et (.tlndr)',
  tlndrCancelBtn: 'Ləğv et',
  shapesToggleOpen: 'Həndəsi Fiqurlar Paneli (Dart & At)',
  shapesToggleClose: 'Fiqurlar Panelini Bağla',
  audioAddBtn: '+ Audio',
  audioMuteLabel: 'Səsi söndür',
  audioUnmuteLabel: 'Səsi aç',
  audioRemoveLabel: 'Audio treki sil',
  audioTooLargeToast: 'Audio fayl çox böyükdür (maksimum 32 MB)',
  audioUnsupportedToast: 'Dəstəklənməyən audio formatı (MP3, WAV, OGG, M4A və ya WebM)',
  audioAddedToast: 'Audio trek timeline-a əlavə olundu',
};

export function getFeatureStrings(lang: LanguageCode): FeatureStrings {
  return lang === 'az' ? AZ_FEATURES : EN_FEATURES;
}
