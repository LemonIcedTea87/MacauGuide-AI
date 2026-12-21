const {
  listFavorites
} = require("../../services/favorites");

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
    }
  },

  data: {
    items: [
      { id: "home", label: "首頁", icon: "⌂" },
      { id: "map", label: "地圖", icon: "◎" },
      { id: "assistant", label: "AI 助手", icon: "✦" },
      { id: "favorites", label: "收藏", icon: "♡" }
    ],
    badgeCount: 0
  },

  observers: {
    favoriteCount(val) {
      if (typeof val === "number" && val >= 0) {
        this.setData({ badgeCount: val });
      }
    }
  },

  lifetimes: {
    attached() {
      this.syncFavoriteCount();
    }
  },

  pageLifetimes: {
    show() {
      this.syncFavoriteCount();
    }
  },

  methods: {
    syncFavoriteCount() {
      if (this.properties.favoriteCount >= 0) {
        this.setData({ badgeCount: this.properties.favoriteCount });
        return;
      }

      this.setData({
        badgeCount: listFavorites().length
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
