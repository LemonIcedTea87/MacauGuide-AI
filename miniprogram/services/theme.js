const THEME_STORAGE_KEY = "macauguide_theme_v1";
const LIGHT_PAGE_BG = "#FAF8F4";
const DARK_PAGE_BG = "#111214";

function detectSystemTheme() {
  try {
    if (typeof wx !== "undefined" && typeof wx.getAppBaseInfo === "function") {
      const info = wx.getAppBaseInfo();
      if (info && info.theme === "dark") {
        return "dark";
      }
    }
    if (typeof wx !== "undefined" && typeof wx.getSystemInfoSync === "function") {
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

function resolveCurrentTheme() {
  try {
    if (typeof getApp === "function") {
      const app = getApp();
      if (app && typeof app.getTheme === "function") {
        return app.getTheme();
      }
    }
  } catch {
    // Ignore early getApp calls before App initialization.
  }

  try {
    if (typeof wx !== "undefined" && typeof wx.getStorageSync === "function") {
      const saved = wx.getStorageSync(THEME_STORAGE_KEY);
      if (saved === "light" || saved === "dark") {
        return saved;
      }
    }
  } catch {
    // Ignore storage read failures.
  }

  return detectSystemTheme();
}

function getPageBgColor(theme) {
  return theme === "dark" ? DARK_PAGE_BG : LIGHT_PAGE_BG;
}

function getThemeState(themeOverride) {
  const theme = (themeOverride === "dark" || themeOverride === "light")
    ? themeOverride
    : resolveCurrentTheme();
  return {
    theme,
    themeClass: `theme-${theme}`,
    pageBgColor: getPageBgColor(theme)
  };
}

module.exports = {
  THEME_STORAGE_KEY,
  LIGHT_PAGE_BG,
  DARK_PAGE_BG,
  detectSystemTheme,
  resolveCurrentTheme,
  getPageBgColor,
  getThemeState
};
