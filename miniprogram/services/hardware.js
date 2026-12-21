const { requestJson } = require("./api");

const PLACE_ID_PATTERN = /^[a-z0-9_-]{1,64}$/;

const CROWD_META = {
  comfortable: { label: "舒適寬鬆", tone: "open" },
  moderate: { label: "人流適中", tone: "warning" },
  busy: { label: "較為繁忙", tone: "closed" },
  unknown: { label: "暫無數據", tone: "unknown" }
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

function computeComfortHint(temperatureC, humidityPct, isOnline) {
  if (!isOnline || temperatureC === null || temperatureC === undefined) {
    return "";
  }

  if (temperatureC >= 31) {
    return "現場氣溫偏高，建議注意防曬與補充水分。";
  }
  if (humidityPct !== null && humidityPct !== undefined && humidityPct >= 85) {
    return "現場濕度較高，戶外地面可能偏潮濕。";
  }
  if (temperatureC <= 15) {
    return "現場氣溫偏涼，建議添衣保暖。";
  }
  return "現場溫濕度適宜戶外漫步與參觀。";
}

function formatTelemetry(raw) {
  if (!raw || !raw.deviceId) {
    return null;
  }

  const isOnline = Boolean(raw.isOnline);
  const hasTelemetry = Boolean(raw.hasTelemetry);
  const crowdKey = CROWD_META[raw.crowdLevel] ? raw.crowdLevel : "unknown";
  const crowd = CROWD_META[crowdKey];
  const tempVal = raw.temperatureC !== null && raw.temperatureC !== undefined ? Number(raw.temperatureC) : null;
  const humVal = raw.humidityPct !== null && raw.humidityPct !== undefined ? Number(raw.humidityPct) : null;

  let freshnessText = "尚未收到感測回報";
  if (hasTelemetry) {
    if (!isOnline) {
      freshnessText = raw.ageMinutes !== null && raw.ageMinutes !== undefined
        ? `感測器離線（最後更新於 ${raw.ageMinutes} 分鐘前）`
        : "感測器暫時離線";
    } else if (raw.ageMinutes === 0) {
      freshnessText = "剛剛更新";
    } else {
      freshnessText = `${raw.ageMinutes} 分鐘前更新`;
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
    statusBadge: isOnline ? "即時連線" : "節點離線",
    statusTone: isOnline ? "open" : "unknown",
    sourceMode,
    sourceBadge: sourceMode === "simulator" ? "開發模擬節點" : "ESP32 實機",
    temperatureC: tempVal,
    temperatureText: isOnline && tempVal !== null ? `${tempVal.toFixed(1)}°C` : "--",
    humidityPct: humVal,
    humidityText: isOnline && humVal !== null ? `${Math.round(humVal)}%` : "--",
    crowdLevel: crowdKey,
    crowdLabel: isOnline && hasTelemetry ? crowd.label : "待連線",
    crowdTone: isOnline && hasTelemetry ? crowd.tone : "unknown",
    freshnessText,
    comfortHint: computeComfortHint(tempVal, humVal, isOnline)
  };
}

async function fetchHardwareNodes(options) {
  const { requester, baseUrl } = options || {};
  const response = await requestJson({
    path: "/api/v1/devices",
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
    items: rawItems.map(formatTelemetry).filter(Boolean),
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
