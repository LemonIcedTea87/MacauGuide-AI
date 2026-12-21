const {
  TOURIST_CATEGORIES,
  RESIDENT_CATEGORIES
} = require("../../data/categories");

const {
  fetchPlaces,
  filterDemoPlaces
} = require("../../services/places");

const {
  listFavorites,
  toggleFavorite
} = require("../../services/favorites");

const QUICK_AI_PROMPTS = {
  tourist: [
    { label: "大三巴週二休館？", query: "大三巴星期二幾點休館？" },
    { label: "澳門博物館免費日", query: "澳門博物館邊日免費？" }
  ],
  resident: [
    { label: "政府綜合服務中心新址", query: "政府綜合服務大樓搬去邊度？" },
    { label: "中央圖書館開到幾點", query: "中央圖書館晚上開到幾點？" }
  ]
};

function attachFavoriteFlags(places, favorites) {
  const favSet = {};
  (favorites || []).forEach(item => {
    favSet[item.id] = true;
  });

  return (places || []).map(place => ({
    ...place,
    isFavorited: Boolean(favSet[place.id])
  }));
}

Page({
  data: {
    theme: "light",
    themeClass: "theme-light",
    mode: "tourist",
    query: "",
    selectedCategory: "all",
    categories: TOURIST_CATEGORIES,
    quickAiPrompts: QUICK_AI_PROMPTS.tourist,
    visiblePlaces: [],
    resultCount: 0,
    favoriteCount: 0,
    loading: true,
    errorMessage: "",
    isDemoData: false,
    offlineDemoMode: false,
    dataNotice: "正在連接雲端地點資料..."
  },

  onLoad() {
    this._requestSeq = 0;
    this._searchTimer = null;

    const app = getApp();
    const mode = app && typeof app.getMode === "function" ? app.getMode() : "tourist";
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar({ isHero: true });
    }

    this.setData({
      theme,
      themeClass: `theme-${theme}`,
      mode,
      categories: mode === "tourist" ? TOURIST_CATEGORIES : RESIDENT_CATEGORIES,
      quickAiPrompts: QUICK_AI_PROMPTS[mode] || QUICK_AI_PROMPTS.tourist
    }, () => {
      this.loadPlaces();
    });
  },

  onShow() {
    const app = getApp();
    const appMode = app && typeof app.getMode === "function" ? app.getMode() : this.data.mode;
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar({ isHero: true });
    }
    const favorites = listFavorites();

    if (appMode !== this.data.mode) {
      this.setData({
        theme,
        themeClass: `theme-${theme}`,
        mode: appMode,
        query: "",
        selectedCategory: "all",
        categories: appMode === "tourist" ? TOURIST_CATEGORIES : RESIDENT_CATEGORIES,
        quickAiPrompts: QUICK_AI_PROMPTS[appMode] || QUICK_AI_PROMPTS.tourist,
        favoriteCount: favorites.length
      }, () => {
        this.loadPlaces();
      });
      return;
    }

    this.setData({
      theme,
      themeClass: `theme-${theme}`,
      favoriteCount: favorites.length,
      visiblePlaces: attachFavoriteFlags(this.data.visiblePlaces, favorites)
    });
  },

  onToggleTheme() {
    const app = getApp();
    if (!app || typeof app.toggleTheme !== "function") {
      return;
    }

    const theme = app.toggleTheme();
    app.syncNavigationBar({ isHero: true });

    this.setData({
      theme,
      themeClass: `theme-${theme}`
    });

    wx.showToast({
      title: theme === "dark" ? "已切換黑暗模式" : "已切換日間模式",
      icon: "none"
    });
  },

  onUnload() {
    if (this._searchTimer) {
      clearTimeout(this._searchTimer);
      this._searchTimer = null;
    }
  },

  onPullDownRefresh() {
    this.setData({
      offlineDemoMode: false
    }, () => {
      this.loadPlaces({ isPullRefresh: true });
    });
  },

  onModeChange(e) {
    const mode = e.currentTarget.dataset.mode;

    if ((mode !== "tourist" && mode !== "resident") || mode === this.data.mode) {
      return;
    }

    const app = getApp();
    if (app && typeof app.setMode === "function") {
      app.setMode(mode);
    }

    this.setData({
      mode,
      query: "",
      selectedCategory: "all",
      categories: mode === "tourist" ? TOURIST_CATEGORIES : RESIDENT_CATEGORIES,
      quickAiPrompts: QUICK_AI_PROMPTS[mode] || QUICK_AI_PROMPTS.tourist
    }, () => {
      this.loadPlaces();
    });
  },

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

  async loadPlaces(options) {
    const isPullRefresh = Boolean(options && options.isPullRefresh);
    const {
      mode,
      query,
      selectedCategory,
      offlineDemoMode
    } = this.data;

    const seq = (this._requestSeq || 0) + 1;
    this._requestSeq = seq;
    const favorites = listFavorites();

    if (offlineDemoMode) {
      const demoItems = attachFavoriteFlags(
        filterDemoPlaces({
          audience: mode,
          query,
          categoryId: selectedCategory
        }),
        favorites
      );

      this.setData({
        visiblePlaces: demoItems,
        resultCount: demoItems.length,
        favoriteCount: favorites.length,
        loading: false,
        errorMessage: "",
        isDemoData: true,
        dataNotice: "目前為離線示範預覽模式，顯示開發示範資料（尚未完成官方核實）。"
      });
      if (isPullRefresh) {
        wx.stopPullDownRefresh();
      }
      return;
    }

    if (!isPullRefresh) {
      this.setData({
        loading: true,
        errorMessage: ""
      });
    }

    const result = await fetchPlaces({
      audience: mode,
      query,
      categoryId: selectedCategory
    });

    if (isPullRefresh) {
      wx.stopPullDownRefresh();
    }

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
      : "資料來自澳門官方核實資料庫，下拉可隨時更新最新狀態。";

    this.setData({
      loading: false,
      errorMessage: "",
      visiblePlaces: attachFavoriteFlags(result.items, favorites),
      resultCount: result.total,
      favoriteCount: favorites.length,
      isDemoData: result.isDemo,
      dataNotice: notice
    });
  },

  onToggleCardFavorite(e) {
    const id = e.currentTarget.dataset.id;
    const place = this.data.visiblePlaces.find(item => item.id === id);

    if (!place) {
      return;
    }

    const res = toggleFavorite(place);
    this.setData({
      favoriteCount: res.items.length,
      visiblePlaces: attachFavoriteFlags(this.data.visiblePlaces, res.items)
    });

    wx.showToast({
      title: res.saved ? "已加入收藏" : "已取消收藏",
      icon: "none"
    });
  },

  onImageError(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) {
      return;
    }

    this.setData({
      visiblePlaces: this.data.visiblePlaces.map(item =>
        item.id === id ? { ...item, imageUrl: "" } : item
      )
    });
  },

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
    wx.redirectTo({
      url: `/pages/assistant/assistant?mode=${encodeURIComponent(this.data.mode)}`
    });
  },

  onQuickAiPromptTap(e) {
    const prompt = e.currentTarget.dataset.query;
    if (!prompt) {
      return;
    }

    wx.redirectTo({
      url: `/pages/assistant/assistant?mode=${encodeURIComponent(this.data.mode)}&q=${encodeURIComponent(prompt)}`
    });
  },

  onOpenHardwareHub() {
    wx.navigateTo({
      url: "/pages/hardware/hardware"
    });
  }
});
