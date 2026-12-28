import type { LightKind, MaterialPreset, ModifierType, PrimitiveKind } from '../types/studio';
import type { LanguageCode } from './translations';

type NameMap = Record<LanguageCode, string>;

const FULL_NAME_MAP: Record<string, NameMap> = {
  // Scene / Template names
  'Studia Səhnəsi': {
    en: 'Studio Scene', az: 'Studia Səhnəsi', tr: 'Stüdyo Sahnesi', ru: 'Студийная сцена',
    de: 'Studioszene', fr: 'Scène studio', es: 'Escena de estudio', it: 'Scena studio',
    pt: 'Cena de estúdio', nl: 'Studioscène', pl: 'Scena studyjna', uk: 'Студійна сцена',
    zh: '工作室场景', ja: 'スタジオシーン', ko: '스튜디오 씬', ar: 'مشهد الاستوديو',
    kk: 'Студия сахнасы', uz: 'Studiya sahnasi', ka: 'სტუდიის სცენა', fa: 'صحنه استودیو',
    hi: 'स्टूडियो दृश्य', id: 'Adegan Studio', ms: 'Adegan Studio', vi: 'Cảnh Studio',
    th: 'ฉากสตูดิโอ', sv: 'Studioscen', cs: 'Studiová scéna', ro: 'Scenă Studio',
    hu: 'Stúdiójelenet', el: 'Σκηνή στούντιο',
  },
  'Standart Kub': {
    en: 'Default Cube', az: 'Standart Kub', tr: 'Varsayılan Küp', ru: 'Стандартный куб',
    de: 'Standardwürfel', fr: 'Cube par défaut', es: 'Cubo predeterminado', it: 'Cubo predefinito',
    pt: 'Cubo padrão', nl: 'Standaardkubus', pl: 'Domyślny sześcian', uk: 'Стандартний куб',
    zh: '默认立方体', ja: 'デフォルト立方体', ko: '기본 큐브', ar: 'المكعب الافتراضي',
    kk: 'Әдепкі текше', uz: 'Standart kub', ka: 'ნაგულისხმევი კუბი', fa: 'مکعب پیش‌فرض',
    hi: 'डिफ़ॉल्ट घन', id: 'Kubus Bawaan', ms: 'Kiub Lalai', vi: 'Hình lập phương mặc định',
    th: 'ลูกบาศก์เริ่มต้น', sv: 'Standardkub', cs: 'Výchozí krychle', ro: 'Cub implicit',
    hu: 'Alapértelmezett kocka', el: 'Προεπιλεγμένος κύβος',
  },
  'Mexaniki Robot': {
    en: 'Mechanical Robot', az: 'Mexaniki Robot', tr: 'Mekanik Robot', ru: 'Механический робот',
    de: 'Mechanischer Roboter', fr: 'Robot mécanique', es: 'Robot mecánico', it: 'Robot meccanico',
    pt: 'Robô mecânico', nl: 'Mechanische robot', pl: 'Robot mechaniczny', uk: 'Механічний робот',
    zh: '机械机器人', ja: 'メカニカルロボット', ko: '기계 로봇', ar: 'روبوت ميكانيكي',
    kk: 'Механикалық робот', uz: 'Mexanik robot', ka: 'მექანიკური რობოტი', fa: 'ربات مکانیکی',
    hi: 'यांत्रिक रोबोट', id: 'Robot Mekanis', ms: 'Robot Mekanikal', vi: 'Robot cơ khí',
    th: 'หุ่นยนต์กลไก', sv: 'Mekanisk robot', cs: 'Mechanický robot', ro: 'Robot mecanic',
    hu: 'Mechanikus robot', el: 'Μηχανικό ρομπότ',
  },
  'Boş Səhnə': {
    en: 'Empty Scene', az: 'Boş Səhnə', tr: 'Boş Sahne', ru: 'Пустая сцена',
    de: 'Leere Szene', fr: 'Scène vide', es: 'Escena vacía', it: 'Scena vuota',
    pt: 'Cena vazia', nl: 'Lege scène', pl: 'Pusta scena', uk: 'Порожня сцена',
    zh: '空场景', ja: '空のシーン', ko: '빈 씬', ar: 'مشهد فارغ',
    kk: 'Бос сахна', uz: 'Boʻsh sahna', ka: 'ცარიელი სცენა', fa: 'صحنه خالی',
    hi: 'खाली दृश्य', id: 'Adegan Kosong', ms: 'Adegan Kosong', vi: 'Cảnh trống',
    th: 'ฉากว่าง', sv: 'Tom scen', cs: 'Prázdná scéna', ro: 'Scenă goală',
    hu: 'Üres jelenet', el: 'Κενή σκηνή',
  },
  'Səhnə': {
    en: 'Scene', az: 'Səhnə', tr: 'Sahne', ru: 'Сцена',
    de: 'Szene', fr: 'Scène', es: 'Escena', it: 'Scena',
    pt: 'Cena', nl: 'Scène', pl: 'Scena', uk: 'Сцена',
    zh: '场景', ja: 'シーン', ko: '씬', ar: 'مشهد',
    kk: 'Сахна', uz: 'Sahna', ka: 'სცენა', fa: 'صحنه',
    hi: 'दृश्य', id: 'Adegan', ms: 'Adegan', vi: 'Cảnh',
    th: 'ฉาก', sv: 'Scen', cs: 'Scéna', ro: 'Scenă',
    hu: 'Jelenet', el: 'Σκηνή',
  },

  // Studio Scene template objects
  'Studia Podiumu': {
    en: 'Studio Podium', az: 'Studia Podiumu', tr: 'Stüdyo Podyumu', ru: 'Подиум студии',
    de: 'Studiopodium', fr: 'Podium studio', es: 'Podio de estudio', it: 'Podio studio',
    pt: 'Pódio de estúdio', nl: 'Studiopodium', pl: 'Podium studyjne', uk: 'Студійний подіум',
    zh: '展台底座', ja: 'スタジオポディウム', ko: '스튜디오 포디움', ar: 'منصة الاستوديو',
    kk: 'Студия подиумы', uz: 'Studiya podiumi', ka: 'სტუდიის პოდიუმი', fa: 'سکوی استودیو',
    hi: 'स्टूडियो मंच', id: 'Podium Studio', ms: 'Podium Studio', vi: 'Bục Studio',
    th: 'แท่นสตูดิโอ', sv: 'Studiopodium', cs: 'Studiové pódium', ro: 'Podiu studio',
    hu: 'Stúdió dobogó', el: 'Βάθρο στούντιο',
  },
  'Keramik Vaza': {
    en: 'Ceramic Vase', az: 'Keramik Vaza', tr: 'Seramik Vazo', ru: 'Керамическая ваза',
    de: 'Keramikvase', fr: 'Vase en céramique', es: 'Jarrón de cerámica', it: 'Vaso in ceramica',
    pt: 'Vaso de cerâmica', nl: 'Keramische vaas', pl: 'Wazon ceramiczny', uk: 'Керамічна ваза',
    zh: '陶瓷花瓶', ja: 'セラミック花瓶', ko: '도자기 꽃병', ar: 'مزهرية سيراميك',
    kk: 'Керамикалық ваза', uz: 'Keramik vaza', ka: 'კერამიკული ვაზა', fa: 'گلدان سرامیکی',
    hi: 'सिरेमिक फूलदान', id: 'Vas Keramik', ms: 'Pasu Seramik', vi: 'Bình gốm',
    th: 'แจกันเซรามิก', sv: 'Keramikvas', cs: 'Keramická váza', ro: 'Vază ceramică',
    hu: 'Kerámia váza', el: 'Κεραμικό βάζο',
  },
  'Bürünc Halqa': {
    en: 'Bronze Ring', az: 'Bürünc Halqa', tr: 'Bronz Halka', ru: 'Бронзовое кольцо',
    de: 'Bronzering', fr: 'Anneau en bronze', es: 'Anillo de bronce', it: 'Anello in bronzo',
    pt: 'Anel de bronze', nl: 'Bronzen ring', pl: 'Pierścień z brązu', uk: 'Бронзове кільце',
    zh: '青铜圆环', ja: 'ブロンズリング', ko: '브론즈 링', ar: 'حلقة برونزية',
    kk: 'Қола сақина', uz: 'Bronza halqa', ka: 'ბრინჯაოს რგოლი', fa: 'حلقه برنزی',
    hi: 'कांस्य छल्ला', id: 'Cincin Perunggu', ms: 'Gelang Gangsa', vi: 'Vòng đồng',
    th: 'วงแหวนสำริด', sv: 'Bronsring', cs: 'Bronzový prstenec', ro: 'Inel de bronz',
    hu: 'Bronzgyűrű', el: 'Χάλκινος δακτύλιος',
  },
  'Polad Çarx': {
    en: 'Steel Gear', az: 'Polad Çarx', tr: 'Çelik Dişli', ru: 'Стальная шестерня',
    de: 'Stahlzahnrad', fr: 'Engrenage en acier', es: 'Engranaje de acero', it: 'Ingranaggio in acciaio',
    pt: 'Engrenagem de aço', nl: 'Stalen tandwiel', pl: 'Stalowa zębatka', uk: 'Сталева шестерня',
    zh: '钢制齿轮', ja: 'スチールギア', ko: '강철 기어', ar: 'ترس فولاذي',
    kk: 'Болат тістегеріш', uz: 'Poʻlat tishli gʻildirak', ka: 'ფოლადის კბილანა', fa: 'چرخ‌دنده فولادی',
    hi: 'स्टील गियर', id: 'Roda Gigi Baja', ms: 'Gear Keluli', vi: 'Bánh răng thép',
    th: 'เฟืองเหล็ก', sv: 'Stålkugghjul', cs: 'Ocelové ozubené kolo', ro: 'Roată dințată de oțel',
    hu: 'Acél fogaskerék', el: 'Ατσάλινο γρανάζι',
  },
  'Kəhrəba Sfer': {
    en: 'Amber Sphere', az: 'Kəhrəba Sfer', tr: 'Kehribar Küre', ru: 'Янтарная сфера',
    de: 'Bernsteinkugel', fr: 'Sphère d’ambre', es: 'Esfera de ámbar', it: 'Sfera d’ambra',
    pt: 'Esfera âmbar', nl: 'Amber bol', pl: 'Bursztynowa kula', uk: 'Бурштинова сфера',
    zh: '琥珀球体', ja: 'アンバー球体', ko: '호박색 구체', ar: 'كرة كهرمانية',
    kk: 'Кәріптас сфера', uz: 'Kahrabo sfera', ka: 'ქარვის სფერო', fa: 'کره کهربایی',
    hi: 'अंबर गोला', id: 'Bola Amber', ms: 'Sfera Ambar', vi: 'Quả cầu hổ phách',
    th: 'ทรงกลมอำพัน', sv: 'Bärnstenssfär', cs: 'Jantarová koule', ro: 'Sferă de chihlimbar',
    hu: 'Borostyán gömb', el: 'Κεχριμπαρένια σφαίρα',
  },
  'Memarlıq Tağı': {
    en: 'Architectural Arch', az: 'Memarlıq Tağı', tr: 'Mimari Kemer', ru: 'Архитектурная арка',
    de: 'Architekturbogen', fr: 'Arche architecturale', es: 'Arco arquitectónico', it: 'Arco architettonico',
    pt: 'Arco arquitetônico', nl: 'Architecturale boog', pl: 'Łuk architektoniczny', uk: 'Архітектурна арка',
    zh: '建筑拱门', ja: '建築アーチ', ko: '건축 아치', ar: 'قوس معماري',
    kk: 'Сәулет доғасы', uz: 'Meʼmoriy ravoq', ka: 'არქიტექტურული თაღი', fa: 'طاق معماری',
    hi: 'वास्तुशिल्प मेहराब', id: 'Lengkungan Arsitektur', ms: 'Gerbang Seni Bina', vi: 'Vòm kiến trúc',
    th: 'ซุ้มโค้งสถาปัตยกรรม', sv: 'Arkitektonisk båge', cs: 'Architektonický oblouk', ro: 'Arc arhitectural',
    hu: 'Építészeti boltív', el: 'Αρχιτεκτονική αψίδα',
  },

  // Mechanical Robot template objects
  'Gövdə': {
    en: 'Torso', az: 'Gövdə', tr: 'Gövde', ru: 'Торс',
    de: 'Torso', fr: 'Torse', es: 'Torso', it: 'Torso',
    pt: 'Tronco', nl: 'Torso', pl: 'Tors', uk: 'Торс',
    zh: '躯干', ja: '胴体', ko: '몸통', ar: 'الجذع',
    kk: 'Тұлға', uz: 'Tana', ka: 'ტორსი', fa: 'تنه',
    hi: 'धड़', id: 'Batang Tubuh', ms: 'Badan', vi: 'Thân',
    th: 'ลำตัว', sv: 'Torso', cs: 'Trup', ro: 'Trunchi',
    hu: 'Törzs', el: 'Κορμός',
  },
  'Baş (Heykəl)': {
    en: 'Head (Sculpt)', az: 'Baş (Heykəl)', tr: 'Baş (Heykel)', ru: 'Голова (Скульпт)',
    de: 'Kopf (Sculpt)', fr: 'Tête (Sculpt)', es: 'Cabeza (Escultura)', it: 'Testa (Scultura)',
    pt: 'Cabeça (Escultura)', nl: 'Hoofd (Sculpt)', pl: 'Głowa (Rzeźba)', uk: 'Голова (Скульпт)',
    zh: '头部（雕刻）', ja: '頭部 (スカルプト)', ko: '머리 (스컬프트)', ar: 'الرأس (نحت)',
    kk: 'Бас (Мүсін)', uz: 'Bosh (Haykal)', ka: 'თავი (ქანდაკება)', fa: 'سر (مجسمه)',
    hi: 'सिर (मूर्ति)', id: 'Kepala (Pahat)', ms: 'Kepala (Ukir)', vi: 'Đầu (Điêu khắc)',
    th: 'ศีรษะ (ปั้น)', sv: 'Huvud (Skulptur)', cs: 'Hlava (Socha)', ro: 'Cap (Sculptură)',
    hu: 'Fej (Szobrászat)', el: 'Κεφάλι (Γλυπτική)',
  },
  'Boyun': {
    en: 'Neck', az: 'Boyun', tr: 'Boyun', ru: 'Шея',
    de: 'Hals', fr: 'Cou', es: 'Cuello', it: 'Collo',
    pt: 'Pescoço', nl: 'Nek', pl: 'Szyja', uk: 'Шия',
    zh: '颈部', ja: '首', ko: '목', ar: 'العنق',
    kk: 'Мойын', uz: 'Boʻyin', ka: 'კისერი', fa: 'گردن',
    hi: 'गर्दन', id: 'Leher', ms: 'Leher', vi: 'Cổ',
    th: 'คอ', sv: 'Hals', cs: 'Krk', ro: 'Gât',
    hu: 'Nyak', el: 'Λαιμός',
  },
  'Sol Qol': {
    en: 'Left Arm', az: 'Sol Qol', tr: 'Sol Kol', ru: 'Левая рука',
    de: 'Linker Arm', fr: 'Bras gauche', es: 'Brazo izquierdo', it: 'Braccio sinistro',
    pt: 'Braço esquerdo', nl: 'Linkerarm', pl: 'Lewe ramię', uk: 'Ліва рука',
    zh: '左臂', ja: '左腕', ko: '왼팔', ar: 'الذراع اليسرى',
    kk: 'Сол қол', uz: 'Chap qoʻl', ka: 'მარცხენა ხელი', fa: 'بازوی چپ',
    hi: 'बायां हाथ', id: 'Lengan Kiri', ms: 'Lengan Kiri', vi: 'Cánh tay trái',
    th: 'แขนซ้าย', sv: 'Vänster arm', cs: 'Levá paže', ro: 'Brațul stâng',
    hu: 'Bal kar', el: 'Αριστερό χέρι',
  },
  'Sağ Qol': {
    en: 'Right Arm', az: 'Sağ Qol', tr: 'Sağ Kol', ru: 'Правая рука',
    de: 'Rechter Arm', fr: 'Bras droit', es: 'Brazo derecho', it: 'Braccio destro',
    pt: 'Braço direito', nl: 'Rechterarm', pl: 'Prawe ramię', uk: 'Права рука',
    zh: '右臂', ja: '右腕', ko: '오른팔', ar: 'الذراع اليمنى',
    kk: 'Оң қол', uz: 'Oʻng qoʻl', ka: 'მარჯვენა ხელი', fa: 'بازوی راست',
    hi: 'दायां हाथ', id: 'Lengan Kanan', ms: 'Lengan Kanan', vi: 'Cánh tay phải',
    th: 'แขนขวา', sv: 'Höger arm', cs: 'Pravá paže', ro: 'Brațul drept',
    hu: 'Jobb kar', el: 'Δεξί χέρι',
  },
  'Sol Ayaq': {
    en: 'Left Leg', az: 'Sol Ayaq', tr: 'Sol Bacak', ru: 'Левая нога',
    de: 'Linkes Bein', fr: 'Jambe gauche', es: 'Pierna izquierda', it: 'Gamba sinistra',
    pt: 'Perna esquerda', nl: 'Linkerbeen', pl: 'Lewa noga', uk: 'Ліва нога',
    zh: '左腿', ja: '左脚', ko: '왼다리', ar: 'الساق اليسرى',
    kk: 'Сол аяқ', uz: 'Chap oyoq', ka: 'მარცხენა ფეხი', fa: 'پای چپ',
    hi: 'बायां पैर', id: 'Kaki Kiri', ms: 'Kaki Kiri', vi: 'Chân trái',
    th: 'ขาซ้าย', sv: 'Vänster ben', cs: 'Levá noha', ro: 'Piciorul stâng',
    hu: 'Bal láb', el: 'Αριστερό πόδι',
  },
  'Sağ Ayaq': {
    en: 'Right Leg', az: 'Sağ Ayaq', tr: 'Sağ Bacak', ru: 'Правая нога',
    de: 'Rechtes Bein', fr: 'Jambe droite', es: 'Pierna derecha', it: 'Gamba destra',
    pt: 'Perna direita', nl: 'Rechterbeen', pl: 'Prawa noga', uk: 'Права нога',
    zh: '右腿', ja: '右脚', ko: '오른다리', ar: 'الساق اليمنى',
    kk: 'Оң аяқ', uz: 'Oʻng oyoq', ka: 'მარჯვენა ფეხი', fa: 'پای راست',
    hi: 'दायां पैर', id: 'Kaki Kanan', ms: 'Kaki Kanan', vi: 'Chân phải',
    th: 'ขาขวา', sv: 'Höger ben', cs: 'Pravá noha', ro: 'Piciorul drept',
    hu: 'Jobb láb', el: 'Δεξί πόδι',
  },
  'Reaktor Halqası': {
    en: 'Reactor Ring', az: 'Reaktor Halqası', tr: 'Reaktör Halkası', ru: 'Кольцо реактора',
    de: 'Reaktorring', fr: 'Anneau du réacteur', es: 'Anillo del reactor', it: 'Anello reattore',
    pt: 'Anel do reator', nl: 'Reactorring', pl: 'Pierścień reaktora', uk: 'Кільце реактора',
    zh: '反应堆环', ja: 'リアクターリング', ko: '리액터 링', ar: 'حلقة المفاعل',
    kk: 'Реактор сақинасы', uz: 'Reaktor halqasi', ka: 'რეაქტორის რგოლი', fa: 'حلقه راکتور',
    hi: 'रिएक्टर रिंग', id: 'Cincin Reaktor', ms: 'Gelang Reaktor', vi: 'Vòng lò phản ứng',
    th: 'วงแหวนเตาปฏิกรณ์', sv: 'Reaktorring', cs: 'Prstenec reaktoru', ro: 'Inel reactor',
    hu: 'Reaktorgyűrű', el: 'Δακτύλιος αντιδραστήρα',
  },

  // Default lights
  'Əsas İşıq (Key)': {
    en: 'Key Light', az: 'Əsas İşıq (Key)', tr: 'Ana Işık (Key)', ru: 'Основной свет (Key)',
    de: 'Hauptlicht (Key)', fr: 'Lumière principale (Key)', es: 'Luz principal (Key)', it: 'Luce principale (Key)',
    pt: 'Luz principal (Key)', nl: 'Hoofdlicht (Key)', pl: 'Światło główne (Key)', uk: 'Основне світло (Key)',
    zh: '主光 (Key)', ja: 'キーライト', ko: '키 라이트', ar: 'الإضاءة الرئيسية',
    kk: 'Негізгі жарық (Key)', uz: 'Asosiy yorugʻlik (Key)', ka: 'მთავარი შუქი (Key)', fa: 'نور اصلی (Key)',
    hi: 'मुख्य प्रकाश (Key)', id: 'Lampu Utama (Key)', ms: 'Lampu Utama (Key)', vi: 'Đèn chính (Key)',
    th: 'ไฟหลัก (Key)', sv: 'Huvudljus (Key)', cs: 'Hlavní světlo (Key)', ro: 'Lumină principală (Key)',
    hu: 'Főfény (Key)', el: 'Κύριο φως (Key)',
  },
  'Kontur İşığı (Rim)': {
    en: 'Rim Light', az: 'Kontur İşığı (Rim)', tr: 'Kontur Işığı (Rim)', ru: 'Контровой свет (Rim)',
    de: 'Kantenlicht (Rim)', fr: 'Contre-jour (Rim)', es: 'Luz de contorno (Rim)', it: 'Luce di contorno (Rim)',
    pt: 'Luz de recorte (Rim)', nl: 'Tegenlicht (Rim)', pl: 'Światło konturowe (Rim)', uk: 'Контрове світло (Rim)',
    zh: '轮廓光 (Rim)', ja: 'リムライト', ko: '림 라이트', ar: 'إضاءة الحافة',
    kk: 'Контур жарығы (Rim)', uz: 'Kontur yorugʻligi (Rim)', ka: 'კონტურული შუქი (Rim)', fa: 'نور لبه (Rim)',
    hi: 'रिम लाइट', id: 'Lampu Tepi (Rim)', ms: 'Lampu Tepi (Rim)', vi: 'Đèn viền (Rim)',
    th: 'ไฟขอบ (Rim)', sv: 'Kantljus (Rim)', cs: 'Obrysové světlo (Rim)', ro: 'Lumină de contur (Rim)',
    hu: 'Peremfény (Rim)', el: 'Φως περιγράμματος (Rim)',
  },
  'Doldurma İşığı': {
    en: 'Fill Light', az: 'Doldurma İşığı', tr: 'Dolgu Işığı', ru: 'Заполняющий свет',
    de: 'Fülllicht', fr: 'Lumière d’appoint', es: 'Luz de relleno', it: 'Luce di riempimento',
    pt: 'Luz de preenchimento', nl: 'Invullicht', pl: 'Światło wypełniające', uk: 'Заповнююче світло',
    zh: '补光', ja: 'フィルライト', ko: '필 라이트', ar: 'إضاءة التعبئة',
    kk: 'Толтыру жарығы', uz: 'Toʻldiruvchi yorugʻlik', ka: 'შემავსებელი შუქი', fa: 'نور پرکننده',
    hi: 'फ़िल लाइट', id: 'Lampu Pengisi', ms: 'Lampu Pengisi', vi: 'Đèn phụ (Fill)',
    th: 'ไฟเติม (Fill)', sv: 'Fyllnadsljus', cs: 'Výplňové světlo', ro: 'Lumină de umplere',
    hu: 'Derítőfény', el: 'Φως γεμίσματος',
  },
  'İstiqamətli İşıq': {
    en: 'Directional Light', az: 'İstiqamətli İşıq', tr: 'Yönlü Işık', ru: 'Направленный свет',
    de: 'Gerichtetes Licht', fr: 'Lumière directionnelle', es: 'Luz direccional', it: 'Luce direzionale',
    pt: 'Luz direcional', nl: 'Richtingslicht', pl: 'Światło kierunkowe', uk: 'Спрямоване світло',
    zh: '平行光', ja: '平行光', ko: '직사광', ar: 'إضاءة موجهة',
    kk: 'Бағытталған жарық', uz: 'Yoʻnaltirilgan yorugʻlik', ka: 'მიმართული შუქი', fa: 'نور جهت‌دار',
    hi: 'दिशात्मक प्रकाश', id: 'Lampu Terarah', ms: 'Lampu Berarah', vi: 'Đèn định hướng',
    th: 'แสงทิศทาง', sv: 'Riktat ljus', cs: 'Směrové světlo', ro: 'Lumină direcțională',
    hu: 'Irányított fény', el: 'Κατευθυντικό φως',
  },
  'Nöqtəvi İşıq': {
    en: 'Point Light', az: 'Nöqtəvi İşıq', tr: 'Nokta Işık', ru: 'Точечный свет',
    de: 'Punktlicht', fr: 'Lumière ponctuelle', es: 'Luz puntual', it: 'Luce puntiforme',
    pt: 'Luz pontual', nl: 'Puntlicht', pl: 'Światło punktowe', uk: 'Точкове світло',
    zh: '点光源', ja: 'ポイントライト', ko: '점광원', ar: 'إضاءة نقطية',
    kk: 'Нүктелік жарық', uz: 'Nuqtaviy yorugʻlik', ka: 'წერტილოვანი შუქი', fa: 'نور نقطه‌ای',
    hi: 'बिंदु प्रकाश', id: 'Lampu Titik', ms: 'Lampu Titik', vi: 'Đèn điểm',
    th: 'แสงจุด', sv: 'Punktljus', cs: 'Bodové světlo', ro: 'Lumină punctuală',
    hu: 'Pontfény', el: 'Σημειακό φως',
  },
  'Projektor İşığı': {
    en: 'Spot Light', az: 'Projektor İşığı', tr: 'Spot Işık', ru: 'Прожектор',
    de: 'Spotlicht', fr: 'Projecteur (Spot)', es: 'Foco (Spot)', it: 'Faretto (Spot)',
    pt: 'Holofote (Spot)', nl: 'Spotlicht', pl: 'Reflektor (Spot)', uk: 'Прожектор',
    zh: '聚光灯', ja: 'スポットライト', ko: '스포트 라이트', ar: 'كشاف ضوئي',
    kk: 'Прожектор жарығы', uz: 'Projektor yorugʻligi', ka: 'პროჟექტორი', fa: 'نور موضعی (Spot)',
    hi: 'स्पॉट लाइट', id: 'Lampu Sorot', ms: 'Lampu Sorot', vi: 'Đèn rọi',
    th: 'แสงสปอตไลต์', sv: 'Spotljus', cs: 'Reflektor', ro: 'Spot luminos',
    hu: 'Reflektorfény', el: 'Προβολέας (Spot)',
  },
  'Standart Studiya IBL': {
    en: 'Default Studio IBL', az: 'Standart Studiya IBL', tr: 'Varsayılan Stüdyo IBL', ru: 'Студийный IBL по умолчанию',
    de: 'Standard-Studio-IBL', fr: 'IBL studio par défaut', es: 'IBL de estudio predeterminado', it: 'IBL studio predefinito',
    pt: 'IBL de estúdio padrão', nl: 'Standaard studio-IBL', pl: 'Domyślne IBL studyjne', uk: 'Стандартний студійний IBL',
    zh: '默认工作室 IBL', ja: '標準スタジオ IBL', ko: '기본 스튜디오 IBL', ar: 'IBL استوديو افتراضي',
    kk: 'Әдепкі студиялық IBL', uz: 'Standart studiya IBL', ka: 'ნაგულისხმევი სტუდიის IBL', fa: 'IBL پیش‌فرض استودیو',
    hi: 'डिफ़ॉल्ट स्टूडियो IBL', id: 'IBL Studio Bawaan', ms: 'IBL Studio Lalai', vi: 'IBL Studio mặc định',
    th: 'IBL สตูดิโอเริ่มต้น', sv: 'Standard studio-IBL', cs: 'Výchozí studiové IBL', ro: 'IBL studio implicit',
    hu: 'Alapértelmezett stúdió IBL', el: 'Προεπιλεγμένο IBL στούντιο',
  },
};

const PRIMITIVE_I18N: Partial<Record<PrimitiveKind, Partial<NameMap> & { en: string }>> = {
  cube: {
    en: 'Cube', az: 'Kub', tr: 'Küp', ru: 'Куб', de: 'Würfel', fr: 'Cube', es: 'Cubo', it: 'Cubo',
    pt: 'Cubo', nl: 'Kubus', pl: 'Sześcian', uk: 'Куб', zh: '立方体', ja: '立方体', ko: '큐브', ar: 'مكعب',
    kk: 'Текше', uz: 'Kub', ka: 'კუბი', fa: 'مکعب', hi: 'घन', id: 'Kubus', ms: 'Kiub', vi: 'Lập phương',
    th: 'ลูกบาศก์', sv: 'Kub', cs: 'Krychle', ro: 'Cub', hu: 'Kocka', el: 'Κύβος',
  },
  sphere: {
    en: 'Sphere', az: 'Sfer', tr: 'Küre', ru: 'Сфера', de: 'Kugel', fr: 'Sphère', es: 'Esfera', it: 'Sfera',
    pt: 'Esfera', nl: 'Bol', pl: 'Kula', uk: 'Сфера', zh: '球体', ja: '球体', ko: '구체', ar: 'كرة',
    kk: 'Сфера', uz: 'Sfera', ka: 'სფერო', fa: 'کره', hi: 'गोला', id: 'Bola', ms: 'Sfera', vi: 'Hình cầu',
    th: 'ทรงกลม', sv: 'Sfär', cs: 'Koule', ro: 'Sferă', hu: 'Gömb', el: 'Σφαίρα',
  },
  cylinder: {
    en: 'Cylinder', az: 'Silindr', tr: 'Silindir', ru: 'Цилиндр', de: 'Zylinder', fr: 'Cylindre', es: 'Cilindro', it: 'Cilindro',
    pt: 'Cilindro', nl: 'Cilinder', pl: 'Cylinder', uk: 'Циліндр', zh: '圆柱体', ja: '円柱', ko: '원기둥', ar: 'أسطوانة',
    kk: 'Цилиндр', uz: 'Silindr', ka: 'ცილინდრი', fa: 'استوانه', hi: 'बेलन', id: 'Silinder', ms: 'Silinder', vi: 'Hình trụ',
    th: 'ทรงกระบอก', sv: 'Cylinder', cs: 'Válec', ro: 'Cilindru', hu: 'Henger', el: 'Κύλινδρος',
  },
  cone: {
    en: 'Cone', az: 'Konus', tr: 'Koni', ru: 'Конус', de: 'Kegel', fr: 'Cône', es: 'Cono', it: 'Cono',
    pt: 'Cone', nl: 'Kegel', pl: 'Stożek', uk: 'Конус', zh: '圆锥体', ja: '円錐', ko: '원뿔', ar: 'مخروط',
    kk: 'Конус', uz: 'Konus', ka: 'კონუსი', fa: 'مخروط', hi: 'शंकु', id: 'Kerucut', ms: 'Kon', vi: 'Hình nón',
    th: 'กรวย', sv: 'Kon', cs: 'Kužel', ro: 'Con', hu: 'Kúp', el: 'Κώνος',
  },
  torus: {
    en: 'Torus', az: 'Halqa (Torus)', tr: 'Halka (Torus)', ru: 'Тор (Кольцо)', de: 'Torus', fr: 'Tore', es: 'Toro', it: 'Toro',
    pt: 'Toro', nl: 'Torus', pl: 'Torus', uk: 'Тор', zh: '圆环', ja: 'トーラス', ko: '토러스', ar: 'حلقة',
    kk: 'Тор', uz: 'Halqa (Torus)', ka: 'ტორუსი', fa: 'چنبره', hi: 'टोरस', id: 'Torus', ms: 'Torus', vi: 'Hình xuyến',
    th: 'ทอรัส', sv: 'Torus', cs: 'Anuloid', ro: 'Tor', hu: 'Tórusz', el: 'Τόρος',
  },
  torusKnot: {
    en: 'Torus Knot', az: 'Düyün (Knot)', tr: 'Düğüm (Knot)', ru: 'Узел (Knot)', de: 'Torusknoten', fr: 'Nœud torique', es: 'Nudo toroidal', it: 'Nodo toroidale',
    pt: 'Nó toroidal', nl: 'Torusknoop', pl: 'Węzeł torusowy', uk: 'Вузол (Knot)', zh: '环面纽结', ja: 'トーラス結び目', ko: '토러스 매듭', ar: 'عقدة حلقية',
    kk: 'Тор түйіні', uz: 'Tugun (Knot)', ka: 'ტორუსის კვანძი', fa: 'گره چنبره‌ای', hi: 'टोरस गाँठ', id: 'Simpul Torus', ms: 'Simpul Torus', vi: 'Nút xuyến',
    th: 'ปมทอรัส', sv: 'Torusknut', cs: 'Torusový uzel', ro: 'Nod toroidal', hu: 'Tóruszcsomó', el: 'Κόμβος τόρου',
  },
  plane: {
    en: 'Plane', az: 'Müstəvi', tr: 'Düzlem', ru: 'Плоскость', de: 'Ebene', fr: 'Plan', es: 'Plano', it: 'Piano',
    pt: 'Plano', nl: 'Vlak', pl: 'Płaszczyzna', uk: 'Площина', zh: '平面', ja: '平面', ko: '평면', ar: 'مستوى',
    kk: 'Жазықтық', uz: 'Tekislik', ka: 'სიბრტყე', fa: 'صفحه', hi: 'समतल', id: 'Bidang', ms: 'Satah', vi: 'Mặt phẳng',
    th: 'ระนาบ', sv: 'Plan', cs: 'Rovina', ro: 'Plan', hu: 'Sík', el: 'Επίπεδο',
  },
  capsule: {
    en: 'Capsule', az: 'Kapsul', tr: 'Kapsül', ru: 'Капсула', de: 'Kapsel', fr: 'Capsule', es: 'Cápsula', it: 'Capsula',
    pt: 'Cápsula', nl: 'Capsule', pl: 'Kapsuła', uk: 'Капсула', zh: '胶囊体', ja: 'カプセル', ko: '캡슐', ar: 'كبسولة',
    kk: 'Капсула', uz: 'Kapsula', ka: 'კაფსულა', fa: 'کپسول', hi: 'कैप्सूल', id: 'Kapsul', ms: 'Kapsul', vi: 'Viên nang',
    th: 'แคปซูล', sv: 'Kapsel', cs: 'Kapsle', ro: 'Capsulă', hu: 'Kapszula', el: 'Κάψουλα',
  },
  icosahedron: {
    en: 'Icosahedron', az: 'İkosaedr', tr: 'İkosahedron', ru: 'Икосаэдр', de: 'Ikosaeder', fr: 'Icosaèdre', es: 'Icosaedro', it: 'Icosaedro',
    pt: 'Icosaedro', nl: 'Icosaëder', pl: 'Dwudziestościan', uk: 'Ікосаедр', zh: '二十面体', ja: '正二十面体', ko: '정이십면체', ar: 'عشروني الوجوه',
    kk: 'Икосаэдр', uz: 'Ikosaedr', ka: 'იკოსაედრი', fa: 'بیست‌وجهی', hi: 'आइकोसाहेड्रोन', id: 'Ikosahedron', ms: 'Ikosahedron', vi: 'Hình 20 mặt',
    th: 'ทรงยี่สิบหน้า', sv: 'Ikosaeder', cs: 'Dvacetistěn', ro: 'Icosaedru', hu: 'Ikozaéder', el: 'Εικοσάεδρο',
  },
  pyramid: {
    en: 'Pyramid', az: 'Piramida', tr: 'Piramit', ru: 'Пирамида', de: 'Pyramide', fr: 'Pyramide', es: 'Pirámide', it: 'Piramide',
    pt: 'Pirâmide', nl: 'Piramide', pl: 'Piramida', uk: 'Піраміда', zh: '金字塔', ja: 'ピラミッド', ko: '피라미드', ar: 'هرم',
  },
  prism: {
    en: 'Prism', az: 'Prizma', tr: 'Prizma', ru: 'Призма', de: 'Prisma', fr: 'Prisme', es: 'Prisma', it: 'Prisma',
    pt: 'Prisma', nl: 'Prisma', pl: 'Graniastosłup', uk: 'Призма', zh: '三棱柱', ja: '三角柱', ko: '프리즘', ar: 'منشور',
  },
  octahedron: {
    en: 'Octahedron', az: 'Oktaedr', tr: 'Oktahedron', ru: 'Октаэдр', de: 'Oktaeder', fr: 'Octaèdre', es: 'Octaedro', it: 'Ottaedro',
    pt: 'Octaedro', nl: 'Octaëder', pl: 'Ośmiościan', uk: 'Октаедр', zh: '八面体', ja: '正八面体', ko: '정팔면체', ar: 'ثماني الوجوه',
  },
  dodecahedron: {
    en: 'Dodecahedron', az: 'Dodekaedr', tr: 'Dodekahedron', ru: 'Додекаэдр', de: 'Dodekaeder', fr: 'Dodécaèdre', es: 'Dodecaedro', it: 'Dodecaedro',
    pt: 'Dodecaedro', nl: 'Dodecaëder', pl: 'Dwunastościan', uk: 'Додекаедр', zh: '十二面体', ja: '正十二面体', ko: '정십이면체', ar: 'اثنا عشري',
  },
  wedge: {
    en: 'Wedge', az: 'Paz (Wedge)', tr: 'Kama (Wedge)', ru: 'Клин (Wedge)', de: 'Keil', fr: 'Cale', es: 'Cuña', it: 'Cuneo',
    pt: 'Cunha', nl: 'Wig', pl: 'Klin', uk: 'Клин', zh: '楔形', ja: 'くさび', ko: '쐐기', ar: 'إسفين',
  },
  tube: {
    en: 'Tube', az: 'Boru (Tube)', tr: 'Boru (Tube)', ru: 'Труба (Tube)', de: 'Rohr', fr: 'Tube', es: 'Tubo', it: 'Tubo',
    pt: 'Tubo', nl: 'Buis', pl: 'Rura', uk: 'Труба', zh: '管体', ja: 'チューブ', ko: '튜브', ar: 'أنبوب',
  },
  hemisphere: {
    en: 'Hemisphere', az: 'Yarımkürə', tr: 'Yarımküre', ru: 'Полусфера', de: 'Halbkugel', fr: 'Hémisphère', es: 'Hemisferio', it: 'Emisfero',
    pt: 'Hemisfério', nl: 'Halve bol', pl: 'Półkula', uk: 'Півсфера', zh: '半球', ja: '半球', ko: '반구', ar: 'نصف كرة',
  },
  ring: {
    en: 'Ring', az: 'Dairəvi Halqa', tr: 'Halka', ru: 'Кольцо', de: 'Ring', fr: 'Anneau', es: 'Anillo', it: 'Anello',
    pt: 'Anel', nl: 'Ring', pl: 'Pierścień', uk: 'Кільце', zh: '圆环片', ja: 'リング', ko: '링', ar: 'حلقة مسطحة',
  },
  vase: {
    en: 'Vase (Lathe)', az: 'Vaza (Lathe)', tr: 'Vazo (Lathe)', ru: 'Ваза (Lathe)', de: 'Vase (Lathe)', fr: 'Vase (Lathe)', es: 'Jarrón (Lathe)', it: 'Vaso (Lathe)',
    pt: 'Vaso (Lathe)', nl: 'Vaas (Lathe)', pl: 'Wazon (Lathe)', uk: 'Ваза (Lathe)', zh: '花瓶 (Lathe)', ja: '花瓶 (Lathe)', ko: '꽃병 (Lathe)', ar: 'مزهرية (Lathe)',
    kk: 'Ваза (Lathe)', uz: 'Vaza (Lathe)', ka: 'ვაზა (Lathe)', fa: 'گلدان (Lathe)', hi: 'फूलदान (Lathe)', id: 'Vas (Lathe)', ms: 'Pasu (Lathe)', vi: 'Bình (Lathe)',
    th: 'แจกัน (Lathe)', sv: 'Vas (Lathe)', cs: 'Váza (Lathe)', ro: 'Vază (Lathe)', hu: 'Váza (Lathe)', el: 'Βάζο (Lathe)',
  },
  gear: {
    en: 'Gear', az: 'Dişli Çarx', tr: 'Dişli Çark', ru: 'Шестерня', de: 'Zahnrad', fr: 'Engrenage', es: 'Engranaje', it: 'Ingranaggio',
    pt: 'Engrenagem', nl: 'Tandwiel', pl: 'Zębatka', uk: 'Шестерня', zh: '齿轮', ja: 'ギア', ko: '기어', ar: 'ترس',
    kk: 'Тістегеріш', uz: 'Tishli gʻildirak', ka: 'კბილანა', fa: 'چرخ‌دنده', hi: 'गियर', id: 'Roda Gigi', ms: 'Gear', vi: 'Bánh răng',
    th: 'เฟือง', sv: 'Kugghjul', cs: 'Ozubené kolo', ro: 'Roată dințată', hu: 'Fogaskerék', el: 'Γρανάζι',
  },
  arch: {
    en: 'Arch', az: 'Tağ (Arch)', tr: 'Kemer (Arch)', ru: 'Арка (Arch)', de: 'Bogen (Arch)', fr: 'Arche', es: 'Arco', it: 'Arco',
    pt: 'Arco', nl: 'Boog', pl: 'Łuk', uk: 'Арка', zh: '拱门', ja: 'アーチ', ko: '아치', ar: 'قوس',
    kk: 'Доға (Arch)', uz: 'Ravoq (Arch)', ka: 'თაღი', fa: 'طاق', hi: 'मेहराब', id: 'Lengkungan', ms: 'Gerbang', vi: 'Vòm',
    th: 'ซุ้มโค้ง', sv: 'Båge', cs: 'Oblouk', ro: 'Arc', hu: 'Boltív', el: 'Αψίδα',
  },
  monkey: {
    en: 'Bust (Sculpt)', az: 'Büst (Heykəl)', tr: 'Büst (Heykel)', ru: 'Бюст (Скульпт)', de: 'Büste (Sculpt)', fr: 'Buste (Sculpt)', es: 'Busto (Escultura)', it: 'Busto (Scultura)',
    pt: 'Busto (Escultura)', nl: 'Buste (Sculpt)', pl: 'Popiersie (Rzeźba)', uk: 'Бюст (Скульпт)', zh: '半身像（雕刻）', ja: '胸像 (スカルプト)', ko: '흉상 (스컬프트)', ar: 'تمثال نصفي',
    kk: 'Бюст (Мүсін)', uz: 'Byust (Haykal)', ka: 'ბიუსტი', fa: 'سردیس (مجسمه)', hi: 'मूर्ति (वक्ष)', id: 'Patung Dada', ms: 'Patung Dada', vi: 'Tượng bán thân',
    th: 'รูปปั้นครึ่งตัว', sv: 'Byst (Skulptur)', cs: 'Busta (Socha)', ro: 'Bust (Sculptură)', hu: 'Mellszobor', el: 'Προτομή',
  },
  imported: {
    en: 'Imported', az: 'İdxal Edilmiş', tr: 'İçe Aktarıldı', ru: 'Импортирован', de: 'Importiert', fr: 'Importé', es: 'Importado', it: 'Importato',
    pt: 'Importado', nl: 'Geïmporteerd', pl: 'Zaimportowany', uk: 'Імпортовано', zh: '已导入', ja: 'インポート済み', ko: '가져옴', ar: 'مستورد',
    kk: 'Импортталған', uz: 'Import qilingan', ka: 'იმპორტირებული', fa: 'واردشده', hi: 'आयातित', id: 'Diimpor', ms: 'Diimport', vi: 'Đã nhập',
    th: 'นำเข้าแล้ว', sv: 'Importerad', cs: 'Importováno', ro: 'Importat', hu: 'Importálva', el: 'Εισαγμένο',
  },
};

const MODIFIER_I18N: Record<ModifierType, NameMap> = {
  subdivision: {
    en: 'Subdivision', az: 'Bölmə (Subdivision)', tr: 'Alt Bölme (Subdivision)', ru: 'Подразделение (Subdivision)',
    de: 'Unterteilung', fr: 'Subdivision', es: 'Subdivisión', it: 'Suddivisione', pt: 'Subdivisão', nl: 'Onderverdeling',
    pl: 'Podział', uk: 'Підрозділ', zh: '细分', ja: '細分化', ko: '세분화', ar: 'تقسيم فرعي',
    kk: 'Бөлу', uz: 'Boʻlish', ka: 'ქვედაყოფა', fa: 'تقسیم‌بندی', hi: 'उपविभाजन', id: 'Subdivisi', ms: 'Subbahagian',
    vi: 'Chia nhỏ', th: 'แบ่งย่อย', sv: 'Uppdelning', cs: 'Rozdělení', ro: 'Subdiviziune', hu: 'Felosztás', el: 'Υποδιαίρεση',
  },
  smooth: {
    en: 'Smooth', az: 'Hamarlama (Smooth)', tr: 'Yumuşatma (Smooth)', ru: 'Сглаживание (Smooth)',
    de: 'Glätten', fr: 'Lissage', es: 'Suavizado', it: 'Levigatura', pt: 'Suavizar', nl: 'Glad',
    pl: 'Wygładzanie', uk: 'Згладжування', zh: '平滑', ja: 'スムーズ', ko: '부드럽게', ar: 'تنعيم',
    kk: 'Тегістеу', uz: 'Tekislash', ka: 'გასწორება', fa: 'نرم‌سازی', hi: 'चिकना', id: 'Halus', ms: 'Licin',
    vi: 'Làm mịn', th: 'ทำให้เรียบ', sv: 'Utjämning', cs: 'Vyhlazení', ro: 'Netezire', hu: 'Simítás', el: 'Εξομάλυνση',
  },
  twist: {
    en: 'Twist', az: 'Burulma (Twist)', tr: 'Bükme (Twist)', ru: 'Скручивание (Twist)',
    de: 'Verdrehen', fr: 'Torsion', es: 'Torcedura', it: 'Torsione', pt: 'Torcer', nl: 'Draaien',
    pl: 'Skręcenie', uk: 'Скручування', zh: '扭曲', ja: 'ツイスト', ko: '비틀기', ar: 'التواء',
    kk: 'Бұрау', uz: 'Burish', ka: 'დახვევა', fa: 'پیچش', hi: 'मरोड़', id: 'Pelintir', ms: 'Pulas',
    vi: 'Xoắn', th: 'บิด', sv: 'Vridning', cs: 'Zkroucení', ro: 'Răsucire', hu: 'Csavarás', el: 'Συστροφή',
  },
  bend: {
    en: 'Bend', az: 'Əymə (Bend)', tr: 'Eğme (Bend)', ru: 'Изгиб (Bend)',
    de: 'Biegen', fr: 'Courbure', es: 'Curvar', it: 'Piegatura', pt: 'Dobrar', nl: 'Buigen',
    pl: 'Zgięcie', uk: 'Згин', zh: '弯曲', ja: 'ベンド', ko: '구부리기', ar: 'انحناء',
    kk: 'Майыстыру', uz: 'Egish', ka: 'მოღუნვა', fa: 'خم‌کردن', hi: 'मोड़', id: 'Tekuk', ms: 'Bengkok',
    vi: 'Uốn cong', th: 'ดัดโค้ง', sv: 'Böjning', cs: 'Ohnutí', ro: 'Îndoire', hu: 'Hajlítás', el: 'Κάμψη',
  },
  taper: {
    en: 'Taper', az: 'Daralma (Taper)', tr: 'Konikleştirme (Taper)', ru: 'Сужение (Taper)',
    de: 'Verjüngen', fr: 'Effiler', es: 'Ahusar', it: 'Rastrematura', pt: 'Afunilar', nl: 'Taps',
    pl: 'Zwężenie', uk: 'Звуження', zh: '锥化', ja: 'テーパー', ko: '테이퍼', ar: 'استدقاق',
    kk: 'Тарлату', uz: 'Toraytirish', ka: 'შევიწროება', fa: 'باریک‌کردن', hi: 'संकरा', id: 'Runcing', ms: 'Tirus',
    vi: 'Thuôn', th: 'เรียว', sv: 'Avsmalning', cs: 'Zúžení', ro: 'Subțiere', hu: 'Elkeskenyítés', el: 'Κώνωση',
  },
  noise: {
    en: 'Noise / Relief', az: 'Səs/Reliyef (Noise)', tr: 'Gürültü/Rölyef (Noise)', ru: 'Шум/Рельеф (Noise)',
    de: 'Rauschen', fr: 'Bruit / Relief', es: 'Ruido / Relieve', it: 'Rumore / Rilievo', pt: 'Ruído / Relevo', nl: 'Ruis',
    pl: 'Szum / Relief', uk: 'Шум / Рельєф', zh: '噪波/浮雕', ja: 'ノイズ', ko: '노이즈', ar: 'ضوضاء / نقش',
    kk: 'Шу / Рельеф', uz: 'Shovqin / Relyef', ka: 'ხმაური / რელიეფი', fa: 'نویز / برجستگی', hi: 'शोर / उभार', id: 'Derau / Relief', ms: 'Hingar / Relief',
    vi: 'Nhiễu / Nổi', th: 'นอยส์ / นูน', sv: 'Brus / Relief', cs: 'Šum / Reliéf', ro: 'Zgomot / Relief', hu: 'Zaj / Domborzat', el: 'Θόρυβος / Ανάγλυφο',
  },
  mirror: {
    en: 'Mirror', az: 'Güzgü (Mirror)', tr: 'Ayna (Mirror)', ru: 'Зеркало (Mirror)',
    de: 'Spiegeln', fr: 'Miroir', es: 'Espejo', it: 'Specchio', pt: 'Espelho', nl: 'Spiegel',
    pl: 'Lustro', uk: 'Дзеркало', zh: '镜像', ja: 'ミラー', ko: '대칭', ar: 'مرآة',
    kk: 'Айна', uz: 'Oyna', ka: 'სარკე', fa: 'آینه', hi: 'दर्पण', id: 'Cermin', ms: 'Cermin',
    vi: 'Gương', th: 'กระจก', sv: 'Spegla', cs: 'Zrcadlo', ro: 'Oglindă', hu: 'Tükrözés', el: 'Καθρέφτης',
  },
  array: {
    en: 'Array', az: 'Massiv (Array)', tr: 'Dizi (Array)', ru: 'Массив (Array)',
    de: 'Anordnung', fr: 'Répétition', es: 'Matriz', it: 'Serie', pt: 'Matriz', nl: 'Reeks',
    pl: 'Szyk', uk: 'Масив', zh: '阵列', ja: '配列', ko: '배열', ar: 'مصفوفة',
    kk: 'Массив', uz: 'Massiv', ka: 'მასივი', fa: 'آرایه', hi: 'सारणी', id: 'Susunan', ms: 'Tatasusunan',
    vi: 'Mảng', th: 'อาร์เรย์', sv: 'Array', cs: 'Pole', ro: 'Matrice', hu: 'Sorozat', el: 'Πίνακας',
  },
  spherify: {
    en: 'Spherify', az: 'Sferləşdirmə', tr: 'Küreye Çevir', ru: 'Сферизация',
    de: 'Kugelförmig', fr: 'Sphériser', es: 'Esferizar', it: 'Sfericizza', pt: 'Esferificar', nl: 'Bolvormig',
    pl: 'Sferyfikacja', uk: 'Сферизація', zh: '球化', ja: '球状化', ko: '구형화', ar: 'تكوير',
    kk: 'Сфералау', uz: 'Sferalash', ka: 'სფერიზაცია', fa: 'کروی‌سازی', hi: 'गोलाकार', id: 'Bulatkan', ms: 'Sferakan',
    vi: 'Cầu hóa', th: 'ทำเป็นทรงกลม', sv: 'Sfärisera', cs: 'Zkulacení', ro: 'Sferizare', hu: 'Gömbösítés', el: 'Σφαιροποίηση',
  },
};

const MATERIAL_PRESET_I18N: Record<string, NameMap> = {
  clay: {
    en: 'Clay', az: 'Gil', tr: 'Kil', ru: 'Глина', de: 'Ton', fr: 'Argile', es: 'Arcilla', it: 'Argilla',
    pt: 'Argila', nl: 'Klei', pl: 'Glina', uk: 'Глина', zh: '陶土', ja: '粘土', ko: '점토', ar: 'طين',
    kk: 'Саз', uz: 'Loy', ka: 'თიხა', fa: 'رس', hi: 'मिट्टी', id: 'Tanah Liat', ms: 'Tanah Liat', vi: 'Đất sét',
    th: 'ดินเหนียว', sv: 'Lera', cs: 'Hlína', ro: 'Lut', hu: 'Agyag', el: 'Πηλός',
  },
  ceramic: {
    en: 'Ceramic', az: 'Keramika', tr: 'Seramik', ru: 'Керамика', de: 'Keramik', fr: 'Céramique', es: 'Cerámica', it: 'Ceramica',
    pt: 'Cerâmica', nl: 'Keramiek', pl: 'Ceramika', uk: 'Кераміка', zh: '陶瓷', ja: 'セラミック', ko: '세라믹', ar: 'سيراميك',
    kk: 'Керамика', uz: 'Keramika', ka: 'კერამიკა', fa: 'سرامیک', hi: 'सिरेमिक', id: 'Keramik', ms: 'Seramik', vi: 'Gốm sứ',
    th: 'เซรามิก', sv: 'Keramik', cs: 'Keramika', ro: 'Ceramică', hu: 'Kerámia', el: 'Κεραμικό',
  },
  brass: {
    en: 'Brass', az: 'Bürünc', tr: 'Bronz', ru: 'Латунь', de: 'Messing', fr: 'Laiton', es: 'Latón', it: 'Ottone',
    pt: 'Latão', nl: 'Messing', pl: 'Mosiądz', uk: 'Латунь', zh: '黄铜', ja: '真鍮', ko: '황동', ar: 'نحاس',
    kk: 'Жез', uz: 'Bronza', ka: 'თითბერი', fa: 'برنج', hi: 'पीतल', id: 'Kuningan', ms: 'Loyang', vi: 'Đồng thau',
    th: 'ทองเหลือง', sv: 'Mässing', cs: 'Mosaz', ro: 'Alamă', hu: 'Sárgaréz', el: 'Ορείχαλκος',
  },
  steel: {
    en: 'Steel', az: 'Polad', tr: 'Çelik', ru: 'Сталь', de: 'Stahl', fr: 'Acier', es: 'Acero', it: 'Acciaio',
    pt: 'Aço', nl: 'Staal', pl: 'Stal', uk: 'Сталь', zh: '钢', ja: 'スチール', ko: '강철', ar: 'فولاذ',
    kk: 'Болат', uz: 'Poʻlat', ka: 'ფოლადი', fa: 'فولاد', hi: 'इस्पात', id: 'Baja', ms: 'Keluli', vi: 'Thép',
    th: 'เหล็ก', sv: 'Stål', cs: 'Ocel', ro: 'Oțel', hu: 'Acél', el: 'Ατσάλι',
  },
  obsidian: {
    en: 'Obsidian', az: 'Obsidian', tr: 'Obsidyen', ru: 'Обсидиан', de: 'Obsidian', fr: 'Obsidienne', es: 'Obsidiana', it: 'Ossidiana',
    pt: 'Obsidiana', nl: 'Obsidiaan', pl: 'Obsydian', uk: 'Обсидіан', zh: '黑曜石', ja: '黒曜石', ko: '흑요석', ar: 'سبج',
    kk: 'Обсидиан', uz: 'Obsidian', ka: 'ობსიდიანი', fa: 'ابسیدین', hi: 'ओब्सीडियन', id: 'Obsidian', ms: 'Obsidian', vi: 'Đá vỏ chai',
    th: 'ออบซิเดียน', sv: 'Obsidian', cs: 'Obsidián', ro: 'Obsidian', hu: 'Obszidián', el: 'Οψιδιανός',
  },
  glass: {
    en: 'Glass', az: 'Şüşə', tr: 'Cam', ru: 'Стекло', de: 'Glas', fr: 'Verre', es: 'Vidrio', it: 'Vetro',
    pt: 'Vidro', nl: 'Glas', pl: 'Szkło', uk: 'Скло', zh: '玻璃', ja: 'ガラス', ko: '유리', ar: 'زجاج',
    kk: 'Әйнек', uz: 'Shisha', ka: 'მინა', fa: 'شیشه', hi: 'काँच', id: 'Kaca', ms: 'Kaca', vi: 'Thủy tinh',
    th: 'กระจก', sv: 'Glas', cs: 'Sklo', ro: 'Sticlă', hu: 'Üveg', el: 'Γυαλί',
  },
  carpaint: {
    en: 'Car Paint', az: 'Ləkəli Boya', tr: 'Oto Boyası', ru: 'Автоэмаль', de: 'Autolack', fr: 'Peinture auto', es: 'Pintura auto', it: 'Vernice auto',
    pt: 'Pintura auto', nl: 'Autolak', pl: 'Lakier', uk: 'Автоемаль', zh: '车漆', ja: 'カーペイント', ko: '카 페인트', ar: 'طلاء سيارات',
    kk: 'Автоэмаль', uz: 'Avto boʻyoq', ka: 'ავტოლაქი', fa: 'رنگ خودرو', hi: 'कार पेंट', id: 'Cat Mobil', ms: 'Cat Kereta', vi: 'Sơn xe',
    th: 'สีรถยนต์', sv: 'Billack', cs: 'Autolak', ro: 'Vopsea auto', hu: 'Autólakk', el: 'Βαφή αυτοκινήτου',
  },
  emit: {
    en: 'Emission', az: 'İşıqlı', tr: 'Işıklı', ru: 'Свечение', de: 'Leuchtend', fr: 'Émission', es: 'Emisión', it: 'Emissione',
    pt: 'Emissão', nl: 'Emissie', pl: 'Emisja', uk: 'Світіння', zh: '自发光', ja: '発光', ko: '발광', ar: 'مضيء',
    kk: 'Жарқырау', uz: 'Yorugʻlik', ka: 'ნათება', fa: 'نورانی', hi: 'उत्सर्जन', id: 'Emisi', ms: 'Pancaran', vi: 'Phát sáng',
    th: 'เปล่งแสง', sv: 'Emission', cs: 'Vyzařování', ro: 'Emisie', hu: 'Kibocsátás', el: 'Εκπομπή',
  },
};

const COPY_SUFFIX: NameMap = {
  en: ' (Copy)', az: ' (Surət)', tr: ' (Kopya)', ru: ' (Копия)',
  de: ' (Kopie)', fr: ' (Copie)', es: ' (Copia)', it: ' (Copia)',
  pt: ' (Cópia)', nl: ' (Kopie)', pl: ' (Kopia)', uk: ' (Копія)',
  zh: ' (副本)', ja: ' (コピー)', ko: ' (복사)', ar: ' (نسخة)',
  kk: ' (Көшірме)', uz: ' (Nusxa)', ka: ' (ასლი)', fa: ' (کپی)',
  hi: ' (प्रति)', id: ' (Salinan)', ms: ' (Salinan)', vi: ' (Bản sao)',
  th: ' (สำเนา)', sv: ' (Kopia)', cs: ' (Kopie)', ro: ' (Copie)',
  hu: ' (Másolat)', el: ' (Αντίγραφο)',
};

// Reverse-index primitive AZ labels into FULL_NAME_MAP so newly added primitives like "Kub 2" also localize cleanly
const PRIMITIVE_AZ_TO_KIND: Record<string, PrimitiveKind> = {
  Kub: 'cube',
  Sfer: 'sphere',
  Silindr: 'cylinder',
  Konus: 'cone',
  'Halqa (Torus)': 'torus',
  'Düyün (Knot)': 'torusKnot',
  Müstəvi: 'plane',
  Kapsul: 'capsule',
  İkosaedr: 'icosahedron',
  Piramida: 'pyramid',
  Prizma: 'prism',
  Oktaedr: 'octahedron',
  Dodekaedr: 'dodecahedron',
  'Paz (Wedge)': 'wedge',
  'Boru (Tube)': 'tube',
  'Yarımkürə': 'hemisphere',
  'Dairəvi Halqa': 'ring',
  'Vaza (Lathe)': 'vase',
  'Dişli Çarx': 'gear',
  'Tağ (Arch)': 'arch',
  'Büst (Heykəl)': 'monkey',
  'İdxal Edilmiş': 'imported',
};

export function localizePrimitive(kind: PrimitiveKind, lang: LanguageCode): string {
  return PRIMITIVE_I18N[kind]?.[lang] ?? PRIMITIVE_I18N[kind]?.en ?? kind;
}

export function localizeModifier(type: ModifierType, lang: LanguageCode): string {
  return MODIFIER_I18N[type]?.[lang] ?? MODIFIER_I18N[type]?.en ?? type;
}

export function localizeMaterialPreset(preset: MaterialPreset, lang: LanguageCode): string {
  return MATERIAL_PRESET_I18N[preset.id]?.[lang] ?? MATERIAL_PRESET_I18N[preset.id]?.en ?? preset.name;
}

export function localizeLightKind(kind: LightKind, lang: LanguageCode): string {
  if (kind === 'directional') return FULL_NAME_MAP['İstiqamətli İşıq'][lang] ?? 'Directional Light';
  if (kind === 'point') return FULL_NAME_MAP['Nöqtəvi İşıq'][lang] ?? 'Point Light';
  return FULL_NAME_MAP['Projektor İşığı'][lang] ?? 'Spot Light';
}

export function localizeCopySuffix(lang: LanguageCode): string {
  return COPY_SUFFIX[lang] ?? COPY_SUFFIX.en;
}

/**
 * Translates known canonical template/scene/object/light/primitive names
 * into the active language while preserving any custom user-entered or
 * imported filenames (e.g. "free_porsche_911_carrera_4s").
 */
export function localizeEntityName(rawName: string, lang: LanguageCode): string {
  if (!rawName) return rawName;

  // Handle duplicated suffix like "Keramik Vaza (Surət)" or repeated copies
  if (rawName.endsWith(' (Surət)')) {
    const base = rawName.slice(0, -' (Surət)'.length);
    return `${localizeEntityName(base, lang)}${localizeCopySuffix(lang)}`;
  }

  // Exact template / light / scene match
  const exact = FULL_NAME_MAP[rawName];
  if (exact) return exact[lang] ?? exact.en;

  // Exact primitive match (e.g. "Kub")
  const exactKind = PRIMITIVE_AZ_TO_KIND[rawName];
  if (exactKind) return localizePrimitive(exactKind, lang);

  // Numbered suffix match (e.g. "Kub 2", "İstiqamətli İşıq 4")
  const numMatch = rawName.match(/^(.+?)\s+(\d+)$/);
  if (numMatch) {
    const [, base, num] = numMatch;
    if (FULL_NAME_MAP[base]) {
      return `${FULL_NAME_MAP[base][lang] ?? FULL_NAME_MAP[base].en} ${num}`;
    }
    if (PRIMITIVE_AZ_TO_KIND[base]) {
      return `${localizePrimitive(PRIMITIVE_AZ_TO_KIND[base], lang)} ${num}`;
    }
  }

  return rawName;
}
