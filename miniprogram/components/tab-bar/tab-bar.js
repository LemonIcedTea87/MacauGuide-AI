const {
  listFavorites
} = require("../../services/favorites");

const {
  getTabItems
} = require("../../services/i18n");

const TAB_ROUTES = {
  home: "/pages/index/index",
  map: "/pages/map/map",
  assistant: "/pages/assistant/assistant",
  favorites: "/pages/favorites/favorites"
};

Component({
  properties: {
    active: {
      type: String,
      value: "home"
    },
    favoriteCount: {
      type: Number,
      value: -1
    },
    theme: {
      type: String,
      value: ""
    },
    lang: {
      type: String,
      value: ""
    }
  },

  data: {
    items: getTabItems("zh"),
    badgeCount: 0,
    resolvedTheme: "light"
  },

  observers: {
    favoriteCount(val) {
      if (typeof val === "number" && val >= 0) {
        this.setData({ badgeCount: val });
      }
    },
    theme(val) {
      if (val === "dark" || val === "light") {
        this.setData({ resolvedTheme: val });
      }
    },
    lang(val) {
      if (val === "zh" || val === "en" || val === "pt") {
        this.setData({ items: getTabItems(val) });
      }
    }
  },

  lifetimes: {
    attached() {
      this.syncState();
    }
  },

  pageLifetimes: {
    show() {
      this.syncState();
    }
  },

  methods: {
    syncState() {
      const app = getApp();
      const appTheme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
      const appLang = app && typeof app.getLang === "function" ? app.getLang() : "zh";
      const resolvedTheme = (this.properties.theme === "dark" || this.properties.theme === "light")
        ? this.properties.theme
        : appTheme;
      const resolvedLang = (this.properties.lang === "zh" || this.properties.lang === "en" || this.properties.lang === "pt")
        ? this.properties.lang
        : appLang;
      const badgeCount = this.properties.favoriteCount >= 0
        ? this.properties.favoriteCount
        : listFavorites().length;

      this.setData({
        badgeCount,
        resolvedTheme,
        items: getTabItems(resolvedLang)
      });
    },

    onTabTap(e) {
      const tab = e.currentTarget.dataset.tab;

      if (!tab || tab === this.properties.active) {
        return;
      }

      const url = TAB_ROUTES[tab];
      if (!url) {
        return;
      }

      wx.redirectTo({
        url,
        fail() {
          wx.reLaunch({ url });
        }
      });
    }
  }
});
