const {
  ENABLE_DEMO_FALLBACK
} = require("../config/api");

const {
  DEMO_PLACES
} = require("../data/places");

const {
  requestJson
} = require("./api");

const {
  evaluateOpeningStatus,
  getWeekdayLabels
} = require("./hours");

const {
  formatTelemetry
} = require("./hardware");

const {
  getCurrentLang,
  getMessages,
  normalizeLang
} = require("./i18n");

const CATEGORY_VISUALS = {
  heritage: { symbol: "🏛️", coverTone: "warm" },
  museum: { symbol: "🏺", coverTone: "blue" },
  landmark: { symbol: "🏙️", coverTone: "green" },
  shopping: { symbol: "🛍️", coverTone: "warm" },
  library: { symbol: "📚", coverTone: "blue" },
  park: { symbol: "🌳", coverTone: "green" },
  public_service: { symbol: "🏢", coverTone: "warm" },
  transport: { symbol: "🚌", coverTone: "blue" }
};

const WEEKDAY_LABELS = [
  "星期日",
  "星期一",
  "星期二",
  "星期三",
  "星期四",
  "星期五",
  "星期六"
];

const FIELD_KEY_LABELS = {
  zh: {
    name_zh: "中文名稱",
    summary_zh: "簡介",
    description_zh: "地點介紹",
    address_zh: "地址",
    coordinates: "座標",
    opening_hours: "開放時間",
    contact: "聯絡資訊"
  },
  en: {
    name_zh: "Official Name",
    summary_zh: "Summary",
    description_zh: "Description",
    address_zh: "Address",
    coordinates: "Coordinates",
    opening_hours: "Opening Hours",
    contact: "Contact"
  },
  pt: {
    name_zh: "Nome Oficial",
    summary_zh: "Resumo",
    description_zh: "Descrição",
    address_zh: "Morada",
    coordinates: "Coordenadas",
    opening_hours: "Horário",
    contact: "Contacto"
  }
};

const liveCatalogEmptyByAudience = {
  tourist: false,
  resident: false
};

function resetCatalogState() {
  liveCatalogEmptyByAudience.tourist = false;
  liveCatalogEmptyByAudience.resident = false;
}

function getCategoryVisual(categoryId) {
  return CATEGORY_VISUALS[categoryId] || { symbol: "📍", coverTone: "green" };
}

function formatDateOnly(isoValue) {
  if (!isoValue) {
    return "";
  }

  const text = String(isoValue);
  return text.length >= 10 ? text.slice(0, 10) : text;
}

function getStatusMeta(dataStatus, isDemo, lang) {
  const code = normalizeLang(lang || getCurrentLang());
  const copy = {
    zh: {
      demo: ["示範", "示範資料", "示範資料（尚未核實）"],
      verified: ["已核實", "已核實資料", "已核實"],
      outdated: ["待更新", "資料可能過時", "資料可能過時，需重新核查"],
      pending: ["待核實", "尚待核實", "尚待核實"]
    },
    en: {
      demo: ["Demo", "Demo Data", "Demo Data (Unverified)"],
      verified: ["Verified", "Verified", "Verified"],
      outdated: ["Outdated", "May Be Outdated", "May be outdated; pending review"],
      pending: ["Pending", "Unverified", "Pending verification"]
    },
    pt: {
      demo: ["Demo", "Demo", "Dados de demonstração"],
      verified: ["Verificado", "Verificado", "Verificado"],
      outdated: ["Desatual.", "Desatualizado", "Pode estar desatualizado"],
      pending: ["Pendente", "Por verificar", "Por verificar"]
    }
  }[code] || {};

  if (isDemo) {
    return { badgeLabel: copy.demo[0], heroBadgeLabel: copy.demo[1], statusLabel: copy.demo[2], statusTone: "pending" };
  }
  if (dataStatus === "verified") {
    return { badgeLabel: copy.verified[0], heroBadgeLabel: copy.verified[1], statusLabel: copy.verified[2], statusTone: "verified" };
  }
  if (dataStatus === "outdated") {
    return { badgeLabel: copy.outdated[0], heroBadgeLabel: copy.outdated[1], statusLabel: copy.outdated[2], statusTone: "outdated" };
  }
  return { badgeLabel: copy.pending[0], heroBadgeLabel: copy.pending[1], statusLabel: copy.pending[2], statusTone: "pending" };
}

function normalizePlaceSummary(raw, options) {
  const isDemo = Boolean(options && options.isDemo);
  const lang = normalizeLang((options && options.lang) || getCurrentLang());
  const visual = getCategoryVisual(raw.categoryId);
  const dataStatus = isDemo ? "unverified" : (raw.dataStatus || "unverified");
  const statusMeta = getStatusMeta(dataStatus, isDemo, lang);

  return {
    id: raw.id,
    name: raw.name || "",
    nameZh: raw.nameZh || "",
    namePt: raw.namePt || "",
    nameEn: raw.nameEn || "",
    categoryId: raw.categoryId || "",
    categoryLabel: raw.categoryLabel || "",
    districtId: raw.districtId || "",
    district: raw.district || (lang === "zh" ? "澳門" : (lang === "pt" ? "Macau" : "Macao")),
    summary: raw.summary || "",
    description: raw.description || "",
    audience: raw.audience || "tourist",
    symbol: raw.symbol || visual.symbol,
    coverTone: raw.coverTone || visual.coverTone,
    imageUrl: raw.imageUrl || "",
    imageCredit: raw.imageCredit || "",
    latitude: raw.latitude !== undefined ? raw.latitude : null,
    longitude: raw.longitude !== undefined ? raw.longitude : null,
    coordinateSystem: raw.coordinateSystem || null,
    dataStatus,
    lastVerifiedAt: raw.lastVerifiedAt || null,
    lastVerifiedDate: formatDateOnly(raw.lastVerifiedAt),
    sourcedFieldCount: Number(raw.sourcedFieldCount) || 0,
    verifiedFieldCount: Number(raw.verifiedFieldCount) || 0,
    isDemo,
    badgeLabel: statusMeta.badgeLabel,
    heroBadgeLabel: statusMeta.heroBadgeLabel,
    statusLabel: statusMeta.statusLabel,
    statusTone: statusMeta.statusTone
  };
}

function formatOpeningHourRow(row, todayDayOfWeek, lang) {
  const code = normalizeLang(lang || getCurrentLang());
  const weekdays = getWeekdayLabels(code);
  const closedText = code === "en" ? "Closed" : (code === "pt" ? "Encerrado" : "休息");
  const specialSuffix = code === "en" ? " (Special)" : (code === "pt" ? " (Data especial)" : "（指定日期）");
  const dayLabel = row.specificDate
    ? `${row.specificDate}${specialSuffix}`
    : (weekdays[row.dayOfWeek] || "");

  const timeLabel = row.isClosed
    ? closedText
    : `${row.openTime || "--:--"} - ${row.closeTime || "--:--"}`;

  const isToday = !row.specificDate && Number(row.dayOfWeek) === todayDayOfWeek;

  return {
    dayLabel,
    timeLabel,
    note: row.note || "",
    isClosed: Boolean(row.isClosed),
    isToday
  };
}

function formatFacilityRow(row, lang) {
  const code = normalizeLang(lang || getCurrentLang());
  const labels = {
    zh: { available: "提供", unavailable: "不提供", unknown: "未知／待核實" },
    en: { available: "Available", unavailable: "Not Available", unknown: "Unknown" },
    pt: { available: "Disponível", unavailable: "Indisponível", unknown: "Desconhecido" }
  }[code];

  let availabilityLabel = labels.unknown;
  let availabilityTone = "unknown";

  if (row.availability === "available") {
    availabilityLabel = labels.available;
    availabilityTone = "available";
  } else if (row.availability === "not_available") {
    availabilityLabel = labels.unavailable;
    availabilityTone = "unavailable";
  }

  return {
    id: row.id,
    name: row.name || row.id,
    availability: row.availability || "unknown",
    availabilityLabel,
    availabilityTone,
    notes: row.notes || ""
  };
}

function formatFieldKeyLabel(fieldKey, lang) {
  const code = normalizeLang(lang || getCurrentLang());
  const map = FIELD_KEY_LABELS[code] || FIELD_KEY_LABELS.zh;
  if (!fieldKey) {
    return code === "en" ? "General" : (code === "pt" ? "Geral" : "一般資料");
  }

  if (map[fieldKey]) {
    return map[fieldKey];
  }

  if (fieldKey.startsWith("facility:")) {
    const sub = fieldKey.slice("facility:".length);
    return code === "en" ? `Facility (${sub})` : (code === "pt" ? `Instalação (${sub})` : `設施（${sub}）`);
  }

  return fieldKey;
}

function formatFieldSourceRow(row, lang) {
  const code = normalizeLang(lang || getCurrentLang());
  const statusMeta = getStatusMeta(row.verificationStatus, false, code);

  return {
    fieldKey: row.fieldKey || "",
    fieldLabel: formatFieldKeyLabel(row.fieldKey, code),
    sourceId: row.sourceId || "",
    sourceName: row.sourceName || (code === "en" ? "Unnamed Source" : (code === "pt" ? "Fonte sem nome" : "未命名來源")),
    publisher: row.publisher || "",
    sourceType: row.sourceType || "",
    evidenceUrl: row.evidenceUrl || "",
    verificationStatus: row.verificationStatus || "unverified",
    verificationLabel: statusMeta.badgeLabel,
    verificationTone: statusMeta.statusTone,
    checkedDate: formatDateOnly(row.checkedAt),
    notes: row.notes || ""
  };
}

const NON_OFFICIAL_WEBSITE_HOSTS = [
  "openstreetmap.org",
  "webmap.gis.gov.mo",
  "wikimedia.org",
  "wikipedia.org"
];

const GENERAL_PORTAL_HOSTS = [
  "macaotourism.gov.mo"
];

function extractOfficialWebsite(fieldSources) {
  if (!Array.isArray(fieldSources) || fieldSources.length === 0) {
    return null;
  }

  let best = null;
  let bestRank = -1;

  for (const item of fieldSources) {
    const rawUrl = item && typeof item.evidenceUrl === "string" ? item.evidenceUrl.trim() : "";
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
      continue;
    }

    const lower = rawUrl.toLowerCase();
    if (NON_OFFICIAL_WEBSITE_HOSTS.some(host => lower.includes(host))) {
      continue;
    }

    let rank = 3; // Venue-specific / department official site (highest priority)
    if (lower.includes("iam.gov.mo")) {
      rank = 2; // Municipal Affairs Bureau (prefer csraem.gov.mo / wh.mo if also present)
    } else if (GENERAL_PORTAL_HOSTS.some(host => lower.includes(host))) {
      rank = 1; // Macao Government Tourism Office fallback portal
    }

    if (rank > bestRank) {
      bestRank = rank;
      best = {
        url: rawUrl,
        displayUrl: rawUrl.replace(/^https?:\/\//i, "").replace(/\/$/, ""),
        sourceName: (item && (item.sourceName || item.publisher)) || ""
      };
    }
  }

  return best;
}

function normalizePlaceDetail(raw, options) {
  const lang = normalizeLang((options && options.lang) || getCurrentLang());
  const base = normalizePlaceSummary(raw, { ...(options || {}), lang });
  const rawHours = Array.isArray(raw.openingHours) ? raw.openingHours : [];
  const openingStatus = evaluateOpeningStatus(rawHours, undefined, lang);
  const openingHours = rawHours.map(row => formatOpeningHourRow(row, openingStatus.todayDayOfWeek, lang));
  const facilities = Array.isArray(raw.facilities)
    ? raw.facilities.map(row => formatFacilityRow(row, lang))
    : [];
  const fieldSources = Array.isArray(raw.fieldSources)
    ? raw.fieldSources.map(row => formatFieldSourceRow(row, lang))
    : [];
  const officialWebsite = extractOfficialWebsite(raw.fieldSources);

  return {
    ...base,
    nameZh: raw.nameZh || "",
    namePt: raw.namePt || "",
    nameEn: raw.nameEn || "",
    address: raw.address || "",
    officialWebsite,
    latitude: raw.latitude !== undefined ? raw.latitude : null,
    longitude: raw.longitude !== undefined ? raw.longitude : null,
    coordinateSystem: raw.coordinateSystem || null,
    openingStatus,
    openingHours,
    facilities,
    fieldSources,
    liveTelemetry: formatTelemetry(raw.liveTelemetry, lang)
  };
}

function filterDemoPlaces(filters) {
  const audience = filters && filters.audience === "resident" ? "resident" : "tourist";
  const categoryId = filters && filters.categoryId ? filters.categoryId : "all";
  const districtId = filters && filters.districtId ? filters.districtId : "all";
  const keyword = filters && filters.query ? String(filters.query).trim().toLowerCase() : "";

  return DEMO_PLACES
    .filter(place => {
      if (place.audience !== audience) {
        return false;
      }

      if (categoryId !== "all" && place.categoryId !== categoryId) {
        return false;
      }

      if (
        districtId !== "all" &&
        place.district !== districtId &&
        place.districtId !== districtId
      ) {
        return false;
      }

      if (!keyword) {
        return true;
      }

      const searchText = [
        place.name,
        place.categoryLabel,
        place.district,
        place.summary,
        place.description
      ].join(" ").toLowerCase();

      return searchText.includes(keyword);
    })
    .map(place => normalizePlaceSummary(place, { isDemo: true }));
}

function buildDistrictOptions(places, lang) {
  const t = getMessages(lang || getCurrentLang());
  const seen = {};
  const options = [{ id: "all", label: t.allDistricts }];

  (places || []).forEach(place => {
    const id = place.districtId || place.district;
    const label = place.district;

    if (id && label && !seen[id]) {
      seen[id] = true;
      options.push({ id, label });
    }
  });

  return options;
}

const API_ID_PATTERN = /^[a-z0-9_-]{1,64}$/;

async function fetchPlaces(params) {
  const {
    audience = "tourist",
    lang,
    query = "",
    categoryId = "all",
    districtId = "all",
    limit = 60,
    offset = 0,
    allowEmptyDbDemoFallback = ENABLE_DEMO_FALLBACK,
    requester,
    baseUrl
  } = params || {};

  const resolvedLang = normalizeLang(lang || getCurrentLang());
  const trimmedQuery = String(query || "").trim();
  const effectiveCategoryId = categoryId && categoryId !== "all" ? categoryId : "";
  const effectiveDistrictId = districtId && districtId !== "all" ? districtId : "";
  const apiDistrictId = API_ID_PATTERN.test(effectiveDistrictId)
    ? effectiveDistrictId
    : "";
  const isUnfiltered = !trimmedQuery && !effectiveCategoryId && !effectiveDistrictId;

  const response = await requestJson({
    path: "/api/v1/places",
    query: {
      audience,
      lang: resolvedLang,
      q: trimmedQuery,
      categoryId: effectiveCategoryId,
      districtId: apiDistrictId,
      limit,
      offset
    },
    requester,
    baseUrl
  });

  if (!response.ok) {
    return {
      ok: false,
      source: "error",
      isDemo: false,
      items: [],
      total: 0,
      hasMore: false,
      notice: "",
      error: response.error
    };
  }

  const payload = response.data || {};
  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  const total = Number(payload.total) || 0;

  if (total > 0) {
    liveCatalogEmptyByAudience[audience] = false;
    return {
      ok: true,
      source: "api",
      isDemo: false,
      items: rawItems.map(item => normalizePlaceSummary(item, { isDemo: false, lang: resolvedLang })),
      total,
      hasMore: Boolean(payload.hasMore),
      notice: ""
    };
  }

  if (isUnfiltered) {
    liveCatalogEmptyByAudience[audience] = true;
  }

  if (allowEmptyDbDemoFallback && liveCatalogEmptyByAudience[audience]) {
    const demoItems = filterDemoPlaces({
      audience,
      query: trimmedQuery,
      categoryId,
      districtId
    });

    return {
      ok: true,
      source: "demo_empty_db",
      isDemo: true,
      items: demoItems,
      total: demoItems.length,
      hasMore: false,
      notice: "已連接雲端 API（目前正式地點為 0 筆），以下顯示開發示範資料以供預覽。"
    };
  }

  return {
    ok: true,
    source: "api",
    isDemo: false,
    items: [],
    total: 0,
    hasMore: false,
    notice: ""
  };
}

async function fetchPlaceDetail(placeId, options) {
  const {
    isDemoHint = false,
    lang,
    requester,
    baseUrl
  } = options || {};

  const resolvedLang = normalizeLang(lang || getCurrentLang());

  if (isDemoHint) {
    const demoPlace = DEMO_PLACES.find(item => item.id === placeId);

    if (!demoPlace) {
      return {
        ok: false,
        source: "demo",
        statusCode: 404,
        error: {
          code: "NOT_FOUND",
          message: "找不到這筆示範地點資料。"
        }
      };
    }

    return {
      ok: true,
      source: "demo",
      isDemo: true,
      place: normalizePlaceDetail(demoPlace, { isDemo: true, lang: resolvedLang })
    };
  }

  const response = await requestJson({
    path: `/api/v1/places/${encodeURIComponent(String(placeId || ""))}`,
    query: { lang: resolvedLang },
    requester,
    baseUrl
  });

  if (!response.ok) {
    return {
      ok: false,
      source: "error",
      statusCode: response.statusCode,
      error: response.error
    };
  }

  return {
    ok: true,
    source: "api",
    isDemo: false,
    place: normalizePlaceDetail(response.data || {}, { isDemo: false, lang: resolvedLang })
  };
}

function getAiModeMeta(mode, sufficientData, lang) {
  const code = normalizeLang(lang || getCurrentLang());
  const copy = {
    zh: {
      insufficient: "暫無足夠官方資料",
      fallback: "官方結構化資料摘要",
      ai: "AI 依據官方資料回答"
    },
    en: {
      insufficient: "Insufficient Official Data",
      fallback: "Official Structured Summary",
      ai: "Grounded Official AI Answer"
    },
    pt: {
      insufficient: "Dados Oficiais Insuficientes",
      fallback: "Resumo Oficial Estruturado",
      ai: "Resposta IA com Dados Oficiais"
    }
  }[code];

  if (!sufficientData || mode === "insufficient_data") {
    return { modeLabel: copy.insufficient, modeTone: "pending" };
  }
  if (mode === "grounded_fallback") {
    return { modeLabel: copy.fallback, modeTone: "verified" };
  }
  return { modeLabel: copy.ai, modeTone: "verified" };
}

const {
  formatDistanceShort
} = require("./geo");

async function askAiAssistant(params) {
  const {
    query = "",
    audience = "all",
    lang,
    history = [],
    userLocation = null,
    requester,
    baseUrl
  } = params || {};

  const resolvedLang = normalizeLang(lang || getCurrentLang());
  const trimmedQuery = String(query || "").trim();

  if (!trimmedQuery) {
    return {
      ok: false,
      error: {
        code: "INVALID_ARGUMENT",
        message: getMessages(resolvedLang).toastEnterQuery
      }
    };
  }

  const sanitizedHistory = Array.isArray(history)
    ? history.slice(-6).map(item => ({
      role: item.role,
      content: String(item.content || "").slice(0, 300),
      placeIds: Array.isArray(item.placeIds) ? item.placeIds.slice(0, 5) : []
    }))
    : [];

  const requestData = {
    query: trimmedQuery,
    audience,
    lang: resolvedLang,
    history: sanitizedHistory
  };

  if (
    userLocation &&
    Number.isFinite(Number(userLocation.latitude)) &&
    Number.isFinite(Number(userLocation.longitude))
  ) {
    requestData.userLocation = {
      latitude: Number(userLocation.latitude),
      longitude: Number(userLocation.longitude)
    };
  }

  const response = await requestJson({
    path: "/api/v1/ai/search",
    method: "POST",
    data: requestData,
    timeout: 20000,
    requester,
    baseUrl
  });

  if (!response.ok) {
    return {
      ok: false,
      statusCode: response.statusCode,
      error: response.error
    };
  }

  const payload = response.data || {};
  const sufficientData = Boolean(payload.sufficientData);
  const modeMeta = getAiModeMeta(payload.mode, sufficientData, resolvedLang);

  const matchedPlaces = Array.isArray(payload.matchedPlaces)
    ? payload.matchedPlaces.map(item => {
      const normalized = normalizePlaceSummary(item, { isDemo: false, lang: resolvedLang });
      const distanceMeters = typeof item.distanceMeters === "number" && Number.isFinite(item.distanceMeters)
        ? item.distanceMeters
        : null;
      return {
        ...normalized,
        distanceMeters,
        distanceLabel: distanceMeters !== null ? formatDistanceShort(distanceMeters, resolvedLang) : ""
      };
    })
    : [];

  const citations = Array.isArray(payload.citations)
    ? payload.citations.map(item => ({
      placeId: item.placeId || "",
      placeName: item.placeName || "",
      fieldKey: item.fieldKey || "",
      fieldLabel: formatFieldKeyLabel(item.fieldKey, resolvedLang),
      sourceName: item.sourceName || "Official Source",
      publisher: item.publisher || "",
      checkedDate: formatDateOnly(item.checkedAt),
      evidenceUrl: item.evidenceUrl || ""
    }))
    : [];

  return {
    ok: true,
    result: {
      answer: payload.answer || "",
      sufficientData,
      mode: payload.mode || "ai",
      macauTime: payload.macauTime || "",
      modeLabel: modeMeta.modeLabel,
      modeTone: modeMeta.modeTone,
      matchedPlaces,
      citations,
      disclaimer: payload.disclaimer || ""
    }
  };
}

async function submitPlaceReport(params) {
  const {
    placeId = "",
    reportType = "",
    description = "",
    suggestedSourceUrl = "",
    requester,
    baseUrl
  } = params || {};

  const trimmedDesc = String(description || "").trim();

  if (trimmedDesc.length < 4) {
    return {
      ok: false,
      error: {
        code: "INVALID_ARGUMENT",
        message: "請輸入至少 4 個字的具體說明。"
      }
    };
  }

  const response = await requestJson({
    path: "/api/v1/reports",
    method: "POST",
    data: {
      placeId,
      reportType,
      description: trimmedDesc,
      suggestedSourceUrl: String(suggestedSourceUrl || "").trim()
    },
    timeout: 12000,
    requester,
    baseUrl
  });

  if (!response.ok) {
    return {
      ok: false,
      statusCode: response.statusCode,
      error: response.error
    };
  }

  return {
    ok: true,
    report: response.data
  };
}

module.exports = {
  askAiAssistant,
  buildDistrictOptions,
  extractOfficialWebsite,
  fetchPlaceDetail,
  fetchPlaces,
  filterDemoPlaces,
  normalizePlaceDetail,
  normalizePlaceSummary,
  resetCatalogState,
  submitPlaceReport
};
