const {
  fetchPlaceDetail
} = require("../../services/places");

const {
  isFavorite,
  toggleFavorite
} = require("../../services/favorites");

const {
  toWeChatMapCoords
} = require("../../services/geo");

Page({
  data: {
    placeId: "",
    isDemoHint: false,
    place: null,
    hasPlace: false,
    isFavorited: false,
    mapCoords: null,
    hasMapCoords: false,
    loading: true,
    errorMessage: "",
    isNotFound: false
  },

  onLoad(options) {
    const placeId = options && options.id ? decodeURIComponent(options.id) : "";
    const isDemoHint = Boolean(options && options.demo === "1");

    if (!placeId) {
      this.setData({
        loading: false,
        hasPlace: false,
        isNotFound: true,
        errorMessage: "缺少地點編號，請返回上一頁重新選擇。"
      });
      return;
    }

    this.setData({
      placeId,
      isDemoHint
    }, () => {
      this.loadPlace();
    });
  },

  onShow() {
    if (this.data.place && this.data.place.id) {
      this.setData({
        isFavorited: isFavorite(this.data.place.id)
      });
    }
  },

  async loadPlace() {
    const {
      placeId,
      isDemoHint
    } = this.data;

    this.setData({
      loading: true,
      errorMessage: "",
      isNotFound: false
    });

    const result = await fetchPlaceDetail(placeId, { isDemoHint });

    if (!result.ok) {
      const notFound = result.statusCode === 404 ||
        (result.error && result.error.code === "NOT_FOUND");

      this.setData({
        loading: false,
        hasPlace: false,
        place: null,
        mapCoords: null,
        hasMapCoords: false,
        isNotFound: notFound,
        errorMessage: (result.error && result.error.message) ||
          (notFound ? "找不到這筆地點資料。" : "暫時無法取得地點詳情，請稍後重試。")
      });
      return;
    }

    const mapCoords = toWeChatMapCoords(result.place);

    this.setData({
      loading: false,
      hasPlace: true,
      place: result.place,
      isFavorited: isFavorite(result.place.id),
      mapCoords,
      hasMapCoords: Boolean(mapCoords),
      errorMessage: "",
      isNotFound: false
    });

    if (result.place && result.place.name) {
      wx.setNavigationBarTitle({
        title: result.place.name
      });
    }
  },

  onToggleFavorite() {
    if (!this.data.place) {
      return;
    }

    const res = toggleFavorite(this.data.place);
    this.setData({
      isFavorited: res.saved
    });

    wx.showToast({
      title: res.saved ? "已加入收藏" : "已取消收藏",
      icon: "none"
    });
  },

  onOpenMapLocation() {
    const { place, mapCoords } = this.data;
    if (!place || !mapCoords) {
      return;
    }

    wx.openLocation({
      latitude: mapCoords.latitude,
      longitude: mapCoords.longitude,
      name: place.name,
      address: place.address || place.district || "澳門",
      scale: 16
    });
  },

  onRetryTap() {
    this.loadPlace();
  },

  onBackTap() {
    const pages = getCurrentPages();

    if (pages.length > 1) {
      wx.navigateBack();
      return;
    }

    wx.reLaunch({
      url: "/pages/index/index"
    });
  }
});
