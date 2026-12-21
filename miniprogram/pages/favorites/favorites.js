const {
  listFavorites,
  removeFavorite
} = require("../../services/favorites");

const {
  getMessages
} = require("../../services/i18n");

function localizeFavorites(items, lang) {
  return (items || []).map(item => {
    const displayName = lang === "en"
      ? (item.nameEn || item.name)
      : (lang === "pt" ? (item.namePt || item.name) : (item.nameZh || item.name));
    return {
      ...item,
      displayName
    };
  });
}

Page({
  data: {
    theme: "light",
    themeClass: "theme-light",
    lang: "zh",
    t: getMessages("zh"),
    favorites: []
  },

  onShow() {
    const app = getApp();
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    const lang = app && typeof app.getLang === "function" ? app.getLang() : "zh";
    const t = getMessages(lang);
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar();
    }
    wx.setNavigationBarTitle({ title: t.navFavorites });

    this.setData({
      theme,
      themeClass: `theme-${theme}`,
      lang,
      t,
      favorites: localizeFavorites(listFavorites(), lang)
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
    this.setData({ favorites: localizeFavorites(next, this.data.lang) });

    wx.showToast({
      title: this.data.t.toastFavRemoved,
      icon: "none"
    });
  },

  onExploreTap() {
    wx.redirectTo({
      url: "/pages/index/index"
    });
  }
});
