const {
  fetchPlaceDetail,
  submitPlaceReport
} = require("../../services/places");

const {
  isFavorite,
  toggleFavorite
} = require("../../services/favorites");

const {
  toWeChatMapCoords,
  copyGoogleMapsLink,
  openNavigationMenu
} = require("../../services/geo");

const {
  triggerDeviceLocate
} = require("../../services/hardware");

const {
  getMessages,
  getReportTypes
} = require("../../services/i18n");

const {
  getThemeState
} = require("../../services/theme");

function buildAltNameLine(place, lang) {
  if (!place) return "";
  const candidates = lang === "en"
    ? [place.nameZh, place.namePt]
    : (lang === "pt" ? [place.nameZh, place.nameEn] : [place.nameEn, place.namePt]);
  const unique = [];
  for (const name of candidates) {
    if (name && name !== place.name && !unique.includes(name)) {
      unique.push(name);
    }
  }
  return unique.join(" · ");
}

Page({
  data: {
    ...getThemeState(),
    lang: "zh",
    t: getMessages("zh"),
    placeId: "",
    isDemoHint: false,
    place: null,
    altNameLine: "",
    hasPlace: false,
    isFavorited: false,
    mapCoords: null,
    hasMapCoords: false,
    detailMarkers: [],
    hoursExpanded: false,
    loading: true,
    errorMessage: "",
    isNotFound: false,
    reportTypes: getReportTypes("zh"),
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
    const lang = app && typeof app.getLang === "function" ? app.getLang() : "zh";
    const t = getMessages(lang);
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar();
    }
    wx.setNavigationBarTitle({ title: t.navDetail });

    const placeId = options && options.id ? decodeURIComponent(options.id) : "";
    const isDemoHint = Boolean(options && options.demo === "1");

    if (!placeId) {
      this.setData({
        ...getThemeState(theme),
        lang,
        t,
        reportTypes: getReportTypes(lang),
        loading: false,
        hasPlace: false,
        isNotFound: true,
        errorMessage: t.detailNotFound
      });
      return;
    }

    this.setData({
      ...getThemeState(theme),
      lang,
      t,
      reportTypes: getReportTypes(lang),
      placeId,
      isDemoHint
    }, () => {
      this.loadPlace();
    });
  },

  onShow() {
    const app = getApp();
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    const lang = app && typeof app.getLang === "function" ? app.getLang() : "zh";
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar();
    }

    const langChanged = lang !== this.data.lang;
    const next = {
      ...getThemeState(theme),
      lang,
      t: getMessages(lang),
      reportTypes: getReportTypes(lang)
    };

    if (this.data.place && this.data.place.id) {
      next.isFavorited = isFavorite(this.data.place.id);
    }

    this.setData(next, () => {
      if (langChanged && this.data.placeId) {
        this.loadPlace();
      }
    });
  },

  async loadPlace() {
    const {
      placeId,
      isDemoHint,
      lang,
      t
    } = this.data;

    this.setData({
      loading: true,
      errorMessage: "",
      isNotFound: false
    });

    const result = await fetchPlaceDetail(placeId, { isDemoHint, lang });

    if (!result.ok) {
      const notFound = result.statusCode === 404 ||
        (result.error && result.error.code === "NOT_FOUND");

      this.setData({
        loading: false,
        hasPlace: false,
        place: null,
        altNameLine: "",
        mapCoords: null,
        hasMapCoords: false,
        detailMarkers: [],
        isNotFound: notFound,
        errorMessage: (result.error && result.error.message) ||
          (notFound ? t.detailNotFound : t.detailLoadFail)
      });
      return;
    }

    const mapCoords = toWeChatMapCoords(result.place);
    const detailMarkers = mapCoords
      ? [{
        id: 1,
        latitude: mapCoords.latitude,
        longitude: mapCoords.longitude,
        width: 28,
        height: 34,
        callout: {
          content: result.place.name || "",
          color: "#FFFFFF",
          fontSize: 12,
          borderRadius: 12,
          bgColor: "#1E4D7B",
          padding: 6,
          display: "ALWAYS"
        }
      }]
      : [];

    this._detailMapCtx = null;

    this.setData({
      loading: false,
      hasPlace: true,
      place: result.place,
      altNameLine: buildAltNameLine(result.place, lang),
      isFavorited: isFavorite(result.place.id),
      mapCoords,
      hasMapCoords: Boolean(mapCoords),
      detailMarkers,
      hoursExpanded: false,
      errorMessage: "",
      isNotFound: false
    }, () => {
      if (mapCoords) {
        this._detailMapCtx = wx.createMapContext("detail-map", this);
      }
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

    const copiedAddrTitle = this.data.t.toastCopiedAddress;
    wx.setClipboardData({
      data: address,
      success() {
        wx.showToast({
          title: copiedAddrTitle,
          icon: "none"
        });
      }
    });
  },

  onCopyOfficialWebsite() {
    const url = this.data.place && this.data.place.officialWebsite && this.data.place.officialWebsite.url;
    if (!url) {
      return;
    }

    const copiedTitle = this.data.t.toastCopiedWebsite;
    wx.setClipboardData({
      data: url,
      success() {
        wx.showToast({
          title: copiedTitle,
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

    const copiedUrlTitle = this.data.t.toastCopiedUrl;
    wx.setClipboardData({
      data: url,
      success() {
        wx.showToast({
          title: copiedUrlTitle,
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
      title: res.saved ? this.data.t.toastFavAdded : this.data.t.toastFavRemoved,
      icon: "none"
    });
  },

  getDetailMapContext() {
    if (!this._detailMapCtx && this.data.hasMapCoords) {
      this._detailMapCtx = wx.createMapContext("detail-map", this);
    }
    return this._detailMapCtx;
  },

  onOpenNativeMapApp() {
    this.onOpenMapLocation();
  },

  onCopyGoogleMapsUrl() {
    const { place, mapCoords, t } = this.data;
    if (!place || !mapCoords) {
      return;
    }

    copyGoogleMapsLink(place, mapCoords, t);
  },

  onOpenMapLocation() {
    const { place, mapCoords, t } = this.data;
    if (!place || !mapCoords) {
      return;
    }

    openNavigationMenu({
      mapCtx: this.getDetailMapContext(),
      mapCoords,
      place,
      messages: t
    });
  },

  onAskAiAboutPlace() {
    const place = this.data.place;
    if (!place) {
      return;
    }

    const lang = this.data.lang;
    const query = lang === "en"
      ? `What are the address and opening hours of ${place.name}?`
      : (lang === "pt"
        ? `Qual é a morada e o horário de ${place.name}?`
        : `請問${place.name}的地址同開放時間係點？`);
    const app = getApp();
    if (app && typeof app.setPendingAiQuery === "function") {
      app.setPendingAiQuery(query);
    }
    wx.switchTab({
      url: "/pages/assistant/assistant"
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
        reportError: this.data.t.reportDescTooShort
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
      title: this.data.t.reportToastOk,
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

    if (!telemetry.isOnline) {
      this.setData({
        locateFeedback: ""
      });
      wx.showToast({
        title: this.data.t.hwLocateOffline,
        icon: "none"
      });
      return;
    }

    this.setData({
      locatingDevice: true,
      locateFeedback: ""
    });

    const res = await triggerDeviceLocate(telemetry.deviceId);
    if (!res.ok) {
      const isOffline = Boolean(res.error && res.error.code === "DEVICE_OFFLINE");
      this.setData({
        locatingDevice: false
      });
      wx.showToast({
        title: isOffline
          ? this.data.t.hwLocateOffline
          : (res.error && res.error.message) || "發送亮燈指令失敗",
        icon: "none"
      });
      return;
    }

    this.setData({
      locatingDevice: false,
      locateFeedback: this.data.t.hwLocateSentMsg
    });

    wx.showToast({
      title: this.data.t.hwLocateSentToast,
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
