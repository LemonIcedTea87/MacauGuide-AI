
const TOURIST_CATEGORIES = [
  { id: "all", label: "全部" },
  { id: "heritage", label: "歷史文化" },
  { id: "museum", label: "博物館" },
  { id: "landmark", label: "城市地標" },
  { id: "shopping", label: "購物" }
];

const RESIDENT_CATEGORIES = [
  { id: "all", label: "全部" },
  { id: "library", label: "圖書館" },
  { id: "park", label: "公園" },
  { id: "public_service", label: "公共服務" },
  { id: "transport", label: "交通" }
];

// Prototype data only. Replace with verified database records later.
const DEMO_PLACES = [
  {
    id: "p001",
    name: "大三巴牌坊",
    categoryId: "heritage",
    categoryLabel: "歷史文化",
    district: "澳門半島",
    summary: "澳門歷史文化地點示範資料。",
    symbol: "🏛️",
    coverTone: "warm",
    audience: "tourist"
  },
  {
    id: "p002",
    name: "澳門博物館",
    categoryId: "museum",
    categoryLabel: "博物館",
    district: "澳門半島",
    summary: "博物館地點示範資料。",
    symbol: "🏺",
    coverTone: "blue",
    audience: "tourist"
  },
  {
    id: "p003",
    name: "議事亭前地",
    categoryId: "landmark",
    categoryLabel: "城市地標",
    district: "澳門半島",
    summary: "城市地標示範資料。",
    symbol: "🏙️",
    coverTone: "green",
    audience: "tourist"
  },
  {
    id: "p004",
    name: "公共圖書館（示例）",
    categoryId: "library",
    categoryLabel: "圖書館",
    district: "澳門",
    summary: "居民生活服務示範資料，尚未連接官方地點資料。",
    symbol: "📚",
    coverTone: "blue",
    audience: "resident"
  },
  {
    id: "p005",
    name: "公園及休憩區（示例）",
    categoryId: "park",
    categoryLabel: "公園",
    district: "澳門",
    summary: "公共休憩空間示範資料。",
    symbol: "🌳",
    coverTone: "green",
    audience: "resident"
  },
  {
    id: "p006",
    name: "公共服務設施（示例）",
    categoryId: "public_service",
    categoryLabel: "公共服務",
    district: "澳門",
    summary: "公共服務示範資料。",
    symbol: "🏢",
    coverTone: "warm",
    audience: "resident"
  }
];

Page({
  data: {
    mode: "tourist",
    query: "",
    selectedCategory: "all",

    categories: TOURIST_CATEGORIES,
    visiblePlaces: [],
    resultCount: 0,

    navItems: [
      { id: "home", label: "首頁", icon: "⌂" },
      { id: "map", label: "地圖", icon: "◎" },
      { id: "assistant", label: "AI 助手", icon: "✦" },
      { id: "favorites", label: "收藏", icon: "♡" }
    ]
  },

  onLoad() {
    this.applyFilters();
  },

  // Switch between tourist and resident modes.
  onModeChange(e) {
    const mode = e.currentTarget.dataset.mode;

    if (mode !== "tourist" && mode !== "resident") {
      return;
    }

    if (mode === this.data.mode) {
      return;
    }

    this.setData({
      mode,
      query: "",
      selectedCategory: "all",
      categories: mode === "tourist"
        ? TOURIST_CATEGORIES
        : RESIDENT_CATEGORIES
    }, () => {
      this.applyFilters();
    });
  },

  // Handle search input.
  onQueryInput(e) {
    this.setData({
      query: e.detail.value
    }, () => {
      this.applyFilters();
    });
  },

  // Search confirmation from keyboard.
  onSearchConfirm() {
    this.applyFilters();
  },

  // Clear the search field.
  onClearSearch() {
    this.setData({
      query: ""
    }, () => {
      this.applyFilters();
    });
  },

  // Select a category.
  onCategoryTap(e) {
    const categoryId = e.currentTarget.dataset.category;

    this.setData({
      selectedCategory: categoryId
    }, () => {
      this.applyFilters();
    });
  },

  // Local filtering for the prototype.
  applyFilters() {
    const {
      mode,
      query,
      selectedCategory
    } = this.data;

    const keyword = query.trim().toLowerCase();

    const results = DEMO_PLACES.filter(place => {
      if (place.audience !== mode) {
        return false;
      }

      if (
        selectedCategory !== "all" &&
        place.categoryId !== selectedCategory
      ) {
        return false;
      }

      const searchText = [
        place.name,
        place.categoryLabel,
        place.district,
        place.summary
      ].join(" ").toLowerCase();

      return !keyword || searchText.includes(keyword);
    });

    this.setData({
      visiblePlaces: results,
      resultCount: results.length
    });
  },

  // Display a preview of a sample place.
  onPlaceTap(e) {
    const id = e.currentTarget.dataset.id;
    const place = DEMO_PLACES.find(item => item.id === id);

    if (!place) {
      return;
    }

    wx.showModal({
      title: place.name,
      content:
        place.summary +
        "\n\n目前為介面示範資料，正式版本會提供資料來源及核實日期。",
      showCancel: false,
      confirmText: "知道了"
    });
  },

  // AI assistant placeholder.
  onAiTap() {
    wx.showToast({
      title: "AI 助手將於後續階段接入",
      icon: "none"
    });
  },

  // Bottom navigation.
  onNavTap(e) {
    const tab = e.currentTarget.dataset.tab;

    if (tab === "home") {
      return;
    }

    const messages = {
      map: "地圖頁面正在開發",
      assistant: "AI 助手正在開發",
      favorites: "收藏功能正在開發"
    };

    wx.showToast({
      title: messages[tab] || "功能即將推出",
      icon: "none"
    });
  }
});
