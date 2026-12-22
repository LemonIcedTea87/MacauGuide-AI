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
  getThemeState
} = require("../../services/theme");

const {
  computePinLabelLayout,
  computeActiveCalloutPlacement,
  estimateLabelSize,
  areLayoutsEqual,
  interpolateHexColor,
  calibrateScaleModel,
  derivePropScale
} = require("../../services/map-labels");

const MACAU_DEFAULT_CENTER = {
  latitude: 22.172,
  longitude: 113.553,
  scale: 12
};
const SELECT_TARGET_SCALE = 17;

Page({
  data: {
    ...getThemeState(),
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
    this._morphAnimTimer = null;
    this._morphAnimSeq = 0;
    this._morphingMarkerIds = {};
    this._activeMorphTargets = [];
    this._activeCameraMorph = null;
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
      ...getThemeState(theme),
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
    this.stopMarkerMorph();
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
    if (app && typeof app.syncTabBar === "function") {
      app.syncTabBar(this, { active: "map", favoriteCount: favorites.length });
    }
    const langChanged = lang !== this.data.lang;
    const themeChanged = theme !== this.data.theme;
    this.setData({
      ...getThemeState(theme),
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
    this.stopMarkerMorph();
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

  stopCameraAnimation(skipMorphSettle) {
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
    if (this._activeCameraMorph) {
      const morph = this._activeCameraMorph;
      this._activeCameraMorph = null;
      if (!skipMorphSettle && !morph.done) {
        const finalPatch = {};
        morph.applyStep(morph.totalSteps, finalPatch);
        if (Object.keys(finalPatch).length > 0) {
          this.setData(finalPatch);
        }
      }
    }
  },

  stopLabelAnimation() {
    this._labelAnimSeq = (this._labelAnimSeq || 0) + 1;
    if (this._labelAnimTimer) {
      clearTimeout(this._labelAnimTimer);
      this._labelAnimTimer = null;
      this._targetLabelPlacements = this._labelPlacements || {};
    }
  },

  stopMarkerMorph() {
    this._morphAnimSeq = (this._morphAnimSeq || 0) + 1;
    if (this._morphAnimTimer) {
      clearTimeout(this._morphAnimTimer);
      this._morphAnimTimer = null;
    }
    this._morphingMarkerIds = {};
  },

  getPillPalette() {
    if (this.data.theme === "dark") {
      return {
        idleBg: "#1A1C1F",
        idleBorder: "#32363C",
        idleText: "#F2F3F5",
        activeBg: "#3B82C4",
        activeBorder: "#3B82C4",
        activeText: "#FFFFFF"
      };
    }
    return {
      idleBg: "#FFFFFF",
      idleBorder: "#D6E0EB",
      idleText: "#1B2838",
      activeBg: "#1E4D7B",
      activeBorder: "#1E4D7B",
      activeText: "#FFFFFF"
    };
  },

  createMarkerMorph(transitions, basePatch, totalSteps) {
    const prevTargets = Array.isArray(this._activeMorphTargets) ? this._activeMorphTargets : [];
    this.stopMarkerMorph();
    const morphId = this._morphAnimSeq;
    const valid = Array.isArray(transitions) ? transitions.filter(tr => tr && tr.idx >= 0) : [];
    const nextIdxSet = {};
    for (let i = 0; i < valid.length; i += 1) {
      nextIdxSet[valid[i].idx] = true;
    }

    // Settle any previously morphing marker that is NOT part of the new transition so
    // rapid clicking across 3+ places never leaves an old pin stuck mid-size or mid-color.
    const initialPatch = { ...(basePatch || {}) };
    const markers = this.data.markers || [];
    for (let i = 0; i < prevTargets.length; i += 1) {
      const old = prevTargets[i];
      if (old && old.idx >= 0 && !nextIdxSet[old.idx] && markers[old.idx]) {
        const isCurrentActive = this.data.selectedPlace && markers[old.idx].id === this.data.selectedPlace.markerId;
        if (!isCurrentActive) {
          initialPatch[`markers[${old.idx}].width`] = 24;
          initialPatch[`markers[${old.idx}].height`] = 24;
          initialPatch[`markers[${old.idx}].zIndex`] = 1;
          initialPatch[`markers[${old.idx}].isSelected`] = false;
          initialPatch[`markers[${old.idx}].calloutOpacity`] = 0;
          initialPatch[`markers[${old.idx}].calloutMorphStyle`] = "";
          initialPatch[`markers[${old.idx}].calloutTextMorphStyle`] = "";
          initialPatch[`markers[${old.idx}].customCallout`] = {
            display: "BYCLICK",
            anchorX: 0,
            anchorY: -4
          };
        }
      }
    }

    if (valid.length === 0) {
      this._activeMorphTargets = [];
      return {
        morphId,
        totalSteps: 0,
        done: true,
        initialPatch,
        applyStep: () => true
      };
    }

    const morphIds = {};
    for (let i = 0; i < valid.length; i += 1) {
      morphIds[valid[i].markerId] = true;
    }
    this._morphingMarkerIds = morphIds;
    this._activeMorphTargets = valid.map(tr => ({ idx: tr.idx, markerId: tr.markerId }));

    const palette = this.getPillPalette();
    const steps = Math.max(2, totalSteps || 10);
    const lastSent = {};

    const setIfChanged = (patch, idx, field, value) => {
      const key = `${idx}.${field}`;
      if (lastSent[key] !== value) {
        lastSent[key] = value;
        patch[`markers[${idx}].${field}`] = value;
      }
    };

    const controller = {
      morphId,
      totalSteps: steps,
      done: false,
      initialPatch,
      applyStep: (stepNum, targetPatch) => {
        if (controller.done || morphId !== this._morphAnimSeq) {
          controller.done = true;
          return true;
        }
        const patch = targetPatch || {};
        const isFinal = stepNum >= steps;
        const t = Math.min(1, stepNum / steps);
        // Snappy ease-out cubic: instant response on tap, silky deceleration into final position.
        const eased = 1 - Math.pow(1 - t, 3);

        for (let i = 0; i < valid.length; i += 1) {
          const tr = valid[i];
          const idx = tr.idx;
          const pinSize = isFinal
            ? tr.toPinSize
            : Math.round(tr.fromPinSize + (tr.toPinSize - tr.fromPinSize) * eased);
          setIfChanged(patch, idx, "width", pinSize);
          setIfChanged(patch, idx, "height", pinSize);

          if (isFinal) {
            patch[`markers[${idx}].zIndex`] = tr.toZIndex;
            patch[`markers[${idx}].isSelected`] = Boolean(tr.toSelected);
            patch[`markers[${idx}].calloutText`] = tr.toText;
            patch[`markers[${idx}].calloutWidth`] = tr.toWidth;
            patch[`markers[${idx}].calloutOpacity`] = tr.toOpacity;
            patch[`markers[${idx}].calloutMorphStyle`] = "";
            patch[`markers[${idx}].calloutTextMorphStyle`] = "";
            patch[`markers[${idx}].customCallout`] = {
              display: tr.toDisplay,
              anchorX: tr.toAnchorX,
              anchorY: tr.toAnchorY
            };
            continue;
          }

          const ax = Math.round(tr.fromAnchorX + (tr.toAnchorX - tr.fromAnchorX) * eased);
          const ay = Math.round(tr.fromAnchorY + (tr.toAnchorY - tr.fromAnchorY) * eased);
          const widthProgress = tr.toSelected ? Math.pow(eased, 0.72) : eased;
          const w = Math.round(tr.fromWidth + (tr.toWidth - tr.fromWidth) * widthProgress);
          const h = Math.round(tr.fromHeight + (tr.toHeight - tr.fromHeight) * eased);
          const radius = Math.round(h / 2);
          const op = Number((tr.fromOpacity + (tr.toOpacity - tr.fromOpacity) * eased).toFixed(2));
          const colorProgress = tr.colorFrom === tr.colorTo
            ? (tr.colorTo === "active" ? 1 : 0)
            : (tr.colorTo === "active" ? eased : 1 - eased);
          const bg = interpolateHexColor(palette.idleBg, palette.activeBg, colorProgress);
          const border = interpolateHexColor(palette.idleBorder, palette.activeBorder, colorProgress);
          const textColor = interpolateHexColor(palette.idleText, palette.activeText, colorProgress);
          const text = (tr.toSelected ? t >= 0.3 : t < 0.3) ? tr.activeText : tr.idleText;
          const fromPad = tr.fromHeight > 26 ? 12 : 8;
          const toPad = tr.toHeight > 26 ? 12 : 8;
          const padX = Math.round(fromPad + (toPad - fromPad) * eased);
          const fromFs = tr.fromHeight > 26 ? 12 : 11;
          const toFs = tr.toHeight > 26 ? 12 : 11;
          const fontSize = Number((fromFs + (toFs - fromFs) * eased).toFixed(1));
          const morphStyle = `height: ${h}px; padding: 0 ${padX}px; border-radius: ${radius}px; background-color: ${bg}; border-color: ${border};`;
          const textMorphStyle = `font-size: ${fontSize}px; color: ${textColor}; line-height: ${Math.max(18, h - 2)}px;`;
          const anchorKey = `${ax},${ay}`;

          setIfChanged(patch, idx, "zIndex", tr.duringZIndex);
          setIfChanged(patch, idx, "calloutText", text);
          setIfChanged(patch, idx, "calloutWidth", w);
          setIfChanged(patch, idx, "calloutOpacity", op);
          setIfChanged(patch, idx, "calloutMorphStyle", morphStyle);
          setIfChanged(patch, idx, "calloutTextMorphStyle", textMorphStyle);
          if (lastSent[`${idx}.anchor`] !== anchorKey) {
            lastSent[`${idx}.anchor`] = anchorKey;
            patch[`markers[${idx}].customCallout`] = {
              display: "ALWAYS",
              anchorX: ax,
              anchorY: ay
            };
          }
        }

        if (isFinal) {
          controller.done = true;
          this._morphingMarkerIds = {};
          this._activeMorphTargets = [];
        }
        return isFinal;
      }
    };

    return controller;
  },

  animateMarkerMorph(transitions, basePatch, onComplete) {
    const morph = this.createMarkerMorph(transitions, basePatch, 12);
    const frame1 = { ...morph.initialPatch };
    const alreadyDone = morph.applyStep(1, frame1);

    if (alreadyDone) {
      if (Object.keys(frame1).length > 0) {
        this.setData(frame1, () => {
          if (typeof onComplete === "function") {
            onComplete();
          }
        });
      } else if (typeof onComplete === "function") {
        onComplete();
      }
      return;
    }

    this.setData(frame1);
    let step = 1;
    const stepMs = 16;

    const tick = () => {
      if (morph.morphId !== this._morphAnimSeq || morph.done) {
        return;
      }
      step += 1;
      const patch = {};
      const isFinal = morph.applyStep(step, patch);

      if (isFinal) {
        this._morphAnimTimer = null;
        this.setData(patch, () => {
          if (typeof onComplete === "function") {
            onComplete();
          }
        });
      } else {
        if (Object.keys(patch).length > 0) {
          this.setData(patch);
        }
        this._morphAnimTimer = setTimeout(tick, stepMs);
      }
    };

    this._morphAnimTimer = setTimeout(tick, stepMs);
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

  syncPinLabels(scale, region) {
    if (typeof scale !== "number" || !this.data.mappedPlaces || this.data.mappedPlaces.length === 0) {
      return;
    }

    const activeId = this.data.selectedPlace ? this.data.selectedPlace.markerId : -1;
    const activePlacement = activeId > 0
      ? computeActiveCalloutPlacement(this.data.mappedPlaces, this.data.selectedPlace, {
        scale,
        region: region || this._region,
        viewport: this._viewport,
        hasSheet: true
      })
      : null;
    this._activeCalloutPlacement = activePlacement;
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
      if (id === activeMarkerId || (this._morphingMarkerIds && this._morphingMarkerIds[id])) {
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

  runJsCameraGlide(targetLat, targetLng, targetScale, animId, syncedMorph) {
    this._isAnimating = true;
    this._activeCameraMorph = syncedMorph && !syncedMorph.done ? syncedMorph : null;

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

      // Merge marker pin/pill morph directly into the camera glide's single setData frame
      // (eliminates competing timers and halves JS-to-native bridge calls).
      if (this._activeCameraMorph && !this._activeCameraMorph.done) {
        const finished = this._activeCameraMorph.applyStep(step + 1, payload);
        if (finished) {
          this._activeCameraMorph = null;
        }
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
        customCallout = {
          display: "ALWAYS",
          anchorX: 0,
          anchorY: -4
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
        calloutMorphStyle: "",
        calloutTextMorphStyle: "",
        customCallout
      };
    });
  },

  clearSelection() {
    this.clearBlankTapTimer();
    const prevSelected = this.data.selectedPlace;
    if (!prevSelected) {
      return;
    }

    // Stop any in-flight glide immediately so deselecting never continues zooming/panning.
    this.stopCameraAnimation(true);
    const hadPendingFade = Boolean(this._labelAnimTimer) || this._labelFadeDirty;
    this.stopLabelAnimation();
    this._labelFadeDirty = hadPendingFade;
    this._activeCalloutPlacement = null;

    const prevKey = String(prevSelected.markerId);
    const nextPlacements = { ...(this._labelPlacements || {}) };
    delete nextPlacements[prevKey];
    const nextLayout = computePinLabelLayout(this.data.mappedPlaces, {
      scale: this._camera.scale,
      region: this._region,
      viewport: this._viewport,
      activeMarkerId: -1,
      hasSheet: false,
      prevLayout: nextPlacements
    });
    const targetSide = nextLayout[prevKey] || null;
    if (targetSide) {
      nextPlacements[prevKey] = targetSide;
    }
    this._labelPlacements = nextPlacements;
    this._targetLabelPlacements = nextPlacements;

    // Never touch centerLat/centerLng/scale on deselect so the map preserves the exact
    // current viewport and zoom scale on both mobile and PC DevTools.
    const basePatch = {
      selectedPlace: null,
      selectedIsFavorited: false
    };

    const markers = this.data.markers || [];
    const prevIdx = markers.findIndex(m => m.id === prevSelected.markerId);
    const transitions = [];
    if (prevIdx >= 0) {
      const m = markers[prevIdx];
      const activeText = `${prevSelected.symbol} ${prevSelected.name}`;
      const activeWidth = estimateLabelSize(activeText, true).pillWidth;
      const fromAnchorX = m.customCallout ? (m.customCallout.anchorX || 0) : 0;
      const fromAnchorY = m.customCallout ? (m.customCallout.anchorY !== undefined ? m.customCallout.anchorY : -4) : -4;
      const fromPinSize = typeof m.width === "number" ? m.width : 34;
      const fromWidth = typeof m.calloutWidth === "number" ? m.calloutWidth : activeWidth;

      if (targetSide) {
        const sideWidth = targetSide.width || estimateLabelSize(targetSide.content, false).pillWidth;
        transitions.push({
          idx: prevIdx,
          markerId: prevSelected.markerId,
          fromPinSize,
          toPinSize: 24,
          fromAnchorX,
          toAnchorX: targetSide.anchorX,
          fromAnchorY,
          toAnchorY: targetSide.anchorY,
          fromWidth,
          toWidth: sideWidth,
          fromHeight: 28,
          toHeight: 24,
          fromOpacity: 1,
          toOpacity: 1,
          colorFrom: "active",
          colorTo: "idle",
          activeText,
          idleText: targetSide.content,
          toText: targetSide.content,
          toSelected: false,
          toDisplay: "ALWAYS",
          duringZIndex: 999,
          toZIndex: 20
        });
      } else {
        transitions.push({
          idx: prevIdx,
          markerId: prevSelected.markerId,
          fromPinSize,
          toPinSize: 24,
          fromAnchorX,
          toAnchorX: 0,
          fromAnchorY,
          toAnchorY: 6,
          fromWidth,
          toWidth: Math.max(48, Math.round(fromWidth * 0.9)),
          fromHeight: 28,
          toHeight: 24,
          fromOpacity: typeof m.calloutOpacity === "number" ? m.calloutOpacity : 1,
          toOpacity: 0,
          colorFrom: "active",
          colorTo: "active",
          activeText,
          idleText: activeText,
          toText: activeText,
          toSelected: false,
          toDisplay: "BYCLICK",
          duringZIndex: 999,
          toZIndex: 1
        });
      }
    }

    this.animateMarkerMorph(transitions, basePatch, () => {
      this.runLiveRegionCheck();
    });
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
    this.stopCameraAnimation(true);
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

    const activeText = `${place.symbol} ${place.name}`;
    const activeWidth = estimateLabelSize(activeText, true).pillWidth;
    this._activeCalloutPlacement = {
      side: "top",
      anchorX: 0,
      anchorY: -4,
      width: activeWidth,
      text: activeText,
      rect: null
    };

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
    const basePatch = {
      selectedPlace: place,
      selectedIsFavorited: isFavorite(place.id),
      centerLat: this._camera.latitude,
      centerLng: this._camera.longitude,
      scale: this._camera.scale
    };

    const transitions = [];

    if (prevIdx >= 0 && prevIdx !== nextIdx) {
      const pm = markers[prevIdx];
      const prevActiveText = `${prevSelected.symbol} ${prevSelected.name}`;
      const fromWidth = typeof pm.calloutWidth === "number" ? pm.calloutWidth : estimateLabelSize(prevActiveText, true).pillWidth;
      transitions.push({
        idx: prevIdx,
        markerId: prevSelected.markerId,
        fromPinSize: typeof pm.width === "number" ? pm.width : 34,
        toPinSize: 24,
        fromAnchorX: pm.customCallout ? (pm.customCallout.anchorX || 0) : 0,
        toAnchorX: 0,
        fromAnchorY: pm.customCallout ? (pm.customCallout.anchorY !== undefined ? pm.customCallout.anchorY : -4) : -4,
        toAnchorY: 6,
        fromWidth,
        toWidth: Math.max(48, Math.round(fromWidth * 0.9)),
        fromHeight: 28,
        toHeight: 24,
        fromOpacity: typeof pm.calloutOpacity === "number" ? pm.calloutOpacity : 1,
        toOpacity: 0,
        colorFrom: "active",
        colorTo: "active",
        activeText: prevActiveText,
        idleText: prevActiveText,
        toText: prevActiveText,
        toSelected: false,
        toDisplay: "BYCLICK",
        duringZIndex: 900,
        toZIndex: 1
      });
    }

    if (nextIdx >= 0) {
      const nm = markers[nextIdx];
      const hasVisibleSidePill = Boolean(
        !nm.isSelected &&
        nm.customCallout &&
        nm.customCallout.display === "ALWAYS" &&
        typeof nm.calloutOpacity === "number" &&
        nm.calloutOpacity > 0.1
      );
      const fromPinSize = typeof nm.width === "number" ? nm.width : 24;
      const fromAnchorX = hasVisibleSidePill ? (nm.customCallout.anchorX || 0) : 0;
      const fromAnchorY = hasVisibleSidePill
        ? (nm.customCallout.anchorY !== undefined ? nm.customCallout.anchorY : 18)
        : (nm.isSelected ? -4 : 8);
      const fromWidth = hasVisibleSidePill && typeof nm.calloutWidth === "number"
        ? nm.calloutWidth
        : (nm.isSelected ? activeWidth : Math.max(52, Math.round(activeWidth * 0.88)));
      const fromOpacity = hasVisibleSidePill
        ? nm.calloutOpacity
        : (nm.isSelected ? 1 : 0);

      transitions.push({
        idx: nextIdx,
        markerId: place.markerId,
        fromPinSize,
        toPinSize: 34,
        fromAnchorX,
        toAnchorX: 0,
        fromAnchorY,
        toAnchorY: -4,
        fromWidth,
        toWidth: activeWidth,
        fromHeight: nm.isSelected ? 28 : 24,
        toHeight: 28,
        fromOpacity,
        toOpacity: 1,
        colorFrom: hasVisibleSidePill ? "idle" : "active",
        colorTo: "active",
        activeText,
        idleText: hasVisibleSidePill && nm.calloutText ? nm.calloutText : activeText,
        toText: activeText,
        toSelected: true,
        toDisplay: "ALWAYS",
        duringZIndex: 999,
        toZIndex: 999
      });
    }

    // Emit Frame 1 synchronously with selection state, then drive Frames 2..10
    // inside runJsCameraGlide's single unified setData loop for stutter-free 1:1 motion.
    const syncedMorph = this.createMarkerMorph(transitions, basePatch, 10);
    const frame1 = { ...syncedMorph.initialPatch };
    syncedMorph.applyStep(1, frame1);
    this.setData(frame1);
    this.runJsCameraGlide(place.mapLatitude, place.mapLongitude, SELECT_TARGET_SCALE, animId, syncedMorph);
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
    const app = getApp();
    if (app && typeof app.syncTabBar === "function") {
      app.syncTabBar(this, { active: "map", favoriteCount: res.items.length });
    }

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
