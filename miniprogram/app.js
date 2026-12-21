const MODE_STORAGE_KEY = "macauguide_mode_v1";
const THEME_STORAGE_KEY = "macauguide_theme_v1";

function detectSystemTheme() {
  try {
    if (typeof wx.getAppBaseInfo === "function") {
      const info = wx.getAppBaseInfo();
      if (info && info.theme === "dark") {
        return "dark";
      }
    }
    if (typeof wx.getSystemInfoSync === "function") {
      const sys = wx.getSystemInfoSync();
      if (sys && sys.theme === "dark") {
        return "dark";
      }
    }
  } catch {
    // Fallback to light.
  }
  return "light";
}

App({
  globalData: {
    mode: "tourist",
    theme: "light"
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
    } catch {
      this.globalData.theme = "light";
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

  syncNavigationBar(options) {
    const isHero = Boolean(options && options.isHero);
    const dark = this.getTheme() === "dark";

    if (typeof wx.setNavigationBarColor !== "function") {
      return;
    }

    const backgroundColor = isHero
      ? (dark ? "#0D2036" : "#1E4D7B")
      : (dark ? "#0E1621" : "#FAF8F4");
    const frontColor = isHero || dark ? "#ffffff" : "#000000";

    wx.setNavigationBarColor({
      frontColor,
      backgroundColor,
      animation: {
        duration: 180,
        timingFunc: "easeInOut"
      }
    });
  }
});
