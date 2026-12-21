const {
  DEMO_PLACES
} = require("../../data/places");

const {
  TOURIST_CATEGORIES,
  RESIDENT_CATEGORIES
} = require("../../data/categories");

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
  // The data source will later be replaced by the places API.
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
        place.summary,
        place.description
      ].join(" ").toLowerCase();

      return !keyword || searchText.includes(keyword);
    });

    this.setData({
      visiblePlaces: results,
      resultCount: results.length
    });
  },

  // Open the detail page for the selected place.
  onPlaceTap(e) {
    const id = e.currentTarget.dataset.id;

    if (!DEMO_PLACES.some(place => place.id === id)) {
      wx.showToast({
        title: "找不到這個地點",
        icon: "none"
      });
      return;
    }

    wx.navigateTo({
      url: `/pages/detail/detail?id=${encodeURIComponent(id)}`
    });
  },

  onAiTap() {
    wx.showToast({
      title: "AI 助手將於後續階段接入",
      icon: "none"
    });
  },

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
