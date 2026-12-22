const ALLOWED_AUDIENCES = new Set(["tourist", "resident", "all"]);
const ALLOWED_LANGS = new Set(["zh", "en", "pt"]);
const ID_PATTERN = /^[a-z0-9_-]{1,64}$/;

export function parseLang(raw) {
  if (raw === null || raw === undefined || raw === "") {
    return { ok: true, lang: "zh" };
  }
  const normalized = String(raw).trim().toLowerCase();
  if (!ALLOWED_LANGS.has(normalized)) {
    return {
      ok: false,
      status: 400,
      message: "lang must be 'zh', 'en', or 'pt'."
    };
  }
  return { ok: true, lang: normalized };
}

function readBoundedInteger(value, fallback, min, max, name) {
  if (value === null || value === undefined || value === "") {
    return { ok: true, value: fallback };
  }

  if (!/^\d+$/.test(String(value))) {
    return {
      ok: false,
      message: `${name} must be a non-negative integer.`
    };
  }

  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    return {
      ok: false,
      message: `${name} must be between ${min} and ${max}.`
    };
  }

  return { ok: true, value: parsed };
}

function readOptionalId(value, name) {
  const id = typeof value === "string" ? value.trim() : "";

  if (!id) {
    return { ok: true, value: "" };
  }

  if (!ID_PATTERN.test(id)) {
    return {
      ok: false,
      message: `${name} has an invalid format.`
    };
  }

  return { ok: true, value: id };
}

export function parsePlaceId(rawId) {
  let decoded = "";

  try {
    decoded = typeof rawId === "string" ? decodeURIComponent(rawId).trim() : "";
  } catch {
    return {
      ok: false,
      status: 400,
      message: "placeId has an invalid encoding."
    };
  }

  if (!decoded || !ID_PATTERN.test(decoded)) {
    return {
      ok: false,
      status: 400,
      message: "placeId has an invalid format."
    };
  }

  return {
    ok: true,
    placeId: decoded
  };
}

export function parseDeviceId(rawId) {
  let decoded = "";

  try {
    decoded = typeof rawId === "string" ? decodeURIComponent(rawId).trim() : "";
  } catch {
    return {
      ok: false,
      status: 400,
      message: "deviceId has an invalid encoding."
    };
  }

  if (!decoded || !ID_PATTERN.test(decoded)) {
    return {
      ok: false,
      status: 400,
      message: "deviceId has an invalid format."
    };
  }

  return {
    ok: true,
    deviceId: decoded
  };
}

const ALLOWED_CROWD_LEVELS = new Set(["comfortable", "moderate", "busy", "unknown"]);
const ALLOWED_SOURCE_MODES = new Set(["hardware", "simulator"]);

function parseOptionalBoundedNumber(value, min, max, name) {
  if (value === undefined || value === null || value === "") {
    return { ok: true, value: null };
  }

  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) {
    return {
      ok: false,
      message: `${name} must be a number between ${min} and ${max}.`
    };
  }

  return { ok: true, value: Math.round(num * 10) / 10 };
}

export function parseTelemetryBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      ok: false,
      status: 400,
      message: "Request body must be a JSON object."
    };
  }

  const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
  if (!deviceId || !ID_PATTERN.test(deviceId)) {
    return {
      ok: false,
      status: 400,
      message: "deviceId has an invalid format."
    };
  }

  const temperature = parseOptionalBoundedNumber(body.temperatureC, -10, 60, "temperatureC");
  if (!temperature.ok) {
    return { ok: false, status: 400, message: temperature.message };
  }

  const humidity = parseOptionalBoundedNumber(body.humidityPct, 0, 100, "humidityPct");
  if (!humidity.ok) {
    return { ok: false, status: 400, message: humidity.message };
  }

  const distance = parseOptionalBoundedNumber(body.distanceCm, 0, 5000, "distanceCm");
  if (!distance.ok) {
    return { ok: false, status: 400, message: distance.message };
  }

  const rawCrowd = body.crowdLevel === undefined || body.crowdLevel === null || body.crowdLevel === ""
    ? "unknown"
    : String(body.crowdLevel).trim();

  if (!ALLOWED_CROWD_LEVELS.has(rawCrowd)) {
    return {
      ok: false,
      status: 400,
      message: "crowdLevel must be 'comfortable', 'moderate', 'busy', or 'unknown'."
    };
  }

  const rawSourceMode = body.sourceMode === undefined || body.sourceMode === null || body.sourceMode === ""
    ? "hardware"
    : String(body.sourceMode).trim();

  if (!ALLOWED_SOURCE_MODES.has(rawSourceMode)) {
    return {
      ok: false,
      status: 400,
      message: "sourceMode must be 'hardware' or 'simulator'."
    };
  }

  const buttonPressed = Boolean(body.buttonPressed);

  if (
    temperature.value === null &&
    humidity.value === null &&
    distance.value === null &&
    rawCrowd === "unknown" &&
    !buttonPressed
  ) {
    return {
      ok: false,
      status: 400,
      message: "At least one sensor reading or buttonPressed must be provided."
    };
  }

  return {
    ok: true,
    telemetry: {
      deviceId,
      temperatureC: temperature.value,
      humidityPct: humidity.value,
      crowdLevel: rawCrowd,
      distanceCm: distance.value,
      buttonPressed,
      sourceMode: rawSourceMode
    }
  };
}

const ALLOWED_AI_AUDIENCES = new Set(["tourist", "resident", "all"]);

export function parseAiSearchBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      ok: false,
      status: 400,
      message: "Request body must be a JSON object."
    };
  }

  const query = typeof body.query === "string" ? body.query.trim() : "";

  if (!query) {
    return {
      ok: false,
      status: 400,
      message: "請輸入想查詢的問題或關鍵字。"
    };
  }

  if (query.length > 200) {
    return {
      ok: false,
      status: 400,
      message: "查詢內容不可超過 200 個字元。"
    };
  }

  const rawAudience = body.audience === undefined || body.audience === null || body.audience === ""
    ? "all"
    : String(body.audience).trim();

  if (!ALLOWED_AI_AUDIENCES.has(rawAudience)) {
    return {
      ok: false,
      status: 400,
      message: "audience must be 'tourist', 'resident', or 'all'."
    };
  }

  const history = [];
  if (body.history !== undefined && body.history !== null) {
    if (!Array.isArray(body.history)) {
      return {
        ok: false,
        status: 400,
        message: "history must be an array."
      };
    }

    const recent = body.history.slice(-6);
    for (const item of recent) {
      if (!item || typeof item !== "object") {
        continue;
      }

      const role = item.role === "user" || item.role === "assistant" ? item.role : "";
      const content = typeof item.content === "string" ? item.content.trim().slice(0, 300) : "";

      if (!role || !content) {
        continue;
      }

      const placeIds = Array.isArray(item.placeIds)
        ? item.placeIds
          .filter(id => typeof id === "string" && ID_PATTERN.test(id.trim()))
          .map(id => id.trim())
          .slice(0, 5)
        : [];

      history.push({ role, content, placeIds });
    }
  }

  const langResult = parseLang(body.lang);
  if (!langResult.ok) {
    return langResult;
  }

  let userLocation = null;
  if (body.userLocation !== undefined && body.userLocation !== null) {
    if (typeof body.userLocation !== "object" || Array.isArray(body.userLocation)) {
      return {
        ok: false,
        status: 400,
        message: "userLocation must be an object."
      };
    }

    const lat = Number(body.userLocation.latitude);
    const lng = Number(body.userLocation.longitude);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return {
        ok: false,
        status: 400,
        message: "userLocation must contain valid latitude and longitude."
      };
    }

    userLocation = {
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6))
    };
  }

  return {
    ok: true,
    request: {
      query,
      audience: rawAudience,
      lang: langResult.lang,
      history,
      userLocation
    }
  };
}

const ALLOWED_REPORT_TYPES = new Set([
  "outdated_hours",
  "wrong_address",
  "relocated",
  "facility_update",
  "other"
]);

export function parsePlaceReportBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      ok: false,
      status: 400,
      message: "Request body must be a JSON object."
    };
  }

  const placeId = typeof body.placeId === "string" ? body.placeId.trim() : "";
  if (!placeId || !ID_PATTERN.test(placeId)) {
    return {
      ok: false,
      status: 400,
      message: "placeId has an invalid format."
    };
  }

  const reportType = typeof body.reportType === "string" ? body.reportType.trim() : "";
  if (!ALLOWED_REPORT_TYPES.has(reportType)) {
    return {
      ok: false,
      status: 400,
      message: "請選擇有效的回報類型。"
    };
  }

  const description = typeof body.description === "string" ? body.description.trim() : "";
  if (description.length < 4 || description.length > 500) {
    return {
      ok: false,
      status: 400,
      message: "回報內容需介乎 4 至 500 個字元。"
    };
  }

  const rawUrl = typeof body.suggestedSourceUrl === "string"
    ? body.suggestedSourceUrl.trim()
    : "";

  if (rawUrl) {
    if (rawUrl.length > 300 || (!rawUrl.startsWith("https://") && !rawUrl.startsWith("http://"))) {
      return {
        ok: false,
        status: 400,
        message: "參考來源網址必須為有效的 http(s) 連結（最多 300 字元）。"
      };
    }
  }

  return {
    ok: true,
    report: {
      placeId,
      reportType,
      description,
      suggestedSourceUrl: rawUrl || null
    }
  };
}

export function parsePlaceFilters(searchParams) {
  const audience = searchParams.get("audience");

  if (!ALLOWED_AUDIENCES.has(audience)) {
    return {
      ok: false,
      status: 400,
      message: "audience must be 'tourist', 'resident', or 'all'."
    };
  }

  const query = (searchParams.get("q") || "").trim();

  if (query.length > 100) {
    return {
      ok: false,
      status: 400,
      message: "q must be 100 characters or fewer."
    };
  }

  const category = readOptionalId(
    searchParams.get("categoryId"),
    "categoryId"
  );

  if (!category.ok) {
    return { ok: false, status: 400, message: category.message };
  }

  const district = readOptionalId(
    searchParams.get("districtId"),
    "districtId"
  );

  if (!district.ok) {
    return { ok: false, status: 400, message: district.message };
  }

  const limit = readBoundedInteger(
    searchParams.get("limit"),
    50,
    1,
    100,
    "limit"
  );

  if (!limit.ok) {
    return { ok: false, status: 400, message: limit.message };
  }

  const offset = readBoundedInteger(
    searchParams.get("offset"),
    0,
    0,
    100000,
    "offset"
  );

  if (!offset.ok) {
    return { ok: false, status: 400, message: offset.message };
  }

  const langResult = parseLang(searchParams.get("lang"));
  if (!langResult.ok) {
    return langResult;
  }

  return {
    ok: true,
    filters: {
      audience,
      lang: langResult.lang,
      query,
      categoryId: category.value,
      districtId: district.value,
      limit: limit.value,
      offset: offset.value
    }
  };
}
