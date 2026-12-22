const {
  listFavorites
} = require("../services/favorites");

const {
  getTabItems
} = require("../services/i18n");

const {
  resolveCurrentTheme
} = require("../services/theme");

const TAB_ROUTES = {
  home: "/pages/index/index",
  map: "/pages/map/map",
  assistant: "/pages/assistant/assistant",
  favorites: "/pages/favorites/favorites"
};

const ROUTE_TO_TAB = {
  "pages/index/index": "home",
  "pages/map/map": "map",
  "pages/assistant/assistant": "assistant",
  "pages/favorites/favorites": "favorites"
};

function detectActiveTab() {
  try {
    const pages = getCurrentPages();
    const current = pages && pages.length > 0 ? pages[pages.length - 1] : null;
    if (current && current.route && ROUTE_TO_TAB[current.route]) {
      return ROUTE_TO_TAB[current.route];
    }
  } catch {
    // Fallback to home.
  }
  return "home";
}

function getInitialLang() {
  try {
    const app = getApp();
    if (app && typeof app.getLang === "function") {
      return app.getLang();
    }
  } catch {
    // Fallback to zh.
  }
  return "zh";
}

Component({
  data: {
    active: "home",
    items: getTabItems(getInitialLang()),
    badgeCount: 0,
    resolvedTheme: resolveCurrentTheme()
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
    syncState(options) {
      const app = getApp();
      const resolvedTheme = app && typeof app.getTheme === "function"
        ? app.getTheme()
        : resolveCurrentTheme();
      const resolvedLang = app && typeof app.getLang === "function"
        ? app.getLang()
        : "zh";
      const active = (options && options.active) || detectActiveTab();
      const badgeCount = (options && typeof options.favoriteCount === "number" && options.favoriteCount >= 0)
        ? options.favoriteCount
        : listFavorites().length;

      this.setData({
        active,
        badgeCount,
        resolvedTheme,
        items: getTabItems(resolvedLang)
      });
    },

    onTabTap(e) {
      const tab = e.currentTarget.dataset.tab;

      if (!tab || tab === this.data.active) {
        return;
      }

      const url = TAB_ROUTES[tab];
      if (!url) {
        return;
      }

      wx.switchTab({
        url,
        fail() {
          wx.reLaunch({ url });
        }
      });
    }
  }
});
