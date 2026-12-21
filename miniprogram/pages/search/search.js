const {
  TOURIST_CATEGORIES,
  RESIDENT_CATEGORIES
} = require("../../data/categories");

const {
  buildDistrictOptions,
  fetchPlaces,
  filterDemoPlaces
} = require("../../services/places");

const {
  listFavorites,
  toggleFavorite
} = require("../../services/favorites");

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
    selectedDistrict: "all",
    categories: TOURIST_CATEGORIES,
    districts: [{ id: "all", label: "全部地區" }],
    results: [],
    resultCount: 0,
    loading: true,
    errorMessage: "",
    isDemoData: false,
    offlineDemoMode: false,
    dataNotice: "正在連接雲端地點資料..."
  },

  onLoad(options) {
    this._requestSeq = 0;
    this._searchTimer = null;

    const app = getApp();
    const fallbackMode = app && typeof app.getMode === "function" ? app.getMode() : "tourist";
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar();
    }
    const mode = options.mode === "resident"
      ? "resident"
      : (options.mode === "tourist" ? "tourist" : fallbackMode);

    const categories = mode === "tourist" ? TOURIST_CATEGORIES : RESIDENT_CATEGORIES;
    const requestedCategory = options.category || "all";
    const validCategory = categories.some(item => item.id === requestedCategory);

    this.setData({
      theme,
      themeClass: `theme-${theme}`,
      mode,
      query: options.query ? decodeURIComponent(options.query) : "",
      selectedCategory: validCategory ? requestedCategory : "all",
      selectedDistrict: "all",
      categories,
      districts: [{ id: "all", label: "全部地區" }]
    }, () => {
      this.loadPlaces({ refreshDistricts: true });
    });
  },

  onShow() {
    const app = getApp();
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar();
    }
    const favorites = listFavorites();
    this.setData({
      theme,
      themeClass: `theme-${theme}`,
      results: attachFavoriteFlags(this.data.results, favorites)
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

    const categories = mode === "tourist" ? TOURIST_CATEGORIES : RESIDENT_CATEGORIES;

    this.setData({
      mode,
      selectedCategory: "all",
      selectedDistrict: "all",
      categories,
      districts: [{ id: "all", label: "全部地區" }]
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
        districts: buildDistrictOptions(demoAll),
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
        errorMessage: (result.error && result.error.message) || "無法取得搜尋結果，請稍後再試。",
        dataNotice: "雲端 API 連線失敗，請檢查網路或稍後重試。"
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
        : "資料來自澳門官方核實資料庫，請留意各欄位的核實狀態與來源日期。"
    };

    if (result.isDemo) {
      const demoAll = filterDemoPlaces({ audience: mode });
      nextData.districts = buildDistrictOptions(demoAll);
    } else if (refreshDistricts || this.data.districts.length <= 1) {
      nextData.districts = buildDistrictOptions(result.items);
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
