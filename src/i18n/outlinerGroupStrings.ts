import type { LanguageCode } from './translations';

export interface OutlinerGroupStrings {
  groupBtn: string;
  ungroupBtn: string;
  groupDefaultPrefix: string;
  groupCreatedToast: string;
  groupUngroupedToast: string;
  groupDeletedToast: string;
  renameGroupAria: string;
  deleteGroupAria: string;
  toggleGroupCollapseAria: string;
  toggleGroupVisibleAria: string;
  ungroupAria: string;
  rangeSelectHint: string;
  ungroupedSection: string;
}

const EN: OutlinerGroupStrings = {
  groupBtn: 'Group',
  ungroupBtn: 'Ungroup',
  groupDefaultPrefix: 'Group',
  groupCreatedToast: 'Group created',
  groupUngroupedToast: 'Ungrouped',
  groupDeletedToast: 'Group deleted',
  renameGroupAria: 'Rename group',
  deleteGroupAria: 'Delete group',
  toggleGroupCollapseAria: 'Collapse or expand group',
  toggleGroupVisibleAria: 'Toggle group visibility',
  ungroupAria: 'Ungroup items',
  rangeSelectHint: 'Shift+Click for range selection · Ctrl+G to group',
  ungroupedSection: 'Ungrouped',
};

const PACKS: Partial<Record<LanguageCode, OutlinerGroupStrings>> = {
  en: EN,
  az: {
    groupBtn: 'Qrupla',
    ungroupBtn: 'Ayır',
    groupDefaultPrefix: 'Qrup',
    groupCreatedToast: 'Qrup yaradıldı',
    groupUngroupedToast: 'Qrup dağıdıldı',
    groupDeletedToast: 'Qrup silindi',
    renameGroupAria: 'Qrupun adını dəyiş',
    deleteGroupAria: 'Qrupu sil',
    toggleGroupCollapseAria: 'Qrupu aç və ya yığ',
    toggleGroupVisibleAria: 'Qrupun görünüşünü dəyiş',
    ungroupAria: 'Qrupdan ayır',
    rangeSelectHint: 'Shift+Klik: aralıq seçimi · Ctrl+G: qrupla',
    ungroupedSection: 'Qrupsuz',
  },
  tr: {
    groupBtn: 'Grupla',
    ungroupBtn: 'Grubu Çöz',
    groupDefaultPrefix: 'Grup',
    groupCreatedToast: 'Grup oluşturuldu',
    groupUngroupedToast: 'Grup çözüldü',
    groupDeletedToast: 'Grup silindi',
    renameGroupAria: 'Grubu yeniden adlandır',
    deleteGroupAria: 'Grubu sil',
    toggleGroupCollapseAria: 'Grubu daralt veya genişlet',
    toggleGroupVisibleAria: 'Grup görünürlüğünü değiştir',
    ungroupAria: 'Gruptan çıkar',
    rangeSelectHint: 'Shift+Tık: aralık seçimi · Ctrl+G: grupla',
    ungroupedSection: 'Grupsuz',
  },
  ru: {
    groupBtn: 'Сгруппировать',
    ungroupBtn: 'Разгруппировать',
    groupDefaultPrefix: 'Группа',
    groupCreatedToast: 'Группа создана',
    groupUngroupedToast: 'Группа расформирована',
    groupDeletedToast: 'Группа удалена',
    renameGroupAria: 'Переименовать группу',
    deleteGroupAria: 'Удалить группу',
    toggleGroupCollapseAria: 'Свернуть или развернуть группу',
    toggleGroupVisibleAria: 'Переключить видимость группы',
    ungroupAria: 'Разгруппировать',
    rangeSelectHint: 'Shift+Клик: выбор диапазона · Ctrl+G: сгруппировать',
    ungroupedSection: 'Без группы',
  },
};

export function getOutlinerGroupStrings(lang: LanguageCode): OutlinerGroupStrings {
  return PACKS[lang] ?? EN;
}
