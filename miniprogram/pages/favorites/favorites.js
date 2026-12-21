const {
  listFavorites,
  removeFavorite
} = require("../../services/favorites");

Page({
  data: {
    theme: "light",
    themeClass: "theme-light",
    favorites: []
  },

  onShow() {
    const app = getApp();
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar();
    }

    this.setData({
      theme,
      themeClass: `theme-${theme}`,
      favorites: listFavorites()
    });
  },

  onToggleTheme() {
    const app = getApp();
    if (!app || typeof app.toggleTheme !== "function") {
      return;
    }

    const theme = app.toggleTheme();
    app.syncNavigationBar();
    this.setData({
      theme,
      themeClass: `theme-${theme}`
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
    wx.redirectTo({
      url: "/pages/index/index"
    });
  }
});
