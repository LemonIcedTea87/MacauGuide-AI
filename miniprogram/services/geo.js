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

function buildGoogleMapsUrl(place, mapCoords) {
  const lat = place && place.latitude !== null && place.latitude !== undefined && place.latitude !== ""
    ? Number(place.latitude)
    : (mapCoords ? Number(mapCoords.latitude) : NaN);
  const lng = place && place.longitude !== null && place.longitude !== undefined && place.longitude !== ""
    ? Number(place.longitude)
    : (mapCoords ? Number(mapCoords.longitude) : NaN);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return "";
  }

  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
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

function openNativeMapApp({ mapCtx, mapCoords, place }) {
  if (!mapCoords || !place) {
    return;
  }

  if (mapCtx && typeof mapCtx.openMapApp === "function") {
    mapCtx.openMapApp({
      latitude: mapCoords.latitude,
      longitude: mapCoords.longitude,
      destination: place.name || place.address || "Macao",
      fail(err) {
        const msg = String((err && err.errMsg) || "").toLowerCase();
        if (msg.includes("cancel")) {
          return;
        }
        // Avoid calling wx.showToast synchronously right before wx.openLocation,
        // which can interfere with full-screen presentation in WeChat DevTools.
        openWeChatMapPreview(mapCoords, place);
      }
    });
    return;
  }

  openWeChatMapPreview(mapCoords, place);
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
  const itemList = [
    t.navSheetNativeApp || "跳轉本機地圖 App（Apple / 高德 / 百度 / 騰訊）",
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
          openNativeMapApp({ mapCtx, mapCoords, place });
        }, 200);
      } else if (res.tapIndex === 1) {
        setTimeout(() => {
          openWeChatMapPreview(mapCoords, place);
        }, 200);
      } else if (res.tapIndex === 2) {
        copyGoogleMapsLink(place, mapCoords, t);
      }
    }
  });
}

module.exports = {
  toWeChatMapCoords,
  wgs84ToGcj02,
  buildGoogleMapsUrl,
  openWeChatMapPreview,
  openNativeMapApp,
  copyGoogleMapsLink,
  openNavigationMenu
};
