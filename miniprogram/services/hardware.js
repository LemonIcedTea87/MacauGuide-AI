const { requestJson } = require("./api");
const { getCurrentLang, normalizeLang } = require("./i18n");

const PLACE_ID_PATTERN = /^[a-z0-9_-]{1,64}$/;

const CROWD_META = {
  zh: {
    comfortable: { label: "舒適寬鬆", tone: "open" },
    moderate: { label: "人流適中", tone: "warning" },
    busy: { label: "較為繁忙", tone: "closed" },
    unknown: { label: "暫無數據", tone: "unknown" }
  },
  en: {
    comfortable: { label: "Comfortable", tone: "open" },
    moderate: { label: "Moderate", tone: "warning" },
    busy: { label: "Busy", tone: "closed" },
    unknown: { label: "No data", tone: "unknown" }
  },
  pt: {
    comfortable: { label: "Confortável", tone: "open" },
    moderate: { label: "Moderado", tone: "warning" },
    busy: { label: "Movimentado", tone: "closed" },
    unknown: { label: "Sem dados", tone: "unknown" }
  }
};

const HW_TEXT = {
  zh: {
    hot: "現場氣溫偏高，建議注意防曬與補充水分。",
    humid: "現場濕度較高，戶外地面可能偏潮濕。",
    cool: "現場氣溫偏涼，建議添衣保暖。",
    pleasant: "現場溫濕度適宜戶外漫步與參觀。",
    noReport: "尚未收到感測回報",
    offlineAge: m => `感測器離線（最後更新於 ${m} 分鐘前）`,
    offline: "感測器暫時離線",
    justNow: "剛剛更新",
    minsAgo: m => `${m} 分鐘前更新`,
    onlineBadge: "即時連線",
    offlineBadge: "節點離線",
    simBadge: "開發模擬節點",
    hwBadge: "ESP32 實機",
    pendingCrowd: "待連線"
  },
  en: {
    hot: "High temperature on site; stay hydrated and use sun protection.",
    humid: "High humidity on site; outdoor walkways may feel damp.",
    cool: "Cool temperature on site; bring a light jacket.",
    pleasant: "Comfortable temperature and humidity for walking outdoors.",
    noReport: "No sensor telemetry received yet",
    offlineAge: m => `Sensor offline (last seen ${m} min ago)`,
    offline: "Sensor currently offline",
    justNow: "Updated just now",
    minsAgo: m => `Updated ${m} min ago`,
    onlineBadge: "Live",
    offlineBadge: "Offline",
    simBadge: "Simulator Node",
    hwBadge: "ESP32 Hardware",
    pendingCrowd: "Offline"
  },
  pt: {
    hot: "Temperatura elevada no local; hidrate-se e proteja-se do sol.",
    humid: "Humidade elevada no local; pisos exteriores podem estar húmidos.",
    cool: "Temperatura fresca no local; leve um agasalho leve.",
    pleasant: "Temperatura e humidade agradáveis para passear ao ar livre.",
    noReport: "Ainda sem dados de telemetria",
    offlineAge: m => `Sensor offline (há ${m} min)`,
    offline: "Sensor temporariamente offline",
    justNow: "Atualizado agora",
    minsAgo: m => `Atualizado há ${m} min`,
    onlineBadge: "Em linha",
    offlineBadge: "Offline",
    simBadge: "Nó Simulador",
    hwBadge: "ESP32 Real",
    pendingCrowd: "Offline"
  }
};

const NDEF_URI_PREFIXES = [
  "",
  "http://www.",
  "https://www.",
  "http://",
  "https://"
];

function decodeUtf8Bytes(bytes) {
  if (!bytes || !bytes.length) {
    return "";
  }

  let out = "";
  let i = 0;
  while (i < bytes.length) {
    const b1 = bytes[i++];
    if (b1 < 0x80) {
      out += String.fromCharCode(b1);
    } else if ((b1 & 0xe0) === 0xc0 && i < bytes.length) {
      const b2 = bytes[i++];
      out += String.fromCharCode(((b1 & 0x1f) << 6) | (b2 & 0x3f));
    } else if ((b1 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      out += String.fromCharCode(((b1 & 0x0f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f));
    } else {
      i += 1;
    }
  }
  return out;
}

function toUint8Array(value) {
  if (!value) {
    return null;
  }
  if (value instanceof Uint8Array) {
    return value;
  }
  if (typeof ArrayBuffer !== "undefined" && value instanceof ArrayBuffer) {
    return new Uint8Array(value);
  }
  if (Array.isArray(value)) {
    return new Uint8Array(value);
  }
  return null;
}

function decodeNdefRecordPayload(record) {
  if (!record) {
    return "";
  }

  if (typeof record === "string") {
    return record;
  }

  const payloadBytes = toUint8Array(record.payload);
  if (!payloadBytes || payloadBytes.length === 0) {
    return "";
  }

  const typeBytes = toUint8Array(record.type);
  const typeText = typeBytes ? decodeUtf8Bytes(typeBytes) : String(record.type || "");

  // Well-known Text record ('T'): first byte has status + language code length
  if (typeText === "T" && payloadBytes.length > 1) {
    const langLen = payloadBytes[0] & 0x3f;
    if (1 + langLen < payloadBytes.length) {
      return decodeUtf8Bytes(payloadBytes.slice(1 + langLen));
    }
  }

  // Well-known URI record ('U'): first byte is URI prefix code
  if (typeText === "U" && payloadBytes.length > 1) {
    const prefixCode = payloadBytes[0];
    const prefix = NDEF_URI_PREFIXES[prefixCode] || "";
    return prefix + decodeUtf8Bytes(payloadBytes.slice(1));
  }

  return decodeUtf8Bytes(payloadBytes);
}

function parseNfcPlaceId(rawPayload) {
  let text = "";
  if (typeof rawPayload === "string") {
    text = rawPayload.trim();
  } else if (rawPayload && typeof rawPayload === "object") {
    text = decodeNdefRecordPayload(rawPayload).trim();
  }

  if (!text) {
    return "";
  }

  // Format 1: macauguide:place:<placeId>
  const uriSchemeMatch = text.match(/^macauguide:place:([a-z0-9_-]{1,64})$/i);
  if (uriSchemeMatch) {
    return uriSchemeMatch[1].toLowerCase();
  }

  // Format 2: https://.../places/<placeId> or ?id=<placeId>
  const urlPathMatch = text.match(/\/places\/([a-z0-9_-]{1,64})(?:[/?#]|$)/i);
  if (urlPathMatch) {
    return urlPathMatch[1].toLowerCase();
  }

  const queryMatch = text.match(/[?&]id=([a-z0-9_-]{1,64})(?:&|$)/i);
  if (queryMatch) {
    return queryMatch[1].toLowerCase();
  }

  // Format 3: plain placeId
  const lowered = text.toLowerCase();
  if (PLACE_ID_PATTERN.test(lowered)) {
    return lowered;
  }

  return "";
}

function parseBleDeviceName(localName) {
  const text = String(localName || "").trim();
  if (!text) {
    return "";
  }

  const match = text.match(/^MG-NODE-([a-z0-9_-]{1,64})$/i);
  if (!match) {
    return "";
  }

  return match[1].toLowerCase();
}

function computeComfortHint(temperatureC, humidityPct, isOnline, lang) {
  if (!isOnline || temperatureC === null || temperatureC === undefined) {
    return "";
  }

  const copy = HW_TEXT[normalizeLang(lang)] || HW_TEXT.zh;
  if (temperatureC >= 31) {
    return copy.hot;
  }
  if (humidityPct !== null && humidityPct !== undefined && humidityPct >= 85) {
    return copy.humid;
  }
  if (temperatureC <= 15) {
    return copy.cool;
  }
  return copy.pleasant;
}

function formatTelemetry(raw, lang) {
  if (!raw || !raw.deviceId) {
    return null;
  }

  const code = normalizeLang(lang || getCurrentLang());
  const copy = HW_TEXT[code] || HW_TEXT.zh;
  const crowdSet = CROWD_META[code] || CROWD_META.zh;
  const isOnline = Boolean(raw.isOnline);
  const hasTelemetry = Boolean(raw.hasTelemetry);
  const crowdKey = crowdSet[raw.crowdLevel] ? raw.crowdLevel : "unknown";
  const crowd = crowdSet[crowdKey];
  const tempVal = raw.temperatureC !== null && raw.temperatureC !== undefined ? Number(raw.temperatureC) : null;
  const humVal = raw.humidityPct !== null && raw.humidityPct !== undefined ? Number(raw.humidityPct) : null;

  let freshnessText = copy.noReport;
  if (hasTelemetry) {
    if (!isOnline) {
      freshnessText = raw.ageMinutes !== null && raw.ageMinutes !== undefined
        ? copy.offlineAge(raw.ageMinutes)
        : copy.offline;
    } else if (raw.ageMinutes === 0) {
      freshnessText = copy.justNow;
    } else {
      freshnessText = copy.minsAgo(raw.ageMinutes);
    }
  }

  const sourceMode = raw.sourceMode === "simulator" ? "simulator" : "hardware";

  return {
    deviceId: raw.deviceId,
    placeId: raw.placeId || "",
    placeName: raw.placeName || "",
    categoryLabel: raw.categoryLabel || "",
    district: raw.district || "",
    imageUrl: raw.imageUrl || "",
    deviceName: raw.deviceName || raw.deviceId,
    hardwareModel: raw.hardwareModel || "ESP32",
    bleName: raw.bleName || "",
    hasTelemetry,
    isOnline,
    statusBadge: isOnline ? copy.onlineBadge : copy.offlineBadge,
    statusTone: isOnline ? "open" : "unknown",
    sourceMode,
    sourceBadge: sourceMode === "simulator" ? copy.simBadge : copy.hwBadge,
    temperatureC: tempVal,
    temperatureText: isOnline && tempVal !== null ? `${tempVal.toFixed(1)}°C` : "--",
    humidityPct: humVal,
    humidityText: isOnline && humVal !== null ? `${Math.round(humVal)}%` : "--",
    crowdLevel: crowdKey,
    crowdLabel: isOnline && hasTelemetry ? crowd.label : copy.pendingCrowd,
    crowdTone: isOnline && hasTelemetry ? crowd.tone : "unknown",
    freshnessText,
    comfortHint: computeComfortHint(tempVal, humVal, isOnline, code)
  };
}

async function fetchHardwareNodes(options) {
  const { requester, baseUrl, lang } = options || {};
  const resolvedLang = normalizeLang(lang || getCurrentLang());
  const response = await requestJson({
    path: "/api/v1/devices",
    query: { lang: resolvedLang },
    timeout: 12000,
    requester,
    baseUrl
  });

  if (!response.ok) {
    return {
      ok: false,
      items: [],
      error: response.error
    };
  }

  const payload = response.data || {};
  const rawItems = Array.isArray(payload.items) ? payload.items : [];

  return {
    ok: true,
    items: rawItems.map(item => formatTelemetry(item, resolvedLang)).filter(Boolean),
    total: Number(payload.total) || rawItems.length
  };
}

async function triggerDeviceLocate(deviceId, options) {
  const { requester, baseUrl } = options || {};
  const response = await requestJson({
    path: `/api/v1/devices/${encodeURIComponent(String(deviceId || ""))}/locate`,
    method: "POST",
    timeout: 12000,
    requester,
    baseUrl
  });

  if (!response.ok) {
    return {
      ok: false,
      error: response.error
    };
  }

  return {
    ok: true,
    data: response.data
  };
}

module.exports = {
  decodeNdefRecordPayload,
  fetchHardwareNodes,
  formatTelemetry,
  parseBleDeviceName,
  parseNfcPlaceId,
  triggerDeviceLocate
};
