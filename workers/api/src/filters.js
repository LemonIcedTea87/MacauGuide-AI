const ALLOWED_AUDIENCES = new Set(["tourist", "resident"]);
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

export function parsePlaceFilters(searchParams) {
  const audience = searchParams.get("audience");

  if (!ALLOWED_AUDIENCES.has(audience)) {
    return {
      ok: false,
      status: 400,
      message: "audience must be either 'tourist' or 'resident'."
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
