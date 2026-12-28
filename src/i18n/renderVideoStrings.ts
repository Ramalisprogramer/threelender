import type { LanguageCode } from './translations';

export interface RenderVideoStrings {
  tabImage: string;
  tabVideo: string;
  resolution: string;
  fps: string;
  frameRange: string;
  cameraMode: string;
  cameraModeScene: string;
  cameraModeSceneHint: string;
  cameraModeTurntable: string;
  quality: string;
  qualityStandard: string;
  qualityHigh: string;
  qualityUltra: string;
  format: string;
  includeGrid: string;
  startRenderVideo: string;
  cancelRender: string;
  rerenderVideo: string;
  downloadVideo: string;
  renderingFrame: string;
  durationLabel: string;
  sizeLabel: string;
  unsupportedVideo: string;
  trackObject: string;
  trackCamera: string;
  cameraKeyframeBtn: string;
  cameraUpdateBtn: string;
  cameraRemoveKeyframe: string;
  cameraKfAdded: string;
  cameraKfUpdated: string;
  cameraKfRemoved: string;
  cameraKeyframeTitle: string;
  cameraTrackEmptyHint: string;
  videoRenderedToast: string;
  videoDownloadedToast: string;
  videoFailedToast: string;
  videoCancelledToast: string;
  renderVideoBtn: string;
  hasCameraTrackBadge: string;
  noCameraTrackBadge: string;
  preset720: string;
  preset1080: string;
  presetSquare: string;
  presetVertical: string;
}

const EN: RenderVideoStrings = {
  tabImage: 'Image (PNG)',
  tabVideo: 'Video',
  resolution: 'Resolution',
  fps: 'FPS',
  frameRange: 'Frame Range',
  cameraMode: 'Camera',
  cameraModeScene: 'Active / Keyframes',
  cameraModeSceneHint: 'Follows camera keyframes if set, otherwise uses current view.',
  cameraModeTurntable: '360° Turntable',
  quality: 'Quality',
  qualityStandard: 'Standard',
  qualityHigh: 'High',
  qualityUltra: 'Ultra',
  format: 'Format',
  includeGrid: 'Show grid & axes',
  startRenderVideo: 'Render Video',
  cancelRender: 'Cancel',
  rerenderVideo: 'Render Again',
  downloadVideo: 'Download Video',
  renderingFrame: 'Rendering frame',
  durationLabel: 'Duration',
  sizeLabel: 'Size',
  unsupportedVideo: 'Your browser does not support video recording from canvas.',
  trackObject: 'Object',
  trackCamera: 'Camera',
  cameraKeyframeBtn: 'Cam Key',
  cameraUpdateBtn: 'Update Cam',
  cameraRemoveKeyframe: 'Remove camera keyframe',
  cameraKfAdded: 'Camera keyframe added at frame',
  cameraKfUpdated: 'Camera keyframe updated at frame',
  cameraKfRemoved: 'Camera keyframe removed at frame',
  cameraKeyframeTitle: 'Record current camera position & angle as keyframe',
  cameraTrackEmptyHint: 'Orbit the camera and add at least 2 camera keyframes to animate it.',
  videoRenderedToast: 'Video render complete',
  videoDownloadedToast: 'Video downloaded',
  videoFailedToast: 'Video render failed',
  videoCancelledToast: 'Video render cancelled',
  renderVideoBtn: 'Video',
  hasCameraTrackBadge: 'Animated camera',
  noCameraTrackBadge: 'Static camera',
  preset720: '720p HD (1280×720)',
  preset1080: '1080p Full HD (1920×1080)',
  presetSquare: 'Square (1080×1080)',
  presetVertical: 'Vertical (720×1280)',
};

const AZ: RenderVideoStrings = {
  tabImage: 'Şəkil (PNG)',
  tabVideo: 'Video',
  resolution: 'Ölçü',
  fps: 'FPS',
  frameRange: 'Kadr aralığı',
  cameraMode: 'Kamera',
  cameraModeScene: 'Cari / Keyframe-lər',
  cameraModeSceneHint: 'Kamera keyframe-ləri varsa onları izləyir, yoxdursa cari baxışı saxlayır.',
  cameraModeTurntable: '360° Fırlanma',
  quality: 'Keyfiyyət',
  qualityStandard: 'Standart',
  qualityHigh: 'Yüksək',
  qualityUltra: 'Ultra',
  format: 'Format',
  includeGrid: 'Tor və oxları göstər',
  startRenderVideo: 'Videonu Render Et',
  cancelRender: 'Ləğv et',
  rerenderVideo: 'Yenidən Render Et',
  downloadVideo: 'Videonu Yüklə',
  renderingFrame: 'Kadr render olunur',
  durationLabel: 'Müddət',
  sizeLabel: 'Həcm',
  unsupportedVideo: 'Brauzeriniz canvas-dan video yazmanı dəstəkləmir.',
  trackObject: 'Obyekt',
  trackCamera: 'Kamera',
  cameraKeyframeBtn: 'Kamera KF',
  cameraUpdateBtn: 'Kameranı Yenilə',
  cameraRemoveKeyframe: 'Kamera keyframe-ni sil',
  cameraKfAdded: 'Kamera keyframe-i əlavə edildi:',
  cameraKfUpdated: 'Kamera keyframe-i yeniləndi:',
  cameraKfRemoved: 'Kamera keyframe-i silindi:',
  cameraKeyframeTitle: 'Cari kamera mövqeyini və bucağını keyframe kimi qeyd et',
  cameraTrackEmptyHint: 'Kameranı fırladıb hərəkət etdirmək üçün ən azı 2 kamera keyframe-i əlavə edin.',
  videoRenderedToast: 'Video render tamamlandı',
  videoDownloadedToast: 'Video yükləndi',
  videoFailedToast: 'Video render xətası baş verdi',
  videoCancelledToast: 'Video render ləğv edildi',
  renderVideoBtn: 'Video',
  hasCameraTrackBadge: 'Animasiyalı kamera',
  noCameraTrackBadge: 'Sabit kamera',
  preset720: '720p HD (1280×720)',
  preset1080: '1080p Full HD (1920×1080)',
  presetSquare: 'Kvadrat (1080×1080)',
  presetVertical: 'Şaquli (720×1280)',
};

const TR: RenderVideoStrings = {
  tabImage: 'Görsel (PNG)',
  tabVideo: 'Video',
  resolution: 'Çözünürlük',
  fps: 'FPS',
  frameRange: 'Kare Aralığı',
  cameraMode: 'Kamera',
  cameraModeScene: 'Mevcut / Anahtar Kareler',
  cameraModeSceneHint: 'Kamera anahtar kareleri varsa takip eder, yoksa mevcut açıyı kullanır.',
  cameraModeTurntable: '360° Dönüş',
  quality: 'Kalite',
  qualityStandard: 'Standart',
  qualityHigh: 'Yüksek',
  qualityUltra: 'Ultra',
  format: 'Format',
  includeGrid: 'Izgara ve eksenleri göster',
  startRenderVideo: 'Videoyu Render Et',
  cancelRender: 'İptal',
  rerenderVideo: 'Yeniden Render Et',
  downloadVideo: 'Videoyu İndir',
  renderingFrame: 'Kare işleniyor',
  durationLabel: 'Süre',
  sizeLabel: 'Boyut',
  unsupportedVideo: 'Tarayıcınız tuvalden video kaydını desteklemiyor.',
  trackObject: 'Nesne',
  trackCamera: 'Kamera',
  cameraKeyframeBtn: 'Kamera KF',
  cameraUpdateBtn: 'Kamerayı Güncelle',
  cameraRemoveKeyframe: 'Kamera anahtar karesini sil',
  cameraKfAdded: 'Kamera anahtar karesi eklendi:',
  cameraKfUpdated: 'Kamera anahtar karesi güncellendi:',
  cameraKfRemoved: 'Kamera anahtar karesi silindi:',
  cameraKeyframeTitle: 'Mevcut kamera konumunu ve açısını anahtar kare olarak kaydet',
  cameraTrackEmptyHint: 'Kamerayı canlandırmak için en az 2 kamera anahtar karesi ekleyin.',
  videoRenderedToast: 'Video render tamamlandı',
  videoDownloadedToast: 'Video indirildi',
  videoFailedToast: 'Video render başarısız',
  videoCancelledToast: 'Video render iptal edildi',
  renderVideoBtn: 'Video',
  hasCameraTrackBadge: 'Animasyonlu kamera',
  noCameraTrackBadge: 'Sabit kamera',
  preset720: '720p HD (1280×720)',
  preset1080: '1080p Full HD (1920×1080)',
  presetSquare: 'Kare (1080×1080)',
  presetVertical: 'Dikey (720×1280)',
};

const RU: RenderVideoStrings = {
  tabImage: 'Изображение (PNG)',
  tabVideo: 'Видео',
  resolution: 'Разрешение',
  fps: 'FPS',
  frameRange: 'Диапазон кадров',
  cameraMode: 'Камера',
  cameraModeScene: 'Текущая / Ключи',
  cameraModeSceneHint: 'Следует ключам камеры, если они есть, иначе использует текущий ракурс.',
  cameraModeTurntable: 'Облёт 360°',
  quality: 'Качество',
  qualityStandard: 'Стандарт',
  qualityHigh: 'Высокое',
  qualityUltra: 'Ультра',
  format: 'Формат',
  includeGrid: 'Показать сетку и оси',
  startRenderVideo: 'Рендер видео',
  cancelRender: 'Отмена',
  rerenderVideo: 'Рендерить снова',
  downloadVideo: 'Скачать видео',
  renderingFrame: 'Рендеринг кадра',
  durationLabel: 'Длительность',
  sizeLabel: 'Размер',
  unsupportedVideo: 'Ваш браузер не поддерживает запись видео с canvas.',
  trackObject: 'Объект',
  trackCamera: 'Камера',
  cameraKeyframeBtn: 'Ключ камеры',
  cameraUpdateBtn: 'Обновить камеру',
  cameraRemoveKeyframe: 'Удалить ключ камеры',
  cameraKfAdded: 'Добавлен ключ камеры на кадре',
  cameraKfUpdated: 'Обновлён ключ камеры на кадре',
  cameraKfRemoved: 'Удалён ключ камеры на кадре',
  cameraKeyframeTitle: 'Сохранить текущую позицию и угол камеры как ключ',
  cameraTrackEmptyHint: 'Поверните камеру и добавьте минимум 2 ключа камеры для анимации.',
  videoRenderedToast: 'Рендер видео завершён',
  videoDownloadedToast: 'Видео скачано',
  videoFailedToast: 'Ошибка рендера видео',
  videoCancelledToast: 'Рендер видео отменён',
  renderVideoBtn: 'Видео',
  hasCameraTrackBadge: 'Анимированная камера',
  noCameraTrackBadge: 'Статичная камера',
  preset720: '720p HD (1280×720)',
  preset1080: '1080p Full HD (1920×1080)',
  presetSquare: 'Квадрат (1080×1080)',
  presetVertical: 'Вертикаль (720×1280)',
};

const PACKS: Partial<Record<LanguageCode, RenderVideoStrings>> = {
  en: EN,
  az: AZ,
  tr: TR,
  ru: RU,
};

export function getRenderVideoStrings(lang: LanguageCode): RenderVideoStrings {
  return PACKS[lang] ?? EN;
}
