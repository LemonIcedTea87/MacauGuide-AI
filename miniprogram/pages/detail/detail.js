const {
  fetchPlaceDetail
} = require("../../services/places");

Page({
  data: {
    placeId: "",
    isDemoHint: false,
    place: null,
    hasPlace: false,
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
        isNotFound: notFound,
        errorMessage: (result.error && result.error.message) ||
          (notFound ? "找不到這筆地點資料。" : "暫時無法取得地點詳情，請稍後重試。")
      });
      return;
    }

    this.setData({
      loading: false,
      hasPlace: true,
      place: result.place,
      errorMessage: "",
      isNotFound: false
    });

    if (result.place && result.place.name) {
      wx.setNavigationBarTitle({
        title: result.place.name
      });
    }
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
