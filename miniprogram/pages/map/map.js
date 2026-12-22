const {
  fetchPlaces
} = require("../../services/places");

const {
  toWeChatMapCoords,
  openNavigationMenu
} = require("../../services/geo");

const {
  isFavorite,
  listFavorites,
  toggleFavorite
} = require("../../services/favorites");

const {
  getMessages
} = require("../../services/i18n");

const MACAU_DEFAULT_CENTER = {
  latitude: 22.172,
  longitude: 113.553,
  scale: 12
};

const PIN_LABEL_MIN_SCALE = 14;

Page({
  data: {
    theme: "light",
    themeClass: "theme-light",
    lang: "zh",
    t: getMessages("zh"),
    audience: "all",
    centerLat: MACAU_DEFAULT_CENTER.latitude,
    centerLng: MACAU_DEFAULT_CENTER.longitude,
    scale: MACAU_DEFAULT_CENTER.scale,
    markers: [],
    mappedPlaces: [],
    unmappedPlaces: [],
    showUnmappedList: false,
    selectedPlace: null,
    selectedIsFavorited: false,
    favoriteCount: 0,
    loading: true,
    errorMessage: ""
  },

  onLoad(options) {
    this._requestSeq = 0;
    this._lastMarkerSelectAt = 0;
    this._animTimer = null;
    this._animSeq = 0;
    this._isAnimating = false;
    this._showPinLabels = false;
    this._mapCtx = null;
    this._camera = {
      latitude: MACAU_DEFAULT_CENTER.latitude,
      longitude: MACAU_DEFAULT_CENTER.longitude,
      scale: MACAU_DEFAULT_CENTER.scale
    };
    this._platform = "";
    try {
      const info = typeof wx.getDeviceInfo === "function"
        ? wx.getDeviceInfo()
        : wx.getSystemInfoSync();
      this._platform = (info && info.platform) || "";
    } catch (e) {
      this._platform = "";
    }

    const app = getApp();
    const fallbackMode = app && typeof app.getMode === "function" ? app.getMode() : "all";
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    const lang = app && typeof app.getLang === "function" ? app.getLang() : "zh";
    const t = getMessages(lang);
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar();
    }
    wx.setNavigationBarTitle({ title: t.navMap });
    const requested = options && options.mode;
    const audience = requested === "tourist" || requested === "resident" || requested === "all"
      ? requested
      : fallbackMode;

    this.setData({
      theme,
      themeClass: `theme-${theme}`,
      lang,
      t,
      audience,
      favoriteCount: listFavorites().length
    }, () => {
      this.loadMapPlaces();
    });
  },

  onReady() {
    this._mapCtx = wx.createMapContext("macau-map", this);
  },

  onUnload() {
    this.stopCameraAnimation();
  },

  onShow() {
    const app = getApp();
    const theme = app && typeof app.getTheme === "function" ? app.getTheme() : "light";
    const lang = app && typeof app.getLang === "function" ? app.getLang() : "zh";
    const t = getMessages(lang);
    if (app && typeof app.syncNavigationBar === "function") {
      app.syncNavigationBar();
    }
    wx.setNavigationBarTitle({ title: t.navMap });
    const favorites = listFavorites();
    const langChanged = lang !== this.data.lang;
    const themeChanged = theme !== this.data.theme;
    this.setData({
      theme,
      themeClass: `theme-${theme}`,
      lang,
      t,
      favoriteCount: favorites.length,
      selectedIsFavorited: this.data.selectedPlace
        ? isFavorite(this.data.selectedPlace.id)
        : false
    }, () => {
      if (langChanged) {
        this.loadMapPlaces();
      } else if (themeChanged && this._showPinLabels && this.data.mappedPlaces.length > 0) {
        const activeId = this.data.selectedPlace ? this.data.selectedPlace.markerId : -1;
        this.setData({
          markers: this.buildMarkers(this.data.mappedPlaces, activeId)
        });
      }
    });
  },

  onAudienceChange(e) {
    const audience = e.currentTarget.dataset.audience;

    if (
      (audience !== "all" && audience !== "tourist" && audience !== "resident") ||
      audience === this.data.audience
    ) {
      return;
    }

    if (audience === "tourist" || audience === "resident") {
      const app = getApp();
      if (app && typeof app.setMode === "function") {
        app.setMode(audience);
      }
    }

    this.setData({
      audience,
      showUnmappedList: false
    }, () => {
      this.loadMapPlaces();
    });
  },

  onToggleUnmapped() {
    this.setData({
      showUnmappedList: !this.data.showUnmappedList
    });
  },

  onRetryTap() {
    this.loadMapPlaces();
  },

  async loadMapPlaces() {
    const seq = (this._requestSeq || 0) + 1;
    this._requestSeq = seq;

    this.setData({
      loading: true,
      errorMessage: ""
    });

    const result = await fetchPlaces({
      audience: this.data.audience,
      lang: this.data.lang,
      limit: 100,
      allowEmptyDbDemoFallback: false
    });

    if (seq !== this._requestSeq) {
      return;
    }

    if (!result.ok) {
      this.setData({
        loading: false,
        errorMessage: (result.error && result.error.message) || "暫時無法載入地圖資料，請稍後重試。",
        markers: [],
        mappedPlaces: [],
        unmappedPlaces: [],
        selectedPlace: null,
        selectedIsFavorited: false
      });
      return;
    }

    const mappedPlaces = [];
    const unmappedPlaces = [];

    result.items.forEach(item => {
      const mapCoords = toWeChatMapCoords(item);
      if (mapCoords) {
        mappedPlaces.push({
          ...item,
          markerId: mappedPlaces.length + 1,
          mapLatitude: mapCoords.latitude,
          mapLongitude: mapCoords.longitude
        });
      } else {
        unmappedPlaces.push(item);
      }
    });

    this.stopCameraAnimation();
    this._showPinLabels = MACAU_DEFAULT_CENTER.scale >= PIN_LABEL_MIN_SCALE;
    this._camera = {
      latitude: MACAU_DEFAULT_CENTER.latitude,
      longitude: MACAU_DEFAULT_CENTER.longitude,
      scale: MACAU_DEFAULT_CENTER.scale
    };

    const markers = this.buildMarkers(mappedPlaces, -1);

    this.setData({
      loading: false,
      errorMessage: "",
      mappedPlaces,
      unmappedPlaces,
      markers,
      selectedPlace: null,
      selectedIsFavorited: false,
      centerLat: MACAU_DEFAULT_CENTER.latitude,
      centerLng: MACAU_DEFAULT_CENTER.longitude,
      scale: MACAU_DEFAULT_CENTER.scale
    });
  },

  stopCameraAnimation() {
    this._animSeq = (this._animSeq || 0) + 1;
    if (this._animTimer) {
      clearTimeout(this._animTimer);
      this._animTimer = null;
    }
    this._isAnimating = false;
  },

  readLiveCamera() {
    return new Promise(resolve => {
      if (!this._mapCtx) {
        resolve({ ...this._camera });
        return;
      }

      const result = { ...this._camera };
      let pending = 0;
      let settled = false;

      const finish = () => {
        if (!settled) {
          settled = true;
          clearTimeout(fallbackTimer);
          resolve(result);
        }
      };

      const doneOne = () => {
        pending -= 1;
        if (pending <= 0) {
          finish();
        }
      };

      const fallbackTimer = setTimeout(finish, 120);

      if (typeof this._mapCtx.getCenterLocation === "function") {
        pending += 1;
        this._mapCtx.getCenterLocation({
          success: res => {
            if (typeof res.latitude === "number" && typeof res.longitude === "number") {
              result.latitude = res.latitude;
              result.longitude = res.longitude;
            }
          },
          complete: doneOne
        });
      }

      if (typeof this._mapCtx.getScale === "function") {
        pending += 1;
        this._mapCtx.getScale({
          success: res => {
            if (typeof res.scale === "number" && res.scale >= 3 && res.scale <= 20) {
              result.scale = res.scale;
            }
          },
          complete: doneOne
        });
      }

      if (pending === 0) {
        finish();
      }
    });
  },

  onRegionChange(e) {
    const causedBy = e && e.causedBy;
    const isUserGesture = causedBy === "drag" || causedBy === "scale";
    if (!isUserGesture) {
      return;
    }

    if (e.type === "begin") {
      this.stopCameraAnimation();
      return;
    }

    if (e.type === "end" && !this._isAnimating) {
      const detail = e.detail || {};
      if (detail.centerLocation && typeof detail.centerLocation.latitude === "number" && typeof detail.centerLocation.longitude === "number") {
        this._camera.latitude = detail.centerLocation.latitude;
        this._camera.longitude = detail.centerLocation.longitude;
      }
      if (typeof detail.scale === "number" && detail.scale >= 3 && detail.scale <= 20) {
        this._camera.scale = detail.scale;
        this.syncPinLabelsForScale(detail.scale);
      }

      this.readLiveCamera().then(cam => {
        if (!this._isAnimating) {
          this._camera = cam;
          this.syncPinLabelsForScale(cam.scale);
        }
      });
    }
  },

  syncPinLabelsForScale(scale) {
    if (typeof scale !== "number" || !this.data.mappedPlaces || this.data.mappedPlaces.length === 0) {
      return;
    }

    const shouldShow = scale >= PIN_LABEL_MIN_SCALE;
    if (shouldShow === Boolean(this._showPinLabels)) {
      return;
    }

    this._showPinLabels = shouldShow;
    const activeId = this.data.selectedPlace ? this.data.selectedPlace.markerId : -1;
    this.setData({
      markers: this.buildMarkers(this.data.mappedPlaces, activeId)
    });
  },

  runJsCameraGlide(targetLat, targetLng, targetScale, animId) {
    this._isAnimating = true;

    const startLat = this._camera.latitude;
    const startLng = this._camera.longitude;
    const startScale = this._camera.scale;
    const shouldAnimateScale = Math.abs(targetScale - startScale) > 0.02;
    const totalSteps = 28;
    const stepMs = 25;
    let step = 0;

    const tick = () => {
      if (animId !== this._animSeq) {
        return;
      }

      step += 1;
      const t = Math.min(1, step / totalSteps);
      // Ease-in-out cubic: accelerate first, then smoothly decelerate.
      const eased = t < 0.5
        ? 4 * t * t * t
        : 1 - Math.pow(-2 * t + 2, 3) / 2;

      const nextLat = step === totalSteps ? targetLat : startLat + (targetLat - startLat) * eased;
      const nextLng = step === totalSteps ? targetLng : startLng + (targetLng - startLng) * eased;
      const payload = {
        centerLat: nextLat,
        centerLng: nextLng
      };

      if (shouldAnimateScale) {
        const nextScale = step === totalSteps
          ? targetScale
          : Math.round((startScale + (targetScale - startScale) * eased) * 100) / 100;
        this._camera.scale = nextScale;
        payload.scale = nextScale;
      }

      this._camera.latitude = nextLat;
      this._camera.longitude = nextLng;
      this.setData(payload);

      if (step < totalSteps) {
        this._animTimer = setTimeout(tick, stepMs);
      } else {
        this._animTimer = null;
        this._isAnimating = false;
        this.syncPinLabelsForScale(this._camera.scale);
      }
    };

    this._animTimer = setTimeout(tick, 16);
  },

  async animateMapTo(targetLat, targetLng, targetScale) {
    const wasAnimating = this._isAnimating;
    this.stopCameraAnimation();
    const animId = this._animSeq;

    if (!wasAnimating) {
      const liveCam = await this.readLiveCamera();
      if (animId !== this._animSeq) {
        return;
      }
      this._camera = liveCam;
    }

    this.runJsCameraGlide(targetLat, targetLng, targetScale, animId);
  },

  buildMarkers(mappedPlaces, activeMarkerId) {
    const showLabels = Boolean(this._showPinLabels);
    const isDark = this.data.theme === "dark";

    return mappedPlaces.map(place => {
      const isSelected = place.markerId === activeMarkerId;
      const marker = {
        id: place.markerId,
        latitude: place.mapLatitude,
        longitude: place.mapLongitude,
        title: place.name,
        width: isSelected ? 34 : 24,
        height: isSelected ? 34 : 24,
        callout: {
          content: `${place.symbol} ${place.name}`,
          color: isSelected ? "#FFFFFF" : "#1B2838",
          fontSize: 12,
          borderRadius: 14,
          bgColor: isSelected ? "#1E4D7B" : "#FFFFFF",
          padding: 7,
          display: isSelected ? "ALWAYS" : "BYCLICK",
          borderWidth: 1,
          borderColor: isSelected ? "#1E4D7B" : "#D6E0EB"
        }
      };

      if (showLabels && !isSelected) {
        marker.label = {
          content: place.name,
          color: isDark ? "#EEF3F8" : "#1B2838",
          fontSize: 11,
          anchorX: 16,
          anchorY: -20,
          borderRadius: 10,
          bgColor: isDark ? "#162231" : "#FFFFFF",
          borderWidth: 1,
          borderColor: isDark ? "#2E445D" : "#D6E0EB",
          padding: 4,
          textAlign: "left"
        };
      }

      return marker;
    });
  },

  clearSelection() {
    if (!this.data.selectedPlace) {
      return;
    }

    const markers = this.buildMarkers(this.data.mappedPlaces, -1);
    this.setData({
      selectedPlace: null,
      selectedIsFavorited: false,
      markers
    });
  },

  onMapTap() {
    // WeChat <map> often fires bindtap immediately after bindmarkertap/bindcallouttap.
    if (Date.now() - (this._lastMarkerSelectAt || 0) < 450) {
      return;
    }
    this.clearSelection();
  },

  onCloseSheet() {
    this.clearSelection();
  },

  selectMarkerById(markerId, options) {
    const allowToggle = Boolean(options && options.allowToggle);
    const place = this.data.mappedPlaces.find(item => item.markerId === markerId);
    if (!place) {
      return;
    }

    this._lastMarkerSelectAt = Date.now();

    if (allowToggle && this.data.selectedPlace && this.data.selectedPlace.markerId === markerId) {
      this.clearSelection();
      return;
    }

    const markers = this.buildMarkers(this.data.mappedPlaces, place.markerId);
    this.setData({
      selectedPlace: place,
      selectedIsFavorited: isFavorite(place.id),
      markers
    });

    this.animateMapTo(place.mapLatitude, place.mapLongitude, 15);
  },

  onMarkerTap(e) {
    const markerId = Number(e.detail && e.detail.markerId);
    this.selectMarkerById(markerId, { allowToggle: false });
  },

  onCalloutTap(e) {
    const markerId = Number(e.detail && e.detail.markerId);
    this.selectMarkerById(markerId, { allowToggle: false });
  },

  onChipTap(e) {
    const markerId = Number(e.currentTarget.dataset.markerId);
    this.selectMarkerById(markerId, { allowToggle: true });
  },

  onToggleSelectedFavorite() {
    const place = this.data.selectedPlace;
    if (!place) {
      return;
    }

    const res = toggleFavorite(place);
    this.setData({
      selectedIsFavorited: res.saved,
      favoriteCount: res.items.length
    });

    wx.showToast({
      title: res.saved ? this.data.t.toastFavAdded : this.data.t.toastFavRemoved,
      icon: "none"
    });
  },

  onOpenDetailTap(e) {
    const id = e.currentTarget.dataset.id || (this.data.selectedPlace && this.data.selectedPlace.id);
    if (!id) {
      return;
    }

    wx.navigateTo({
      url: `/pages/detail/detail?id=${encodeURIComponent(id)}`
    });
  },

  onNavigateTap() {
    const place = this.data.selectedPlace;
    if (!place || !place.mapLatitude || !place.mapLongitude) {
      return;
    }

    if (!this._mapCtx) {
      this._mapCtx = wx.createMapContext("macau-map", this);
    }

    openNavigationMenu({
      mapCtx: this._mapCtx,
      mapCoords: {
        latitude: place.mapLatitude,
        longitude: place.mapLongitude
      },
      place,
      messages: this.data.t
    });
  }
});
