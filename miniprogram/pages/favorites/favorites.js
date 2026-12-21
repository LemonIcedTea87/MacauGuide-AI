const {
  listFavorites,
  removeFavorite
} = require("../../services/favorites");

Page({
  data: {
    favorites: []
  },

  onShow() {
    this.refreshFavorites();
  },

  refreshFavorites() {
    this.setData({
      favorites: listFavorites()
    });
  },

  onPlaceTap(e) {
    const id = e.currentTarget.dataset.id;
    const isDemo = e.currentTarget.dataset.demo === "1";

    if (!id) {
      return;
    }

    const demoQuery = isDemo ? "&demo=1" : "";

    wx.navigateTo({
      url: `/pages/detail/detail?id=${encodeURIComponent(id)}${demoQuery}`
    });
  },

  onRemoveTap(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) {
      return;
    }

    const next = removeFavorite(id);
    this.setData({ favorites: next });

    wx.showToast({
      title: "已取消收藏",
      icon: "none"
    });
  },

  onExploreTap() {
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
