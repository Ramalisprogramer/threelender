import type { LanguageCode } from './translations';
import type { KeyframeEasingType } from '../types/studio';

export interface GraphStrings {
  graphBtn: string;
  graphTitle: string;
  segmentLabel: string;
  noKeyframesHint: string;
  applyAllBtn: string;
  resetCurveBtn: string;
  customHint: string;
  motionPreview: string;
  prevKf: string;
  nextKf: string;
  updateKeyframeBtn: string;
  toastKeyframeUpdated: string;
  toastKeyframeMoved: string;
  dragKeyframeHint: string;
  toastEasingAppliedAll: string;
  groups: {
    basic: string;
    smooth: string;
    back: string;
    elastic: string;
    bounce: string;
    custom: string;
  };
  easingLabels: Record<KeyframeEasingType, string>;
}

const EN: GraphStrings = {
  graphBtn: 'Graph',
  graphTitle: 'Animation Graph',
  segmentLabel: 'Segment',
  noKeyframesHint: 'Add at least 2 keyframes to edit the animation curve.',
  applyAllBtn: 'Apply to all',
  resetCurveBtn: 'Reset',
  customHint: 'Drag orange handles to shape a custom Bezier curve.',
  motionPreview: 'Preview',
  prevKf: 'Previous keyframe',
  nextKf: 'Next keyframe',
  updateKeyframeBtn: 'Update Keyframe',
  toastKeyframeUpdated: 'Keyframe updated at frame',
  toastKeyframeMoved: 'Keyframe moved to frame',
  dragKeyframeHint: 'Click to jump · Drag to move',
  toastEasingAppliedAll: 'Applied easing to all keyframes',
  groups: {
    basic: 'Basic',
    smooth: 'Smooth',
    back: 'Overshoot',
    elastic: 'Elastic',
    bounce: 'Bounce',
    custom: 'Custom',
  },
  easingLabels: {
    linear: 'Linear',
    step: 'Step (Hold)',
    easeInQuad: 'Ease In',
    easeOutQuad: 'Ease Out',
    easeInOutQuad: 'Ease In/Out',
    easeInCubic: 'Cubic In',
    easeOutCubic: 'Cubic Out',
    easeInOutCubic: 'Cubic In/Out',
    easeInBack: 'Back In',
    easeOutBack: 'Back Out',
    easeInOutBack: 'Back In/Out',
    easeInElastic: 'Elastic In',
    easeOutElastic: 'Elastic Out',
    easeInOutElastic: 'Elastic In/Out',
    easeInBounce: 'Bounce In',
    easeOutBounce: 'Bounce Out',
    easeInOutBounce: 'Bounce In/Out',
    custom: 'Custom Bezier',
  },
};

const AZ: GraphStrings = {
  graphBtn: 'Qrafik',
  graphTitle: 'Animasiya Qrafiki',
  segmentLabel: 'Aralıq',
  noKeyframesHint: 'Animasiya əyrisini düzəltmək üçün ən azı 2 açar kadr əlavə edin.',
  applyAllBtn: 'Hamısına tətbiq et',
  resetCurveBtn: 'Sıfırla',
  customHint: 'Xüsusi Bezier əyrisi üçün narıncı nöqtələri sürükləyin.',
  motionPreview: 'Önizləmə',
  prevKf: 'Əvvəlki açar kadr',
  nextKf: 'Növbəti açar kadr',
  updateKeyframeBtn: 'Yenilə',
  toastKeyframeUpdated: 'Açar kadr yeniləndi:',
  toastKeyframeMoved: 'Açar kadr köçürüldü:',
  dragKeyframeHint: 'Keçmək üçün kliklə · Köçürmək üçün sürüklə',
  toastEasingAppliedAll: 'Keçid bütün açar kadrlara tətbiq edildi',
  groups: {
    basic: 'Əsas',
    smooth: 'Yumşaq',
    back: 'Aşıb-qayıdan',
    elastic: 'Elastik',
    bounce: 'Sıçrayan',
    custom: 'Xüsusi',
  },
  easingLabels: {
    linear: 'Xətti',
    step: 'Pilləli (Sabit)',
    easeInQuad: 'Ease In',
    easeOutQuad: 'Ease Out',
    easeInOutQuad: 'Ease In/Out',
    easeInCubic: 'Cubic In',
    easeOutCubic: 'Cubic Out',
    easeInOutCubic: 'Cubic In/Out',
    easeInBack: 'Back In',
    easeOutBack: 'Back Out',
    easeInOutBack: 'Back In/Out',
    easeInElastic: 'Elastic In',
    easeOutElastic: 'Elastic Out',
    easeInOutElastic: 'Elastic In/Out',
    easeInBounce: 'Bounce In',
    easeOutBounce: 'Bounce Out',
    easeInOutBounce: 'Bounce In/Out',
    custom: 'Xüsusi Bezier',
  },
};

const TR: GraphStrings = {
  graphBtn: 'Grafik',
  graphTitle: 'Animasyon Grafiği',
  segmentLabel: 'Aralık',
  noKeyframesHint: 'Animasyon eğrisini düzenlemek için en az 2 anahtar kare ekleyin.',
  applyAllBtn: 'Tümüne uygula',
  resetCurveBtn: 'Sıfırla',
  customHint: 'Özel Bezier eğrisi için turuncu noktaları sürükleyin.',
  motionPreview: 'Önizleme',
  prevKf: 'Önceki anahtar kare',
  nextKf: 'Sonraki anahtar kare',
  updateKeyframeBtn: 'Güncelle',
  toastKeyframeUpdated: 'Anahtar kare güncellendi:',
  toastKeyframeMoved: 'Anahtar kare taşındı:',
  dragKeyframeHint: 'Gitmek için tıkla · Taşımak için sürükle',
  toastEasingAppliedAll: 'Geçiş tüm anahtar karelere uygulandı',
  groups: {
    basic: 'Temel',
    smooth: 'Yumuşak',
    back: 'Aşmalı',
    elastic: 'Elastik',
    bounce: 'Zıplayan',
    custom: 'Özel',
  },
  easingLabels: {
    linear: 'Doğrusal',
    step: 'Basamaklı (Sabit)',
    easeInQuad: 'Ease In',
    easeOutQuad: 'Ease Out',
    easeInOutQuad: 'Ease In/Out',
    easeInCubic: 'Cubic In',
    easeOutCubic: 'Cubic Out',
    easeInOutCubic: 'Cubic In/Out',
    easeInBack: 'Back In',
    easeOutBack: 'Back Out',
    easeInOutBack: 'Back In/Out',
    easeInElastic: 'Elastic In',
    easeOutElastic: 'Elastic Out',
    easeInOutElastic: 'Elastic In/Out',
    easeInBounce: 'Bounce In',
    easeOutBounce: 'Bounce Out',
    easeInOutBounce: 'Bounce In/Out',
    custom: 'Özel Bezier',
  },
};

const RU: GraphStrings = {
  graphBtn: 'График',
  graphTitle: 'График анимации',
  segmentLabel: 'Сегмент',
  noKeyframesHint: 'Добавьте минимум 2 ключевых кадра, чтобы настроить кривую.',
  applyAllBtn: 'Ко всем',
  resetCurveBtn: 'Сброс',
  customHint: 'Перетаскивайте оранжевые маркеры для настройки кривой Безье.',
  motionPreview: 'Превью',
  prevKf: 'Предыдущий ключевой кадр',
  nextKf: 'Следующий ключевой кадр',
  updateKeyframeBtn: 'Обновить',
  toastKeyframeUpdated: 'Ключевой кадр обновлён:',
  toastKeyframeMoved: 'Ключевой кадр перенесён на кадр',
  dragKeyframeHint: 'Клик — перейти · Перетащите — переместить',
  toastEasingAppliedAll: 'Сглаживание применено ко всем ключам',
  groups: {
    basic: 'Базовые',
    smooth: 'Плавные',
    back: 'С перелётом',
    elastic: 'Эластичные',
    bounce: 'Отскок',
    custom: 'Своя',
  },
  easingLabels: {
    linear: 'Линейный',
    step: 'Ступенька (Hold)',
    easeInQuad: 'Ease In',
    easeOutQuad: 'Ease Out',
    easeInOutQuad: 'Ease In/Out',
    easeInCubic: 'Cubic In',
    easeOutCubic: 'Cubic Out',
    easeInOutCubic: 'Cubic In/Out',
    easeInBack: 'Back In',
    easeOutBack: 'Back Out',
    easeInOutBack: 'Back In/Out',
    easeInElastic: 'Elastic In',
    easeOutElastic: 'Elastic Out',
    easeInOutElastic: 'Elastic In/Out',
    easeInBounce: 'Bounce In',
    easeOutBounce: 'Bounce Out',
    easeInOutBounce: 'Bounce In/Out',
    custom: 'Своя Безье',
  },
};

const PACKS: Partial<Record<LanguageCode, GraphStrings>> = { en: EN, az: AZ, tr: TR, ru: RU };

export function getGraphStrings(lang: LanguageCode): GraphStrings {
  return PACKS[lang] ?? EN;
}
