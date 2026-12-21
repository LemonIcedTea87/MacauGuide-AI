const {
  buildDistrictOptions,
  fetchPlaces,
  filterDemoPlaces
} = require("../../services/places");

const {
  listFavorites,
  toggleFavorite
} = require("../../services/favorites");

const {
  getCategories,
  getMessages
} = require("../../services/i18n");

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
    lang: "zh",
    t: getMessages("zh"),
    mode: "tourist",
    query: "",
    selectedCategory: "all",
    selectedDistrict: "all",
    categories: getCategories("tourist", "zh"),
    districts: [{ id: "all", label: getMessages("zh").allDistricts }],
    results: [],
    resultCount: 0,
    loading: true,
    errorMessage: "",
    isDemoData: false,
    offlineDemoMode: false,
    dataNotice: getMessages("zh").loadingPlaces
  },

  onLoad(options) {
    this._requestSeq = 0;
    this._searchTimer = null;

    const app = getApp();
    const fallbackMode = app && typeof app.getMode === "function" ? app.getMode() : "tourist";
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    const lang = app && typeof app.getLang === "function" ? app.getLang() : "zh";
    const t = getMessages(lang);
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar();
    }
    wx.setNavigationBarTitle({ title: t.navSearch });
    const mode = options.mode === "resident"
      ? "resident"
      : (options.mode === "tourist" ? "tourist" : fallbackMode);

    const categories = getCategories(mode, lang);
    const requestedCategory = options.category || "all";
    const validCategory = categories.some(item => item.id === requestedCategory);

    this.setData({
      theme,
      themeClass: `theme-${theme}`,
      lang,
      t,
      mode,
      query: options.query ? decodeURIComponent(options.query) : "",
      selectedCategory: validCategory ? requestedCategory : "all",
      selectedDistrict: "all",
      categories,
      districts: [{ id: "all", label: t.allDistricts }]
    }, () => {
      this.loadPlaces({ refreshDistricts: true });
    });
  },

  onShow() {
    const app = getApp();
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    const lang = app && typeof app.getLang === "function" ? app.getLang() : "zh";
    const t = getMessages(lang);
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar();
    }
    wx.setNavigationBarTitle({ title: t.navSearch });
    const favorites = listFavorites();
    const langChanged = lang !== this.data.lang;
    this.setData({
      theme,
      themeClass: `theme-${theme}`,
      lang,
      t,
      categories: getCategories(this.data.mode, lang),
      results: attachFavoriteFlags(this.data.results, favorites)
    }, () => {
      if (langChanged) {
        this.loadPlaces({ refreshDistricts: true });
      }
    });
  },

  onUnload() {
    if (this._searchTimer) {
      clearTimeout(this._searchTimer);
      this._searchTimer = null;
    }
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

    const categories = getCategories(mode, this.data.lang);

    this.setData({
      mode,
      selectedCategory: "all",
      selectedDistrict: "all",
      categories,
      districts: [{ id: "all", label: this.data.t.allDistricts }]
    }, () => {
      this.loadPlaces({ refreshDistricts: true });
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

  onQueryConfirm() {
    wx.hideKeyboard();

    if (this._searchTimer) {
      clearTimeout(this._searchTimer);
      this._searchTimer = null;
    }

    this.loadPlaces();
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
    const category = e.currentTarget.dataset.category;

    this.setData({
      selectedCategory: category
    }, () => {
      this.loadPlaces();
    });
  },

  onDistrictTap(e) {
    const district = e.currentTarget.dataset.district;

    this.setData({
      selectedDistrict: district
    }, () => {
      this.loadPlaces();
    });
  },

  onResetFilters() {
    if (this._searchTimer) {
      clearTimeout(this._searchTimer);
      this._searchTimer = null;
    }

    this.setData({
      query: "",
      selectedCategory: "all",
      selectedDistrict: "all"
    }, () => {
      this.loadPlaces({ refreshDistricts: true });
    });
  },

  onRetryTap() {
    this.setData({
      offlineDemoMode: false
    }, () => {
      this.loadPlaces({ refreshDistricts: true });
    });
  },

  onUseDemoFallbackTap() {
    this.setData({
      offlineDemoMode: true,
      errorMessage: ""
    }, () => {
      this.loadPlaces({ refreshDistricts: true });
    });
  },

  async loadPlaces(options) {
    const refreshDistricts = Boolean(options && options.refreshDistricts);
    const {
      mode,
      lang,
      t,
      query,
      selectedCategory,
      selectedDistrict,
      offlineDemoMode
    } = this.data;

    const seq = (this._requestSeq || 0) + 1;
    this._requestSeq = seq;
    const favorites = listFavorites();

    if (offlineDemoMode) {
      const demoAll = filterDemoPlaces({ audience: mode });
      const demoFiltered = attachFavoriteFlags(
        filterDemoPlaces({
          audience: mode,
          query,
          categoryId: selectedCategory,
          districtId: selectedDistrict
        }),
        favorites
      );

      this.setData({
        results: demoFiltered,
        resultCount: demoFiltered.length,
        districts: buildDistrictOptions(demoAll, lang),
        loading: false,
        errorMessage: "",
        isDemoData: true,
        dataNotice: t.offlineDemoNotice
      });
      return;
    }

    this.setData({
      loading: true,
      errorMessage: ""
    });

    const result = await fetchPlaces({
      audience: mode,
      lang,
      query,
      categoryId: selectedCategory,
      districtId: selectedDistrict
    });

    if (seq !== this._requestSeq) {
      return;
    }

    if (!result.ok) {
      this.setData({
        loading: false,
        results: [],
        resultCount: 0,
        isDemoData: false,
        errorMessage: (result.error && result.error.message) || t.cloudOfflineShort,
        dataNotice: t.cloudOfflineShort
      });
      return;
    }

    const nextData = {
      loading: false,
      errorMessage: "",
      results: attachFavoriteFlags(result.items, favorites),
      resultCount: result.total,
      isDemoData: result.isDemo,
      dataNotice: result.isDemo
        ? result.notice
        : t.searchLiveNotice
    };

    if (result.isDemo) {
      const demoAll = filterDemoPlaces({ audience: mode });
      nextData.districts = buildDistrictOptions(demoAll, lang);
    } else if (refreshDistricts || this.data.districts.length <= 1) {
      nextData.districts = buildDistrictOptions(result.items, lang);
    }

    this.setData(nextData);
  },

  onToggleCardFavorite(e) {
    const id = e.currentTarget.dataset.id;
    const place = this.data.results.find(item => item.id === id);

    if (!place) {
      return;
    }

    const res = toggleFavorite(place);
    this.setData({
      results: attachFavoriteFlags(this.data.results, res.items)
    });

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
      results: this.data.results.map(item =>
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
  }
});
