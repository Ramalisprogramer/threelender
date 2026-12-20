import type { LanguageCode } from './translations';

type Lang4 = 'en' | 'az' | 'tr' | 'ru';

function pick(lang: LanguageCode, map: Record<Lang4, string>): string {
  if (lang === 'az' || lang === 'tr' || lang === 'ru') return map[lang];
  return map.en;
}

const SHAPE_LABEL_MAP: Record<string, Record<LanguageCode, string>> = {
  'Müstəvi': {
    en: 'Plane', az: 'Müstəvi', tr: 'Düzlem', ru: 'Плоскость',
    de: 'Ebene', fr: 'Plan', es: 'Plano', it: 'Piano', pt: 'Plano', nl: 'Vlak', pl: 'Płaszczyzna', uk: 'Площина',
    zh: '平面', ja: '平面', ko: '평면', ar: 'مستوى',
    kk: 'Жазықтық', uz: 'Tekislik', ka: 'სიბრტყე', fa: 'صفحه', hi: 'समतल', id: 'Bidang', ms: 'Satah', vi: 'Mặt phẳng',
    th: 'ระนาบ', sv: 'Plan', cs: 'Rovina', ro: 'Plan', hu: 'Sík', el: 'Επίπεδο',
  },
  'Dairə / Ellips': {
    en: 'Disc / Ellipse', az: 'Dairə / Ellips', tr: 'Daire / Elips', ru: 'Диск / Эллипс',
    de: 'Scheibe / Ellipse', fr: 'Disque / Ellipse', es: 'Disco / Elipse', it: 'Disco / Ellisse', pt: 'Disco / Elipse', nl: 'Schijf / Ellips', pl: 'Dysk / Elipsa', uk: 'Диск / Еліпс',
    zh: '圆盘 / 椭圆', ja: '円盤 / 楕円', ko: '원반 / 타원', ar: 'قرص / قطع ناقص',
    kk: 'Диск / Эллипс', uz: 'Doira / Ellips', ka: 'დისკო / ელიფსი', fa: 'دیسک / بیضی', hi: 'डिस्क / दीर्घवृत्त', id: 'Cakram / Elips', ms: 'Cakera / Elips', vi: 'Đĩa / Elip',
    th: 'จาน / วงรี', sv: 'Skiva / Ellips', cs: 'Disk / Elipsa', ro: 'Disc / Elipsă', hu: 'Korong / Ellipszis', el: 'Δίσκος / Έλλειψη',
  },
  'Kub / Prizma': {
    en: 'Box / Prism', az: 'Kub / Prizma', tr: 'Küp / Prizma', ru: 'Куб / Призма',
    de: 'Quader / Prisma', fr: 'Boîte / Prisme', es: 'Caja / Prisma', it: 'Box / Prisma', pt: 'Caixa / Prisma', nl: 'Doos / Prisma', pl: 'Pudełko / Pryzma', uk: 'Куб / Призма',
    zh: '长方体 / 棱柱', ja: '箱 / 角柱', ko: '상자 / 각기둥', ar: 'صندوق / منشور',
    kk: 'Текше / Призма', uz: 'Kub / Prizma', ka: 'კუბი / პრიზმა', fa: 'مکعب / منشور', hi: 'डिब्बा / प्रिज्म', id: 'Kotak / Prisma', ms: 'Kotak / Prisma', vi: 'Hộp / Lăng trụ',
    th: 'กล่อง / ปริซึม', sv: 'Låda / Prisma', cs: 'Kvádr / Hranol', ro: 'Cutie / Prismă', hu: 'Doboz / Hasáb', el: 'Κουτί / Πρίσμα',
  },
  'Kürə': {
    en: 'Sphere', az: 'Kürə', tr: 'Küre', ru: 'Сфера',
    de: 'Kugel', fr: 'Sphère', es: 'Esfera', it: 'Sfera', pt: 'Esfera', nl: 'Bol', pl: 'Kula', uk: 'Сфера',
    zh: '球体', ja: '球体', ko: '구체', ar: 'كرة',
    kk: 'Сфера', uz: 'Sfera', ka: 'სფერო', fa: 'کره', hi: 'गोला', id: 'Bola', ms: 'Sfera', vi: 'Hình cầu',
    th: 'ทรงกลม', sv: 'Sfär', cs: 'Koule', ro: 'Sferă', hu: 'Gömb', el: 'Σφαίρα',
  },
  'Silindr (Platforma)': {
    en: 'Cylinder (Platform)', az: 'Silindr (Platforma)', tr: 'Silindir (Platform)', ru: 'Цилиндр (Платформа)',
    de: 'Zylinder (Plattform)', fr: 'Cylindre (Plateforme)', es: 'Cilindro (Plataforma)', it: 'Cilindro (Piattaforma)', pt: 'Cilindro (Plataforma)', nl: 'Cilinder (Platform)', pl: 'Cylinder (Platforma)', uk: 'Циліндр (Платформа)',
    zh: '圆柱体 (平台)', ja: '円柱 (プラットフォーム)', ko: '원기둥 (플랫폼)', ar: 'أسطوانة (منصة)',
    kk: 'Цилиндр (Платформа)', uz: 'Silindr (Platforma)', ka: 'ცილინდრი (პლატფორმა)', fa: 'استوانه (سکو)', hi: 'बेलन (मंच)', id: 'Silinder (Platform)', ms: 'Silinder (Platform)', vi: 'Hình trụ (Bục)',
    th: 'ทรงกระบอก (แท่น)', sv: 'Cylinder (Plattform)', cs: 'Válec (Platforma)', ro: 'Cilindru (Platformă)', hu: 'Henger (Platform)', el: 'Κύλινδρος (Πλατφόρμα)',
  },
  'Konus': {
    en: 'Cone', az: 'Konus', tr: 'Koni', ru: 'Конус',
    de: 'Kegel', fr: 'Cône', es: 'Cono', it: 'Cono', pt: 'Cone', nl: 'Kegel', pl: 'Stożek', uk: 'Конус',
    zh: '圆锥体', ja: '円錐', ko: '원뿔', ar: 'مخروط',
    kk: 'Конус', uz: 'Konus', ka: 'კონუსი', fa: 'مخروط', hi: 'शंकु', id: 'Kerucut', ms: 'Kon', vi: 'Hình nón',
    th: 'กรวย', sv: 'Kon', cs: 'Kužel', ro: 'Con', hu: 'Kúp', el: 'Κώνος',
  },
  'Torus (Halqa)': {
    en: 'Torus (Ring)', az: 'Torus (Halqa)', tr: 'Torus (Halka)', ru: 'Тор (Кольцо)',
    de: 'Torus (Ring)', fr: 'Tore (Anneau)', es: 'Toro (Anillo)', it: 'Toro (Anello)', pt: 'Toro (Anel)', nl: 'Torus (Ring)', pl: 'Torus (Pierścień)', uk: 'Тор (Кільце)',
    zh: '圆环 (Torus)', ja: 'トーラス (リング)', ko: '토러스 (링)', ar: 'حلقة (Torus)',
    kk: 'Тор (Сақина)', uz: 'Torus (Halqa)', ka: 'ტორუსი (რგოლი)', fa: 'چنبره (حلقه)', hi: 'टोरस (छल्ला)', id: 'Torus (Cincin)', ms: 'Torus (Gelang)', vi: 'Hình xuyến (Vòng)',
    th: 'ทอรัส (วงแหวน)', sv: 'Torus (Ring)', cs: 'Anuloid (Prstenec)', ro: 'Tor (Inel)', hu: 'Tórusz (Gyűrű)', el: 'Τόρος (Δακτύλιος)',
  },
  'Çoxbucaqlı Platforma': {
    en: 'Polygonal Platform', az: 'Çoxbucaqlı Platforma', tr: 'Çokgen Platform', ru: 'Многоугольная платформа',
    de: 'Polygonale Plattform', fr: 'Plateforme polygonale', es: 'Plataforma poligonal', it: 'Piattaforma poligonale', pt: 'Plataforma poligonal', nl: 'Veelhoekig platform', pl: 'Platforma wielokątna', uk: 'Багатокутна платформа',
    zh: '多边形平台', ja: '多角形プラットフォーム', ko: '다각형 플랫폼', ar: 'منصة متعددة الأضلاع',
    kk: 'Көпбұрышты платформа', uz: 'Koʻpburchakli platforma', ka: 'მრავალკუთხა პლატფორმა', fa: 'سکوی چندضلعی', hi: 'बहुभुज मंच', id: 'Platform Poligon', ms: 'Platform Poligon', vi: 'Bục đa giác',
    th: 'แท่นหลายเหลี่ยม', sv: 'Polygonal plattform', cs: 'Mnohoúhelníková platforma', ro: 'Platformă poligonală', hu: 'Sokszögű platform', el: 'Πολυγωνική πλατφόρμα',
  },
  'Fırlanma Simmetriyası (Lathe)': {
    en: 'Rotational Symmetry (Lathe)', az: 'Fırlanma Simmetriyası (Lathe)', tr: 'Dönel Simetri (Lathe)', ru: 'Вращение (Lathe)',
    de: 'Rotationssymmetrie (Lathe)', fr: 'Symétrie de révolution (Lathe)', es: 'Simetría de revolución (Lathe)', it: 'Simmetria di rivoluzione (Lathe)', pt: 'Simetria de revolução (Lathe)', nl: 'Rotatiesymmetrie (Lathe)', pl: 'Symetria obrotowa (Lathe)', uk: 'Обертова симетрія (Lathe)',
    zh: '旋转对称 (Lathe)', ja: '回転対称 (Lathe)', ko: '회전 대칭 (Lathe)', ar: 'تماثل دوراني (Lathe)',
    kk: 'Айналу симметриясы (Lathe)', uz: 'Aylanma simmetriya (Lathe)', ka: 'ბრუნვის სიმეტრია (Lathe)', fa: 'تقارن دورانی (Lathe)', hi: 'घूर्णी सममिति (Lathe)', id: 'Simetri Rotasi (Lathe)', ms: 'Simetri Putaran (Lathe)', vi: 'Đối xứng xoay (Lathe)',
    th: 'สมมาตรการหมุน (Lathe)', sv: 'Rotationssymmetri (Lathe)', cs: 'Rotační symetrie (Lathe)', ro: 'Simetrie de rotație (Lathe)', hu: 'Forgásszimmetria (Lathe)', el: 'Περιστροφική συμμετρία (Lathe)',
  },
  'Sərbəst Mesh': {
    en: 'Freeform Mesh', az: 'Sərbəst Mesh', tr: 'Serbest Mesh', ru: 'Свободная сетка',
    de: 'Freiform-Mesh', fr: 'Maillage libre', es: 'Malla libre', it: 'Mesh libera', pt: 'Malha livre', nl: 'Vrij mesh', pl: 'Dowolna siatka', uk: 'Вільна сітка',
    zh: '自由网格', ja: 'フリーメッシュ', ko: '자유 메시', ar: 'شبكة حرة',
    kk: 'Еркін тор', uz: 'Erkin mesh', ka: 'თავისუფალი მეში', fa: 'مش آزاد', hi: 'मुक्त मेश', id: 'Mesh Bebas', ms: 'Mesh Bebas', vi: 'Lưới tự do',
    th: 'เมชอิสระ', sv: 'Friformsmesh', cs: 'Volná síť', ro: 'Mesh liber', hu: 'Szabad háló', el: 'Ελεύθερο πλέγμα',
  },
};

export function localizeShapeLabel(raw: string, lang: LanguageCode): string {
  return SHAPE_LABEL_MAP[raw]?.[lang] ?? SHAPE_LABEL_MAP[raw]?.en ?? raw;
}

export function localizeFormulaText(raw: string, lang: LanguageCode): string {
  if (!raw || lang === 'az') return raw;
  const ptWord = pick(lang, { en: 'pts', az: 'nöqtə', tr: 'nokta', ru: 'точ.' });
  const segWord = pick(lang, { en: 'seg.', az: 'seq.', tr: 'seg.', ru: 'сег.' });
  const sideWord = pick(lang, { en: 'sides', az: 'tərəf', tr: 'kenar', ru: 'сторон' });
  const gonSuffix = pick(lang, { en: '-gon', az: '-bucaqlı', tr: '-gen', ru: '-угольник' });
  const holeWord = pick(lang, { en: 'hole(s)', az: 'dəlik', tr: 'delik', ru: 'отв.' });
  const sphereWord = pick(lang, { en: 'spherical coord.', az: 'sferik koordinat', tr: 'küresel koordinat', ru: 'сферич. коорд.' });

  return raw
    .replace(/nöqtə/g, ptWord)
    .replace(/seq\./g, segWord)
    .replace(/tərəf/g, sideWord)
    .replace(/-bucaqlı/g, gonSuffix)
    .replace(/dəlik/g, holeWord)
    .replace(/sferik koordinat/g, sphereWord);
}

export function localizeRollbackReason(raw: string | undefined, lang: LanguageCode): string | undefined {
  if (!raw || lang === 'az') return raw;
  // Pattern 1: Δ=0.0123 > hədd (0.0050)
  const m1 = raw.match(/^Δ=([\d.]+)\s*>\s*hədd\s*\(([\d.]+)\)$/);
  if (m1) {
    return pick(lang, {
      en: `Δ=${m1[1]} > limit (${m1[2]})`,
      az: raw,
      tr: `Δ=${m1[1]} > sınır (${m1[2]})`,
      ru: `Δ=${m1[1]} > лимит (${m1[2]})`,
    });
  }
  // Pattern 2: Həndəsə fərqi (0.0123) həddi (0.0050) keçdi
  const m2 = raw.match(/^Həndəsə fərqi \(([\d.]+)\) həddi \(([\d.]+)\) keçdi$/);
  if (m2) {
    return pick(lang, {
      en: `Geometry error (${m2[1]}) exceeded limit (${m2[2]})`,
      az: raw,
      tr: `Geometri farkı (${m2[1]}) sınırı (${m2[2]}) aştı`,
      ru: `Отклонение геометрии (${m2[1]}) превысило лимит (${m2[2]})`,
    });
  }
  return raw;
}

export function localizeEngineStage(raw: string | undefined, lang: LanguageCode): string | undefined {
  if (!raw || lang === 'az') return raw;

  const exact: Record<string, Record<Lang4, string>> = {
    'İlkin ölçü və backup hazırlanır...': {
      en: 'Measuring baseline & creating backup...',
      az: 'İlkin ölçü və backup hazırlanır...',
      tr: 'İlk ölçüm ve yedek hazırlanıyor...',
      ru: 'Измерение и создание резервной копии...',
    },
    'Həndəsə analiz edilir və rekonstruksiya olunur...': {
      en: 'Analyzing & reconstructing geometry...',
      az: 'Həndəsə analiz edilir və rekonstruksiya olunur...',
      tr: 'Geometri analiz ediliyor ve yeniden oluşturuluyor...',
      ru: 'Анализ и реконструкция геометрии...',
    },
    'InstancedMesh və kod generasiya olunur...': {
      en: 'Generating InstancedMesh & code...',
      az: 'InstancedMesh və kod generasiya olunur...',
      tr: 'InstancedMesh ve kod oluşturuluyor...',
      ru: 'Генерация InstancedMesh и кода...',
    },
    'Super Optimasiya tamamlandı': {
      en: 'Super Optimization complete',
      az: 'Super Optimasiya tamamlandı',
      tr: 'Süper Optimizasyon tamamlandı',
      ru: 'Супер оптимизация завершена',
    },
    'ZIP arxivi hazırlanır...': {
      en: 'Preparing ZIP archive...',
      az: 'ZIP arxivi hazırlanır...',
      tr: 'ZIP arşivi hazırlanıyor...',
      ru: 'Подготовка ZIP-архива...',
    },
    'Seçilmiş modellər çıxarılır...': {
      en: 'Extracting selected models...',
      az: 'Seçilmiş modellər çıxarılır...',
      tr: 'Seçilen modeller çıkarılıyor...',
      ru: 'Извлечение выбранных моделей...',
    },
    'Arxiv ölçüsü və təhlükəsizlik yoxlanılır...': {
      en: 'Checking archive size & security...',
      az: 'Arxiv ölçüsü və təhlükəsizlik yoxlanılır...',
      tr: 'Arşiv boyutu ve güvenlik kontrol ediliyor...',
      ru: 'Проверка размера и безопасности архива...',
    },
    '3D modellər və resurs əlaqələri yoxlanılır...': {
      en: 'Scanning 3D models & resource links...',
      az: '3D modellər və resurs əlaqələri yoxlanılır...',
      tr: '3D modeller ve kaynak bağlantıları taranıyor...',
      ru: 'Проверка 3D-моделей и связей ресурсов...',
    },
    'Arxiv analizi tamamlandı': {
      en: 'Archive analysis complete',
      az: 'Arxiv analizi tamamlandı',
      tr: 'Arşiv analizi tamamlandı',
      ru: 'Анализ архива завершён',
    },
    'İdxal tamamlandı': {
      en: 'Import complete',
      az: 'İdxal tamamlandı',
      tr: 'İçe aktarma tamamlandı',
      ru: 'Импорт завершён',
    },
  };

  if (exact[raw]) return pick(lang, exact[raw]);

  // Pattern: İdxal edilir (1/3): model.obj
  const impMatch = raw.match(/^İdxal edilir \((\d+)\/(\d+)\):\s*(.+)$/);
  if (impMatch) {
    return pick(lang, {
      en: `Importing (${impMatch[1]}/${impMatch[2]}): ${impMatch[3]}`,
      az: raw,
      tr: `İçe aktarılıyor (${impMatch[1]}/${impMatch[2]}): ${impMatch[3]}`,
      ru: `Импорт (${impMatch[1]}/${impMatch[2]}): ${impMatch[3]}`,
    });
  }
  return raw;
}

export function localizeFormattedBytes(bytes: number, lang: LanguageCode): string {
  const bUnit = lang === 'az' ? 'bayt' : lang === 'ru' ? 'Б' : 'B';
  if (!Number.isFinite(bytes) || bytes <= 0) return `0 ${bUnit}`;
  if (bytes < 1024) return `${Math.round(bytes)} ${bUnit}`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function localizeEngineMessage(raw: string, lang: LanguageCode): string {
  if (!raw || lang === 'az') return raw;

  const exact: Record<string, Record<Lang4, string>> = {
    // Blender guide steps
    'Blender proqramında source/ qovluğundakı .blend faylını açın.': {
      en: 'Open the .blend file inside the source/ folder in Blender.',
      az: 'Blender proqramında source/ qovluğundakı .blend faylını açın.',
      tr: 'Blender programında source/ klasöründeki .blend dosyasını açın.',
      ru: 'Откройте файл .blend из папки source/ в программе Blender.',
    },
    'Əgər teksturalar ayrı qovluqdadırsa, File → External Data → Find Missing Files seçib textures/ qovluğunu göstərin.': {
      en: 'If textures are in a separate folder, choose File → External Data → Find Missing Files and select textures/.',
      az: 'Əgər teksturalar ayrı qovluqdadırsa, File → External Data → Find Missing Files seçib textures/ qovluğunu göstərin.',
      tr: 'Dokular ayrı bir klasördeyse File → External Data → Find Missing Files seçip textures/ klasörünü gösterin.',
      ru: 'Если текстуры находятся отдельно, выберите File → External Data → Find Missing Files и укажите папку textures/.',
    },
    'File → Export → glTF 2.0 (.glb/.gltf) seçin (Format: glTF Binary (.glb) tövsiyə olunur).': {
      en: 'Select File → Export → glTF 2.0 (.glb/.gltf) (Format: glTF Binary (.glb) is recommended).',
      az: 'File → Export → glTF 2.0 (.glb/.gltf) seçin (Format: glTF Binary (.glb) tövsiyə olunur).',
      tr: 'File → Export → glTF 2.0 (.glb/.gltf) seçin (Format: glTF Binary (.glb) önerilir).',
      ru: 'Выберите File → Export → glTF 2.0 (.glb/.gltf) (рекомендуется формат glTF Binary (.glb)).',
    },
    'Export parametrlərində Include → Visible Objects, Data → Mesh → Apply Modifiers / UVs / Normals və Materials → Export seçili olsun.': {
      en: 'In export options enable Include → Visible Objects, Data → Mesh → Apply Modifiers / UVs / Normals, and Materials → Export.',
      az: 'Export parametrlərində Include → Visible Objects, Data → Mesh → Apply Modifiers / UVs / Normals və Materials → Export seçili olsun.',
      tr: 'Dışa aktarma ayarlarında Include → Visible Objects, Data → Mesh → Apply Modifiers / UVs / Normals ve Materials → Export seçeneklerini açın.',
      ru: 'В параметрах экспорта включите Include → Visible Objects, Data → Mesh → Apply Modifiers / UVs / Normals и Materials → Export.',
    },
    'Yaranmış .glb faylını (və ya .gltf + textures/ qovluğunu ZIP halında) Threelender-ə sürükləyib atın.': {
      en: 'Drag and drop the resulting .glb file (or .gltf + textures/ as a ZIP) into Threelender.',
      az: 'Yaranmış .glb faylını (və ya .gltf + textures/ qovluğunu ZIP halında) Threelender-ə sürükləyib atın.',
      tr: 'Oluşan .glb dosyasını (veya .gltf + textures/ klasörünü ZIP olarak) Threelender içine sürükleyip bırakın.',
      ru: 'Перетащите готовый файл .glb (или .gltf + папку textures/ в ZIP) в окно Threelender.',
    },
    // C4D guide steps (both zip & FormatInfoModal)
    'Cinema 4D proqramında .c4d faylını açın.': {
      en: 'Open the .c4d file in Cinema 4D.',
      az: 'Cinema 4D proqramında .c4d faylını açın.',
      tr: 'Cinema 4D programında .c4d dosyasını açın.',
      ru: 'Откройте файл .c4d в Cinema 4D.',
    },
    'File → Export → glTF 2.0 (.glb / .gltf) və ya FBX (*.fbx) seçin.': {
      en: 'Choose File → Export → glTF 2.0 (.glb / .gltf) or FBX (*.fbx).',
      az: 'File → Export → glTF 2.0 (.glb / .gltf) və ya FBX (*.fbx) seçin.',
      tr: 'File → Export → glTF 2.0 (.glb / .gltf) veya FBX (*.fbx) seçin.',
      ru: 'Выберите File → Export → glTF 2.0 (.glb / .gltf) или FBX (*.fbx).',
    },
    'Əldə edilən faylı (və varsa teksturaları ZIP arxivinə yığaraq) Threelender-ə idxal edin.': {
      en: 'Import the exported file (along with textures packed in a ZIP archive if any) into Threelender.',
      az: 'Əldə edilən faylı (və varsa teksturaları ZIP arxivinə yığaraq) Threelender-ə idxal edin.',
      tr: 'Elde edilen dosyayı (ve varsa dokuları ZIP arşivine koyarak) Threelender içine aktarın.',
      ru: 'Импортируйте полученный файл (вместе с текстурами в ZIP-архиве, если есть) в Threelender.',
    },
    'MacBook Pro / Windows-da Cinema 4D proqramında faylı açın.': {
      en: 'Open the file in Cinema 4D on macOS or Windows.',
      az: 'MacBook Pro / Windows-da Cinema 4D proqramında faylı açın.',
      tr: 'macOS veya Windows üzerinde Cinema 4D ile dosyayı açın.',
      ru: 'Откройте файл в Cinema 4D на macOS или Windows.',
    },
    'File → Export → glTF 2.0 (.glb / .gltf) seçin (PBR materiallar, teksturalar və animasiyalar ən dəqiq bu formada qorunur).': {
      en: 'Choose File → Export → glTF 2.0 (.glb / .gltf) — this preserves PBR materials, textures, and animations best.',
      az: 'File → Export → glTF 2.0 (.glb / .gltf) seçin (PBR materiallar, teksturalar və animasiyalar ən dəqiq bu formada qorunur).',
      tr: 'File → Export → glTF 2.0 (.glb / .gltf) seçin (PBR materyaller, dokular ve animasyonlar en doğru bu şekilde korunur).',
      ru: 'Выберите File → Export → glTF 2.0 (.glb / .gltf) — так лучше всего сохраняются PBR-материалы, текстуры и анимации.',
    },
    'Alternativ olaraq File → Export → FBX (*.fbx) və ya COLLADA (.dae) seçə bilərsiniz.': {
      en: 'Alternatively, export via File → Export → FBX (*.fbx) or COLLADA (.dae).',
      az: 'Alternativ olaraq File → Export → FBX (*.fbx) və ya COLLADA (.dae) seçə bilərsiniz.',
      tr: 'Alternatif olarak File → Export → FBX (*.fbx) veya COLLADA (.dae) seçebilirsiniz.',
      ru: 'В качестве альтернативы выберите File → Export → FBX (*.fbx) или COLLADA (.dae).',
    },
    'Əldə edilən .glb / .fbx faylını birbaşa Threelender pəncərəsinə sürükləyib atın.': {
      en: 'Drag and drop the resulting .glb / .fbx file directly into Threelender.',
      az: 'Əldə edilən .glb / .fbx faylını birbaşa Threelender pəncərəsinə sürükləyib atın.',
      tr: 'Oluşan .glb / .fbx dosyasını doğrudan Threelender penceresine sürükleyip bırakın.',
      ru: 'Перетащите готовый файл .glb / .fbx прямо в окно Threelender.',
    },
    // Reasons
    'Cinema 4D (.c4d) Maxon-un qapalı binar formatıdır. Açıq JavaScript/brauzer decoder-i və exporter-i mövcud deyil (rəsmi Cineware C++ SDK tələb edir). Saxta dəstək əvəzinə çevirmə bələdçisi təqdim olunur.': {
      en: 'Cinema 4D (.c4d) is a proprietary Maxon binary format with no open browser decoder/exporter (requires the official Cineware C++ SDK). Follow the conversion guide below.',
      az: 'Cinema 4D (.c4d) Maxon-un qapalı binar formatıdır. Açıq JavaScript/brauzer decoder-i və exporter-i mövcud deyil (rəsmi Cineware C++ SDK tələb edir). Saxta dəstək əvəzinə çevirmə bələdçisi təqdim olunur.',
      tr: 'Cinema 4D (.c4d), Maxon’a ait kapalı bir ikili formattır ve tarayıcıda açık çözücüsü yoktur (resmi Cineware C++ SDK gerektirir). Aşağıdaki dönüştürme rehberini izleyin.',
      ru: 'Cinema 4D (.c4d) — проприетарный бинарный формат Maxon без открытого браузерного декодера (требуется официальный Cineware C++ SDK). Следуйте инструкции ниже.',
    },
    'Blender (.blend) binar formatıdır və brauzerdə birbaşa oxuna bilmir. Heç bir saxta çevirmə edilmir — Blender-də GLB/GLTF formatına ixrac edin.': {
      en: 'Blender (.blend) is a binary format that cannot be parsed directly in the browser. No fake conversion is performed — export to GLB/GLTF from Blender.',
      az: 'Blender (.blend) binar formatıdır və brauzerdə birbaşa oxuna bilmir. Heç bir saxta çevirmə edilmir — Blender-də GLB/GLTF formatına ixrac edin.',
      tr: 'Blender (.blend) tarayıcıda doğrudan okunamayan bir ikili formattır. Sahte dönüşüm yapılmaz — Blender üzerinden GLB/GLTF olarak dışa aktarın.',
      ru: 'Blender (.blend) — бинарный формат, который не читается напрямую в браузере. Поддельная конвертация не выполняется — экспортируйте в GLB/GLTF из Blender.',
    },
    'Cinema 4D (.c4d) qapalı Maxon binar formatıdır və brauzerdə birbaşa oxuna bilmir.': {
      en: 'Cinema 4D (.c4d) is a proprietary Maxon binary format and cannot be read directly in the browser.',
      az: 'Cinema 4D (.c4d) qapalı Maxon binar formatıdır və brauzerdə birbaşa oxuna bilmir.',
      tr: 'Cinema 4D (.c4d) kapalı Maxon ikili formatıdır ve tarayıcıda doğrudan okunamaz.',
      ru: 'Cinema 4D (.c4d) — закрытый бинарный формат Maxon, не поддерживаемый напрямую в браузере.',
    },
    // PSD warnings
    'PSD faylında hazır kompozisiya şəkli (Maximize Compatibility) tapılmadı — Photoshop-da "Maximize Compatibility" aktivləşdirərək saxlayın.': {
      en: 'No flattened composite preview found in PSD — re-save in Photoshop with "Maximize Compatibility" enabled.',
      az: 'PSD faylında hazır kompozisiya şəkli (Maximize Compatibility) tapılmadı — Photoshop-da "Maximize Compatibility" aktivləşdirərək saxlayın.',
      tr: 'PSD dosyasında birleşik önizleme bulunamadı — Photoshop içinde "Maximize Compatibility" seçeneğini açarak kaydedin.',
      ru: 'В PSD не найден готовый композитный предпросмотр — пересохраните в Photoshop с опцией "Maximize Compatibility".',
    },
    'PSD RGB rejimində deyil (məs. CMYK/Grayscale) — rənglər 3D materialda fərqlənə bilər.': {
      en: 'PSD is not in RGB color mode (e.g. CMYK/Grayscale) — colors may look different on 3D materials.',
      az: 'PSD RGB rejimində deyil (məs. CMYK/Grayscale) — rənglər 3D materialda fərqlənə bilər.',
      tr: 'PSD RGB modunda değil (örn. CMYK/Gri Tonlama) — renkler 3D materyalde farklı görünebilir.',
      ru: 'PSD не в режиме RGB (например, CMYK/Grayscale) — цвета на 3D-материале могут отличаться.',
    },
    'Bəzi PSD layer blend rejimləri və effektləri tək PNG teksturaya birləşdirildi.': {
      en: 'Some PSD layer blend modes and effects were flattened into a single PNG texture.',
      az: 'Bəzi PSD layer blend rejimləri və effektləri tək PNG teksturaya birləşdirildi.',
      tr: 'Bazı PSD katman karışım modları ve efektleri tek bir PNG dokusunda birleştirildi.',
      ru: 'Некоторые режимы наложения и эффекты слоёв PSD были объединены в одну PNG-текстуру.',
    },
    // ZIP errors
    'ZIP faylı boşdur (0 bayt).': {
      en: 'ZIP file is empty (0 bytes).',
      az: 'ZIP faylı boşdur (0 bayt).',
      tr: 'ZIP dosyası boş (0 bayt).',
      ru: 'ZIP-файл пуст (0 байт).',
    },
    'ZIP arxivi zədələnib və ya etibarlı ZIP formatında deyil.': {
      en: 'ZIP archive is corrupted or not a valid ZIP file.',
      az: 'ZIP arxivi zədələnib və ya etibarlı ZIP formatında deyil.',
      tr: 'ZIP arşivi bozuk veya geçerli bir ZIP formatında değil.',
      ru: 'ZIP-архив повреждён или имеет неверный формат.',
    },
    'ZIP arxivində heç bir fayl tapılmadı.': {
      en: 'No files found inside the ZIP archive.',
      az: 'ZIP arxivində heç bir fayl tapılmadı.',
      tr: 'ZIP arşivinde hiç dosya bulunamadı.',
      ru: 'В ZIP-архиве не найдено ни одного файла.',
    },
    'Seçilən model arxiv daxilində tapılmadı.': {
      en: 'Selected model was not found inside the archive.',
      az: 'Seçilən model arxiv daxilində tapılmadı.',
      tr: 'Seçilen model arşiv içinde bulunamadı.',
      ru: 'Выбранная модель не найдена в архиве.',
    },
    'Faylda 3D mesh tapılmadı.': {
      en: 'No 3D mesh found in file.',
      az: 'Faylda 3D mesh tapılmadı.',
      tr: 'Dosyada 3D mesh bulunamadı.',
      ru: 'В файле не найдена 3D-сетка.',
    },
    'ZIP idxal əməliyyatı istifadəçi tərəfindən ləğv edildi.': {
      en: 'ZIP import operation was cancelled by the user.',
      az: 'ZIP idxal əməliyyatı istifadəçi tərəfindən ləğv edildi.',
      tr: 'ZIP içe aktarma işlemi kullanıcı tarafından iptal edildi.',
      ru: 'Операция импорта ZIP отменена пользователем.',
    },
    'Null bayt və ya boş yol aşkarlandı': {
      en: 'Null byte or empty path detected',
      az: 'Null bayt və ya boş yol aşkarlandı',
      tr: 'Null bayt veya boş yol algılandı',
      ru: 'Обнаружен нулевой байт или пустой путь',
    },
    'Boş yol': {
      en: 'Empty path',
      az: 'Boş yol',
      tr: 'Boş yol',
      ru: 'Пустой путь',
    },
    'Model idxal edilərkən xəta baş verdi.': {
      en: 'An error occurred while importing the model.',
      az: 'Model idxal edilərkən xəta baş verdi.',
      tr: 'Model içe aktarılırken bir hata oluştu.',
      ru: 'Произошла ошибка при импорте модели.',
    },
    'Şəkil faylı oxunmadı.': {
      en: 'Failed to read image file.',
      az: 'Şəkil faylı oxunmadı.',
      tr: 'Görüntü dosyası okunamadı.',
      ru: 'Не удалось прочитать файл изображения.',
    },
    'Fayl oxuma xətası.': {
      en: 'File read error.',
      az: 'Fayl oxuma xətası.',
      tr: 'Dosya okuma hatası.',
      ru: 'Ошибка чтения файла.',
    },
    'Canvas konteksti yaradılmadı.': {
      en: 'Failed to create canvas context.',
      az: 'Canvas konteksti yaradılmadı.',
      tr: 'Canvas bağlamı oluşturulamadı.',
      ru: 'Не удалось создать контекст canvas.',
    },
    'Tekstura konversiyası alınmadı.': {
      en: 'Texture conversion failed.',
      az: 'Tekstura konversiyası alınmadı.',
      tr: 'Doku dönüştürme başarısız oldu.',
      ru: 'Не удалось конвертировать текстуру.',
    },
    'Etibarsız HDR faylı (#?RADIANCE və ya #?RGBE başlığı tapılmadı).': {
      en: 'Invalid HDR file (#?RADIANCE or #?RGBE header not found).',
      az: 'Etibarsız HDR faylı (#?RADIANCE və ya #?RGBE başlığı tapılmadı).',
      tr: 'Geçersiz HDR dosyası (#?RADIANCE veya #?RGBE başlığı bulunamadı).',
      ru: 'Недопустимый файл HDR (не найден заголовок #?RADIANCE или #?RGBE).',
    },
    'GLB binary ixracı bu mühitdə mövcud olmadı.': {
      en: 'GLB binary export was unavailable in this environment.',
      az: 'GLB binary ixracı bu mühitdə mövcud olmadı.',
      tr: 'GLB ikili dışa aktarımı bu ortamda kullanılamadı.',
      ru: 'Бинарный экспорт GLB недоступен в этой среде.',
    },
  };

  if (exact[raw]) return pick(lang, exact[raw]);

  // Dynamic patterns
  const pMissingEntry = raw.match(/^Arxiv daxilində fayl tapılmadı:\s*(.+)$/);
  if (pMissingEntry) {
    return pick(lang, {
      en: `File not found inside archive: ${pMissingEntry[1]}`,
      az: raw,
      tr: `Arşiv içinde dosya bulunamadı: ${pMissingEntry[1]}`,
      ru: `Файл не найден внутри архива: ${pMissingEntry[1]}`,
    });
  }
  const pSecLimit = raw.match(/^Təhlükəsizlik limiti keçildi:\s*"([^"]+)"\s*açıldıqda\s*(.+?)\s*olur\s*\(maks\.\s*(.+?)\)\.$/);
  if (pSecLimit) {
    return pick(lang, {
      en: `Security limit exceeded: "${pSecLimit[1]}" expands to ${pSecLimit[2]} (max. ${pSecLimit[3]}).`,
      az: raw,
      tr: `Güvenlik sınırı aşıldı: "${pSecLimit[1]}" açıldığında ${pSecLimit[2]} oluyor (maks. ${pSecLimit[3]}).`,
      ru: `Превышен лимит безопасности: "${pSecLimit[1]}" распаковывается до ${pSecLimit[2]} (макс. ${pSecLimit[3]}).`,
    });
  }
  const pZipBomb1 = raw.match(/^Şübhəli sıxılma nisbəti \(ZIP bomb qoruması\):\s*"([^"]+)"\s*\((.+?)\)\.$/);
  if (pZipBomb1) {
    return pick(lang, {
      en: `Suspicious compression ratio (ZIP bomb protection): "${pZipBomb1[1]}" (${pZipBomb1[2]}).`,
      az: raw,
      tr: `Şüpheli sıkıştırma oranı (ZIP bomb koruması): "${pZipBomb1[1]}" (${pZipBomb1[2]}).`,
      ru: `Подозрительная степень сжатия (защита от ZIP-бомбы): "${pZipBomb1[1]}" (${pZipBomb1[2]}).`,
    });
  }
  const pArchiveSizeLimit = raw.match(/^ZIP arxivi icazə verilən limitdən böyükdür\s*\((.+?)\)\.$/);
  if (pArchiveSizeLimit) {
    return pick(lang, {
      en: `ZIP archive exceeds allowed size limit (${pArchiveSizeLimit[1]}).`,
      az: raw,
      tr: `ZIP arşivi izin verilen boyut sınırını aşıyor (${pArchiveSizeLimit[1]}).`,
      ru: `ZIP-архив превышает допустимый лимит размера (${pArchiveSizeLimit[1]}).`,
    });
  }
  const pTooManyFiles = raw.match(/^ZIP arxivində həddindən artıq fayl var\s*\((.+?)\)\.$/);
  if (pTooManyFiles) {
    return pick(lang, {
      en: `ZIP archive contains too many files (${pTooManyFiles[1]}).`,
      az: raw,
      tr: `ZIP arşivinde çok fazla dosya var (${pTooManyFiles[1]}).`,
      ru: `В ZIP-архиве слишком много файлов (${pTooManyFiles[1]}).`,
    });
  }
  const pDangerPath = raw.match(/^Təhlükəli yol bloklandı:\s*(.+)$/);
  if (pDangerPath) {
    return pick(lang, {
      en: `Unsafe path blocked: ${pDangerPath[1]}`,
      az: raw,
      tr: `Güvensiz yol engellendi: ${pDangerPath[1]}`,
      ru: `Небезопасный путь заблокирован: ${pDangerPath[1]}`,
    });
  }
  const pEntryLimit = raw.match(/^Fayl açılmış ölçü limitini keçir:\s*"([^"]+)"\s*\((.+?)\)\.$/);
  if (pEntryLimit) {
    return pick(lang, {
      en: `File exceeds uncompressed size limit: "${pEntryLimit[1]}" (${pEntryLimit[2]}).`,
      az: raw,
      tr: `Dosya açılmış boyut sınırını aşıyor: "${pEntryLimit[1]}" (${pEntryLimit[2]}).`,
      ru: `Файл превышает лимит распакованного размера: "${pEntryLimit[1]}" (${pEntryLimit[2]}).`,
    });
  }
  const pTotalLimit = raw.match(/^ZIP arxivi açıldıqda ümumi limitdən böyük olur\s*\((.+?)\)\.$/);
  if (pTotalLimit) {
    return pick(lang, {
      en: `ZIP archive exceeds total uncompressed size limit (${pTotalLimit[1]}).`,
      az: raw,
      tr: `ZIP arşivi toplam açılmış boyut sınırını aşıyor (${pTotalLimit[1]}).`,
      ru: `ZIP-архив превышает общий лимит распакованного размера (${pTotalLimit[1]}).`,
    });
  }
  const pZipBomb2 = raw.match(/^ZIP bomb şübhəsi:\s*"([^"]+)"\s*faylında həddindən artıq sıxılma nisbəti\s*\((.+?)\)\.$/);
  if (pZipBomb2) {
    return pick(lang, {
      en: `ZIP bomb suspected: "${pZipBomb2[1]}" has an extreme compression ratio (${pZipBomb2[2]}).`,
      az: raw,
      tr: `ZIP bomb şüphesi: "${pZipBomb2[1]}" aşırı sıkıştırma oranına sahip (${pZipBomb2[2]}).`,
      ru: `Подозрение на ZIP-бомбу: "${pZipBomb2[1]}" имеет экстремальное сжатие (${pZipBomb2[2]}).`,
    });
  }
  const pTexFolder = raw.match(/^textures\/ qovluğunda (\d+) xarici tekstura aşkarlandı/);
  if (pTexFolder) {
    return pick(lang, {
      en: `${pTexFolder[1]} external texture(s) detected in textures/ (can be relinked in Blender).`,
      az: raw,
      tr: `textures/ klasöründe ${pTexFolder[1]} harici doku algılandı (Blender içinde yeniden bağlanabilir).`,
      ru: `В папке textures/ найдено ${pTexFolder[1]} внешн. текстур(ы) (можно перепривязать в Blender).`,
    });
  }
  const pPsdBits = raw.match(/^PSD (\d+)-bit rəng dərinliyinə malikdir/);
  if (pPsdBits) {
    return pick(lang, {
      en: `PSD is ${pPsdBits[1]}-bit color depth — converted to 8-bit PNG texture.`,
      az: raw,
      tr: `PSD ${pPsdBits[1]}-bit renk derinliğine sahip — PNG doku için 8-bite indirildi.`,
      ru: `PSD имеет глубину цвета ${pPsdBits[1]} бит — преобразовано в 8-битную PNG-текстуру.`,
    });
  }
  const pExec = raw.match(/^(\d+) icra oluna bilən\/skript faylı aşkarlandı/);
  if (pExec) {
    return pick(lang, {
      en: `${pExec[1]} executable/script file(s) detected and ignored for security (never executed).`,
      az: raw,
      tr: `${pExec[1]} çalıştırılabilir/betik dosyası algılandı ve güvenlik için yok sayıldı.`,
      ru: `Обнаружено и проигнорировано ${pExec[1]} исполняемых/скриптовых файлов из соображений безопасности.`,
    });
  }
  const pMtlAlt = raw.match(/^MTL "([^"]+)" nisbi yolla deyil, "([^"]+)" ünvanında tapıldı\.$/);
  if (pMtlAlt) {
    return pick(lang, {
      en: `MTL "${pMtlAlt[1]}" was found at "${pMtlAlt[2]}" instead of the relative path.`,
      az: raw,
      tr: `MTL "${pMtlAlt[1]}" göreli yol yerine "${pMtlAlt[2]}" konumunda bulundu.`,
      ru: `MTL "${pMtlAlt[1]}" найден по пути "${pMtlAlt[2]}" вместо относительного.`,
    });
  }
  const pMtlMulti = raw.match(/^MTL "([^"]+)" üçün bir neçə uyğun fayl tapıldı:\s*(.+)$/);
  if (pMtlMulti) {
    return pick(lang, {
      en: `Multiple matching files found for MTL "${pMtlMulti[1]}": ${pMtlMulti[2]}`,
      az: raw,
      tr: `MTL "${pMtlMulti[1]}" için birden fazla eşleşen dosya bulundu: ${pMtlMulti[2]}`,
      ru: `Для MTL "${pMtlMulti[1]}" найдено несколько файлов: ${pMtlMulti[2]}`,
    });
  }
  const pTexMulti = raw.match(/^Tekstura "([^"]+)" bir neçə qovluqda var:\s*(.+)$/);
  if (pTexMulti) {
    return pick(lang, {
      en: `Texture "${pTexMulti[1]}" exists in multiple folders: ${pTexMulti[2]}`,
      az: raw,
      tr: `Doku "${pTexMulti[1]}" birden fazla klasörde var: ${pTexMulti[2]}`,
      ru: `Текстура "${pTexMulti[1]}" найдена в нескольких папках: ${pTexMulti[2]}`,
    });
  }
  const pTrav = raw.match(/^Path traversal \(\.\.\/\) bloklandı:\s*(.+)$/);
  if (pTrav) {
    return pick(lang, {
      en: `Path traversal (../) blocked: ${pTrav[1]}`,
      az: raw,
      tr: `Yol geçişi (../) engellendi: ${pTrav[1]}`,
      ru: `Обход пути (../) заблокирован: ${pTrav[1]}`,
    });
  }
  const pAbs = raw.match(/^Mütləq yol bloklandı:\s*(.+)$/);
  if (pAbs) {
    return pick(lang, {
      en: `Absolute path blocked: ${pAbs[1]}`,
      az: raw,
      tr: `Mutlak yol engellendi: ${pAbs[1]}`,
      ru: `Абсолютный путь заблокирован: ${pAbs[1]}`,
    });
  }
  const pDup = raw.match(/^Eyni yol təkrarlandı və təhlükəsiz şəkildə ötürüldü:\s*(.+)$/);
  if (pDup) {
    return pick(lang, {
      en: `Duplicate path safely skipped: ${pDup[1]}`,
      az: raw,
      tr: `Yinelenen yol güvenli şekilde atlandı: ${pDup[1]}`,
      ru: `Повторяющийся путь безопасно пропущен: ${pDup[1]}`,
    });
  }
  const pResWarn = raw.match(/^Resurs əlaqələri tam oxunmadı:\s*(.+)$/);
  if (pResWarn) {
    return pick(lang, {
      en: `Resource links could not be fully read: ${pResWarn[1]}`,
      az: raw,
      tr: `Kaynak bağlantıları tam okunamadı: ${pResWarn[1]}`,
      ru: `Ссылки на ресурсы не удалось прочитать полностью: ${pResWarn[1]}`,
    });
  }
  const pObjMtlLinked = raw.match(/^(.+) material faylı qoşuldu \((\d+) obyekt\)\.$/);
  if (pObjMtlLinked) {
    return pick(lang, {
      en: `Linked material file ${pObjMtlLinked[1]} (${pObjMtlLinked[2]} objects).`,
      az: raw,
      tr: `${pObjMtlLinked[1]} materyal dosyası bağlandı (${pObjMtlLinked[2]} nesne).`,
      ru: `Подключён файл материалов ${pObjMtlLinked[1]} (${pObjMtlLinked[2]} объектов).`,
    });
  }
  const pObjMtlMiss = raw.match(/^OBJ "([^"]+)" material faylına istinad edir/);
  if (pObjMtlMiss) {
    return pick(lang, {
      en: `OBJ references "${pObjMtlMiss[1]}" — select it together with the OBJ file.`,
      az: raw,
      tr: `OBJ "${pObjMtlMiss[1]}" materyal dosyasına başvuruyor — OBJ ile birlikte seçin.`,
      ru: `OBJ ссылается на "${pObjMtlMiss[1]}" — выберите его вместе с OBJ.`,
    });
  }
  const pDxfSkip = raw.match(/^(\d+) dəstəklənməyən DXF elementi/);
  if (pDxfSkip) {
    return pick(lang, {
      en: `${pDxfSkip[1]} unsupported DXF entity/entities (e.g. HATCH/DIMENSION/TEXT) skipped.`,
      az: raw,
      tr: `${pDxfSkip[1]} desteklenmeyen DXF öğesi (örn. HATCH/DIMENSION/TEXT) atlandı.`,
      ru: `Пропущено ${pDxfSkip[1]} неподдерживаемых элементов DXF (например, HATCH/DIMENSION/TEXT).`,
    });
  }
  const p3dsMiss = raw.match(/^3DS xarici tekstura faylı tapılmadı:\s*(.+)$/);
  if (p3dsMiss) {
    return pick(lang, {
      en: `3DS external texture not found: ${p3dsMiss[1]}`,
      az: raw,
      tr: `3DS harici dokusu bulunamadı: ${p3dsMiss[1]}`,
      ru: `Внешняя текстура 3DS не найдена: ${p3dsMiss[1]}`,
    });
  }
  const pGltfBuf = raw.match(/^GLTF xarici buffer faylı tapılmadı:\s*"([^"]+)"\.$/);
  if (pGltfBuf) {
    return pick(lang, {
      en: `GLTF external buffer file not found: "${pGltfBuf[1]}".`,
      az: raw,
      tr: `GLTF harici tampon dosyası bulunamadı: "${pGltfBuf[1]}".`,
      ru: `Внешний буферный файл GLTF не найден: "${pGltfBuf[1]}".`,
    });
  }
  if (raw === 'Binar DXF faylı aşkarlandı — ASCII DXF (R12/R2000/R2018) kimi saxlayıb idxal edin.') {
    return pick(lang, {
      en: 'Binary DXF detected — re-save as ASCII DXF (R12/R2000/R2018) to import.',
      az: raw,
      tr: 'İkili DXF algılandı — içe aktarmak için ASCII DXF (R12/R2000/R2018) olarak kaydedin.',
      ru: 'Обнаружен бинарный DXF — сохраните как ASCII DXF (R12/R2000/R2018) для импорта.',
    });
  }
  if (raw === 'DXF faylında göstərilə bilən həndəsə tapılmadı.') {
    return pick(lang, {
      en: 'No displayable geometry found in DXF file.',
      az: raw,
      tr: 'DXF dosyasında görüntülenebilir geometri bulunamadı.',
      ru: 'В файле DXF не найдена отображаемая геометрия.',
    });
  }
  if (raw === '3DS faylında heç bir etibarlı mesh tapılmadı.') {
    return pick(lang, {
      en: 'No valid meshes found in 3DS file.',
      az: raw,
      tr: '3DS dosyasında geçerli bir mesh bulunamadı.',
      ru: 'В файле 3DS не найдено корректных мешей.',
    });
  }
  if (raw.startsWith('3DS formatı 65,535 vertex/üçbucaq limiti')) {
    return pick(lang, {
      en: '3DS format is limited to 65,535 vertices/triangles per mesh and basic materials (no PBR clearcoat/transmission).',
      az: raw,
      tr: '3DS formatı mesh başına 65.535 nokta/üçgen sınırı ve temel materyallerle sınırlıdır.',
      ru: 'Формат 3DS ограничен 65 535 вершинами/треугольниками на меш и простыми материалами.',
    });
  }
  if (raw.includes('65,535 vertex limitini keçdi')) {
    const m = raw.match(/^"([^"]+)" 65,535 vertex limitini keçdi \((\d+) nöqtə\).*?(\d+) üçbucaq/);
    if (m) {
      return pick(lang, {
        en: `"${m[1]}" exceeded the 65,535 vertex limit (${m[2]} verts) — wrote the first ${m[3]} triangles for 3DS.`,
        az: raw,
        tr: `"${m[1]}" 65.535 nokta sınırını aştı (${m[2]} nokta) — 3DS için ilk ${m[3]} üçgen yazıldı.`,
        ru: `"${m[1]}" превысил лимит 65 535 вершин (${m[2]} верш.) — для 3DS записаны первые ${m[3]} треуг.`,
      });
    }
  }
  return raw;
}

export function getLocalizedShortcuts(lang: LanguageCode): [string, string][] {
  return [
    ['G', pick(lang, { en: 'Move tool (Grab / Translate)', az: 'Daşıma aləti (Grab / Translate)', tr: 'Taşıma aracı (Grab / Translate)', ru: 'Перемещение (Grab / Translate)' })],
    ['R', pick(lang, { en: 'Rotate tool', az: 'Fırlatma aləti (Rotate)', tr: 'Döndürme aracı (Rotate)', ru: 'Поворот (Rotate)' })],
    ['S', pick(lang, { en: 'Scale tool', az: 'Miqyas aləti (Scale)', tr: 'Ölçekleme aracı (Scale)', ru: 'Масштаб (Scale)' })],
    ['Q', pick(lang, { en: 'Select tool', az: 'Seçim aləti', tr: 'Seçim aracı', ru: 'Инструмент выбора' })],
    ['Tab', pick(lang, { en: 'Toggle Object / Edit mode', az: 'Obyekt / Redaktə rejimi keçidi', tr: 'Nesne / Düzenleme modu geçişi', ru: 'Переключение Объект / Правка' })],
    ['Shift + D', pick(lang, { en: 'Duplicate selected object', az: 'Seçili obyekti kopyala', tr: 'Seçili nesneyi çoğalt', ru: 'Дублировать выбранный объект' })],
    ['X / Delete', pick(lang, { en: 'Delete selected object', az: 'Seçili obyekti sil', tr: 'Seçili nesneyi sil', ru: 'Удалить выбранный объект' })],
    ['F', pick(lang, { en: 'Focus on selected object', az: 'Seçili obyektə fokuslan', tr: 'Seçili nesneye odaklan', ru: 'Фокус на выбранном объекте' })],
    ['I', pick(lang, { en: 'Insert keyframe at current frame', az: 'Cari kadrda açar kadr (Keyframe) əlavə et', tr: 'Mevcut karede anahtar kare ekle', ru: 'Добавить ключ на текущем кадре' })],
    ['Space', pick(lang, { en: 'Play / Pause animation', az: 'Animasiyanı başlat / dayandır', tr: 'Animasyonu oynat / duraklat', ru: 'Пуск / Пауза анимации' })],
    ['Ctrl + Z', pick(lang, { en: 'Undo', az: 'Geri al (Undo)', tr: 'Geri al (Undo)', ru: 'Отменить (Undo)' })],
    ['Ctrl + Shift + Z', pick(lang, { en: 'Redo', az: 'İrəli al (Redo)', tr: 'İleri al (Redo)', ru: 'Повторить (Redo)' })],
    ['H', pick(lang, { en: 'Toggle panels (Zen mode)', az: 'Panelləri gizlə / göstər (Zen rejimi)', tr: 'Panelleri gizle / göster (Zen modu)', ru: 'Скрыть / показать панели (Zen)' })],
    ['1 / 3 / 7 / 0', pick(lang, { en: 'Front / Right / Top / Perspective view', az: 'Ön / Sağ / Üst / Perspektiv kamera', tr: 'Ön / Sağ / Üst / Perspektif kamera', ru: 'Спереди / Справа / Сверху / Перспектива' })],
  ];
}
