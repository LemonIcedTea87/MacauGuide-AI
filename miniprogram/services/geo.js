// Coordinate conversion utilities for WeChat Mini Program <map> and wx.openLocation.
// Database stores verified coordinates with explicit coordinateSystem ('WGS84' or 'GCJ-02').
// WeChat <map> expects GCJ-02 in China / Hong Kong / Macao; never double-convert GCJ-02!

const PI = Math.PI;
const AXIS = 6378245.0;
const EE = 0.00669342162296594323;

function outOfChinaRegion(lat, lng) {
  return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
}

function transformLat(x, y) {
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0;
  ret += ((160.0 * Math.sin((y / 12.0) * PI) + 320.0 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0;
  return ret;
}

function transformLng(x, y) {
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0;
  ret += ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0;
  return ret;
}

function wgs84ToGcj02(lat, lng) {
  if (outOfChinaRegion(lat, lng)) {
    return { latitude: lat, longitude: lng };
  }

  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLng = transformLng(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);

  dLat = (dLat * 180.0) / (((AXIS * (1 - EE)) / (magic * sqrtMagic)) * PI);
  dLng = (dLng * 180.0) / ((AXIS / sqrtMagic) * Math.cos(radLat) * PI);

  return {
    latitude: Number((lat + dLat).toFixed(6)),
    longitude: Number((lng + dLng).toFixed(6))
  };
}

function toWeChatMapCoords(place) {
  if (!place) {
    return null;
  }

  if (
    place.latitude === null ||
    place.latitude === undefined ||
    place.latitude === "" ||
    place.longitude === null ||
    place.longitude === undefined ||
    place.longitude === ""
  ) {
    return null;
  }

  const lat = Number(place.latitude);
  const lng = Number(place.longitude);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  if (place.coordinateSystem === "GCJ-02") {
    return {
      latitude: lat,
      longitude: lng,
      coordinateSystem: "GCJ-02",
      convertedFrom: null
    };
  }

  if (place.coordinateSystem === "WGS84") {
    const converted = wgs84ToGcj02(lat, lng);
    return {
      latitude: converted.latitude,
      longitude: converted.longitude,
      coordinateSystem: "GCJ-02",
      convertedFrom: "WGS84"
    };
  }

  return null;
}

function gcj02ToWgs84(lat, lng) {
  if (outOfChinaRegion(lat, lng)) {
    return { latitude: lat, longitude: lng };
  }

  const shifted = wgs84ToGcj02(lat, lng);
  return {
    latitude: Number((lat * 2 - shifted.latitude).toFixed(6)),
    longitude: Number((lng * 2 - shifted.longitude).toFixed(6))
  };
}

function toWgs84Coords(place, mapCoords) {
  if (
    place &&
    place.latitude !== null &&
    place.latitude !== undefined &&
    place.latitude !== "" &&
    place.longitude !== null &&
    place.longitude !== undefined &&
    place.longitude !== ""
  ) {
    const lat = Number(place.latitude);
    const lng = Number(place.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      if (place.coordinateSystem === "GCJ-02") {
        return gcj02ToWgs84(lat, lng);
      }
      return { latitude: lat, longitude: lng };
    }
  }

  if (mapCoords && Number.isFinite(Number(mapCoords.latitude)) && Number.isFinite(Number(mapCoords.longitude))) {
    return gcj02ToWgs84(Number(mapCoords.latitude), Number(mapCoords.longitude));
  }

  return null;
}

function buildGoogleMapsUrl(place, mapCoords) {
  if (place && place.name) {
    const query = /澳門|澳门|macau|macao/i.test(place.name)
      ? place.name
      : `${place.name}, Macau`;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }

  const wgs = toWgs84Coords(place, mapCoords);
  if (!wgs) {
    return "";
  }

  return `https://www.google.com/maps/search/?api=1&query=${wgs.latitude},${wgs.longitude}`;
}

function openWeChatMapPreview(mapCoords, place) {
  if (!mapCoords || !place) {
    return;
  }

  wx.openLocation({
    latitude: mapCoords.latitude,
    longitude: mapCoords.longitude,
    name: place.name,
    address: place.address || place.district || "Macao",
    scale: 16
  });
}

function openNativeMapApp({ mapCtx, targetCoords, mapCoords, place }) {
  const launchCoords = targetCoords || mapCoords;
  const fallbackCoords = mapCoords || targetCoords;
  if (!launchCoords || !place) {
    return;
  }

  if (mapCtx && typeof mapCtx.openMapApp === "function") {
    mapCtx.openMapApp({
      latitude: launchCoords.latitude,
      longitude: launchCoords.longitude,
      destination: place.name || place.address || "Macao",
      fail(err) {
        const msg = String((err && err.errMsg) || "").toLowerCase();
        if (msg.includes("cancel")) {
          return;
        }
        // Avoid calling wx.showToast synchronously right before wx.openLocation,
        // which can interfere with full-screen presentation in WeChat DevTools.
        openWeChatMapPreview(fallbackCoords, place);
      }
    });
    return;
  }

  openWeChatMapPreview(fallbackCoords, place);
}

function copyGoogleMapsLink(place, mapCoords, messages) {
  const url = buildGoogleMapsUrl(place, mapCoords);
  if (!url) {
    return;
  }

  const toastTitle = (messages && messages.toastCopiedGoogleMaps) || "已複製 Google Maps 導航連結";
  wx.setClipboardData({
    data: url,
    success() {
      wx.showToast({
        title: toastTitle,
        icon: "none"
      });
    }
  });
}

function openNavigationMenu({ mapCtx, mapCoords, place, messages }) {
  if (!mapCoords || !place) {
    return;
  }

  const t = messages || {};
  const wgs84Coords = toWgs84Coords(place, mapCoords) || mapCoords;
  const itemList = [
    t.navSheetNativeAppWgs84 || "Apple / Google 地圖（澳門精準 WGS84）",
    t.navSheetNativeAppGcj02 || "高德 / 騰訊 / 百度地圖（GCJ-02）",
    t.navSheetWeChatMap || "微信內建地圖預覽",
    t.navSheetCopyGoogleMaps || "複製 Google Maps 導航連結"
  ];

  wx.showActionSheet({
    itemList,
    success(res) {
      // Wait briefly for the ActionSheet overlay to finish dismissing before
      // launching native map views so full-screen rendering is never clipped.
      if (res.tapIndex === 0) {
        setTimeout(() => {
          openNativeMapApp({
            mapCtx,
            targetCoords: wgs84Coords,
            mapCoords,
            place
          });
        }, 200);
      } else if (res.tapIndex === 1) {
        setTimeout(() => {
          openNativeMapApp({
            mapCtx,
            targetCoords: mapCoords,
            mapCoords,
            place
          });
        }, 200);
      } else if (res.tapIndex === 2) {
        setTimeout(() => {
          openWeChatMapPreview(mapCoords, place);
        }, 200);
      } else if (res.tapIndex === 3) {
        copyGoogleMapsLink(place, mapCoords, t);
      }
    }
  });
}

const USER_LOCATION_CACHE_TTL_MS = 30000;
let cachedUserLocation = null;

function formatDistanceShort(meters, lang) {
  const num = Number(meters);
  if (!Number.isFinite(num) || num < 0) {
    return "";
  }
  if (num < 1000) {
    const rounded = num < 50 ? Math.max(10, Math.round(num)) : Math.round(num / 10) * 10;
    if (lang === "en") return `~${rounded} m`;
    if (lang === "pt") return `~${rounded} m`;
    return `約 ${rounded} 公尺`;
  }
  const km = num >= 10000 ? (num / 1000).toFixed(1) : (num / 1000).toFixed(2);
  if (lang === "en") return `~${km} km`;
  if (lang === "pt") return `~${km} km`;
  return `約 ${km} 公里`;
}

function requestWxLocation(type, timeoutMs) {
  return new Promise(resolve => {
    if (typeof wx === "undefined" || typeof wx.getLocation !== "function") {
      resolve(null);
      return;
    }

    let settled = false;
    const finish = val => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };

    const timer = setTimeout(() => finish(null), timeoutMs || 3000);

    try {
      wx.getLocation({
        type,
        success(res) {
          const lat = Number(res && res.latitude);
          const lng = Number(res && res.longitude);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
            finish(null);
            return;
          }
          if (type === "gcj02") {
            const converted = gcj02ToWgs84(lat, lng);
            finish({ latitude: converted.latitude, longitude: converted.longitude });
            return;
          }
          finish({
            latitude: Number(lat.toFixed(6)),
            longitude: Number(lng.toFixed(6))
          });
        },
        fail() {
          finish(null);
        }
      });
    } catch {
      finish(null);
    }
  });
}

function isLocationAuthorizedSilently() {
  return new Promise(resolve => {
    if (typeof wx === "undefined" || typeof wx.getSetting !== "function") {
      resolve(false);
      return;
    }
    try {
      wx.getSetting({
        success(res) {
          resolve(Boolean(res && res.authSetting && res.authSetting["scope.userLocation"]));
        },
        fail() {
          resolve(false);
        }
      });
    } catch {
      resolve(false);
    }
  });
}

async function getCurrentUserWgs84Location(options) {
  const promptIfNeeded = Boolean(options && options.promptIfNeeded);
  const maxAgeMs = (options && options.maxAgeMs) || USER_LOCATION_CACHE_TTL_MS;

  if (cachedUserLocation && (Date.now() - cachedUserLocation.ts) < maxAgeMs) {
    return {
      latitude: cachedUserLocation.latitude,
      longitude: cachedUserLocation.longitude
    };
  }

  if (!promptIfNeeded) {
    const authorized = await isLocationAuthorizedSilently();
    if (!authorized) {
      return null;
    }
  }

  let coords = await requestWxLocation("wgs84", 3000);
  if (!coords) {
    coords = await requestWxLocation("gcj02", 2500);
  }

  if (coords) {
    cachedUserLocation = {
      latitude: coords.latitude,
      longitude: coords.longitude,
      ts: Date.now()
    };
  }

  return coords;
}

module.exports = {
  toWeChatMapCoords,
  toWgs84Coords,
  wgs84ToGcj02,
  gcj02ToWgs84,
  buildGoogleMapsUrl,
  openWeChatMapPreview,
  openNativeMapApp,
  copyGoogleMapsLink,
  openNavigationMenu,
  formatDistanceShort,
  getCurrentUserWgs84Location
};
