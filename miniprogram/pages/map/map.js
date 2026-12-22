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

const {
  computePinLabelLayout,
  computeActiveCalloutPlacement,
  estimateRegionForCenter,
  estimateLabelSize,
  areLayoutsEqual,
  calibrateScaleModel,
  derivePropScale
} = require("../../services/map-labels");

const MACAU_DEFAULT_CENTER = {
  latitude: 22.172,
  longitude: 113.553,
  scale: 12
};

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
    this._lastMapTapAt = 0;
    this._lastRegionChangeAt = 0;
    this._lastGlideEndAt = 0;
    this._activeCalloutPlacement = null;
    this._animTimer = null;
    this._postGlideTimer = null;
    this._calibrationTimer = null;
    this._animSeq = 0;
    this._isAnimating = false;
    this._isUserGesturing = false;
    this._hasManualCameraChange = false;
    this._scaleCalibration = null;
    this._pendingCalibrationPropScale = MACAU_DEFAULT_CENTER.scale;
    this._blankTapTimer = null;
    this._gestureGuardTimer = null;
    this._stageTouch = null;
    this._labelPlacements = {};
    this._targetLabelPlacements = {};
    this._activeCalloutPlacement = null;
    this._labelFadeDirty = false;
    this._labelAnimTimer = null;
    this._labelAnimSeq = 0;
    this._regionSyncTimers = [];
    this._devtoolsZoomWatcher = null;
    this._mapCtx = null;
    this._region = null;
    this._viewport = { width: 375, height: 640 };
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
      const win = typeof wx.getWindowInfo === "function"
        ? wx.getWindowInfo()
        : wx.getSystemInfoSync();
      if (win && win.windowWidth > 0 && win.windowHeight > 0) {
        this._viewport = {
          width: win.windowWidth,
          height: Math.max(300, win.windowHeight - 56)
        };
      }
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
    const scheduleInitialCalibration = () => {
      if (this._calibrationTimer) {
        clearTimeout(this._calibrationTimer);
      }
      this._calibrationTimer = setTimeout(() => {
        this._calibrationTimer = null;
        if (!this._isAnimating && !this._isUserGesturing && !this._hasManualCameraChange && this._pendingCalibrationPropScale !== null) {
          this.calibrateCameraScale(this._pendingCalibrationPropScale);
        }
      }, 150);
    };

    try {
      wx.createSelectorQuery()
        .in(this)
        .select("#macau-map")
        .boundingClientRect(rect => {
          if (rect && rect.width > 0 && rect.height > 0) {
            this._viewport = { width: rect.width, height: rect.height };
          }
          scheduleInitialCalibration();
        })
        .exec();
    } catch (e) {
      scheduleInitialCalibration();
    }
  },

  onHide() {
    this.stopDevtoolsZoomWatcher();
    this.clearBlankTapTimer();
    this.clearGestureGuard();
    this._isUserGesturing = false;
  },

  onUnload() {
    this.stopCameraAnimation();
    this.stopLabelAnimation();
    this.clearRegionSyncTimers();
    this.clearBlankTapTimer();
    this.clearGestureGuard();
    if (this._calibrationTimer) {
      clearTimeout(this._calibrationTimer);
      this._calibrationTimer = null;
    }
    this.stopDevtoolsZoomWatcher();
  },

  startDevtoolsZoomWatcher() {
    if (this._platform !== "devtools" || this._devtoolsZoomWatcher) {
      return;
    }
    // WeChat DevTools mouse-wheel zoom on <map> often omits regionchange 'end' and touchend.
    this._devtoolsZoomWatcher = setInterval(() => {
      if (!this._isAnimating && !this._isUserGesturing && this.data.mappedPlaces && this.data.mappedPlaces.length > 0) {
        this.runLiveRegionCheck();
      }
    }, 700);
  },

  stopDevtoolsZoomWatcher() {
    if (this._devtoolsZoomWatcher) {
      clearInterval(this._devtoolsZoomWatcher);
      this._devtoolsZoomWatcher = null;
    }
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
      this.startDevtoolsZoomWatcher();
      if (langChanged) {
        this.loadMapPlaces();
      } else if (themeChanged && Object.keys(this._labelPlacements || {}).length > 0 && this.data.mappedPlaces.length > 0) {
        const activeId = this.data.selectedPlace ? this.data.selectedPlace.markerId : -1;
        this.setData({
          markers: this.buildMarkers(this.data.mappedPlaces, activeId, this.toOpacityMap(this._labelPlacements, 1))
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
    this.stopLabelAnimation();
    this.clearRegionSyncTimers();
    this._labelPlacements = {};
    this._targetLabelPlacements = {};
    this._activeCalloutPlacement = null;
    this._labelFadeDirty = false;
    this._hasManualCameraChange = false;
    this._pendingCalibrationPropScale = MACAU_DEFAULT_CENTER.scale;
    this._region = null;
    this._camera = {
      latitude: MACAU_DEFAULT_CENTER.latitude,
      longitude: MACAU_DEFAULT_CENTER.longitude,
      scale: MACAU_DEFAULT_CENTER.scale
    };

    const markers = this.buildMarkers(mappedPlaces, -1, {});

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
    }, () => {
      // Show non-colliding iconic landmark labels right away once the initial map region settles.
      this.clearRegionSyncTimers();
      this._regionSyncTimers = [
        setTimeout(() => this.runLiveRegionCheck(), 180),
        setTimeout(() => this.runLiveRegionCheck(), 520)
      ];
    });
  },

  stopCameraAnimation() {
    this._animSeq = (this._animSeq || 0) + 1;
    if (this._animTimer) {
      clearTimeout(this._animTimer);
      this._animTimer = null;
    }
    if (this._postGlideTimer) {
      clearTimeout(this._postGlideTimer);
      this._postGlideTimer = null;
    }
    this._isAnimating = false;
  },

  stopLabelAnimation() {
    this._labelAnimSeq = (this._labelAnimSeq || 0) + 1;
    if (this._labelAnimTimer) {
      clearTimeout(this._labelAnimTimer);
      this._labelAnimTimer = null;
      this._targetLabelPlacements = this._labelPlacements || {};
    }
  },

  clearRegionSyncTimers() {
    if (Array.isArray(this._regionSyncTimers)) {
      for (let i = 0; i < this._regionSyncTimers.length; i += 1) {
        clearTimeout(this._regionSyncTimers[i]);
      }
    }
    this._regionSyncTimers = [];
  },

  clearBlankTapTimer() {
    if (this._blankTapTimer) {
      clearTimeout(this._blankTapTimer);
      this._blankTapTimer = null;
    }
  },

  clearGestureGuard() {
    if (this._gestureGuardTimer) {
      clearTimeout(this._gestureGuardTimer);
      this._gestureGuardTimer = null;
    }
  },

  armGestureGuard() {
    this.clearGestureGuard();
    this._gestureGuardTimer = setTimeout(() => {
      this._gestureGuardTimer = null;
      this._isUserGesturing = false;
    }, 4000);
  },

  applyScaleCalibration(knownPropScale, region, rawScale) {
    const model = calibrateScaleModel(
      knownPropScale,
      region,
      this._viewport ? this._viewport.width : 0,
      rawScale
    );
    if (model) {
      this._scaleCalibration = {
        regionScaleConst: model.regionScaleConst !== null
          ? model.regionScaleConst
          : (this._scaleCalibration ? this._scaleCalibration.regionScaleConst : null),
        scaleOffset: model.hasRawOffset
          ? model.scaleOffset
          : (this._scaleCalibration ? this._scaleCalibration.scaleOffset : 0),
        hasRawOffset: model.hasRawOffset || Boolean(this._scaleCalibration && this._scaleCalibration.hasRawOffset)
      };
      if (model.regionScaleConst !== null) {
        this._pendingCalibrationPropScale = null;
      }
    }
  },

  calibrateCameraScale(knownPropScale) {
    this.readLiveCamera().then(cam => {
      if (
        this._isAnimating ||
        this._isUserGesturing ||
        this._pendingCalibrationPropScale !== knownPropScale
      ) {
        return;
      }
      this.applyScaleCalibration(knownPropScale, cam.region, cam.rawScale);
      if (cam.region) {
        this._region = cam.region;
      }
      this._camera = {
        latitude: cam.latitude,
        longitude: cam.longitude,
        scale: knownPropScale
      };
    });
  },

  runLiveRegionCheck() {
    if (this._isAnimating || this._isUserGesturing) {
      return;
    }
    this.readLiveCamera().then(cam => {
      if (this._isAnimating || this._isUserGesturing) {
        return;
      }
      if (this._pendingCalibrationPropScale !== null && !this._hasManualCameraChange) {
        const expectedScale = this._pendingCalibrationPropScale;
        this.applyScaleCalibration(expectedScale, cam.region, cam.rawScale);
        cam.scale = expectedScale;
      }
      this._camera = {
        latitude: cam.latitude,
        longitude: cam.longitude,
        scale: cam.scale
      };
      if (cam.region) {
        this._region = cam.region;
      }
      this.syncPinLabels(cam.scale, this._region);
    });
  },

  scheduleRegionSync(immediate, hasDirectRegion) {
    this.clearRegionSyncTimers();

    if (immediate) {
      if (hasDirectRegion && this._region) {
        // Zero-IPC fast path when regionchange end already delivered scale + region!
        this.syncPinLabels(this._camera.scale, this._region);
      } else {
        this.runLiveRegionCheck();
      }
    }
    // Single settle check after gesture inertia finishes to avoid redundant IPC calls.
    this._regionSyncTimers = [
      setTimeout(() => this.runLiveRegionCheck(), 260)
    ];
  },

  onMapStageTouchStart(e) {
    this.clearBlankTapTimer();
    const touches = (e && e.touches) || [];
    const first = touches[0];
    if (!first) {
      this._stageTouch = null;
      return;
    }

    if (touches.length > 1) {
      this._stageTouch = {
        x: first.clientX,
        y: first.clientY,
        time: Date.now(),
        multi: true
      };
      return;
    }

    this._stageTouch = {
      x: first.clientX,
      y: first.clientY,
      time: Date.now(),
      multi: false
    };
  },

  onMapStageTouchEnd(e) {
    const remainingTouches = (e && e.touches) || [];
    if (remainingTouches.length > 0) {
      if (this._stageTouch) {
        this._stageTouch.multi = true;
      }
      return;
    }

    this._isUserGesturing = false;
    this.clearGestureGuard();

    const start = this._stageTouch;
    this._stageTouch = null;
    const changed = (e && e.changedTouches && e.changedTouches[0]) || null;
    const now = Date.now();
    const dt = start ? now - start.time : 9999;
    const dist = start && changed
      ? Math.hypot((changed.clientX || 0) - (start.x || 0), (changed.clientY || 0) - (start.y || 0))
      : 9999;
    const isCleanTap = Boolean(start && !start.multi && dt < 320 && dist < 10);

    if (!isCleanTap) {
      if (!this._isAnimating) {
        this.scheduleRegionSync(false, false);
      }
      return;
    }

    // Fallback for iOS <map> where native annotation deselect or same-layer touch handling
    // can occasionally swallow <map bindtap> when tapping blank map space.
    if (this.data.selectedPlace) {
      const tapStartAt = start.time;
      this.clearBlankTapTimer();
      this._blankTapTimer = setTimeout(() => {
        this._blankTapTimer = null;
        if (!this.data.selectedPlace) {
          return;
        }
        if (
          (this._lastMarkerSelectAt || 0) >= tapStartAt - 40 ||
          (this._lastMapTapAt || 0) >= tapStartAt - 40 ||
          (this._lastRegionChangeAt || 0) >= tapStartAt - 40
        ) {
          return;
        }
        this.clearSelection();
      }, 200);
    }
  },

  toOpacityMap(layout, opacity) {
    const result = {};
    const keys = Object.keys(layout || {});
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      result[k] = { ...layout[k], opacity };
    }
    return result;
  },

  readLiveCamera() {
    return new Promise(resolve => {
      if (!this._mapCtx) {
        resolve({ ...this._camera, rawScale: null, region: this._region });
        return;
      }

      const result = {
        ...this._camera,
        rawScale: null,
        region: this._region
      };
      let pending = 0;
      let settled = false;

      const finish = () => {
        if (!settled) {
          settled = true;
          clearTimeout(fallbackTimer);
          result.scale = derivePropScale(
            result.region,
            this._viewport ? this._viewport.width : 0,
            result.rawScale,
            this._scaleCalibration,
            this._camera.scale
          );
          resolve(result);
        }
      };

      const doneOne = () => {
        pending -= 1;
        if (pending <= 0) {
          finish();
        }
      };

      const fallbackTimer = setTimeout(finish, 450);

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
              result.rawScale = res.scale;
            }
          },
          complete: doneOne
        });
      }

      if (typeof this._mapCtx.getRegion === "function") {
        pending += 1;
        this._mapCtx.getRegion({
          success: res => {
            if (res && res.southwest && res.northeast) {
              result.region = {
                southwest: res.southwest,
                northeast: res.northeast
              };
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
    const detail = (e && e.detail) || {};
    const evType = (e && e.type === "regionchange" && detail.type) || (e && e.type) || detail.type || "";
    const causedBy = (e && e.causedBy) || detail.causedBy || "";
    const isDevtools = this._platform === "devtools";

    if (evType === "begin") {
      // Programmatic setData updates emit causedBy="update" on mobile and causedBy=""
      // on PC DevTools. Only interrupt active camera glides / label fades on genuine
      // user gestures so programmatic animations never self-abort on PC DevTools.
      const isUserGesture = isDevtools
        ? (causedBy === "drag" || causedBy === "scale")
        : (causedBy === "drag" || causedBy === "scale" || causedBy === "gesture");

      if (isUserGesture) {
        this._hasManualCameraChange = true;
        this._pendingCalibrationPropScale = null;
        this._lastRegionChangeAt = Date.now();
        this.clearBlankTapTimer();
        if (!isDevtools) {
          this._isUserGesturing = true;
          this.armGestureGuard();
        }
        this.stopCameraAnimation();
        this.stopLabelAnimation();
        this.clearRegionSyncTimers();
      }
      return;
    }

    if (evType === "end") {
      this._isUserGesturing = false;
      this.clearGestureGuard();
      if (this._isAnimating) {
        return;
      }
      // Programmatic glide/setData updates run their own single post-glide label sync;
      // ignoring causedBy="update" and straggling post-glide end events prevents label flicker.
      if (causedBy === "update" || Date.now() - (this._lastGlideEndAt || 0) < 350) {
        return;
      }
      this._hasManualCameraChange = true;
      this._pendingCalibrationPropScale = null;
      this._lastRegionChangeAt = Date.now();
      this.clearBlankTapTimer();

      let hasDirectRegion = false;

      if (detail.centerLocation && typeof detail.centerLocation.latitude === "number" && typeof detail.centerLocation.longitude === "number") {
        this._camera.latitude = detail.centerLocation.latitude;
        this._camera.longitude = detail.centerLocation.longitude;
      }
      if (detail.region && detail.region.southwest && detail.region.northeast) {
        this._region = {
          southwest: detail.region.southwest,
          northeast: detail.region.northeast
        };
        hasDirectRegion = true;
      }
      const rawScale = typeof detail.scale === "number" && detail.scale >= 3 && detail.scale <= 20
        ? detail.scale
        : null;
      if (hasDirectRegion || rawScale !== null) {
        this._camera.scale = derivePropScale(
          this._region,
          this._viewport ? this._viewport.width : 0,
          rawScale,
          this._scaleCalibration,
          this._camera.scale
        );
      }

      this.scheduleRegionSync(true, hasDirectRegion);
    }
  },

  syncActiveCalloutPlacement(scale, region) {
    const activePlace = this.data.selectedPlace;
    if (!activePlace || !this.data.mappedPlaces || this.data.mappedPlaces.length === 0) {
      this._activeCalloutPlacement = null;
      return null;
    }

    const nextActive = computeActiveCalloutPlacement(this.data.mappedPlaces, activePlace, {
      scale,
      region: region || this._region,
      viewport: this._viewport,
      hasSheet: true
    });
    const prev = this._activeCalloutPlacement;
    this._activeCalloutPlacement = nextActive;

    const markers = this.data.markers || [];
    const idx = markers.findIndex(m => m.id === activePlace.markerId);
    if (
      idx >= 0 &&
      (!prev || prev.anchorX !== nextActive.anchorX || prev.anchorY !== nextActive.anchorY)
    ) {
      this.setData({
        [`markers[${idx}].customCallout`]: {
          display: "ALWAYS",
          anchorX: nextActive.anchorX,
          anchorY: nextActive.anchorY
        }
      });
    }
    return nextActive;
  },

  syncPinLabels(scale, region) {
    if (typeof scale !== "number" || !this.data.mappedPlaces || this.data.mappedPlaces.length === 0) {
      return;
    }

    const activeId = this.data.selectedPlace ? this.data.selectedPlace.markerId : -1;
    const activePlacement = activeId > 0 ? this.syncActiveCalloutPlacement(scale, region) : null;
    const prevRef = this._targetLabelPlacements || this._labelPlacements || {};
    const nextLayout = computePinLabelLayout(this.data.mappedPlaces, {
      scale,
      region: region || this._region,
      viewport: this._viewport,
      activeMarkerId: activeId,
      activePlacement,
      hasSheet: Boolean(this.data.selectedPlace),
      prevLayout: prevRef
    });

    // Compare against the in-flight target layout so follow-up settle checks
    // never restart an already-running fade animation — UNLESS a previous fade
    // was interrupted mid-way (_labelFadeDirty), in which case always reconcile
    // so no pill can ever remain stuck half-transparent.
    if (!this._labelFadeDirty && areLayoutsEqual(prevRef, nextLayout)) {
      return;
    }

    this.animatePinLabelsTo(nextLayout, activeId);
  },

  animatePinLabelsTo(nextLayout, activeMarkerId) {
    const prevLayout = this._labelPlacements || {};
    this.stopLabelAnimation();
    this._targetLabelPlacements = nextLayout;
    const animId = this._labelAnimSeq;
    const markers = this.data.markers || [];
    if (markers.length === 0) {
      this._labelPlacements = nextLayout;
      this._labelFadeDirty = false;
      return;
    }

    // Reconcile against each marker's ACTUAL current opacity & display state so
    // interrupted fades always finish cleanly to 1 or 0 (never stuck half-transparent).
    const entering = [];
    const exiting = [];

    for (let i = 0; i < markers.length; i += 1) {
      const m = markers[i];
      const id = m.id;
      if (id === activeMarkerId) {
        continue;
      }

      const key = String(id);
      const next = nextLayout[key];
      const prev = prevLayout[key];
      const currentOp = typeof m.calloutOpacity === "number" ? m.calloutOpacity : 0;
      const isShowing = Boolean(m.customCallout && m.customCallout.display === "ALWAYS");

      if (next) {
        const movedOrRenamed = !prev || prev.side !== next.side || prev.anchorX !== next.anchorX || prev.content !== next.content;
        if (!isShowing || movedOrRenamed || currentOp < 0.99) {
          entering.push({
            idx: i,
            placement: next,
            fromOp: isShowing && !movedOrRenamed ? currentOp : 0,
            needsAnchorUpdate: !isShowing || movedOrRenamed
          });
        }
      } else if (isShowing || currentOp > 0.01) {
        exiting.push({
          idx: i,
          fromOp: currentOp > 0.01 ? currentOp : 1
        });
      }
    }

    if (entering.length === 0 && exiting.length === 0) {
      this._labelPlacements = nextLayout;
      this._labelFadeDirty = false;
      return;
    }

    this._labelFadeDirty = true;
    const totalSteps = 4;
    const stepMs = 38;
    let step = 0;

    const tick = () => {
      if (animId !== this._labelAnimSeq) {
        return;
      }

      step += 1;
      const t = Math.min(1, step / totalSteps);
      const eased = 1 - Math.pow(1 - t, 2);
      const patch = {};

      if (step === 1) {
        for (let i = 0; i < entering.length; i += 1) {
          const { idx, placement, fromOp, needsAnchorUpdate } = entering[i];
          const nextOp = Number((fromOp + (1 - fromOp) * eased).toFixed(2));
          if (needsAnchorUpdate) {
            const w = placement.width || estimateLabelSize(placement.content, false).pillWidth;
            patch[`markers[${idx}].zIndex`] = 20;
            patch[`markers[${idx}].calloutText`] = placement.content;
            patch[`markers[${idx}].calloutWidth`] = w;
            patch[`markers[${idx}].customCallout`] = {
              display: "ALWAYS",
              anchorX: placement.anchorX,
              anchorY: placement.anchorY
            };
          }
          patch[`markers[${idx}].calloutOpacity`] = nextOp;
        }
        for (let i = 0; i < exiting.length; i += 1) {
          const { idx, fromOp } = exiting[i];
          patch[`markers[${idx}].calloutOpacity`] = Number((fromOp * (1 - eased)).toFixed(2));
        }
      } else if (step < totalSteps) {
        for (let i = 0; i < entering.length; i += 1) {
          const { idx, fromOp } = entering[i];
          patch[`markers[${idx}].calloutOpacity`] = Number((fromOp + (1 - fromOp) * eased).toFixed(2));
        }
        for (let i = 0; i < exiting.length; i += 1) {
          const { idx, fromOp } = exiting[i];
          patch[`markers[${idx}].calloutOpacity`] = Number((fromOp * (1 - eased)).toFixed(2));
        }
      } else {
        this._labelPlacements = nextLayout;
        this._labelFadeDirty = false;
        this._labelAnimTimer = null;
        for (let i = 0; i < entering.length; i += 1) {
          patch[`markers[${entering[i].idx}].calloutOpacity`] = 1;
        }
        for (let i = 0; i < exiting.length; i += 1) {
          const idx = exiting[i].idx;
          patch[`markers[${idx}].zIndex`] = 1;
          patch[`markers[${idx}].calloutOpacity`] = 0;
          patch[`markers[${idx}].customCallout`] = {
            display: "BYCLICK",
            anchorX: 0,
            anchorY: -4
          };
        }
      }

      this.setData(patch);

      if (step < totalSteps) {
        this._labelAnimTimer = setTimeout(tick, stepMs);
      }
    };

    this._labelAnimTimer = setTimeout(tick, 16);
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
        if (shouldAnimateScale) {
          this._pendingCalibrationPropScale = targetScale;
        }
        // Keep _isAnimating=true during the 160ms settle window so Step 28's own
        // regionchange 'end' event cannot trigger competing duplicate syncPinLabels() calls.
        this._postGlideTimer = setTimeout(() => {
          this._postGlideTimer = null;
          if (animId !== this._animSeq) {
            return;
          }
          this._isAnimating = false;
          this._lastGlideEndAt = Date.now();
          if (this._isUserGesturing) {
            return;
          }
          this.readLiveCamera().then(cam => {
            if (animId !== this._animSeq || this._isAnimating || this._isUserGesturing) {
              return;
            }
            if (shouldAnimateScale && this._pendingCalibrationPropScale === targetScale) {
              this.applyScaleCalibration(targetScale, cam.region, cam.rawScale);
              cam.scale = targetScale;
            }
            this._camera = {
              latitude: cam.latitude,
              longitude: cam.longitude,
              scale: cam.scale
            };
            if (cam.region) {
              this._region = cam.region;
            }
            this.syncPinLabels(cam.scale, this._region);
          });
        }, 160);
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

  buildMarkers(mappedPlaces, activeMarkerId, labelMapOverride) {
    const labelMap = labelMapOverride !== undefined
      ? labelMapOverride
      : this.toOpacityMap(this._labelPlacements, 1);

    return mappedPlaces.map(place => {
      const isSelected = place.markerId === activeMarkerId;
      const placement = !isSelected ? labelMap[place.markerId] : null;
      const showSidePill = Boolean(placement && placement.opacity > 0.02);

      let customCallout;
      let calloutText;
      let calloutWidth;
      let calloutOpacity;

      if (isSelected) {
        const activePos = this._activeCalloutPlacement || { anchorX: 0, anchorY: -4 };
        customCallout = {
          display: "ALWAYS",
          anchorX: activePos.anchorX,
          anchorY: activePos.anchorY
        };
        calloutText = `${place.symbol} ${place.name}`;
        calloutWidth = estimateLabelSize(calloutText, true).pillWidth;
        calloutOpacity = 1;
      } else if (showSidePill) {
        customCallout = {
          display: "ALWAYS",
          anchorX: placement.anchorX,
          anchorY: placement.anchorY
        };
        calloutText = placement.content;
        calloutWidth = placement.width || estimateLabelSize(calloutText, false).pillWidth;
        calloutOpacity = Number(placement.opacity.toFixed(2));
      } else {
        customCallout = {
          display: "BYCLICK",
          anchorX: 0,
          anchorY: -4
        };
        calloutText = `${place.symbol} ${place.name}`;
        calloutWidth = estimateLabelSize(calloutText, true).pillWidth;
        calloutOpacity = 0;
      }

      return {
        id: place.markerId,
        latitude: place.mapLatitude,
        longitude: place.mapLongitude,
        title: place.name,
        width: isSelected ? 34 : 24,
        height: isSelected ? 34 : 24,
        zIndex: isSelected ? 999 : (showSidePill ? 20 : 1),
        isSelected,
        calloutText,
        calloutWidth,
        calloutOpacity,
        customCallout
      };
    });
  },

  clearSelection() {
    this.clearBlankTapTimer();
    if (!this.data.selectedPlace) {
      return;
    }

    const applyClear = liveCam => {
      const prevSelected = this.data.selectedPlace;
      if (!prevSelected) {
        return;
      }
      if (liveCam) {
        this._camera = {
          latitude: liveCam.latitude,
          longitude: liveCam.longitude,
          scale: liveCam.scale
        };
        if (liveCam.region) {
          this._region = liveCam.region;
        }
      }
      const hadPendingFade = Boolean(this._labelAnimTimer) || this._labelFadeDirty;
      this.stopLabelAnimation();
      this._labelFadeDirty = hadPendingFade;
      this._activeCalloutPlacement = null;

      const prevKey = String(prevSelected.markerId);
      const nextPlacements = { ...(this._labelPlacements || {}) };
      delete nextPlacements[prevKey];
      this._labelPlacements = nextPlacements;
      this._targetLabelPlacements = nextPlacements;

      const nextLayout = computePinLabelLayout(this.data.mappedPlaces, {
        scale: this._camera.scale,
        region: this._region,
        viewport: this._viewport,
        activeMarkerId: -1,
        hasSheet: false,
        prevLayout: nextPlacements
      });

      const payload = {
        selectedPlace: null,
        selectedIsFavorited: false
      };
      const markers = this.data.markers || [];
      const prevIdx = markers.findIndex(m => m.id === prevSelected.markerId);
      if (prevIdx >= 0) {
        payload[`markers[${prevIdx}].width`] = 24;
        payload[`markers[${prevIdx}].height`] = 24;
        payload[`markers[${prevIdx}].zIndex`] = 1;
        payload[`markers[${prevIdx}].isSelected`] = false;
        payload[`markers[${prevIdx}].calloutOpacity`] = 0;
        payload[`markers[${prevIdx}].customCallout`] = {
          display: "BYCLICK",
          anchorX: 0,
          anchorY: -4
        };
      }
      if (liveCam) {
        payload.centerLat = liveCam.latitude;
        payload.centerLng = liveCam.longitude;
        payload.scale = liveCam.scale;
      }
      this.setData(payload, () => {
        if (this._labelFadeDirty || !areLayoutsEqual(nextPlacements, nextLayout)) {
          this.animatePinLabelsTo(nextLayout, -1);
        }
      });
    };

    if (this._platform === "devtools" && !this._isAnimating) {
      this.readLiveCamera().then(applyClear);
    } else {
      applyClear(null);
    }
  },

  onMapTap() {
    this._lastMapTapAt = Date.now();
    this.clearBlankTapTimer();
    // WeChat <map> often fires bindtap immediately after bindmarkertap/bindcallouttap.
    if (Date.now() - (this._lastMarkerSelectAt || 0) < 450) {
      return;
    }
    this.clearSelection();
  },

  onCloseSheet() {
    this.clearSelection();
  },

  async selectMarkerById(markerId, options) {
    const allowToggle = Boolean(options && options.allowToggle);
    const place = this.data.mappedPlaces.find(item => item.markerId === markerId);
    if (!place) {
      return;
    }

    this._lastMarkerSelectAt = Date.now();
    this.clearBlankTapTimer();

    const prevSelected = this.data.selectedPlace;
    if (allowToggle && prevSelected && prevSelected.markerId === markerId) {
      this.clearSelection();
      return;
    }

    const wasAnimating = this._isAnimating;
    const hadPendingFade = Boolean(this._labelAnimTimer) || this._labelFadeDirty;
    this.stopCameraAnimation();
    this.stopLabelAnimation();
    this.clearRegionSyncTimers();
    this._labelFadeDirty = hadPendingFade;
    this._isAnimating = true;
    const animId = this._animSeq;

    if (!wasAnimating) {
      const liveCam = await this.readLiveCamera();
      if (animId !== this._animSeq) {
        return;
      }
      if (!this._scaleCalibration && !this._hasManualCameraChange) {
        const knownScale = typeof this.data.scale === "number" ? this.data.scale : MACAU_DEFAULT_CENTER.scale;
        this.applyScaleCalibration(knownScale, liveCam.region, liveCam.rawScale);
        liveCam.scale = knownScale;
      }
      this._camera = {
        latitude: liveCam.latitude,
        longitude: liveCam.longitude,
        scale: liveCam.scale
      };
      if (liveCam.region) {
        this._region = liveCam.region;
      }
    }

    // Predict the destination viewport at scale 15 so the active blue pill immediately
    // opens on its collision-free side (TOP/RIGHT/LEFT/BOTTOM) without jumping later.
    const destRegion = estimateRegionForCenter(
      place.mapLatitude,
      place.mapLongitude,
      15,
      this._viewport,
      this._scaleCalibration
    ) || this._region;
    const activePlacement = computeActiveCalloutPlacement(this.data.mappedPlaces, place, {
      scale: 15,
      region: destRegion,
      viewport: this._viewport,
      hasSheet: true
    });
    this._activeCalloutPlacement = activePlacement;

    // Surgically update ONLY the previously selected marker and newly selected marker
    // so neighboring markers' side pills NEVER rebuild or flicker on iOS!
    const nextPlacements = { ...(this._labelPlacements || {}) };
    if (prevSelected) {
      delete nextPlacements[String(prevSelected.markerId)];
    }
    delete nextPlacements[String(place.markerId)];
    this._labelPlacements = nextPlacements;
    this._targetLabelPlacements = nextPlacements;

    const markers = this.data.markers || [];
    const prevIdx = prevSelected ? markers.findIndex(m => m.id === prevSelected.markerId) : -1;
    const nextIdx = markers.findIndex(m => m.id === place.markerId);
    const patch = {
      selectedPlace: place,
      selectedIsFavorited: isFavorite(place.id),
      centerLat: this._camera.latitude,
      centerLng: this._camera.longitude,
      scale: this._camera.scale
    };

    if (prevIdx >= 0 && prevIdx !== nextIdx) {
      patch[`markers[${prevIdx}].width`] = 24;
      patch[`markers[${prevIdx}].height`] = 24;
      patch[`markers[${prevIdx}].zIndex`] = 1;
      patch[`markers[${prevIdx}].isSelected`] = false;
      patch[`markers[${prevIdx}].calloutOpacity`] = 0;
      patch[`markers[${prevIdx}].customCallout`] = {
        display: "BYCLICK",
        anchorX: 0,
        anchorY: -4
      };
    }

    if (nextIdx >= 0) {
      patch[`markers[${nextIdx}].width`] = 34;
      patch[`markers[${nextIdx}].height`] = 34;
      patch[`markers[${nextIdx}].zIndex`] = 999;
      patch[`markers[${nextIdx}].isSelected`] = true;
      patch[`markers[${nextIdx}].calloutText`] = activePlacement.text;
      patch[`markers[${nextIdx}].calloutWidth`] = activePlacement.width;
      patch[`markers[${nextIdx}].calloutOpacity`] = 1;
      patch[`markers[${nextIdx}].customCallout`] = {
        display: "ALWAYS",
        anchorX: activePlacement.anchorX,
        anchorY: activePlacement.anchorY
      };
    }

    this.setData(patch);
    this.runJsCameraGlide(place.mapLatitude, place.mapLongitude, 15, animId);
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
