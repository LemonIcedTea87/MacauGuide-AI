const {
  listFavorites,
  removeFavorite
} = require("../../services/favorites");

const {
  getMessages
} = require("../../services/i18n");

const {
  getThemeState
} = require("../../services/theme");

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
    ...getThemeState(),
    lang: "zh",
    t: getMessages("zh"),
    favorites: []
  },

  onLoad() {
    this._syncPageState();
  },

  onShow() {
    this._syncPageState();
  },

  _syncPageState() {
    const app = getApp();
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    const lang = app && typeof app.getLang === "function" ? app.getLang() : "zh";
    const t = getMessages(lang);
    const favs = localizeFavorites(listFavorites(), lang);
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar();
    }
    if (app && typeof app.syncTabBar === "function") {
      app.syncTabBar(this, { active: "favorites", favoriteCount: favs.length });
    }
    wx.setNavigationBarTitle({ title: t.navFavorites });

    this.setData({
      ...getThemeState(theme),
      lang,
      t,
      favorites: favs
    });
  },

  onToggleTheme() {
    const app = getApp();
    if (!app || typeof app.toggleTheme !== "function") {
      return;
    }

    const theme = app.toggleTheme();
    app.syncNavigationBar({ animate: true });
    if (typeof app.syncTabBar === "function") {
      app.syncTabBar(this, { active: "favorites", favoriteCount: this.data.favorites.length });
    }
    this.setData({
      ...getThemeState(theme)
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
    const app = getApp();
    if (app && typeof app.syncTabBar === "function") {
      app.syncTabBar(this, { active: "favorites", favoriteCount: next.length });
    }

    wx.showToast({
      title: this.data.t.toastFavRemoved,
      icon: "none"
    });
  },

  onExploreTap() {
    wx.switchTab({
      url: "/pages/index/index"
    });
  }
});
