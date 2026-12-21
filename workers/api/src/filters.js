const ALLOWED_AUDIENCES = new Set(["tourist", "resident", "all"]);
const ID_PATTERN = /^[a-z0-9_-]{1,64}$/;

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

  return {
    ok: true,
    request: {
      query,
      audience: rawAudience,
      history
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
    20,
    1,
    50,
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

  return {
    ok: true,
    filters: {
      audience,
      query,
      categoryId: category.value,
      districtId: district.value,
      limit: limit.value,
      offset: offset.value
    }
  };
}
