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
  // .tlndr advanced params
  tlndrIncludeCamera: string;
  tlndrDropNormals: string;
  tlndrFloat16Kf: string;
  tlndrQuant12: string;
  tlndrBlackHole: string;
  tlndrQuant8: string;
  tlndrUltraThin: string;
  tlndrUniqueMeshes: string;
  tlndrParametric: string;
  tlndrQuantized: string;
  tlndrVertexColors: string;
  tlndrObjectsUnit: string;
  tlndrEstimatedSize: string;
  tlndrEntropyCodec: string;
  tlndrExperimentalLossyTitle: string;
  tlndrLossyWarning: string;
  tlndrSafeFallbacksLabel: string;
  tlndrEnableLossy: string;
  tlndrLossyDisabledInLossless: string;
  tlndrSuperLosslessTitle: string;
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
    'Safe Q16 delta-SoA + varint indices + exact color palette + binary SoA keyframes + separate Manifest/Binary blocks.',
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
  tlndrIncludeCamera: 'Include live camera view',
  tlndrDropNormals: 'Drop normals (recompute on load)',
  tlndrFloat16Kf: 'Float16 keyframes (half size)',
  tlndrQuant12: 'Q12 positions (12-bit instead of Q16)',
  tlndrBlackHole: 'Black Hole mode — Lossy (Q10 + 1/2 keyframe thin + f16)',
  tlndrQuant8: 'Q8 extreme positions — Lossy (1 byte/axis)',
  tlndrUltraThin: 'Ultra-Thin — Lossy (4-bit colors + 1/4 keyframes + Q8)',
  tlndrUniqueMeshes: 'Unique meshes',
  tlndrParametric: 'Parametric',
  tlndrQuantized: 'Quantized',
  tlndrVertexColors: 'Vertex colors',
  tlndrObjectsUnit: 'objects',
  tlndrEstimatedSize: 'Estimated size',
  tlndrEntropyCodec: 'Entropy codec',
  tlndrExperimentalLossyTitle: 'Experimental / Lossy Options (OFF by default)',
  tlndrLossyWarning:
    'Lossy mode active: vertex precision, normals, colors, or keyframes may be reduced.',
  tlndrSafeFallbacksLabel: 'Auto-safe fallbacks',
  tlndrEnableLossy: 'Enable lossy compression',
  tlndrLossyDisabledInLossless: 'Disabled in Lossless mode',
  tlndrSuperLosslessTitle: 'Lossless compression (Super)',
};

const LOCALE_OVERRIDES: Partial<Record<LanguageCode, Partial<FeatureStrings>>> = {
  az: {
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
      'Təhlükəsiz Q16 delta-SoA + varint indekslər + dəqiq rəng palitrası + binar SoA keyframe-lər + ayrı Manifest/Binary blokları.',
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
    tlndrIncludeCamera: 'Cari kamera bucağını saxla',
    tlndrDropNormals: 'Normalları sil (açanda yenidən hesabla)',
    tlndrFloat16Kf: 'Float16 keyframe-lər (yarı həcm)',
    tlndrQuant12: 'Q12 pozisiyalar (Q16 əvəzinə 12-bit)',
    tlndrBlackHole: 'Qara Dəlik rejimi — İtkili (Q10 + 1/2 keyframe + f16)',
    tlndrQuant8: 'Q8 ekstremal pozisiyalar — İtkili (1 bayt/ox)',
    tlndrUltraThin: 'Ultra-Thin — İtkili (4-bit rəng + 1/4 keyframe + Q8)',
    tlndrUniqueMeshes: 'Unikal mesh',
    tlndrParametric: 'Parametrik',
    tlndrQuantized: 'Kvantlaşmış',
    tlndrVertexColors: 'Vertex rəngləri',
    tlndrObjectsUnit: 'obyekt',
    tlndrEstimatedSize: 'Təxmini ölçü',
    tlndrEntropyCodec: 'Entropiya kodeki',
    tlndrExperimentalLossyTitle: 'Eksperimental / İtkili Seçimlər (defolt olaraq bağlıdır)',
    tlndrLossyWarning:
      'İtkili rejim aktivdir: vertex dəqiqliyi, normallar, rənglər və ya keyframe-lər azala bilər.',
    tlndrSafeFallbacksLabel: 'Avto-təhlükəsiz fallback',
    tlndrEnableLossy: 'İtkili (lossy) sıxmanı aktivləşdir',
    tlndrLossyDisabledInLossless: 'İtkisiz (Lossless) rejimdə bağlıdır',
    tlndrSuperLosslessTitle: 'İtkisiz sıxma növləri (Super)',
  },
  tr: {
    recentsSection: 'Son Açılanlar',
    recentsEmpty: 'Henüz son dosya yok',
    recentsClear: 'Listeyi temizle',
    recentsObjectsUnit: 'nesne',
    exportTlndrMenu: 'Threelender Yerel (.tlndr) ★',
    tlndrModalTitle: 'Threelender Proje Dışa Aktarma (.tlndr)',
    tlndrFileName: 'Dosya adı',
    tlndrOptLevel: 'Optimizasyon Seviyesi',
    tlndrLosslessLabel: 'Kayıpsız',
    tlndrBalancedLabel: 'Dengeli',
    tlndrMaximumLabel: 'Maksimum',
    tlndrSuperLabel: 'Süper',
    tlndrExportBtn: 'Dışa Aktar (.tlndr)',
    tlndrCancelBtn: 'İptal',
    shapesToggleOpen: 'Geometrik Şekiller Paneli (Sürükle & Bırak)',
    shapesToggleClose: 'Şekiller Panelini Gizle',
    audioAddBtn: '+ Ses',
    audioMuteLabel: 'Sesi kapat',
    audioUnmuteLabel: 'Sesi aç',
    audioRemoveLabel: 'Ses parçasını kaldır',
    audioAddedToast: 'Ses parçası zaman çizelgesine eklendi',
    tlndrIncludeCamera: 'Mevcut kamera açısını dahil et',
    tlndrDropNormals: 'Normalleri kaldır (yüklerken yeniden hesapla)',
    tlndrFloat16Kf: 'Float16 anahtar kareler (yarı boyut)',
    tlndrQuant12: 'Q12 konumlar (Q16 yerine 12-bit)',
    tlndrBlackHole: 'Kara Delik modu — Kayıplı (Q10 + 1/2 keyframe + f16)',
    tlndrQuant8: 'Q8 aşırı konumlar — Kayıplı (1 bayt/eksen)',
    tlndrUltraThin: 'Ultra-Thin — Kayıplı (4-bit renk + 1/4 keyframe + Q8)',
    tlndrUniqueMeshes: 'Benzersiz mesh',
    tlndrParametric: 'Parametrik',
    tlndrQuantized: 'Kuantize',
    tlndrVertexColors: 'Vertex renkleri',
    tlndrObjectsUnit: 'nesne',
    tlndrEstimatedSize: 'Tahmini boyut',
    tlndrEntropyCodec: 'Entropi kodeği',
    tlndrExperimentalLossyTitle: 'Deneysel / Kayıplı Seçenekler (varsayılan kapalı)',
    tlndrLossyWarning:
      'Kayıplı mod aktif: vertex hassasiyeti, normaller, renkler veya anahtar kareler azalabilir.',
    tlndrSafeFallbacksLabel: 'Otomatik güvenli geri dönüş',
    tlndrEnableLossy: 'Kayıplı (lossy) sıkıştırmayı etkinleştir',
    tlndrLossyDisabledInLossless: 'Kayıpsız (Lossless) modda kapalıdır',
    tlndrSuperLosslessTitle: 'Kayıpsız sıkıştırma türleri (Süper)',
  },
  ru: {
    recentsSection: 'Недавние',
    recentsEmpty: 'Недавних файлов пока нет',
    recentsClear: 'Очистить список',
    recentsObjectsUnit: 'объект.',
    exportTlndrMenu: 'Проект Threelender (.tlndr) ★',
    tlndrModalTitle: 'Экспорт Threelender (.tlndr)',
    tlndrFileName: 'Имя файла',
    tlndrOptLevel: 'Уровень оптимизации',
    tlndrLosslessLabel: 'Без потерь',
    tlndrBalancedLabel: 'Сбалансир.',
    tlndrMaximumLabel: 'Максимум',
    tlndrSuperLabel: 'Супер',
    tlndrExportBtn: 'Экспорт .tlndr',
    tlndrCancelBtn: 'Отмена',
    shapesToggleOpen: 'Панель фигур (перетаскивание)',
    shapesToggleClose: 'Скрыть панель фигур',
    audioAddBtn: '+ Аудио',
    audioMuteLabel: 'Выключить звук',
    audioUnmuteLabel: 'Включить звук',
    audioRemoveLabel: 'Удалить аудиодорожку',
    tlndrIncludeCamera: 'Сохранить текущую камеру',
    tlndrDropNormals: 'Удалить нормали (пересчёт при загрузке)',
    tlndrFloat16Kf: 'Float16 ключевые кадры (в 2 раза меньше)',
    tlndrQuant12: 'Q12 позиции (12-бит вместо Q16)',
    tlndrBlackHole: 'Чёрная дыра — С потерями (Q10 + 1/2 кадров + f16)',
    tlndrQuant8: 'Q8 позиции — С потерями (1 байт/ось)',
    tlndrUltraThin: 'Ultra-Thin — С потерями (4-бит цвет + 1/4 кадров + Q8)',
    tlndrObjectsUnit: 'объектов',
    tlndrEstimatedSize: 'Ожидаемый размер',
    tlndrEntropyCodec: 'Энтропийный кодек',
    tlndrExperimentalLossyTitle: 'Экспериментально / С потерями (выкл. по умолчанию)',
    tlndrLossyWarning:
      'Активен режим с потерями: точность вершин, нормали, цвета или кадры могут быть снижены.',
    tlndrSafeFallbacksLabel: 'Авто-безопасный откат',
    tlndrEnableLossy: 'Включить сжатие с потерями (lossy)',
    tlndrLossyDisabledInLossless: 'Отключено в режиме «Без потерь»',
    tlndrSuperLosslessTitle: 'Методы сжатия без потерь (Супер)',
  },
  de: {
    recentsSection: 'Zuletzt geöffnet',
    recentsEmpty: 'Keine aktuellen Dateien',
    recentsClear: 'Liste leeren',
    tlndrModalTitle: 'Threelender exportieren (.tlndr)',
    tlndrFileName: 'Dateiname',
    tlndrOptLevel: 'Optimierungsstufe',
    tlndrLosslessLabel: 'Verlustfrei',
    tlndrBalancedLabel: 'Ausgewogen',
    tlndrCancelBtn: 'Abbrechen',
    shapesToggleOpen: 'Formen-Panel (Drag & Drop)',
    shapesToggleClose: 'Formen-Panel ausblenden',
    audioAddBtn: '+ Audio',
    tlndrIncludeCamera: 'Aktuelle Kamera einschließen',
    tlndrObjectsUnit: 'Objekte',
    tlndrEstimatedSize: 'Geschätzte Größe',
  },
  fr: {
    recentsSection: 'Récents',
    recentsEmpty: 'Aucun fichier récent',
    recentsClear: 'Effacer',
    tlndrModalTitle: 'Exporter Threelender (.tlndr)',
    tlndrFileName: 'Nom du fichier',
    tlndrOptLevel: "Niveau d'optimisation",
    tlndrLosslessLabel: 'Sans perte',
    tlndrBalancedLabel: 'Équilibré',
    tlndrCancelBtn: 'Annuler',
    shapesToggleOpen: 'Panneau Formes (Glisser-déposer)',
    shapesToggleClose: 'Masquer Formes',
    audioAddBtn: '+ Audio',
    tlndrIncludeCamera: 'Inclure la caméra actuelle',
    tlndrObjectsUnit: 'objets',
    tlndrEstimatedSize: 'Taille estimée',
  },
  es: {
    recentsSection: 'Recientes',
    recentsEmpty: 'Aún no hay archivos recientes',
    recentsClear: 'Limpiar',
    tlndrModalTitle: 'Exportar Threelender (.tlndr)',
    tlndrFileName: 'Nombre del archivo',
    tlndrOptLevel: 'Nivel de optimización',
    tlndrLosslessLabel: 'Sin pérdida',
    tlndrBalancedLabel: 'Equilibrado',
    tlndrCancelBtn: 'Cancelar',
    shapesToggleOpen: 'Panel de Formas (Arrastrar y soltar)',
    shapesToggleClose: 'Ocultar Formas',
    audioAddBtn: '+ Audio',
    tlndrIncludeCamera: 'Incluir cámara actual',
    tlndrObjectsUnit: 'objetos',
    tlndrEstimatedSize: 'Tamaño estimado',
  },
  it: {
    recentsSection: 'Recenti',
    recentsEmpty: 'Nessun file recente',
    recentsClear: 'Cancella',
    tlndrModalTitle: 'Esporta Threelender (.tlndr)',
    tlndrFileName: 'Nome file',
    tlndrLosslessLabel: 'Senza perdita',
    tlndrCancelBtn: 'Annulla',
    audioAddBtn: '+ Audio',
    tlndrObjectsUnit: 'oggetti',
  },
  pt: {
    recentsSection: 'Recentes',
    recentsEmpty: 'Nenhum arquivo recente',
    recentsClear: 'Limpar',
    tlndrModalTitle: 'Exportar Threelender (.tlndr)',
    tlndrFileName: 'Nome do arquivo',
    tlndrLosslessLabel: 'Sem perdas',
    tlndrCancelBtn: 'Cancelar',
    audioAddBtn: '+ Áudio',
    tlndrObjectsUnit: 'objetos',
  },
  nl: { recentsSection: 'Recent', recentsEmpty: 'Geen recente bestanden', tlndrCancelBtn: 'Annuleren', tlndrObjectsUnit: 'objecten' },
  pl: { recentsSection: 'Ostatnie', recentsEmpty: 'Brak ostatnich plików', tlndrCancelBtn: 'Anuluj', tlndrObjectsUnit: 'obiektów' },
  uk: { recentsSection: 'Нещодавні', recentsEmpty: 'Нещодавніх файлів ще немає', tlndrCancelBtn: 'Скасувати', audioAddBtn: '+ Аудіо', tlndrObjectsUnit: 'обʼєктів' },
  zh: { recentsSection: '最近打开', recentsEmpty: '暂无最近文件', recentsClear: '清空', tlndrModalTitle: '导出 Threelender (.tlndr)', tlndrFileName: '文件名', tlndrOptLevel: '优化级别', tlndrLosslessLabel: '无损', tlndrBalancedLabel: '均衡', tlndrMaximumLabel: '最大', tlndrSuperLabel: '超级', tlndrExportBtn: '导出 .tlndr', tlndrCancelBtn: '取消', audioAddBtn: '+ 音频', tlndrObjectsUnit: '对象', tlndrEstimatedSize: '预计大小' },
  ja: { recentsSection: '最近開いたファイル', recentsEmpty: '最近のファイルはありません', recentsClear: 'クリア', tlndrModalTitle: 'Threelender を書き出し (.tlndr)', tlndrFileName: 'ファイル名', tlndrLosslessLabel: '可逆', tlndrCancelBtn: 'キャンセル', audioAddBtn: '+ 音声', tlndrObjectsUnit: '個' },
  ko: { recentsSection: '최근 항목', recentsEmpty: '최근 파일이 없습니다', recentsClear: '지우기', tlndrModalTitle: 'Threelender 내보내기 (.tlndr)', tlndrFileName: '파일 이름', tlndrLosslessLabel: '무손실', tlndrCancelBtn: '취소', audioAddBtn: '+ 오디오', tlndrObjectsUnit: '개' },
  ar: { recentsSection: 'الأخيرة', recentsEmpty: 'لا توجد ملفات حديثة', recentsClear: 'مسح', tlndrModalTitle: 'تصدير Threelender (.tlndr)', tlndrFileName: 'اسم الملف', tlndrLosslessLabel: 'بدون فقدان', tlndrCancelBtn: 'إلغاء', audioAddBtn: '+ صوت', tlndrObjectsUnit: 'كائنات' },
  kk: { recentsSection: 'Соңғылар', recentsEmpty: 'Соңғы файлдар жоқ', tlndrCancelBtn: 'Болдырмау', audioAddBtn: '+ Аудио', tlndrObjectsUnit: 'нысан' },
  uz: { recentsSection: 'Soʻnggilar', recentsEmpty: 'Soʻnggi fayllar yoʻq', tlndrCancelBtn: 'Bekor qilish', audioAddBtn: '+ Audio', tlndrObjectsUnit: 'obyekt' },
  ka: { recentsSection: 'ბოლოს გახსნილი', recentsEmpty: 'ფაილები ჯერ არ არის', tlndrCancelBtn: 'გაუქმება', audioAddBtn: '+ აუდიო', tlndrObjectsUnit: 'ობიექტი' },
  fa: { recentsSection: 'اخیر', recentsEmpty: 'فایل اخیری وجود ندارد', tlndrCancelBtn: 'لغو', audioAddBtn: '+ صدا', tlndrObjectsUnit: 'شیء' },
  hi: { recentsSection: 'हाल ही में', recentsEmpty: 'कोई हालिया फ़ाइल नहीं', tlndrCancelBtn: 'रद्द करें', audioAddBtn: '+ ऑडियो', tlndrObjectsUnit: 'ऑब्जेक्ट' },
  id: { recentsSection: 'Terbaru', recentsEmpty: 'Belum ada file terbaru', tlndrCancelBtn: 'Batal', tlndrObjectsUnit: 'objek' },
  ms: { recentsSection: 'Terkini', recentsEmpty: 'Tiada fail terkini', tlndrCancelBtn: 'Batal', tlndrObjectsUnit: 'objek' },
  vi: { recentsSection: 'Gần đây', recentsEmpty: 'Chưa có tệp gần đây', tlndrCancelBtn: 'Hủy', audioAddBtn: '+ Âm thanh', tlndrObjectsUnit: 'đối tượng' },
  th: { recentsSection: 'ล่าสุด', recentsEmpty: 'ยังไม่มีไฟล์ล่าสุด', tlndrCancelBtn: 'ยกเลิก', audioAddBtn: '+ เสียง', tlndrObjectsUnit: 'วัตถุ' },
  sv: { recentsSection: 'Senaste', recentsEmpty: 'Inga senaste filer', tlndrCancelBtn: 'Avbryt', tlndrObjectsUnit: 'objekt' },
  cs: { recentsSection: 'Nedávné', recentsEmpty: 'Žádné nedávné soubory', tlndrCancelBtn: 'Zrušit', tlndrObjectsUnit: 'objektů' },
  ro: { recentsSection: 'Recente', recentsEmpty: 'Niciun fișier recent', tlndrCancelBtn: 'Anulare', tlndrObjectsUnit: 'obiecte' },
  hu: { recentsSection: 'Legutóbbi', recentsEmpty: 'Nincsenek legutóbbi fájlok', tlndrCancelBtn: 'Mégse', tlndrObjectsUnit: 'objektum' },
  el: { recentsSection: 'Πρόσφατα', recentsEmpty: 'Δεν υπάρχουν πρόσφατα αρχεία', tlndrCancelBtn: 'Ακύρωση', tlndrObjectsUnit: 'αντικείμενα' },
};

export function getFeatureStrings(lang: LanguageCode): FeatureStrings {
  const override = LOCALE_OVERRIDES[lang];
  if (!override) return EN_FEATURES;
  return { ...EN_FEATURES, ...override };
}
