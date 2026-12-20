import { EN } from './locales/en';
import { AZ } from './locales/az';
import { TR } from './locales/tr';
import { RU } from './locales/ru';
import { DE } from './locales/de';
import { FR } from './locales/fr';
import { ES } from './locales/es';
import { IT } from './locales/it';
import { PT } from './locales/pt';
import { NL } from './locales/nl';
import { PL } from './locales/pl';
import { UK } from './locales/uk';
import { ZH } from './locales/zh';
import { JA } from './locales/ja';
import { KO } from './locales/ko';
import { AR } from './locales/ar';
import { KK } from './locales/kk';
import { UZ } from './locales/uz';
import { KA } from './locales/ka';
import { FA } from './locales/fa';
import { HI } from './locales/hi';
import { ID } from './locales/id';
import { MS } from './locales/ms';
import { VI } from './locales/vi';
import { TH } from './locales/th';
import { SV } from './locales/sv';
import { CS } from './locales/cs';
import { RO } from './locales/ro';
import { HU } from './locales/hu';
import { EL } from './locales/el';

export type LanguageCode =
  | 'en'
  | 'az'
  | 'tr'
  | 'ru'
  | 'de'
  | 'fr'
  | 'es'
  | 'it'
  | 'pt'
  | 'nl'
  | 'pl'
  | 'uk'
  | 'zh'
  | 'ja'
  | 'ko'
  | 'ar'
  | 'kk'
  | 'uz'
  | 'ka'
  | 'fa'
  | 'hi'
  | 'id'
  | 'ms'
  | 'vi'
  | 'th'
  | 'sv'
  | 'cs'
  | 'ro'
  | 'hu'
  | 'el';

export interface LanguageMeta {
  code: LanguageCode;
  nativeName: string;
  short: string;
  group: 'primary' | 'more';
}

export const SUPPORTED_LANGUAGES: LanguageMeta[] = [
  // Primary languages requested (English default)
  { code: 'en', nativeName: 'English', short: 'EN', group: 'primary' },
  { code: 'az', nativeName: 'Azərbaycan', short: 'AZ', group: 'primary' },
  { code: 'tr', nativeName: 'Türkçe', short: 'TR', group: 'primary' },
  { code: 'ru', nativeName: 'Русский', short: 'RU', group: 'primary' },
  // Additional world languages (26 more — 30 total)
  { code: 'de', nativeName: 'Deutsch', short: 'DE', group: 'more' },
  { code: 'fr', nativeName: 'Français', short: 'FR', group: 'more' },
  { code: 'es', nativeName: 'Español', short: 'ES', group: 'more' },
  { code: 'it', nativeName: 'Italiano', short: 'IT', group: 'more' },
  { code: 'pt', nativeName: 'Português', short: 'PT', group: 'more' },
  { code: 'nl', nativeName: 'Nederlands', short: 'NL', group: 'more' },
  { code: 'pl', nativeName: 'Polski', short: 'PL', group: 'more' },
  { code: 'uk', nativeName: 'Українська', short: 'UK', group: 'more' },
  { code: 'zh', nativeName: '中文', short: 'ZH', group: 'more' },
  { code: 'ja', nativeName: '日本語', short: 'JA', group: 'more' },
  { code: 'ko', nativeName: '한국어', short: 'KO', group: 'more' },
  { code: 'ar', nativeName: 'العربية', short: 'AR', group: 'more' },
  { code: 'kk', nativeName: 'Қазақша', short: 'KK', group: 'more' },
  { code: 'uz', nativeName: 'Oʻzbek', short: 'UZ', group: 'more' },
  { code: 'ka', nativeName: 'ქართული', short: 'KA', group: 'more' },
  { code: 'fa', nativeName: 'فارسی', short: 'FA', group: 'more' },
  { code: 'hi', nativeName: 'हिन्दी', short: 'HI', group: 'more' },
  { code: 'id', nativeName: 'Bahasa Indonesia', short: 'ID', group: 'more' },
  { code: 'ms', nativeName: 'Bahasa Melayu', short: 'MS', group: 'more' },
  { code: 'vi', nativeName: 'Tiếng Việt', short: 'VI', group: 'more' },
  { code: 'th', nativeName: 'ไทย', short: 'TH', group: 'more' },
  { code: 'sv', nativeName: 'Svenska', short: 'SV', group: 'more' },
  { code: 'cs', nativeName: 'Čeština', short: 'CS', group: 'more' },
  { code: 'ro', nativeName: 'Română', short: 'RO', group: 'more' },
  { code: 'hu', nativeName: 'Magyar', short: 'HU', group: 'more' },
  { code: 'el', nativeName: 'Ελληνικά', short: 'EL', group: 'more' },
];

export const DEFAULT_LANGUAGE: LanguageCode = 'en';

export interface TranslationDict {
  // TopBar menus & actions
  menuFile: string;
  menuAdd: string;
  menuView: string;
  sceneTemplates: string;
  presetStudio: string;
  presetCube: string;
  presetBot: string;
  presetEmpty: string;
  saveBrowser: string;
  importLabel: string;
  importZip: string;
  exportSection: string;
  exportOptimizer: string;
  exportThreeJS: string;
  exportGLB: string;
  exportOBJ: string;
  exportOBJMTL: string;
  exportSTL: string;
  export3DS: string;
  exportDXF: string;
  exportZip: string;
  exportJSON: string;
  basicShapes: string;
  proceduralShapes: string;
  lightsSection: string;
  sunLight: string;
  pointLight: string;
  spotLight: string;
  cameraAngles: string;
  camPerspective: string;
  camFront: string;
  camBack: string;
  camRight: string;
  camLeft: string;
  camTop: string;
  camIso: string;
  showPanels: string;
  zenMode: string;
  modeObject: string;
  modeEdit: string;
  modeSculpt: string;
  undo: string;
  redo: string;
  shortcuts: string;
  optimizeBtn: string;
  renderBtn: string;
  language: string;
  primaryLanguages: string;
  moreLanguages: string;
  searchLanguage: string;
  // Shading labels
  shadingSolid: string;
  shadingWire: string;
  shadingMaterial: string;
  shadingRendered: string;
  shadingNormals: string;
  shadingXray: string;
  // Viewport hints
  modeObjectLong: string;
  modeEditLong: string;
  modeSculptLong: string;
  vertices: string;
  triangles: string;
  panelsBtn: string;
  emptySceneTitle: string;
  emptySceneDesc: string;
  addCubeBtn: string;
  selectedLabel: string;
  controlsHint: string;
  dragDropTitle: string;
  dragDropSubtitle: string;
  // ToolShelf
  toolSelect: string;
  toolMove: string;
  toolRotate: string;
  toolScale: string;
  toolSpaceWorld: string;
  toolSpaceLocal: string;
  toolSnapGround: string;
  toolFocus: string;
  toolDuplicate: string;
  toolDelete: string;
  selectionType: string;
  vertexLabel: string;
  faceLabel: string;
  meshOps: string;
  subdivide: string;
  smooth: string;
  flipNormals: string;
  faceTools: string;
  extrude: string;
  inset: string;
  deleteFace: string;
  all: string;
  clear: string;
  faceHint: string;
  vertexMove: string;
  vertexHint: string;
  brushes: string;
  brushDraw: string;
  brushInflate: string;
  brushSmooth: string;
  brushFlatten: string;
  brushPinch: string;
  brushCrease: string;
  radius: string;
  strength: string;
  sculptHint: string;
  // Timeline
  timeline: string;
  firstFrame: string;
  play: string;
  pause: string;
  lastFrame: string;
  keyframe: string;
  removeKeyframe: string;
  frame: string;
  // Common modal buttons
  close: string;
  cancel: string;
  download: string;
  copy: string;
  copied: string;
  apply: string;
  remove: string;
  // Inspector tabs & common
  outliner: string;
  objectsCount: string;
  lightsCount: string;
  tabObject: string;
  tabMod: string;
  tabMaterial: string;
  tabWorld: string;
  nameLabel: string;
  positionLabel: string;
  rotationLabel: string;
  scaleLabel: string;
  resetTransform: string;
  shadowSettings: string;
  castShadow: string;
  receiveShadow: string;
  textureSection: string;
  uploadTexture: string;
  uploadHdr: string;
  normalMap: string;
  // ZIP Import modal
  zipImportTitle: string;
  archiveSize: string;
  uncompressedSize: string;
  analyzingArchive: string;
  importingModels: string;
  zipOpenError: string;
  metricTotalFiles: string;
  metricModels: string;
  metricSupportedSuffix: string;
  metricTextures: string;
  metricMaterials: string;
  metricUnsupported: string;
  metricMissing: string;
  duplicateWarning: string;
  blenderDetectedTitle: string;
  blenderDetectedDesc: string;
  detectedExtTextures: string;
  importCompleted: string;
  objectsAdded: string;
  statusImported: string;
  statusUnsupported: string;
  statusError: string;
  tabModels: string;
  tabFolderTree: string;
  tabTexMtl: string;
  tabIssues: string;
  noModelsFound: string;
  selectModelsHint: string;
  selectAll: string;
  unsupportedTag: string;
  missingLabel: string;
  loadHdrEnv: string;
  noMaterials: string;
  noTextures: string;
  noMissing: string;
  noUnsupported: string;
  selectedSupportedModels: string;
  importSelectedBtn: string;
  operationRunning: string;
  // ZIP Export modal
  zipExportTitle: string;
  visibleObjects: string;
  textureMaps: string;
  modelFormat: string;
  fmtBoth: string;
  fmtObjMtl: string;
  fmtGlb: string;
  includeTexturesOpt: string;
  includeProjectJsonOpt: string;
  preserveStructureOpt: string;
  defaultFolderHint: string;
  packingZip: string;
  exportZipBtn: string;
  // Render / ThreeJS / Shortcuts modals
  renderOutputTitle: string;
  downloadPng: string;
  threeExportTitle: string;
  wholeScene: string;
  selectedScope: string;
  lightsAndWorld: string;
  keyframesOpt: string;
  mathOptimizeOpt: string;
  shortcutsTitle: string;
  // FormatInfoModal
  c4dTitle: string;
  psdTitle: string;
  unsupportedDirect: string;
  recommendedPath: string;
  applyToMaterial: string;
  // Common toasts
  toastSaved: string;
  toastStorageFull: string;
  toastSelectObjectFirst: string;
  toastUndo: string;
  toastRedo: string;
  toastDeleted: string;
  toastSnapped: string;
  toastResetTransform: string;
  toastNoVisibleObjects: string;
  // OptimizationModal
  optTitle: string;
  optModeLossless: string;
  optModeLosslessDesc: string;
  optModeMath: string;
  optModeMathDesc: string;
  optModeBalanced: string;
  optModeBalancedDesc: string;
  optModeMax: string;
  optModeMaxDesc: string;
  optModeCustom: string;
  optModeCustomDesc: string;
  optStratMath: string;
  optStratParametric: string;
  optStratInstanced: string;
  optStratMesh: string;
  optStratHybrid: string;
  optStratOriginal: string;
  optSuperBtn: string;
  optSuperTooltip: string;
  optTabAnalysis: string;
  optTabCode: string;
  optErrorTol: string;
  optFloatPrec: string;
  optChkMathRecon: string;
  optChkLatheRecon: string;
  optChkVertexWeld: string;
  optChkIndexing: string;
  optChkPruneAttrs: string;
  optChkMatDedupe: string;
  optChkInstancing: string;
  optChkQuantization: string;
  optSuperStarting: string;
  optStatOrigFile: string;
  optStatSuperSize: string;
  optStatSavedSize: string;
  optStatReconReport: string;
  optStatMathShort: string;
  optStatMeshShort: string;
  optStatHybridShort: string;
  optStatFailed: string;
  optStatVertTri: string;
  optStatTriShort: string;
  optStatProcRecon: string;
  optStatOrigJs: string;
  optStatOptJs: string;
  optStatBinary: string;
  optStatStrategyDist: string;
  optStatProcRebuild: string;
  optSuperAnalyzing: string;
  optEmptyAnalyze: string;
  optColObject: string;
  optColGenerator: string;
  optColShape: string;
  optColFormula: string;
  optColMethod: string;
  optColAccuracy: string;
  optColVertex: string;
  optColSizeJs: string;
  optColSavings: string;
  optRolledBackTag: string;
  optBackupReady: string;
  optSharedGeo: string;
  optSharedMat: string;
  optUnique: string;
  optInstancedGroups: string;
  optDupTextures: string;
  optAnimPreserved: string;
  optAnimHierarchyPreserved: string;
  optQualityCheckActive: string;
  optRollbackCount: string;
  optCopyCode: string;
  optTruncatedHint: string;
  optSavingsLabel: string;
  optRestoreOriginal: string;
  optAnalyzeAgain: string;
  optApplied: string;
  optApplyToScene: string;
  // Inspector remaining strings
  outlinerEmpty: string;
  ariaToggleVisible: string;
  ariaDuplicate: string;
  ariaDelete: string;
  objectEmptyHint: string;
  modEmptyHint: string;
  modTypeAria: string;
  modAddAria: string;
  modAddBtn: string;
  modNoneHint: string;
  modMoveUp: string;
  modMoveDown: string;
  modDeleteAria: string;
  modLevels: string;
  modIterations: string;
  modStrength: string;
  modAngle: string;
  modFactor: string;
  modAmplitude: string;
  modFrequency: string;
  modCount: string;
  modOffset: string;
  modApplyAll: string;
  matEmptyHint: string;
  matPresets: string;
  matBaseColor: string;
  matRoughness: string;
  matMetalness: string;
  matClearcoat: string;
  matOpacity: string;
  matTransmission: string;
  matEmission: string;
  matEmissionColor: string;
  matEmissionStrength: string;
  matFlatShading: string;
  matWireframe: string;
  matDoubleSided: string;
  worldEnvCamera: string;
  worldBgColor: string;
  worldExposure: string;
  worldIbl: string;
  worldHdrEnv: string;
  worldReset: string;
  worldFog: string;
  worldFogDensity: string;
  worldGrid: string;
  worldAxes: string;
  worldLightHelpers: string;
  lightColorAria: string;
  lightIntensity: string;
  lightPosition: string;
  // Modals / FormatInfo / Viewport / ZipImport extra
  renderImgAlt: string;
  emptyExportMsg: string;
  meshUnit: string;
  c4dInfoAria: string;
  psdImportAria: string;
  metaFile: string;
  metaSizeSig: string;
  metaUnknown: string;
  metaSize: string;
  metaLayers: string;
  metaBitDepth: string;
  metaParsedLayers: string;
  webglLostTitle: string;
  webglLostDesc: string;
  zipFoldersUnit: string;
  zipFilesUnit: string;
  zipSameNameTag: string;
  // Extended App toasts
  toastModAdded: string;
  toastModApplied: string;
  toastMeshSubdivided: string;
  toastMeshSmoothed: string;
  toastNormalsFlipped: string;
  toastFacesExtruded: string;
  toastFacesInset: string;
  toastFacesDeleted: string;
  toastVertexMoved: string;
  toastKeyframeAdded: string;
  toastKeyframeRemoved: string;
  toastHdrLoaded: string;
  toastHdrError: string;
  toastTexApplied: string;
  toastTexError: string;
  toastTexExportError: string;
  toastUnsupportedFmt: string;
  toastBlendUnsupported: string;
  toastSelectObjForTex: string;
  toastMtlEmpty: string;
  toastMtlParsedNoSel: string;
  toastMtlApplied: string;
  toastJsonError: string;
  toastThreeJsonEmpty: string;
  toastConvertedFromThree: string;
  toastProjectLoadError: string;
  toastProjectLoaded: string;
  toastNoMeshInFile: string;
  toastThreeConvertError: string;
  toastZipCancelled: string;
  toastZipReadError: string;
  toastMissingResSuffix: string;
  toastZipNoMesh: string;
  toastZipImportCancelled: string;
  toastZipImportError: string;
  toastZipHdrLoaded: string;
  toastZipExportError: string;
  toastGlbExported: string;
  toastGlbExportError: string;
  toastObjExported: string;
  toast3dsExported: string;
  toastDxfExported: string;
  toastStlExported: string;
  toastJsonSaved: string;
  toastRenderFailed: string;
  toastNoObjectsToAnalyze: string;
  toastSuperReady: string;
  toastSuperApplied: string;
  toastNoBackup: string;
  toastRestoredBackup: string;
  toastCodeCopied: string;
  toastCopyFailed: string;
  toastThreeFileLoaded: string;
  toastDefaultIblRestored: string;
  toastPngDownloaded: string;
  toastThreeCopied: string;
  toastOptJsDownloaded: string;
  toastOptTsDownloaded: string;
  toastOptJsonDownloaded: string;
  toastOptGlbDownloaded: string;
  toastBinaryDownloaded: string;
  toastSuperJsDownloaded: string;
  toastSuperTsDownloaded: string;
  toastSuperJsonDownloaded: string;
  toastSuperGlbDownloaded: string;
  toastPsdApplied: string;
  toastPngExportedAs: string;
}

export const TRANSLATIONS: Record<LanguageCode, TranslationDict> = {
  en: EN,
  az: AZ,
  tr: TR,
  ru: RU,
  de: DE,
  fr: FR,
  es: ES,
  it: IT,
  pt: PT,
  nl: NL,
  pl: PL,
  uk: UK,
  zh: ZH,
  ja: JA,
  ko: KO,
  ar: AR,
  kk: KK,
  uz: UZ,
  ka: KA,
  fa: FA,
  hi: HI,
  id: ID,
  ms: MS,
  vi: VI,
  th: TH,
  sv: SV,
  cs: CS,
  ro: RO,
  hu: HU,
  el: EL,
};
