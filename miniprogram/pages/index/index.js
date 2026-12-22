const {
  fetchPlaces,
  filterDemoPlaces
} = require("../../services/places");

const {
  listFavorites,
  toggleFavorite
} = require("../../services/favorites");

const {
  LANG_OPTIONS,
  getCategories,
  getMessages,
  getQuickAiPrompts
} = require("../../services/i18n");

const {
  getThemeState
} = require("../../services/theme");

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
    ...getThemeState(),
    lang: "zh",
    langOptions: LANG_OPTIONS,
    t: getMessages("zh"),
    mode: "tourist",
    query: "",
    selectedCategory: "all",
    categories: getCategories("tourist", "zh"),
    quickAiPrompts: getQuickAiPrompts("tourist", "zh"),
    visiblePlaces: [],
    resultCount: 0,
    favoriteCount: 0,
    loading: true,
    errorMessage: "",
    isDemoData: false,
    offlineDemoMode: false,
    dataNotice: getMessages("zh").loadingPlaces
  },

  onLoad() {
    this._requestSeq = 0;
    this._searchTimer = null;

    const app = getApp();
    const mode = app && typeof app.getMode === "function" ? app.getMode() : "tourist";
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    const lang = app && typeof app.getLang === "function" ? app.getLang() : "zh";
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar({ isHero: true });
    }

    this.setData({
      ...getThemeState(theme),
      lang,
      t: getMessages(lang),
      mode,
      categories: getCategories(mode, lang),
      quickAiPrompts: getQuickAiPrompts(mode, lang)
    }, () => {
      this.loadPlaces();
    });
  },

  onShow() {
    const app = getApp();
    const appMode = app && typeof app.getMode === "function" ? app.getMode() : this.data.mode;
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    const appLang = app && typeof app.getLang === "function" ? app.getLang() : this.data.lang;
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar({ isHero: true });
    }
    const favorites = listFavorites();
    if (app && typeof app.syncTabBar === "function") {
      app.syncTabBar(this, { active: "home", favoriteCount: favorites.length });
    }

    if (appMode !== this.data.mode || appLang !== this.data.lang) {
      this.setData({
        ...getThemeState(theme),
        lang: appLang,
        t: getMessages(appLang),
        mode: appMode,
        query: appMode !== this.data.mode ? "" : this.data.query,
        selectedCategory: appMode !== this.data.mode ? "all" : this.data.selectedCategory,
        categories: getCategories(appMode, appLang),
        quickAiPrompts: getQuickAiPrompts(appMode, appLang),
        favoriteCount: favorites.length
      }, () => {
        this.loadPlaces();
      });
      return;
    }

    this.setData({
      ...getThemeState(theme),
      favoriteCount: favorites.length,
      visiblePlaces: attachFavoriteFlags(this.data.visiblePlaces, favorites)
    });
  },

  onSelectLang(e) {
    const nextLang = e.currentTarget.dataset.lang;
    if ((nextLang !== "zh" && nextLang !== "en" && nextLang !== "pt") || nextLang === this.data.lang) {
      return;
    }

    const app = getApp();
    if (app && typeof app.setLang === "function") {
      app.setLang(nextLang);
    }
    if (app && typeof app.syncTabBar === "function") {
      app.syncTabBar(this, { active: "home", favoriteCount: this.data.favoriteCount });
    }

    const t = getMessages(nextLang);
    this.setData({
      lang: nextLang,
      t,
      categories: getCategories(this.data.mode, nextLang),
      quickAiPrompts: getQuickAiPrompts(this.data.mode, nextLang)
    }, () => {
      this.loadPlaces();
    });

    wx.showToast({
      title: t.toastLangSwitched,
      icon: "none"
    });
  },

  onToggleTheme() {
    const app = getApp();
    if (!app || typeof app.toggleTheme !== "function") {
      return;
    }

    const theme = app.toggleTheme();
    app.syncNavigationBar({ isHero: true, animate: true });
    if (typeof app.syncTabBar === "function") {
      app.syncTabBar(this, { active: "home", favoriteCount: this.data.favoriteCount });
    }

    this.setData({
      ...getThemeState(theme)
    });

    wx.showToast({
      title: theme === "dark" ? this.data.t.toastDarkOn : this.data.t.toastLightOn,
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
      categories: getCategories(mode, this.data.lang),
      quickAiPrompts: getQuickAiPrompts(mode, this.data.lang)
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
      lang,
      t,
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
        dataNotice: t.offlineDemoNotice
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
      lang,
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
        errorMessage: (result.error && result.error.message) || t.cloudOfflineShort,
        dataNotice: t.cloudOfflineShort
      });
      return;
    }

    const notice = result.isDemo
      ? result.notice
      : t.liveNotice;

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
    const app = getApp();
    if (app && typeof app.syncTabBar === "function") {
      app.syncTabBar(this, { active: "home", favoriteCount: res.items.length });
    }

    wx.showToast({
      title: res.saved ? this.data.t.toastFavAdded : this.data.t.toastFavRemoved,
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
    wx.switchTab({
      url: "/pages/assistant/assistant"
    });
  },

  onQuickAiPromptTap(e) {
    const prompt = e.currentTarget.dataset.query;
    if (!prompt) {
      return;
    }

    const app = getApp();
    if (app && typeof app.setPendingAiQuery === "function") {
      app.setPendingAiQuery(prompt);
    }

    wx.switchTab({
      url: "/pages/assistant/assistant"
    });
  },

  onOpenHardwareHub() {
    wx.navigateTo({
      url: "/pages/hardware/hardware"
    });
  }
});
