const MODE_STORAGE_KEY = "macauguide_mode_v1";

App({
  globalData: {
    mode: "tourist"
  },

  onLaunch() {
    try {
      const savedMode = wx.getStorageSync(MODE_STORAGE_KEY);
      if (savedMode === "tourist" || savedMode === "resident") {
        this.globalData.mode = savedMode;
      }
    } catch {
      // Ignore storage read failures in restricted environments.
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
  }
});
