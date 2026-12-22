const DEFAULT_LANG = "zh";
const SUPPORTED_LANGS = ["zh", "en", "pt"];

const LANG_OPTIONS = [
  { id: "zh", short: "繁", label: "繁體中文" },
  { id: "en", short: "EN", label: "English" },
  { id: "pt", short: "PT", label: "Português" }
];

const CATEGORY_LABELS = {
  zh: {
    all: "全部",
    heritage: "歷史文化",
    museum: "博物館",
    landmark: "城市地標",
    shopping: "購物",
    library: "圖書館",
    park: "公園",
    public_service: "公共服務",
    transport: "交通"
  },
  en: {
    all: "All",
    heritage: "Heritage",
    museum: "Museums",
    landmark: "Landmarks",
    shopping: "Shopping",
    library: "Libraries",
    park: "Parks",
    public_service: "Services",
    transport: "Transport"
  },
  pt: {
    all: "Todos",
    heritage: "Património",
    museum: "Museus",
    landmark: "Marcos",
    shopping: "Compras",
    library: "Bibliotecas",
    park: "Parques",
    public_service: "Serviços",
    transport: "Transportes"
  }
};

const TOURIST_CATEGORY_IDS = ["all", "heritage", "museum", "landmark", "shopping", "transport"];
const RESIDENT_CATEGORY_IDS = ["all", "library", "park", "public_service", "transport"];

const TAB_LABELS = {
  zh: { home: "首頁", map: "地圖", assistant: "AI 助手", favorites: "收藏" },
  en: { home: "Home", map: "Map", assistant: "AI", favorites: "Saved" },
  pt: { home: "Início", map: "Mapa", assistant: "IA", favorites: "Guardados" }
};

const QUICK_AI_PROMPTS = {
  zh: {
    tourist: [
      { label: "大三巴週二休館？", query: "大三巴星期二幾點休館？" },
      { label: "澳門科學館休館日", query: "澳門科學館星期幾休館？" }
    ],
    resident: [
      { label: "政府綜合服務中心新址", query: "政府綜合服務大樓搬去邊度？" },
      { label: "中央圖書館開到幾點", query: "中央圖書館晚上開到幾點？" }
    ]
  },
  en: {
    tourist: [
      { label: "Ruins of St. Paul's hours", query: "When does Ruins of St. Paul's close on Tuesday?" },
      { label: "Macao Science Center", query: "Which day is Macao Science Center closed?" }
    ],
    resident: [
      { label: "Gov Services Centre address", query: "Where is Macao Government Services Centre located?" },
      { label: "Central Library hours", query: "What time does Macao Central Library close?" }
    ]
  },
  pt: {
    tourist: [
      { label: "Horário Ruínas de S. Paulo", query: "A que horas fecham as Ruínas de São Paulo na terça-feira?" },
      { label: "Centro de Ciência", query: "Em que dia encerra o Centro de Ciência de Macau?" }
    ],
    resident: [
      { label: "Centro de Serviços RAEM", query: "Qual é a morada do Centro de Serviços da RAEM?" },
      { label: "Biblioteca Central", query: "Até que horas está aberta a Biblioteca Central de Macau?" }
    ]
  }
};

const ASSISTANT_SUGGESTIONS = {
  zh: {
    all: [
      "而家仲有邊啲地方開緊？",
      "大三巴星期二幾點休館？",
      "港珠澳大橋澳門口岸珠澳旅檢大廳幾點開？",
      "政府綜合服務大樓搬去邊度？"
    ],
    tourist: [
      "而家仲有邊啲景點開緊？",
      "大三巴星期二幾點休館？",
      "澳門科學館星期幾休館？",
      "澳門國際機場係咪24小時運作？"
    ],
    resident: [
      "而家仲有邊啲圖書館或口岸開緊？",
      "青茂口岸係咪24小時通關？",
      "澳門輕軌媽閣站尾班車幾點？",
      "政府綜合服務大樓搬去邊度？"
    ]
  },
  en: {
    all: [
      "What places are open right now?",
      "When does Ruins of St. Paul's close on Tuesday?",
      "What are HZMB Macao Port clearance hours?",
      "Where is Macao Government Services Centre?"
    ],
    tourist: [
      "Which attractions are open right now?",
      "When is Macao Museum free to enter?",
      "Which day is Macao Science Center closed?",
      "Is Macao International Airport open 24 hours?"
    ],
    resident: [
      "Which libraries or ports are open now?",
      "Is Qingmao Port open 24 hours?",
      "When is the last LRT train at Barra Station?",
      "Where did Government Services Centre relocate?"
    ]
  },
  pt: {
    all: [
      "Que locais estão abertos agora?",
      "A que horas fecham as Ruínas de São Paulo na terça?",
      "Qual é o horário do Posto da Ponte HZMB?",
      "Onde fica o Centro de Serviços da RAEM?"
    ],
    tourist: [
      "Que atrações estão abertas agora?",
      "Quando é gratuita a entrada no Museu de Macau?",
      "Em que dia encerra o Centro de Ciência de Macau?",
      "O Aeroporto de Macau funciona 24 horas?"
    ],
    resident: [
      "Que bibliotecas ou fronteiras estão abertas agora?",
      "O Posto de Qingmao funciona 24 horas?",
      "Qual é o horário do Metro Ligeiro na Barra?",
      "Qual é a nova morada do Centro de Serviços da RAEM?"
    ]
  }
};

const REPORT_TYPES = {
  zh: [
    { id: "outdated_hours", label: "開放時間有變" },
    { id: "wrong_address", label: "地址有誤" },
    { id: "relocated", label: "已搬遷／結業" },
    { id: "facility_update", label: "設施資訊補充" },
    { id: "other", label: "其他勘誤" }
  ],
  en: [
    { id: "outdated_hours", label: "Hours changed" },
    { id: "wrong_address", label: "Wrong address" },
    { id: "relocated", label: "Relocated / closed" },
    { id: "facility_update", label: "Facility update" },
    { id: "other", label: "Other" }
  ],
  pt: [
    { id: "outdated_hours", label: "Horário alterado" },
    { id: "wrong_address", label: "Morada incorreta" },
    { id: "relocated", label: "Mudou / encerrou" },
    { id: "facility_update", label: "Atualizar instalações" },
    { id: "other", label: "Outro" }
  ]
};

const NFC_SAMPLE_CARDS = {
  zh: [
    { placeId: "ruins_of_st_paul", label: "大三巴牌坊", icon: "🏛️", payload: "macauguide:place:ruins_of_st_paul" },
    { placeId: "senado_square", label: "議事亭前地", icon: "🏙️", payload: "macauguide:place:senado_square" },
    { placeId: "macao_museum", label: "澳門博物館", icon: "🏺", payload: "macauguide:place:macao_museum" },
    { placeId: "public_services_centre", label: "政府綜合服務中心", icon: "🏢", payload: "macauguide:place:public_services_centre" }
  ],
  en: [
    { placeId: "ruins_of_st_paul", label: "Ruins of St. Paul's", icon: "🏛️", payload: "macauguide:place:ruins_of_st_paul" },
    { placeId: "senado_square", label: "Senado Square", icon: "🏙️", payload: "macauguide:place:senado_square" },
    { placeId: "macao_museum", label: "Macao Museum", icon: "🏺", payload: "macauguide:place:macao_museum" },
    { placeId: "public_services_centre", label: "Gov Services Centre", icon: "🏢", payload: "macauguide:place:public_services_centre" }
  ],
  pt: [
    { placeId: "ruins_of_st_paul", label: "Ruínas de São Paulo", icon: "🏛️", payload: "macauguide:place:ruins_of_st_paul" },
    { placeId: "senado_square", label: "Largo do Senado", icon: "🏙️", payload: "macauguide:place:senado_square" },
    { placeId: "macao_museum", label: "Museu de Macau", icon: "🏺", payload: "macauguide:place:macao_museum" },
    { placeId: "public_services_centre", label: "Centro de Serviços", icon: "🏢", payload: "macauguide:place:public_services_centre" }
  ]
};

const MESSAGES = {
  zh: {
    brandTagline: "澳門葡韻 · 可追溯官方城市指南",
    themeDarkBtn: "☾ 夜間",
    themeLightBtn: "☀ 日間",
    themeDarkLabel: "☾ 黑暗模式",
    themeLightLabel: "☀ 日間模式",
    toastDarkOn: "已切換黑暗模式",
    toastLightOn: "已切換日間模式",
    toastLangSwitched: "已切換為繁體中文",
    modeTourist: "旅客探索",
    modeResident: "居民生活",
    scopeAll: "全部",
    scopeAllLong: "全部範圍",
    scopeTourist: "旅客",
    scopeResident: "居民",
    searchPlaceholderHome: "搜尋景點、圖書館、口岸或服務...",
    searchBtn: "搜尋",
    aiCardTitle: "AI 智慧搜尋",
    aiCardTag: "官方資料接地",
    aiCardDesc: "直接提問開放時間、地址或搬遷資訊，附來源依據",
    hwEntryTitle: "NFC 葡磚導覽 · ESP32 現場感知",
    hwEntryTag: "IoT 硬體互聯",
    hwEntryDesc: "一碰 NFC 導覽卡、掃描附近藍牙節點或檢視現場溫濕度與人流",
    sectionTourist: "精選澳門探索",
    sectionResident: "社區生活與服務",
    loadingPlaces: "正在載入最新地點...",
    cloudOfflineShort: "暫時無法連接雲端",
    verifiedPlaceUnit: "個已核實地點",
    demoPlaceUnit: "個示範地點",
    advancedFilter: "進階篩選 ›",
    reconnectCloud: "重新連線雲端",
    loadingTitle: "載入中...",
    loadingPlacesDesc: "正在從雲端 API 取得最新澳門地點資訊。",
    connFailed: "連線失敗",
    reloadBtn: "重新載入",
    viewDemoBtn: "檢視示範資料",
    emptyTitle: "找不到相關地點",
    emptyDesc: "試試其他關鍵字、切換分類，或交給 AI 助手幫你查。",
    liveNotice: "資料來自澳門官方核實資料庫，下拉可隨時更新最新狀態。",
    offlineDemoNotice: "目前為離線示範預覽模式，顯示開發示範資料（尚未完成官方核實）。",
    toastFavAdded: "已加入收藏",
    toastFavRemoved: "已取消收藏",
    allDistricts: "全部地區",
    // Search page
    navSearch: "進階地點搜尋",
    searchTitle: "進階地點搜尋",
    searchSubtitle: "依關鍵字、分類與分區精準篩選澳門官方核實地點。",
    searchPlaceholder: "搜尋地點、設施或服務...",
    filterCategory: "分類",
    filterDistrict: "分區",
    searchResults: "搜尋結果",
    searching: "正在搜尋中...",
    searchFailedShort: "暫時無法取得結果",
    foundPrefix: "找到 ",
    resetFilters: "重設篩選",
    searchLoadingTitle: "搜尋中...",
    searchLoadingDesc: "正在向雲端 API 查詢符合條件的澳門地點。",
    retrySearch: "重新搜尋",
    noResultsTitle: "沒有找到符合條件的地點",
    noResultsDesc: "試試其他關鍵字，或放寬分類及分區篩選。",
    clearFilters: "清除搜尋條件",
    searchLiveNotice: "資料來自澳門官方核實資料庫，請留意各欄位的核實狀態與來源日期。",
    // Detail page
    navDetail: "地點詳情",
    detailLoadingTitle: "正在載入地點詳情...",
    detailLoadingDesc: "正在從雲端取得最新地點介紹、開放時間與官方來源紀錄。",
    detailNotFound: "找不到這個地點",
    detailLoadFail: "無法載入地點詳情",
    backBtn: "返回上一頁",
    photoCreditPrefix: "實地相片來源：",
    photoTapHint: "（點擊圖片可放大檢視）",
    favBtnSaved: "♥ 已收藏",
    favBtnUnsaved: "♡ 收藏",
    navBtn: "◎ 導航",
    askAiBtn: "✦ 問 AI",
    hwCardTitle: "📡 現場開源硬體即時感知",
    hwTemp: "現場溫度",
    hwHumidity: "相對濕度",
    hwCrowd: "現場人流",
    hwRefresh: "↻ 刷新",
    hwLocate: "💡 亮燈找節點",
    hwSending: "發送中...",
    hwLocateSentToast: "已觸發現場節點藍燈閃爍",
    hwLocateSentMsg: "已向現場 ESP32 發送藍燈閃爍定位指令（持續 20 秒）",
    sectionDesc: "地點介紹",
    noDescFallback: "尚未提供地點介紹。",
    verifiedCardTitle: "官方來源已核實",
    verifiedCardBodyPrefix: "此地點已有 ",
    verifiedCardBodyMid: " 項已核實欄位",
    verifiedCardBodyDate: "，最近核實日期：",
    verifiedCardBodySuffix: "。出發前仍建議留意最新官方公告。",
    statusNoticeTitle: "資料狀態說明",
    demoNoticeBody: "目前顯示的是開發階段示範資料，尚未完成官方來源核實。請勿將本頁內容作為實際開放時間、設施或服務狀況的依據。",
    outdatedNoticeBody: "此地點部分資料可能已過時，正等待重新核查。請勿將過時內容視為目前實際開放或服務狀況。",
    unverifiedNoticeBody: "此地點尚待完整官方來源核實。未標註來源的開放時間、設施或地址資訊均視為未知，不代表實際提供狀態。",
    sectionInfo: "實用資訊與核實紀錄",
    labelAddress: "地址",
    copyAddress: "複製地址",
    toastCopiedAddress: "已複製地址",
    notProvided: "尚未提供",
    labelHours: "開放時間",
    collapseHours: "收合每週時間 ▴",
    expandHours: "展開每週時間 ▾",
    unverifiedShort: "尚未核實",
    todaySuffix: "（今日）",
    labelCoords: "座標定位",
    coordsVerifiedPrefix: "已核實（",
    coordsVerifiedSuffix: "）",
    openNativeMapBtn: "🧭 跳轉本機地圖 App",
    copyGoogleMapsBtn: "Google Maps 連結",
    toastCopiedGoogleMaps: "已複製 Google Maps 導航連結",
    navSheetNativeAppWgs84: "Apple / Google 地圖（澳門精準 WGS84）",
    navSheetNativeAppGcj02: "高德 / 騰訊 / 百度地圖（GCJ-02）",
    navSheetWeChatMap: "微信內建地圖預覽",
    navSheetCopyGoogleMaps: "複製 Google Maps 導航連結",
    toastNativeMapFallback: "目前環境無法直接喚起地圖 App，已切換微信地圖預覽",
    labelFacilities: "設施資訊",
    labelSources: "官方來源引用",
    noSources: "尚未連接官方資料",
    copyUrl: "複製網址",
    toastCopiedUrl: "已複製官方來源網址",
    checkedPrefix: " · 核實 ",
    reportEntryTitle: "⚑ 發現資料過時或有誤？",
    reportEntrySub: "歡迎回報異動，我們會先核對官方來源再更新資料庫",
    reportCollapse: "收合 ▴",
    reportExpand: "回報 ▾",
    reportSuccessBanner: "✓ 感謝回報！您的勘誤已記錄為「待核查」，核實官方來源後會盡快更新。",
    reportTypeLabel: "問題類型",
    reportDescLabel: "具體說明（必填）",
    reportDescPlaceholder: "例如：該館逢星期三改為提早休館，或已搬遷至新址...",
    reportUrlLabel: "官方參考網址（選填）",
    reportSubmitBtn: "送出勘誤回報",
    reportSubmittingBtn: "提交中...",
    reportDescTooShort: "請輸入至少 4 個字的具體說明。",
    reportToastOk: "感謝回報，已送交核查",
    detailFooter: "MacauGuide AI · 澳門葡韻可追溯城市指南",
    // Map page
    navMap: "澳門地圖探索",
    mapLoading: "載入地圖中...",
    mapCountPrefix: "地圖顯示 ",
    mapCountSuffix: " 個已核實地點",
    mapErrorTitle: "地圖資料載入失敗",
    viewDetailBtn: "查看詳情",
    startNavBtn: "◎ 開啟導航",
    // Assistant page
    navAssistant: "AI 智慧搜尋",
    clearChat: "清空",
    welcomeTitle: "澳門官方資料 AI 助手",
    welcomeDesc: "支援多輪追問與即時澳門時間查詢，嚴格依據已核實官方資料與現場硬體感測作答並附來源引用。",
    suggestionsLabel: "點選快速提問",
    aiLoadingTitle: "正在檢索官方地點資料...",
    aiLoadingSub: "比對已核實資料庫並整理來源依據",
    aiErrorTitle: "查詢失敗",
    aiRetry: "重新查詢",
    copyAnswer: "複製回答",
    toastCopiedAnswer: "已複製回答內容",
    macauTimePrefix: "參考澳門時間：",
    citationsHeadingPrefix: "引用官方來源（",
    citationsHeadingSuffix: "）",
    collapseShort: "收合 ▴",
    expandView: "展開查看 ▾",
    dockPlaceholder: "輸入想查詢的澳門景點、時間或地址...",
    sendBtn: "送出",
    toastEnterQuery: "請先輸入想詢問的問題",
    // Favorites page
    navFavorites: "我的收藏",
    favTitle: "我的收藏",
    favSubtitlePrefix: "已收藏 ",
    favSubtitleSuffix: " 個澳門地點，點擊即可查看最新核實詳情與即時開放狀態。",
    removeBtn: "移除",
    favEmptyTitle: "尚未收藏任何地點",
    favEmptyDesc: "在首頁卡片或詳情頁點擊愛心，即可把常用景點與社區服務保存在此。",
    exploreMacauBtn: "前往探索澳門",
    favStorageNote: "收藏儲存在本機微信快取中；開啟詳情時會自動向雲端取得最新核實資訊。",
    // Hardware page
    navHardware: "智慧硬體與 NFC 導覽",
    hwHeroTitle: "澳門智慧感知與 NFC 導覽",
    hwHeroDesc: "結合 NTAG215 葡磚導覽卡與 ESP32 開源感知盒，將線下實體感測與線上官方資料即時互通。",
    nfcTitle: "🏷️ NFC 葡磚導覽卡一碰開啟",
    nfcSub: "支援標準 NTAG215 NDEF 格式（macauguide:place:<id>）",
    nfcActive: "感應中",
    nfcIdle: "待機",
    nfcStartBtn: "啟動 NFC 一碰讀卡（Android）",
    nfcStopBtn: "停止 NFC 感應",
    nfcSampleLabel: "模擬觸碰葡磚導覽卡（iOS／開發者工具測試入口）",
    bleTitle: "📶 BLE 藍牙附近硬體感應",
    bleSub: "自動識別廣播名稱為 MG-NODE-* 的 ESP32 現場節點",
    bleActive: "掃描中",
    bleIdle: "未掃描",
    bleStartBtn: "掃描附近 ESP32 藍牙節點",
    bleStopBtn: "停止藍牙掃描",
    bleOpen: "開啟 ›",
    cloudNodesTitle: "☁️ 雲端即時感知節點",
    cloudNodesSyncing: "正在同步節點狀態...",
    cloudNodesCountPrefix: "共 ",
    cloudNodesCountSuffix: " 個啟用中節點（下拉可刷新）",
    cloudNodesLoading: "正在載入硬體節點...",
    cloudNodesLoadingDesc: "正在從 Cloudflare Worker 讀取最新 ESP32 溫濕度與人流數據。",
    cloudNodesError: "無法讀取硬體節點",
    cloudNodesEmpty: "尚未註冊任何硬體節點",
    cloudNodesEmptyDesc: "可使用 scripts/provision-device.mjs 註冊 ESP32 感知盒並啟動上報。",
    placeDetailBtn: "地點詳情",
    locateBtn: "💡 亮燈定位",
    safetyNote: "開源硬體採用 5V USB 低壓安全供電；若感測節點超過 15 分鐘未回報將自動標註「節點離線」，絕不以過期數據充當即時現場狀況。"
  },
  en: {
    brandTagline: "Macao Azulejo · Official Verified City Guide",
    themeDarkBtn: "☾ Dark",
    themeLightBtn: "☀ Light",
    themeDarkLabel: "☾ Dark Mode",
    themeLightLabel: "☀ Light Mode",
    toastDarkOn: "Dark mode enabled",
    toastLightOn: "Light mode enabled",
    toastLangSwitched: "Switched to English",
    modeTourist: "Explore",
    modeResident: "Resident",
    scopeAll: "All",
    scopeAllLong: "All",
    scopeTourist: "Tourist",
    scopeResident: "Resident",
    searchPlaceholderHome: "Search heritage, libraries, ports, services...",
    searchBtn: "Search",
    aiCardTitle: "AI Smart Search",
    aiCardTag: "Official Grounded",
    aiCardDesc: "Ask opening hours, addresses, or live sensor status with citations",
    hwEntryTitle: "NFC Azulejo Cards · ESP32 Live Sensors",
    hwEntryTag: "Open IoT",
    hwEntryDesc: "Tap NFC guide cards, scan nearby BLE beacons, or view live crowd & temp",
    sectionTourist: "Explore Macao",
    sectionResident: "Community & Public Services",
    loadingPlaces: "Loading verified places...",
    cloudOfflineShort: "Cloud temporarily unavailable",
    verifiedPlaceUnit: " verified places",
    demoPlaceUnit: " demo places",
    advancedFilter: "Filter ›",
    reconnectCloud: "Reconnect Cloud",
    loadingTitle: "Loading...",
    loadingPlacesDesc: "Fetching officially verified Macao places from cloud API.",
    connFailed: "Connection Failed",
    reloadBtn: "Retry",
    viewDemoBtn: "Preview Demo",
    emptyTitle: "No matching places",
    emptyDesc: "Try another keyword, switch categories, or ask the AI assistant.",
    liveNotice: "Backed by officially verified Macao SAR records. Pull down to refresh.",
    offlineDemoNotice: "Offline demo preview mode (unverified placeholder data).",
    toastFavAdded: "Saved to Favorites",
    toastFavRemoved: "Removed from Favorites",
    allDistricts: "All Districts",
    navSearch: "Advanced Search",
    searchTitle: "Advanced Place Search",
    searchSubtitle: "Filter officially verified Macao places by keyword, category, and district.",
    searchPlaceholder: "Search places, facilities, or services...",
    filterCategory: "Category",
    filterDistrict: "District",
    searchResults: "Results",
    searching: "Searching...",
    searchFailedShort: "Unable to load results",
    foundPrefix: "Found ",
    resetFilters: "Reset",
    searchLoadingTitle: "Searching...",
    searchLoadingDesc: "Querying verified Macao places from cloud API.",
    retrySearch: "Retry",
    noResultsTitle: "No matching places found",
    noResultsDesc: "Try different keywords or clear category and district filters.",
    clearFilters: "Clear Filters",
    searchLiveNotice: "Data sourced from verified Macao SAR official records.",
    navDetail: "Place Detail",
    detailLoadingTitle: "Loading place detail...",
    detailLoadingDesc: "Fetching official description, opening hours, and source citations.",
    detailNotFound: "Place not found",
    detailLoadFail: "Failed to load detail",
    backBtn: "Go Back",
    photoCreditPrefix: "Photo credit: ",
    photoTapHint: " (Tap photo to zoom)",
    favBtnSaved: "♥ Saved",
    favBtnUnsaved: "♡ Save",
    navBtn: "◎ Navigate",
    askAiBtn: "✦ Ask AI",
    hwCardTitle: "📡 Live Open-Source Hardware Sensor",
    hwTemp: "Temp",
    hwHumidity: "Humidity",
    hwCrowd: "Crowd",
    hwRefresh: "↻ Refresh",
    hwLocate: "💡 Blink LED",
    hwSending: "Sending...",
    hwLocateSentToast: "Blue locate blink triggered (20s)",
    hwLocateSentMsg: "Sent 20-second blue LED locate command to ESP32 node",
    sectionDesc: "About This Place",
    noDescFallback: "No description provided yet.",
    verifiedCardTitle: "Officially Verified Record",
    verifiedCardBodyPrefix: "Backed by ",
    verifiedCardBodyMid: " verified official fields",
    verifiedCardBodyDate: ", last checked ",
    verifiedCardBodySuffix: ". Always verify latest official notices before visiting.",
    statusNoticeTitle: "Data Verification Status",
    demoNoticeBody: "Showing development demo data only. Do not rely on this for real visits.",
    outdatedNoticeBody: "Some fields may be outdated and are awaiting re-verification.",
    unverifiedNoticeBody: "Pending full official verification. Uncited fields remain unknown.",
    sectionInfo: "Practical Info & Sources",
    labelAddress: "Address",
    copyAddress: "Copy",
    toastCopiedAddress: "Address copied",
    notProvided: "Not provided",
    labelHours: "Opening Hours",
    collapseHours: "Hide Week ▴",
    expandHours: "Full Week ▾",
    unverifiedShort: "Unverified",
    todaySuffix: " (Today)",
    labelCoords: "Coordinates",
    coordsVerifiedPrefix: "Verified (",
    coordsVerifiedSuffix: ")",
    openNativeMapBtn: "🧭 Open Map App",
    copyGoogleMapsBtn: "Google Maps Link",
    toastCopiedGoogleMaps: "Google Maps link copied",
    navSheetNativeAppWgs84: "Apple / Google Maps (Macao WGS84)",
    navSheetNativeAppGcj02: "Gaode / Tencent / Baidu Maps (GCJ-02)",
    navSheetWeChatMap: "WeChat Map Preview",
    navSheetCopyGoogleMaps: "Copy Google Maps Link",
    toastNativeMapFallback: "Opening map app requires a phone; showing WeChat preview",
    labelFacilities: "Facilities",
    labelSources: "Official Citations",
    noSources: "No official sources linked",
    copyUrl: "Copy URL",
    toastCopiedUrl: "Source URL copied",
    checkedPrefix: " · Checked ",
    reportEntryTitle: "⚑ Outdated or incorrect info?",
    reportEntrySub: "Submit a correction report for official source verification",
    reportCollapse: "Hide ▴",
    reportExpand: "Report ▾",
    reportSuccessBanner: "✓ Thank you! Your report is queued for official verification.",
    reportTypeLabel: "Issue Type",
    reportDescLabel: "Details (required)",
    reportDescPlaceholder: "e.g., Hours updated on Wednesdays, or relocated to a new address...",
    reportUrlLabel: "Official Reference URL (optional)",
    reportSubmitBtn: "Submit Report",
    reportSubmittingBtn: "Submitting...",
    reportDescTooShort: "Please enter at least 4 characters.",
    reportToastOk: "Report submitted for review",
    detailFooter: "MacauGuide AI · Official Verified Macao Guide",
    navMap: "Explore Macao Map",
    mapLoading: "Loading map...",
    mapCountPrefix: "Showing ",
    mapCountSuffix: " verified places",
    mapErrorTitle: "Failed to load map",
    viewDetailBtn: "Details",
    startNavBtn: "◎ Navigate",
    navAssistant: "AI Assistant",
    clearChat: "Clear",
    welcomeTitle: "Official Grounded Macao AI",
    welcomeDesc: "Supports multi-turn questions, live Macao time (UTC+8), and live hardware telemetry strictly grounded in verified official records.",
    suggestionsLabel: "Quick Questions",
    aiLoadingTitle: "Searching verified Macao records...",
    aiLoadingSub: "Checking official data and building citations",
    aiErrorTitle: "Request Failed",
    aiRetry: "Retry",
    copyAnswer: "Copy",
    toastCopiedAnswer: "Answer copied",
    macauTimePrefix: "Macao time: ",
    citationsHeadingPrefix: "Official Sources (",
    citationsHeadingSuffix: ")",
    collapseShort: "Hide ▴",
    expandView: "Show ▾",
    dockPlaceholder: "Ask about Macao attractions, hours, ports...",
    sendBtn: "Send",
    toastEnterQuery: "Please enter a question first",
    navFavorites: "Saved Places",
    favTitle: "Saved Places",
    favSubtitlePrefix: "",
    favSubtitleSuffix: " saved Macao places. Tap any card for live hours and verified details.",
    removeBtn: "Remove",
    favEmptyTitle: "No saved places yet",
    favEmptyDesc: "Tap the heart icon on any place card or detail page to save it here.",
    exploreMacauBtn: "Explore Macao",
    favStorageNote: "Saved locally on this device; opening a place always fetches fresh cloud details.",
    navHardware: "Smart Hardware & NFC",
    hwHeroTitle: "Macao IoT Sensing & NFC Guide",
    hwHeroDesc: "Connects NTAG215 Azulejo NFC cards and ESP32 sensor nodes with live official cloud data.",
    nfcTitle: "🏷️ Tap NFC Azulejo Guide Card",
    nfcSub: "Standard NTAG215 NDEF payload (macauguide:place:<id>)",
    nfcActive: "Listening",
    nfcIdle: "Standby",
    nfcStartBtn: "Start NFC Reader (Android)",
    nfcStopBtn: "Stop NFC Reader",
    nfcSampleLabel: "Simulated NFC Azulejo Cards (iOS / DevTools preview)",
    bleTitle: "📶 BLE Nearby ESP32 Discovery",
    bleSub: "Detects nearby ESP32 nodes advertising MG-NODE-*",
    bleActive: "Scanning",
    bleIdle: "Idle",
    bleStartBtn: "Scan Nearby ESP32 Beacons",
    bleStopBtn: "Stop BLE Scan",
    bleOpen: "Open ›",
    cloudNodesTitle: "☁️ Cloud Sensor Nodes",
    cloudNodesSyncing: "Syncing nodes...",
    cloudNodesCountPrefix: "",
    cloudNodesCountSuffix: " active nodes (pull down to refresh)",
    cloudNodesLoading: "Loading hardware nodes...",
    cloudNodesLoadingDesc: "Reading live ESP32 temperature, humidity, and crowd status.",
    cloudNodesError: "Failed to load nodes",
    cloudNodesEmpty: "No hardware nodes registered",
    cloudNodesEmptyDesc: "Use scripts/provision-device.mjs to register an ESP32 node.",
    placeDetailBtn: "Details",
    locateBtn: "💡 Blink LED",
    safetyNote: "5V USB low-voltage open-source hardware. Nodes silent for >15 minutes are automatically marked Offline."
  },
  pt: {
    brandTagline: "Macau Azulejo · Guia Oficial Verificado",
    themeDarkBtn: "☾ Noite",
    themeLightBtn: "☀ Dia",
    themeDarkLabel: "☾ Modo Escuro",
    themeLightLabel: "☀ Modo Claro",
    toastDarkOn: "Modo escuro ativado",
    toastLightOn: "Modo claro ativado",
    toastLangSwitched: "Alterado para Português",
    modeTourist: "Explorar",
    modeResident: "Residente",
    scopeAll: "Todos",
    scopeAllLong: "Todos",
    scopeTourist: "Turista",
    scopeResident: "Residente",
    searchPlaceholderHome: "Pesquisar património, bibliotecas, fronteiras...",
    searchBtn: "Pesquisar",
    aiCardTitle: "Pesquisa IA",
    aiCardTag: "Dados Oficiais",
    aiCardDesc: "Pergunte horários, moradas ou sensores com fontes oficiais",
    hwEntryTitle: "Cartões NFC Azulejo · Sensores ESP32",
    hwEntryTag: "IoT Aberto",
    hwEntryDesc: "Encoste cartões NFC, detete nós BLE ou veja temperatura e movimento",
    sectionTourist: "Descobrir Macau",
    sectionResident: "Comunidade e Serviços",
    loadingPlaces: "A carregar locais verificados...",
    cloudOfflineShort: "Nuvem temporariamente indisponível",
    verifiedPlaceUnit: " locais verificados",
    demoPlaceUnit: " locais de demonstração",
    advancedFilter: "Filtrar ›",
    reconnectCloud: "Reconectar",
    loadingTitle: "A carregar...",
    loadingPlacesDesc: "A obter dados oficiais verificados de Macau.",
    connFailed: "Falha na ligação",
    reloadBtn: "Tentar novamente",
    viewDemoBtn: "Ver demonstração",
    emptyTitle: "Nenhum local encontrado",
    emptyDesc: "Tente outra palavra-chave, mude de categoria ou pergunte à IA.",
    liveNotice: "Baseado em registos oficiais verificados da RAEM. Puxe para atualizar.",
    offlineDemoNotice: "Modo de demonstração offline (dados não verificados).",
    toastFavAdded: "Guardado nos favoritos",
    toastFavRemoved: "Removido dos favoritos",
    allDistricts: "Todas as Zonas",
    navSearch: "Pesquisa Avançada",
    searchTitle: "Pesquisa Avançada",
    searchSubtitle: "Filtre locais oficiais verificados por palavra-chave, categoria e zona.",
    searchPlaceholder: "Pesquisar locais, instalações ou serviços...",
    filterCategory: "Categoria",
    filterDistrict: "Zona",
    searchResults: "Resultados",
    searching: "A pesquisar...",
    searchFailedShort: "Não foi possível carregar resultados",
    foundPrefix: "Encontrados ",
    resetFilters: "Repor",
    searchLoadingTitle: "A pesquisar...",
    searchLoadingDesc: "A consultar locais oficiais verificados de Macau.",
    retrySearch: "Tentar novamente",
    noResultsTitle: "Nenhum local corresponde aos filtros",
    noResultsDesc: "Tente outras palavras-chave ou limpe os filtros.",
    clearFilters: "Limpar filtros",
    searchLiveNotice: "Dados provenientes de registos oficiais verificados da RAEM.",
    navDetail: "Detalhes do Local",
    detailLoadingTitle: "A carregar detalhes...",
    detailLoadingDesc: "A obter descrição oficial, horários e referências.",
    detailNotFound: "Local não encontrado",
    detailLoadFail: "Erro ao carregar detalhes",
    backBtn: "Voltar",
    photoCreditPrefix: "Crédito da foto: ",
    photoTapHint: " (Toque para ampliar)",
    favBtnSaved: "♥ Guardado",
    favBtnUnsaved: "♡ Guardar",
    navBtn: "◎ Navegar",
    askAiBtn: "✦ Perguntar IA",
    hwCardTitle: "📡 Sensor Hardware em Tempo Real",
    hwTemp: "Temp.",
    hwHumidity: "Humidade",
    hwCrowd: "Movimento",
    hwRefresh: "↻ Atualizar",
    hwLocate: "💡 Piscar LED",
    hwSending: "A enviar...",
    hwLocateSentToast: "LED azul ativado por 20 segundos",
    hwLocateSentMsg: "Comando de localização LED azul (20s) enviado ao nó ESP32",
    sectionDesc: "Sobre Este Local",
    noDescFallback: "Sem descrição disponível.",
    verifiedCardTitle: "Registo Oficial Verificado",
    verifiedCardBodyPrefix: "Apoiado por ",
    verifiedCardBodyMid: " campos oficiais verificados",
    verifiedCardBodyDate: ", verificado em ",
    verifiedCardBodySuffix: ". Confirme sempre os avisos oficiais mais recentes.",
    statusNoticeTitle: "Estado dos Dados",
    demoNoticeBody: "Dados de demonstração de desenvolvimento (não verificados).",
    outdatedNoticeBody: "Alguns campos podem estar desatualizados e aguardam revisão.",
    unverifiedNoticeBody: "Aguarda verificação oficial completa.",
    sectionInfo: "Informações Úteis e Fontes",
    labelAddress: "Morada",
    copyAddress: "Copiar",
    toastCopiedAddress: "Morada copiada",
    notProvided: "Não indicado",
    labelHours: "Horário",
    collapseHours: "Ocultar semana ▴",
    expandHours: "Ver semana ▾",
    unverifiedShort: "Por verificar",
    todaySuffix: " (Hoje)",
    labelCoords: "Coordenadas",
    coordsVerifiedPrefix: "Verificado (",
    coordsVerifiedSuffix: ")",
    openNativeMapBtn: "🧭 Abrir App de Mapas",
    copyGoogleMapsBtn: "Link Google Maps",
    toastCopiedGoogleMaps: "Link do Google Maps copiado",
    navSheetNativeAppWgs84: "Apple / Google Maps (Macau WGS84)",
    navSheetNativeAppGcj02: "Mapas Gaode / Tencent / Baidu (GCJ-02)",
    navSheetWeChatMap: "Pré-visualizar no Mapa WeChat",
    navSheetCopyGoogleMaps: "Copiar link do Google Maps",
    toastNativeMapFallback: "Requer telemóvel; a abrir pré-visualização WeChat",
    labelFacilities: "Instalações",
    labelSources: "Fontes Oficiais",
    noSources: "Sem fontes oficiais associadas",
    copyUrl: "Copiar URL",
    toastCopiedUrl: "Link da fonte copiado",
    checkedPrefix: " · Verificado ",
    reportEntryTitle: "⚑ Informação desatualizada ou incorreta?",
    reportEntrySub: "Envie um aviso para verificação oficial antes da atualização",
    reportCollapse: "Ocultar ▴",
    reportExpand: "Reportar ▾",
    reportSuccessBanner: "✓ Obrigado! O seu aviso foi registado para verificação oficial.",
    reportTypeLabel: "Tipo de problema",
    reportDescLabel: "Descrição (obrigatório)",
    reportDescPlaceholder: "Ex.: Horário alterado às quartas-feiras ou nova morada...",
    reportUrlLabel: "Link oficial de referência (opcional)",
    reportSubmitBtn: "Enviar aviso",
    reportSubmittingBtn: "A enviar...",
    reportDescTooShort: "Introduza pelo menos 4 caracteres.",
    reportToastOk: "Aviso enviado para revisão",
    detailFooter: "MacauGuide AI · Guia Oficial Verificado de Macau",
    navMap: "Mapa de Macau",
    mapLoading: "A carregar mapa...",
    mapCountPrefix: "A mostrar ",
    mapCountSuffix: " locais verificados",
    mapErrorTitle: "Erro ao carregar mapa",
    viewDetailBtn: "Detalhes",
    startNavBtn: "◎ Navegar",
    navAssistant: "Assistente IA",
    clearChat: "Limpar",
    welcomeTitle: "Assistente IA Oficial de Macau",
    welcomeDesc: "Suporta perguntas em sequência, hora atual de Macau (UTC+8) e sensores em tempo real com fontes oficiais.",
    suggestionsLabel: "Perguntas Rápidas",
    aiLoadingTitle: "A consultar registos oficiais...",
    aiLoadingSub: "A verificar base oficial e referências",
    aiErrorTitle: "Falha na consulta",
    aiRetry: "Tentar novamente",
    copyAnswer: "Copiar",
    toastCopiedAnswer: "Resposta copiada",
    macauTimePrefix: "Hora de Macau: ",
    citationsHeadingPrefix: "Fontes Oficiais (",
    citationsHeadingSuffix: ")",
    collapseShort: "Ocultar ▴",
    expandView: "Expandir ▾",
    dockPlaceholder: "Pergunte sobre locais, horários ou moradas...",
    sendBtn: "Enviar",
    toastEnterQuery: "Escreva primeiro uma pergunta",
    navFavorites: "Locais Guardados",
    favTitle: "Locais Guardados",
    favSubtitlePrefix: "",
    favSubtitleSuffix: " locais guardados em Macau. Toque para ver horários em tempo real.",
    removeBtn: "Remover",
    favEmptyTitle: "Ainda sem locais guardados",
    favEmptyDesc: "Toque no coração em qualquer cartão ou página de detalhe para guardar aqui.",
    exploreMacauBtn: "Explorar Macau",
    favStorageNote: "Guardado localmente no dispositivo; ao abrir são obtidos os dados mais recentes.",
    navHardware: "Hardware IoT e NFC",
    hwHeroTitle: "Sensores IoT e Guia NFC Macau",
    hwHeroDesc: "Liga cartões NFC Azulejo NTAG215 e nós ESP32 aos dados oficiais na nuvem.",
    nfcTitle: "🏷️ Cartão Guia NFC Azulejo",
    nfcSub: "Formato padrão NTAG215 NDEF (macauguide:place:<id>)",
    nfcActive: "A ler",
    nfcIdle: "Em espera",
    nfcStartBtn: "Ativar leitor NFC (Android)",
    nfcStopBtn: "Parar leitor NFC",
    nfcSampleLabel: "Cartões NFC simulados (pré-visualização iOS / DevTools)",
    bleTitle: "📶 Pesquisa Bluetooth ESP32",
    bleSub: "Deteta nós ESP32 próximos com nome MG-NODE-*",
    bleActive: "A procurar",
    bleIdle: "Inativo",
    bleStartBtn: "Procurar nós ESP32 próximos",
    bleStopBtn: "Parar pesquisa BLE",
    bleOpen: "Abrir ›",
    cloudNodesTitle: "☁️ Nós de Sensores na Nuvem",
    cloudNodesSyncing: "A sincronizar nós...",
    cloudNodesCountPrefix: "",
    cloudNodesCountSuffix: " nós ativos (puxe para atualizar)",
    cloudNodesLoading: "A carregar nós de hardware...",
    cloudNodesLoadingDesc: "A obter temperatura, humidade e movimento dos nós ESP32.",
    cloudNodesError: "Erro ao carregar nós",
    cloudNodesEmpty: "Nenhum nó registado",
    cloudNodesEmptyDesc: "Use scripts/provision-device.mjs para registar um nó ESP32.",
    placeDetailBtn: "Detalhes",
    locateBtn: "💡 Piscar LED",
    safetyNote: "Hardware aberto 5V USB de baixa tensão. Nós sem sinal há mais de 15 min passam automaticamente a Offline."
  }
};

function normalizeLang(lang) {
  if (lang === "en" || lang === "pt" || lang === "zh") {
    return lang;
  }
  return DEFAULT_LANG;
}

function getCurrentLang() {
  try {
    if (typeof getApp === "function") {
      const app = getApp();
      if (app && typeof app.getLang === "function") {
        return normalizeLang(app.getLang());
      }
    }
  } catch (e) {
    // Fallback in non-WeChat test environments
  }
  return DEFAULT_LANG;
}

function getMessages(lang) {
  const code = normalizeLang(lang);
  return MESSAGES[code] || MESSAGES.zh;
}

function getCategories(mode, lang) {
  const code = normalizeLang(lang);
  const labels = CATEGORY_LABELS[code] || CATEGORY_LABELS.zh;
  const ids = mode === "resident" ? RESIDENT_CATEGORY_IDS : TOURIST_CATEGORY_IDS;
  return ids.map(id => ({ id, label: labels[id] || id }));
}

function getQuickAiPrompts(mode, lang) {
  const code = normalizeLang(lang);
  const set = QUICK_AI_PROMPTS[code] || QUICK_AI_PROMPTS.zh;
  return set[mode === "resident" ? "resident" : "tourist"] || set.tourist;
}

function getAssistantSuggestions(audience, lang) {
  const code = normalizeLang(lang);
  const set = ASSISTANT_SUGGESTIONS[code] || ASSISTANT_SUGGESTIONS.zh;
  return set[audience] || set.all;
}

function getReportTypes(lang) {
  const code = normalizeLang(lang);
  return REPORT_TYPES[code] || REPORT_TYPES.zh;
}

function getNfcSampleCards(lang) {
  const code = normalizeLang(lang);
  return NFC_SAMPLE_CARDS[code] || NFC_SAMPLE_CARDS.zh;
}

function getTabItems(lang) {
  const code = normalizeLang(lang);
  const labels = TAB_LABELS[code] || TAB_LABELS.zh;
  return [
    { id: "home", label: labels.home, icon: "⌂" },
    { id: "map", label: labels.map, icon: "◎" },
    { id: "assistant", label: labels.assistant, icon: "✦" },
    { id: "favorites", label: labels.favorites, icon: "♡" }
  ];
}

module.exports = {
  DEFAULT_LANG,
  LANG_OPTIONS,
  SUPPORTED_LANGS,
  getAssistantSuggestions,
  getCategories,
  getCurrentLang,
  getMessages,
  getNfcSampleCards,
  getQuickAiPrompts,
  getReportTypes,
  getTabItems,
  normalizeLang
};
