const {
  DEMO_PLACES
} = require("../../data/places");

Page({
  data: {
    place: null,
    hasPlace: false
  },

  onLoad(options) {
    const placeId = options.id;
    const place = DEMO_PLACES.find(item => item.id === placeId);

    if (!place) {
      wx.showModal({
        title: "無法開啟地點",
        content: "找不到這筆地點資料，請返回首頁重新選擇。",
        showCancel: false,
        confirmText: "返回",
        success: () => {
          const pages = getCurrentPages();

          if (pages.length > 1) {
            wx.navigateBack();
          }
        }
      });
      return;
    }

    this.setData({
      place,
      hasPlace: true
    });

    wx.setNavigationBarTitle({
      title: place.name
    });
  },

  onBackTap() {
    wx.navigateBack();
  }
});
