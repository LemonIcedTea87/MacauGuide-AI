const {
  TOURIST_CATEGORIES,
  RESIDENT_CATEGORIES
} = require("../../data/categories");

const {
  fetchPlaces,
  filterDemoPlaces
} = require("../../services/places");

Page({
  data: {
    mode: "tourist",
    query: "",
    selectedCategory: "all",
    categories: TOURIST_CATEGORIES,
    visiblePlaces: [],
    resultCount: 0,
    loading: true,
    errorMessage: "",
    isDemoData: false,
    offlineDemoMode: false,
    dataNotice: "正在連接雲端地點資料...",
    navItems: [
      { id: "home", label: "首頁", icon: "⌂" },
      { id: "map", label: "地圖", icon: "◎" },
      { id: "assistant", label: "AI 助手", icon: "✦" },
      { id: "favorites", label: "收藏", icon: "♡" }
    ]
  },

  onLoad() {
    this._requestSeq = 0;
    this._searchTimer = null;
    this.loadPlaces();
  },

  onUnload() {
    if (this._searchTimer) {
      clearTimeout(this._searchTimer);
      this._searchTimer = null;
    }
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
      this.loadPlaces();
    });
  },

  // Handle search input with debounce.
  onQueryInput(e) {
    this.setData({
      query: e.detail.value
    });

    if (this._searchTimer) {
      clearTimeout(this._searchTimer);
    }

    this._searchTimer = setTimeout(() => {
      this._searchTimer = null;
      this.loadPlaces();
    }, 250);
  },

  onSearchConfirm() {
    this.openSearchPage();
  },

  onOpenSearch() {
    this.openSearchPage();
  },

  onViewAllTap() {
    this.openSearchPage();
  },

  openSearchPage() {
    const {
      mode,
      query,
      selectedCategory
    } = this.data;

    const params = [
      `mode=${encodeURIComponent(mode)}`,
      `query=${encodeURIComponent(query.trim())}`,
      `category=${encodeURIComponent(selectedCategory)}`
    ].join("&");

    wx.navigateTo({
      url: `/pages/search/search?${params}`
    });
  },

  onClearSearch() {
    if (this._searchTimer) {
      clearTimeout(this._searchTimer);
      this._searchTimer = null;
    }

    this.setData({
      query: ""
    }, () => {
      this.loadPlaces();
    });
  },

  // Select a category.
  onCategoryTap(e) {
    const categoryId = e.currentTarget.dataset.category;

    this.setData({
      selectedCategory: categoryId
    }, () => {
      this.loadPlaces();
    });
  },

  onRetryTap() {
    this.setData({
      offlineDemoMode: false
    }, () => {
      this.loadPlaces();
    });
  },

  onUseDemoFallbackTap() {
    this.setData({
      offlineDemoMode: true,
      errorMessage: ""
    }, () => {
      this.loadPlaces();
    });
  },

  async loadPlaces() {
    const {
      mode,
      query,
      selectedCategory,
      offlineDemoMode
    } = this.data;

    const seq = (this._requestSeq || 0) + 1;
    this._requestSeq = seq;

    if (offlineDemoMode) {
      const demoItems = filterDemoPlaces({
        audience: mode,
        query,
        categoryId: selectedCategory
      });

      this.setData({
        visiblePlaces: demoItems,
        resultCount: demoItems.length,
        loading: false,
        errorMessage: "",
        isDemoData: true,
        dataNotice: "目前為離線示範預覽模式，顯示開發示範資料（尚未完成官方核實）。"
      });
      return;
    }

    this.setData({
      loading: true,
      errorMessage: ""
    });

    const result = await fetchPlaces({
      audience: mode,
      query,
      categoryId: selectedCategory
    });

    if (seq !== this._requestSeq) {
      return;
    }

    if (!result.ok) {
      this.setData({
        loading: false,
        visiblePlaces: [],
        resultCount: 0,
        isDemoData: false,
        errorMessage: (result.error && result.error.message) || "無法取得地點資料，請稍後再試。",
        dataNotice: "雲端 API 連線失敗，請檢查網路或稍後重試。"
      });
      return;
    }

    const notice = result.isDemo
      ? result.notice
      : "資料來自雲端 API，請留意各欄位的核實狀態與來源日期。";

    this.setData({
      loading: false,
      errorMessage: "",
      visiblePlaces: result.items,
      resultCount: result.total,
      isDemoData: result.isDemo,
      dataNotice: notice
    });
  },

  // Open the detail page for the selected place.
  onPlaceTap(e) {
    const id = e.currentTarget.dataset.id;
    const isDemo = e.currentTarget.dataset.demo === "1";

    if (!id) {
      wx.showToast({
        title: "找不到這個地點",
        icon: "none"
      });
      return;
    }

    const demoQuery = isDemo ? "&demo=1" : "";

    wx.navigateTo({
      url: `/pages/detail/detail?id=${encodeURIComponent(id)}${demoQuery}`
    });
  },

  onAiTap() {
    wx.navigateTo({
      url: `/pages/assistant/assistant?mode=${encodeURIComponent(this.data.mode)}`
    });
  },

  onNavTap(e) {
    const tab = e.currentTarget.dataset.tab;

    if (tab === "home") {
      return;
    }

    if (tab === "map") {
      wx.navigateTo({
        url: `/pages/map/map?mode=${encodeURIComponent(this.data.mode)}`
      });
      return;
    }

    if (tab === "assistant") {
      wx.navigateTo({
        url: `/pages/assistant/assistant?mode=${encodeURIComponent(this.data.mode)}`
      });
      return;
    }

    if (tab === "favorites") {
      wx.navigateTo({
        url: "/pages/favorites/favorites"
      });
    }
  }
});
