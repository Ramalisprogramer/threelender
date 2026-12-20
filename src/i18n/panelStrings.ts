import type { LanguageCode } from './translations';

export interface PanelToggleStrings {
  toolsPanel: string;
  inspectorPanel: string;
  timelinePanel: string;
}

const PANEL_STRINGS: Record<LanguageCode, PanelToggleStrings> = {
  en: { toolsPanel: 'Tools', inspectorPanel: 'Inspector', timelinePanel: 'Timeline' },
  az: { toolsPanel: 'Alətlər', inspectorPanel: 'İnspektor', timelinePanel: 'Zaman xətti' },
  tr: { toolsPanel: 'Araçlar', inspectorPanel: 'Denetçi', timelinePanel: 'Zaman çizelgesi' },
  ru: { toolsPanel: 'Инструменты', inspectorPanel: 'Инспектор', timelinePanel: 'Таймлайн' },
  de: { toolsPanel: 'Werkzeuge', inspectorPanel: 'Inspektor', timelinePanel: 'Zeitleiste' },
  fr: { toolsPanel: 'Outils', inspectorPanel: 'Inspecteur', timelinePanel: 'Chronologie' },
  es: { toolsPanel: 'Herramientas', inspectorPanel: 'Inspector', timelinePanel: 'Línea de tiempo' },
  it: { toolsPanel: 'Strumenti', inspectorPanel: 'Ispettore', timelinePanel: 'Timeline' },
  pt: { toolsPanel: 'Ferramentas', inspectorPanel: 'Inspetor', timelinePanel: 'Linha do tempo' },
  nl: { toolsPanel: 'Gereedschap', inspectorPanel: 'Inspector', timelinePanel: 'Tijdlijn' },
  pl: { toolsPanel: 'Narzędzia', inspectorPanel: 'Inspektor', timelinePanel: 'Oś czasu' },
  uk: { toolsPanel: 'Інструменти', inspectorPanel: 'Інспектор', timelinePanel: 'Таймлайн' },
  zh: { toolsPanel: '工具', inspectorPanel: '检查器', timelinePanel: '时间轴' },
  ja: { toolsPanel: 'ツール', inspectorPanel: 'インスペクター', timelinePanel: 'タイムライン' },
  ko: { toolsPanel: '도구', inspectorPanel: '인스펙터', timelinePanel: '타임라인' },
  ar: { toolsPanel: 'الأدوات', inspectorPanel: 'الفاحص', timelinePanel: 'الجدول الزمني' },
  kk: { toolsPanel: 'Құралдар', inspectorPanel: 'Инспектор', timelinePanel: 'Уақыт шкаласы' },
  uz: { toolsPanel: 'Asboblar', inspectorPanel: 'Inspektor', timelinePanel: 'Vaqt chizigʻi' },
  ka: { toolsPanel: 'ხელსაწყოები', inspectorPanel: 'ინსპექტორი', timelinePanel: 'დროის ხაზი' },
  fa: { toolsPanel: 'ابزارها', inspectorPanel: 'بازرس', timelinePanel: 'خط زمان' },
  hi: { toolsPanel: 'टूल', inspectorPanel: 'इंस्पेक्टर', timelinePanel: 'टाइमलाइन' },
  id: { toolsPanel: 'Alat', inspectorPanel: 'Inspektor', timelinePanel: 'Linimasa' },
  ms: { toolsPanel: 'Alatan', inspectorPanel: 'Pemeriksa', timelinePanel: 'Garis masa' },
  vi: { toolsPanel: 'Công cụ', inspectorPanel: 'Trình kiểm tra', timelinePanel: 'Dòng thời gian' },
  th: { toolsPanel: 'เครื่องมือ', inspectorPanel: 'ตัวตรวจสอบ', timelinePanel: 'ไทม์ไลน์' },
  sv: { toolsPanel: 'Verktyg', inspectorPanel: 'Inspektör', timelinePanel: 'Tidslinje' },
  cs: { toolsPanel: 'Nástroje', inspectorPanel: 'Inspektor', timelinePanel: 'Časová osa' },
  ro: { toolsPanel: 'Unelte', inspectorPanel: 'Inspector', timelinePanel: 'Cronologie' },
  hu: { toolsPanel: 'Eszközök', inspectorPanel: 'Inspektor', timelinePanel: 'Idővonal' },
  el: { toolsPanel: 'Εργαλεία', inspectorPanel: 'Επιθεωρητής', timelinePanel: 'Χρονολόγιο' },
};

export function getPanelStrings(lang: LanguageCode): PanelToggleStrings {
  return PANEL_STRINGS[lang] || PANEL_STRINGS.en;
}
