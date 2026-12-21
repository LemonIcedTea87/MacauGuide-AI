const {
  fetchPlaceDetail,
  submitPlaceReport
} = require("../../services/places");

const {
  isFavorite,
  toggleFavorite
} = require("../../services/favorites");

const {
  toWeChatMapCoords
} = require("../../services/geo");

const {
  triggerDeviceLocate
} = require("../../services/hardware");

const REPORT_TYPES = [
  { id: "outdated_hours", label: "開放時間有變" },
  { id: "wrong_address", label: "地址有誤" },
  { id: "relocated", label: "已搬遷／結業" },
  { id: "facility_update", label: "設施資訊補充" },
  { id: "other", label: "其他勘誤" }
];

Page({
  data: {
    theme: "light",
    themeClass: "theme-light",
    placeId: "",
    isDemoHint: false,
    place: null,
    hasPlace: false,
    isFavorited: false,
    mapCoords: null,
    hasMapCoords: false,
    hoursExpanded: false,
    loading: true,
    errorMessage: "",
    isNotFound: false,
    reportTypes: REPORT_TYPES,
    reportDrawerOpen: false,
    selectedReportType: "outdated_hours",
    reportDescription: "",
    reportSourceUrl: "",
    reportSubmitting: false,
    reportSubmitted: false,
    reportError: "",
    locatingDevice: false,
    locateFeedback: ""
  },

  onLoad(options) {
    const app = getApp();
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar();
    }

    const placeId = options && options.id ? decodeURIComponent(options.id) : "";
    const isDemoHint = Boolean(options && options.demo === "1");

    if (!placeId) {
      this.setData({
        theme,
        themeClass: `theme-${theme}`,
        loading: false,
        hasPlace: false,
        isNotFound: true,
        errorMessage: "缺少地點編號，請返回上一頁重新選擇。"
      });
      return;
    }

    this.setData({
      theme,
      themeClass: `theme-${theme}`,
      placeId,
      isDemoHint
    }, () => {
      this.loadPlace();
    });
  },

  onShow() {
    const app = getApp();
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar();
    }

    const next = {
      theme,
      themeClass: `theme-${theme}`
    };

    if (this.data.place && this.data.place.id) {
      next.isFavorited = isFavorite(this.data.place.id);
    }

    this.setData(next);
  },

  async loadPlace() {
    const {
      placeId,
      isDemoHint
    } = this.data;

    this.setData({
      loading: true,
      errorMessage: "",
      isNotFound: false
    });

    const result = await fetchPlaceDetail(placeId, { isDemoHint });

    if (!result.ok) {
      const notFound = result.statusCode === 404 ||
        (result.error && result.error.code === "NOT_FOUND");

      this.setData({
        loading: false,
        hasPlace: false,
        place: null,
        mapCoords: null,
        hasMapCoords: false,
        isNotFound: notFound,
        errorMessage: (result.error && result.error.message) ||
          (notFound ? "找不到這筆地點資料。" : "暫時無法取得地點詳情，請稍後重試。")
      });
      return;
    }

    const mapCoords = toWeChatMapCoords(result.place);

    this.setData({
      loading: false,
      hasPlace: true,
      place: result.place,
      isFavorited: isFavorite(result.place.id),
      mapCoords,
      hasMapCoords: Boolean(mapCoords),
      hoursExpanded: false,
      errorMessage: "",
      isNotFound: false
    });

    if (result.place && result.place.name) {
      wx.setNavigationBarTitle({
        title: result.place.name
      });
    }
  },

  onToggleHours() {
    this.setData({
      hoursExpanded: !this.data.hoursExpanded
    });
  },

  onPreviewImage() {
    const url = this.data.place && this.data.place.imageUrl;
    if (!url) {
      return;
    }

    wx.previewImage({
      current: url,
      urls: [url]
    });
  },

  onHeroImageError() {
    if (!this.data.place) {
      return;
    }

    this.setData({
      "place.imageUrl": ""
    });
  },

  onCopyAddress() {
    const address = this.data.place && this.data.place.address;
    if (!address) {
      return;
    }

    wx.setClipboardData({
      data: address,
      success() {
        wx.showToast({
          title: "已複製地址",
          icon: "none"
        });
      }
    });
  },

  onCopySourceUrl(e) {
    const url = e.currentTarget.dataset.url;
    if (!url) {
      return;
    }

    wx.setClipboardData({
      data: url,
      success() {
        wx.showToast({
          title: "已複製官方來源網址",
          icon: "none"
        });
      }
    });
  },

  onToggleFavorite() {
    if (!this.data.place) {
      return;
    }

    const res = toggleFavorite(this.data.place);
    this.setData({
      isFavorited: res.saved
    });

    wx.showToast({
      title: res.saved ? "已加入收藏" : "已取消收藏",
      icon: "none"
    });
  },

  onOpenMapLocation() {
    const { place, mapCoords } = this.data;
    if (!place || !mapCoords) {
      return;
    }

    wx.openLocation({
      latitude: mapCoords.latitude,
      longitude: mapCoords.longitude,
      name: place.name,
      address: place.address || place.district || "澳門",
      scale: 16
    });
  },

  onAskAiAboutPlace() {
    const place = this.data.place;
    if (!place) {
      return;
    }

    const query = `請問${place.name}的地址同開放時間係點？`;
    wx.redirectTo({
      url: `/pages/assistant/assistant?mode=${encodeURIComponent(place.audience === "resident" ? "resident" : "tourist")}&q=${encodeURIComponent(query)}`
    });
  },

  onToggleReportDrawer() {
    this.setData({
      reportDrawerOpen: !this.data.reportDrawerOpen,
      reportError: ""
    });
  },

  onSelectReportType(e) {
    const type = e.currentTarget.dataset.type;
    if (!type) {
      return;
    }

    this.setData({
      selectedReportType: type,
      reportError: ""
    });
  },

  onReportDescInput(e) {
    this.setData({
      reportDescription: e.detail.value,
      reportError: ""
    });
  },

  onReportSourceInput(e) {
    this.setData({
      reportSourceUrl: e.detail.value,
      reportError: ""
    });
  },

  async onSubmitReport() {
    if (this.data.reportSubmitting || !this.data.place || this.data.place.isDemo) {
      return;
    }

    const description = String(this.data.reportDescription || "").trim();
    if (description.length < 4) {
      this.setData({
        reportError: "請輸入至少 4 個字的具體說明（例如最新開放時間或搬遷情況）。"
      });
      return;
    }

    this.setData({
      reportSubmitting: true,
      reportError: ""
    });

    const res = await submitPlaceReport({
      placeId: this.data.place.id,
      reportType: this.data.selectedReportType,
      description,
      suggestedSourceUrl: this.data.reportSourceUrl
    });

    if (!res.ok) {
      this.setData({
        reportSubmitting: false,
        reportError: (res.error && res.error.message) || "提交失敗，請稍後再試。"
      });
      return;
    }

    this.setData({
      reportSubmitting: false,
      reportSubmitted: true,
      reportDrawerOpen: false,
      reportDescription: "",
      reportSourceUrl: "",
      reportError: ""
    });

    wx.showToast({
      title: "感謝回報，已送交核查",
      icon: "none"
    });
  },

  onRetryTap() {
    this.loadPlace();
  },

  onRefreshTelemetry() {
    this.loadPlace();
  },

  async onLocateHardwareNode() {
    const telemetry = this.data.place && this.data.place.liveTelemetry;
    if (!telemetry || !telemetry.deviceId || this.data.locatingDevice) {
      return;
    }

    this.setData({
      locatingDevice: true,
      locateFeedback: ""
    });

    const res = await triggerDeviceLocate(telemetry.deviceId);
    if (!res.ok) {
      this.setData({
        locatingDevice: false
      });
      wx.showToast({
        title: (res.error && res.error.message) || "發送亮燈指令失敗",
        icon: "none"
      });
      return;
    }

    this.setData({
      locatingDevice: false,
      locateFeedback: "已向現場 ESP32 發送藍燈閃爍定位指令（持續 20 秒）"
    });

    wx.showToast({
      title: "已觸發現場節點藍燈閃爍",
      icon: "none"
    });
  },

  onBackTap() {
    const pages = getCurrentPages();

    if (pages.length > 1) {
      wx.navigateBack();
      return;
    }

    wx.reLaunch({
      url: "/pages/index/index"
    });
  }
});
