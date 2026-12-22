const {
  THEME_STORAGE_KEY,
  detectSystemTheme,
  getPageBgColor
} = require("./services/theme");

const MODE_STORAGE_KEY = "macauguide_mode_v1";
const LANG_STORAGE_KEY = "macauguide_lang_v1";

App({
  globalData: {
    mode: "tourist",
    theme: "light",
    lang: "zh",
    pendingAiQuery: ""
  },

  onLaunch() {
    try {
      const savedMode = wx.getStorageSync(MODE_STORAGE_KEY);
      if (savedMode === "tourist" || savedMode === "resident") {
        this.globalData.mode = savedMode;
      }

      const savedTheme = wx.getStorageSync(THEME_STORAGE_KEY);
      if (savedTheme === "light" || savedTheme === "dark") {
        this.globalData.theme = savedTheme;
      } else {
        this.globalData.theme = detectSystemTheme();
      }

      const savedLang = wx.getStorageSync(LANG_STORAGE_KEY);
      if (savedLang === "zh" || savedLang === "en" || savedLang === "pt") {
        this.globalData.lang = savedLang;
      }
    } catch {
      this.globalData.theme = "light";
      this.globalData.lang = "zh";
    }
  },

  onThemeChange(res) {
    try {
      const savedTheme = wx.getStorageSync(THEME_STORAGE_KEY);
      if (!savedTheme && res && (res.theme === "dark" || res.theme === "light")) {
        this.globalData.theme = res.theme;
      }
    } catch {
      // Ignore storage failures.
    }
  },

  getMode() {
    return this.globalData.mode === "resident" ? "resident" : "tourist";
  },

  setMode(mode) {
    if (mode !== "tourist" && mode !== "resident") {
      return;
    }

    this.globalData.mode = mode;

    try {
      wx.setStorageSync(MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage write failures.
    }
  },

  getTheme() {
    return this.globalData.theme === "dark" ? "dark" : "light";
  },

  setTheme(theme) {
    if (theme !== "light" && theme !== "dark") {
      return;
    }

    this.globalData.theme = theme;

    try {
      wx.setStorageSync(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage write failures.
    }
  },

  toggleTheme() {
    const next = this.getTheme() === "dark" ? "light" : "dark";
    this.setTheme(next);
    return next;
  },

  getLang() {
    const lang = this.globalData.lang;
    return (lang === "en" || lang === "pt") ? lang : "zh";
  },

  setLang(lang) {
    if (lang !== "zh" && lang !== "en" && lang !== "pt") {
      return;
    }

    this.globalData.lang = lang;

    try {
      wx.setStorageSync(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage write failures.
    }
  },

  cycleLang() {
    const order = ["zh", "en", "pt"];
    const idx = order.indexOf(this.getLang());
    const next = order[(idx + 1) % order.length];
    this.setLang(next);
    return next;
  },

  setPendingAiQuery(query) {
    this.globalData.pendingAiQuery = String(query || "").trim();
  },

  consumePendingAiQuery() {
    const query = String(this.globalData.pendingAiQuery || "").trim();
    this.globalData.pendingAiQuery = "";
    return query;
  },

  syncTabBar(pageInstance, options) {
    try {
      if (pageInstance && typeof pageInstance.getTabBar === "function") {
        const bar = pageInstance.getTabBar();
        if (bar && typeof bar.syncState === "function") {
          bar.syncState(options);
        }
      }
    } catch {
      // Ignore if custom tab bar is not mounted on non-tab pages.
    }
  },

  syncNavigationBar(options) {
    const isHero = Boolean(options && options.isHero);
    const animate = Boolean(options && options.animate);
    const dark = this.getTheme() === "dark";
    const pageBg = getPageBgColor(dark ? "dark" : "light");

    if (typeof wx.setBackgroundColor === "function") {
      wx.setBackgroundColor({
        backgroundColor: pageBg,
        backgroundColorTop: isHero ? (dark ? "#192330" : "#1E4D7B") : pageBg,
        backgroundColorBottom: pageBg
      });
    }

    if (typeof wx.setBackgroundTextStyle === "function") {
      wx.setBackgroundTextStyle({
        textStyle: dark ? "light" : "dark"
      });
    }

    if (typeof wx.setNavigationBarColor !== "function") {
      return;
    }

    const backgroundColor = isHero
      ? (dark ? "#192330" : "#1E4D7B")
      : (dark ? "#111214" : "#FAF8F4");
    const frontColor = isHero || dark ? "#ffffff" : "#000000";

    const navPayload = {
      frontColor,
      backgroundColor
    };
    if (animate) {
      navPayload.animation = {
        duration: 180,
        timingFunc: "easeInOut"
      };
    }

    wx.setNavigationBarColor(navPayload);
  }
});
