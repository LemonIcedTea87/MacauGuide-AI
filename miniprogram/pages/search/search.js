const {
  DEMO_PLACES
} = require("../../data/places");

const {
  TOURIST_CATEGORIES,
  RESIDENT_CATEGORIES
} = require("../../data/categories");

function getDistrictOptions(mode) {
  const districts = [];

  DEMO_PLACES.forEach(place => {
    if (
      place.audience === mode &&
      place.district &&
      districts.indexOf(place.district) === -1
    ) {
      districts.push(place.district);
    }
  });

  return [
    { id: "all", label: "全部地區" },
    ...districts.map(district => ({
      id: district,
      label: district
    }))
  ];
}

Page({
  data: {
    mode: "tourist",
    modeLabel: "旅客模式",
    query: "",
    selectedCategory: "all",
    selectedDistrict: "all",
    categories: TOURIST_CATEGORIES,
    districts: [],
    results: [],
    resultCount: 0
  },

  onLoad(options) {
    const mode = options.mode === "resident" ? "resident" : "tourist";
    const categories = mode === "tourist"
      ? TOURIST_CATEGORIES
      : RESIDENT_CATEGORIES;

    const requestedCategory = options.category || "all";
    const validCategory = categories.some(
      item => item.id === requestedCategory
    );

    this.setData({
      mode,
      modeLabel: mode === "tourist" ? "旅客模式" : "居民模式",
      query: options.query || "",
      selectedCategory: validCategory ? requestedCategory : "all",
      selectedDistrict: "all",
      categories,
      districts: getDistrictOptions(mode)
    }, () => {
      this.applyFilters();
    });
  },

  onModeChange(e) {
    const mode = e.currentTarget.dataset.mode;

    if (
      (mode !== "tourist" && mode !== "resident") ||
      mode === this.data.mode
    ) {
      return;
    }

    const categories = mode === "tourist"
      ? TOURIST_CATEGORIES
      : RESIDENT_CATEGORIES;

    this.setData({
      mode,
      modeLabel: mode === "tourist" ? "旅客模式" : "居民模式",
      selectedCategory: "all",
      selectedDistrict: "all",
      categories,
      districts: getDistrictOptions(mode)
    }, () => {
      this.applyFilters();
    });
  },

  onQueryInput(e) {
    this.setData({
      query: e.detail.value
    }, () => {
      this.applyFilters();
    });
  },

  onQueryConfirm() {
    wx.hideKeyboard();
    this.applyFilters();
  },

  onClearSearch() {
    this.setData({
      query: ""
    }, () => {
      this.applyFilters();
    });
  },

  onCategoryTap(e) {
    const category = e.currentTarget.dataset.category;

    this.setData({
      selectedCategory: category
    }, () => {
      this.applyFilters();
    });
  },

  onDistrictTap(e) {
    const district = e.currentTarget.dataset.district;

    this.setData({
      selectedDistrict: district
    }, () => {
      this.applyFilters();
    });
  },

  onResetFilters() {
    this.setData({
      query: "",
      selectedCategory: "all",
      selectedDistrict: "all"
    }, () => {
      this.applyFilters();
    });
  },

  applyFilters() {
    const {
      mode,
      query,
      selectedCategory,
      selectedDistrict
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

      if (
        selectedDistrict !== "all" &&
        place.district !== selectedDistrict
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
      results,
      resultCount: results.length
    });
  },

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
  }
});
