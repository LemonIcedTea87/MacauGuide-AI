import pg from "pg";
import {
  parseAiSearchBody,
  parseDeviceId,
  parseLang,
  parsePlaceFilters,
  parsePlaceId,
  parsePlaceReportBody,
  parseTelemetryBody
} from "./filters.js";
import {
  buildBatchChildrenQueries,
  buildCreateReportQueries,
  buildDeviceAuthQuery,
  buildDeviceStateQueries,
  buildGroundedCatalogQueries,
  buildInsertTelemetryQueries,
  buildLatestTelemetryBatchQuery,
  buildLatestTelemetryForPlaceQuery,
  buildListDevicesQuery,
  buildPlaceDetailQueries,
  buildPlaceQueries,
  buildTriggerDeviceLocateQuery
} from "./queries.js";
import {
  classifyDeviceLocateResult,
  computeDeviceLedState,
  formatTelemetrySnapshot,
  verifyDeviceKey
} from "./hardware.js";
import { generateGroundedAnswer } from "./ai.js";
import { createRateLimiter, getClientIdentifier } from "./ratelimit.js";

const { Client } = pg;
const rateLimiter = createRateLimiter();

const AI_RATE_LIMIT = { limit: 20, windowMs: 60_000 };
const PLACES_RATE_LIMIT = { limit: 120, windowMs: 60_000 };
const REPORT_RATE_LIMIT = { limit: 5, windowMs: 300_000 };
const TELEMETRY_RATE_LIMIT = { limit: 60, windowMs: 60_000 };
const LOCATE_RATE_LIMIT = { limit: 10, windowMs: 60_000 };

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Device-Key"
};

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...JSON_HEADERS,
      ...extraHeaders
    }
  });
}

function getConnectionString(env) {
  // Production uses the Cloudflare Hyperdrive binding.
  // DATABASE_URL is a local-only fallback from .dev.vars.
  return env.HYPERDRIVE?.connectionString || env.DATABASE_URL || "";
}

async function withPostgres(connectionString, callback) {
  if (!connectionString) {
    throw new Error("Database connection is not configured.");
  }

  const client = new Client({ connectionString });
  await client.connect();

  try {
    return await callback(client);
  } finally {
    await client.end();
  }
}

async function checkDatabase(connectionString) {
  if (!connectionString) {
    return false;
  }

  await withPostgres(connectionString, async client => {
    await client.query("SELECT 1 AS connected");
  });

  return true;
}

async function listPlaces(connectionString, filters) {
  const queries = buildPlaceQueries(filters);

  return withPostgres(connectionString, async client => {
    const countResult = await client.query(
      queries.count.text,
      queries.count.values
    );
    const itemsResult = await client.query(
      queries.items.text,
      queries.items.values
    );

    const total = countResult.rows[0]?.total || 0;
    const items = itemsResult.rows;

    return {
      items,
      total,
      limit: filters.limit,
      offset: filters.offset,
      hasMore: filters.offset + items.length < total
    };
  });
}

async function getPlaceDetail(connectionString, placeId, lang = "zh") {
  const queries = buildPlaceDetailQueries(placeId, lang);

  return withPostgres(connectionString, async client => {
    const placeResult = await client.query(
      queries.place.text,
      queries.place.values
    );

    const place = placeResult.rows[0];

    if (!place) {
      return null;
    }

    const openingHoursResult = await client.query(
      queries.openingHours.text,
      queries.openingHours.values
    );
    const facilitiesResult = await client.query(
      queries.facilities.text,
      queries.facilities.values
    );
    const fieldSourcesResult = await client.query(
      queries.fieldSources.text,
      queries.fieldSources.values
    );

    const telemetryQuery = buildLatestTelemetryForPlaceQuery(placeId);
    const telemetryResult = await client.query(
      telemetryQuery.text,
      telemetryQuery.values
    );
    const liveTelemetry = telemetryResult.rows[0]
      ? formatTelemetrySnapshot(telemetryResult.rows[0])
      : null;

    return {
      ...place,
      openingHours: openingHoursResult.rows,
      facilities: facilitiesResult.rows,
      fieldSources: fieldSourcesResult.rows,
      liveTelemetry
    };
  });
}

async function fetchGroundedCatalog(connectionString, audience, lang = "zh") {
  const { places: placesQuery } = buildGroundedCatalogQueries(audience, lang);

  return withPostgres(connectionString, async client => {
    const placesResult = await client.query(placesQuery.text, placesQuery.values);
    const places = placesResult.rows;

    if (places.length === 0) {
      return [];
    }

    const placeIds = places.map(p => p.id);
    const childQueries = buildBatchChildrenQueries(placeIds);

    const hoursResult = await client.query(
      childQueries.openingHours.text,
      childQueries.openingHours.values
    );
    const facilitiesResult = await client.query(
      childQueries.facilities.text,
      childQueries.facilities.values
    );
    const sourcesResult = await client.query(
      childQueries.fieldSources.text,
      childQueries.fieldSources.values
    );
    const telemetryQuery = buildLatestTelemetryBatchQuery(placeIds);
    const telemetryResult = await client.query(
      telemetryQuery.text,
      telemetryQuery.values
    );

    const hoursByPlace = new Map();
    const facilitiesByPlace = new Map();
    const sourcesByPlace = new Map();
    const telemetryByPlace = new Map();

    for (const row of hoursResult.rows) {
      if (!hoursByPlace.has(row.placeId)) {
        hoursByPlace.set(row.placeId, []);
      }
      hoursByPlace.get(row.placeId).push(row);
    }

    for (const row of facilitiesResult.rows) {
      if (!facilitiesByPlace.has(row.placeId)) {
        facilitiesByPlace.set(row.placeId, []);
      }
      facilitiesByPlace.get(row.placeId).push(row);
    }

    for (const row of sourcesResult.rows) {
      if (!sourcesByPlace.has(row.placeId)) {
        sourcesByPlace.set(row.placeId, []);
      }
      sourcesByPlace.get(row.placeId).push(row);
    }

    for (const row of telemetryResult.rows) {
      telemetryByPlace.set(row.placeId, formatTelemetrySnapshot(row));
    }

    return places.map(place => ({
      ...place,
      openingHours: hoursByPlace.get(place.id) || [],
      facilities: facilitiesByPlace.get(place.id) || [],
      fieldSources: sourcesByPlace.get(place.id) || [],
      liveTelemetry: telemetryByPlace.get(place.id) || null
    }));
  });
}

async function createPlaceReport(connectionString, report) {
  const queries = buildCreateReportQueries(report);

  return withPostgres(connectionString, async client => {
    const existsResult = await client.query(
      queries.verifyPlace.text,
      queries.verifyPlace.values
    );

    if (!existsResult.rows[0]) {
      return null;
    }

    const insertResult = await client.query(
      queries.insertReport.text,
      queries.insertReport.values
    );

    return insertResult.rows[0];
  });
}

async function ingestTelemetry(connectionString, telemetry, rawDeviceKey) {
  const authQuery = buildDeviceAuthQuery(telemetry.deviceId);

  return withPostgres(connectionString, async client => {
    const authResult = await client.query(authQuery.text, authQuery.values);
    const device = authResult.rows[0];

    if (!device || !device.isActive) {
      return { ok: false, status: 401, code: "UNAUTHORIZED", message: "未授權或已停用的硬體節點。" };
    }

    const validKey = await verifyDeviceKey(rawDeviceKey, device.tokenHash);
    if (!validKey) {
      return { ok: false, status: 401, code: "UNAUTHORIZED", message: "裝置金鑰驗證失敗。" };
    }

    const queries = buildInsertTelemetryQueries(telemetry, device.placeId);
    const inserted = await client.query(queries.insertTelemetry.text, queries.insertTelemetry.values);
    await client.query(queries.touchDevice.text, queries.touchDevice.values);

    return {
      ok: true,
      data: {
        ...inserted.rows[0],
        deviceName: device.deviceName
      }
    };
  });
}

async function listHardwareDevices(connectionString, lang = "zh") {
  const query = buildListDevicesQuery(lang);

  return withPostgres(connectionString, async client => {
    const result = await client.query(query.text, query.values);
    return result.rows.map(row => ({
      placeId: row.placeId,
      placeName: row.placeName,
      categoryId: row.categoryId,
      categoryLabel: row.categoryLabel,
      district: row.district,
      imageUrl: row.imageUrl,
      ...formatTelemetrySnapshot(row)
    }));
  });
}

async function getDeviceState(connectionString, deviceId) {
  const queries = buildDeviceStateQueries(deviceId);

  return withPostgres(connectionString, async client => {
    const deviceResult = await client.query(queries.device.text, queries.device.values);
    const device = deviceResult.rows[0];

    if (!device) {
      return null;
    }

    const hoursResult = await client.query(queries.openingHours.text, [device.placeId]);
    const led = computeDeviceLedState({
      openingHours: hoursResult.rows,
      ledOverride: device.ledOverride,
      ledOverrideUntil: device.ledOverrideUntil
    });
    const snapshot = formatTelemetrySnapshot(device);

    return {
      deviceId: device.deviceId,
      deviceName: device.deviceName,
      placeId: device.placeId,
      placeName: device.placeName,
      placeNameEn: device.placeNameEn,
      bleName: device.bleName,
      macauTime: led.macauNow.timeString,
      macauDateTime: led.macauNow.displayText,
      openingState: led.liveStatus.state,
      openingLabel: led.liveStatus.summary,
      ledMode: led.ledMode,
      ledColor: led.ledColor,
      blink: led.blink,
      overrideRemainingSec: led.overrideRemainingSec,
      latestTelemetry: snapshot
    };
  });
}

async function triggerDeviceLocate(connectionString, deviceId) {
  const query = buildTriggerDeviceLocateQuery(deviceId);

  return withPostgres(connectionString, async client => {
    const result = await client.query(query.text, query.values);
    return classifyDeviceLocateResult(result.rows[0]);
  });
}

function extractPlaceIdPath(pathname) {
  const prefix = "/api/v1/places/";

  if (!pathname.startsWith(prefix)) {
    return null;
  }

  const remainder = pathname.slice(prefix.length);

  if (!remainder || remainder.includes("/")) {
    return null;
  }

  return remainder;
}

function extractDeviceActionPath(pathname) {
  const match = pathname.match(/^\/api\/v1\/devices\/([^/]+)\/(state|locate)$/);
  if (!match) {
    return null;
  }
  return {
    rawDeviceId: match[1],
    action: match[2]
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          ...JSON_HEADERS,
          "Access-Control-Max-Age": "86400"
        }
      });
    }

    const connectionString = getConnectionString(env);

    if (url.pathname === "/api/v1/telemetry") {
      if (request.method !== "POST") {
        return jsonResponse({
          ok: false,
          error: {
            code: "METHOD_NOT_ALLOWED",
            message: "硬體感測數據上報只支援 POST 請求。"
          }
        }, 405, { Allow: "POST, OPTIONS" });
      }

      const telemetryLimit = rateLimiter.check(
        `telemetry:${getClientIdentifier(request)}`,
        TELEMETRY_RATE_LIMIT
      );

      if (!telemetryLimit.allowed) {
        return jsonResponse({
          ok: false,
          error: {
            code: "TOO_MANY_REQUESTS",
            message: "感測器上報過於頻繁，請稍候再試。"
          }
        }, 429, {
          "Retry-After": String(telemetryLimit.retryAfterSeconds),
          "X-RateLimit-Limit": String(telemetryLimit.limit),
          "X-RateLimit-Remaining": "0"
        });
      }

      const deviceKey = request.headers.get("X-Device-Key") || "";
      if (!deviceKey.trim()) {
        return jsonResponse({
          ok: false,
          error: {
            code: "UNAUTHORIZED",
            message: "缺少 X-Device-Key 裝置驗證標頭。"
          }
        }, 401);
      }

      let body = null;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({
          ok: false,
          error: {
            code: "INVALID_ARGUMENT",
            message: "請求內容必須為有效的 JSON。"
          }
        }, 400);
      }

      const parsed = parseTelemetryBody(body);
      if (!parsed.ok) {
        return jsonResponse({
          ok: false,
          error: {
            code: "INVALID_ARGUMENT",
            message: parsed.message
          }
        }, parsed.status);
      }

      if (!connectionString) {
        return jsonResponse({
          ok: false,
          error: {
            code: "DATABASE_NOT_CONFIGURED",
            message: "API 尚未設定資料庫連線。"
          }
        }, 503);
      }

      try {
        const result = await ingestTelemetry(connectionString, parsed.telemetry, deviceKey);
        if (!result.ok) {
          return jsonResponse({
            ok: false,
            error: {
              code: result.code,
              message: result.message
            }
          }, result.status);
        }

        return jsonResponse({
          ok: true,
          data: result.data
        }, 201);
      } catch (error) {
        console.error("[telemetry] Insert failed:", error.message);
        return jsonResponse({
          ok: false,
          error: {
            code: "INTERNAL_ERROR",
            message: "暫時無法寫入硬體感測數據，請稍後再試。"
          }
        }, 500);
      }
    }

    const deviceAction = extractDeviceActionPath(url.pathname);
    if (deviceAction && deviceAction.action === "locate") {
      if (request.method !== "POST") {
        return jsonResponse({
          ok: false,
          error: {
            code: "METHOD_NOT_ALLOWED",
            message: "遠端亮燈定位只支援 POST 請求。"
          }
        }, 405, { Allow: "POST, OPTIONS" });
      }

      const locateLimit = rateLimiter.check(
        `locate:${getClientIdentifier(request)}`,
        LOCATE_RATE_LIMIT
      );
      if (!locateLimit.allowed) {
        return jsonResponse({
          ok: false,
          error: {
            code: "TOO_MANY_REQUESTS",
            message: "亮燈定位指令過於頻繁，請稍候再試。"
          }
        }, 429, {
          "Retry-After": String(locateLimit.retryAfterSeconds),
          "X-RateLimit-Limit": String(locateLimit.limit),
          "X-RateLimit-Remaining": "0"
        });
      }

      const parsedDevice = parseDeviceId(deviceAction.rawDeviceId);
      if (!parsedDevice.ok) {
        return jsonResponse({
          ok: false,
          error: {
            code: "INVALID_ARGUMENT",
            message: parsedDevice.message
          }
        }, parsedDevice.status);
      }

      if (!connectionString) {
        return jsonResponse({
          ok: false,
          error: {
            code: "DATABASE_NOT_CONFIGURED",
            message: "API 尚未設定資料庫連線。"
          }
        }, 503);
      }

      try {
        const locate = await triggerDeviceLocate(connectionString, parsedDevice.deviceId);
        if (locate.status === "not_found") {
          return jsonResponse({
            ok: false,
            error: {
              code: "NOT_FOUND",
              message: "找不到這個啟用中的硬體節點。"
            }
          }, 404);
        }

        if (locate.status === "offline") {
          return jsonResponse({
            ok: false,
            error: {
              code: "DEVICE_OFFLINE",
              message: "硬體節點目前離線，無法發送亮燈定位指令。請確認裝置供電及連線後再試。"
            }
          }, 409);
        }

        return jsonResponse({
          ok: true,
          data: {
            ...locate.data,
            ledColor: "blue",
            durationSeconds: 20
          }
        });
      } catch (error) {
        console.error("[device-locate] Update failed:", error.message);
        return jsonResponse({
          ok: false,
          error: {
            code: "INTERNAL_ERROR",
            message: "暫時無法發送亮燈定位指令，請稍後再試。"
          }
        }, 500);
      }
    }

    if (url.pathname === "/api/v1/reports") {
      if (request.method !== "POST") {
        return jsonResponse({
          ok: false,
          error: {
            code: "METHOD_NOT_ALLOWED",
            message: "勘誤回報只支援 POST 請求。"
          }
        }, 405, { Allow: "POST, OPTIONS" });
      }

      const reportLimit = rateLimiter.check(
        `report:${getClientIdentifier(request)}`,
        REPORT_RATE_LIMIT
      );

      if (!reportLimit.allowed) {
        return jsonResponse({
          ok: false,
          error: {
            code: "TOO_MANY_REQUESTS",
            message: "回報提交過於頻繁，請稍後再試。"
          }
        }, 429, {
          "Retry-After": String(reportLimit.retryAfterSeconds),
          "X-RateLimit-Limit": String(reportLimit.limit),
          "X-RateLimit-Remaining": "0"
        });
      }

      let body = null;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({
          ok: false,
          error: {
            code: "INVALID_ARGUMENT",
            message: "請求內容必須為有效的 JSON。"
          }
        }, 400);
      }

      const parsed = parsePlaceReportBody(body);

      if (!parsed.ok) {
        return jsonResponse({
          ok: false,
          error: {
            code: "INVALID_ARGUMENT",
            message: parsed.message
          }
        }, parsed.status);
      }

      if (!connectionString) {
        return jsonResponse({
          ok: false,
          error: {
            code: "DATABASE_NOT_CONFIGURED",
            message: "API 尚未設定資料庫連線。"
          }
        }, 503);
      }

      try {
        const created = await createPlaceReport(connectionString, parsed.report);

        if (!created) {
          return jsonResponse({
            ok: false,
            error: {
              code: "NOT_FOUND",
              message: "找不到這個已發佈地點。"
            }
          }, 404);
        }

        return jsonResponse({
          ok: true,
          data: created
        }, 201);
      } catch (error) {
        console.error("[reports] Insert failed:", error.message);
        return jsonResponse({
          ok: false,
          error: {
            code: "INTERNAL_ERROR",
            message: "暫時無法提交回報，請稍後再試。"
          }
        }, 500);
      }
    }

    if (url.pathname === "/api/v1/ai/search") {
      if (request.method !== "POST") {
        return jsonResponse({
          ok: false,
          error: {
            code: "METHOD_NOT_ALLOWED",
            message: "AI 搜尋只支援 POST 請求。"
          }
        }, 405, { Allow: "POST, OPTIONS" });
      }

      const aiLimit = rateLimiter.check(
        `ai:${getClientIdentifier(request)}`,
        AI_RATE_LIMIT
      );

      if (!aiLimit.allowed) {
        return jsonResponse({
          ok: false,
          error: {
            code: "TOO_MANY_REQUESTS",
            message: "查詢過於頻繁，請稍候再試。"
          }
        }, 429, {
          "Retry-After": String(aiLimit.retryAfterSeconds),
          "X-RateLimit-Limit": String(aiLimit.limit),
          "X-RateLimit-Remaining": "0"
        });
      }

      let body = null;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({
          ok: false,
          error: {
            code: "INVALID_ARGUMENT",
            message: "請求內容必須為有效的 JSON。"
          }
        }, 400);
      }

      const parsed = parseAiSearchBody(body);

      if (!parsed.ok) {
        return jsonResponse({
          ok: false,
          error: {
            code: "INVALID_ARGUMENT",
            message: parsed.message
          }
        }, parsed.status);
      }

      if (!connectionString) {
        return jsonResponse({
          ok: false,
          error: {
            code: "DATABASE_NOT_CONFIGURED",
            message: "API 尚未設定資料庫連線。"
          }
        }, 503);
      }

      try {
        const catalogPlaces = await fetchGroundedCatalog(
          connectionString,
          parsed.request.audience,
          parsed.request.lang
        );
        const data = await generateGroundedAnswer({
          query: parsed.request.query,
          catalogPlaces,
          history: parsed.request.history,
          lang: parsed.request.lang,
          userLocation: parsed.request.userLocation,
          aiBinding: env.AI
        });

        return jsonResponse({
          ok: true,
          data,
          meta: {
            audience: parsed.request.audience,
            lang: parsed.request.lang,
            query: parsed.request.query
          }
        });
      } catch (error) {
        console.error("[ai-search] Failed:", error.message);
        return jsonResponse({
          ok: false,
          error: {
            code: "INTERNAL_ERROR",
            message: "暫時無法完成 AI 查詢，請稍後再試。"
          }
        }, 500);
      }
    }

    if (request.method !== "GET") {
      return jsonResponse({
        ok: false,
        error: {
          code: "METHOD_NOT_ALLOWED",
          message: "只支援 GET 請求。"
        }
      }, 405, { Allow: "GET, OPTIONS" });
    }

    if (url.pathname === "/health") {
      try {
        const connected = await checkDatabase(connectionString);
        return jsonResponse({
          ok: connected,
          data: {
            service: "MacauGuide API",
            database: connected ? "connected" : "not_configured",
            connection: env.HYPERDRIVE ? "hyperdrive" : "local"
          }
        }, connected ? 200 : 503);
      } catch (error) {
        console.error("[health] Database check failed:", error.message);
        return jsonResponse({
          ok: false,
          error: {
            code: "DATABASE_UNAVAILABLE",
            message: "目前無法連接資料庫。"
          }
        }, 503);
      }
    }

    if (url.pathname === "/api/v1/devices") {
      const devicesLimit = rateLimiter.check(
        `places:${getClientIdentifier(request)}`,
        PLACES_RATE_LIMIT
      );
      if (!devicesLimit.allowed) {
        return jsonResponse({
          ok: false,
          error: {
            code: "TOO_MANY_REQUESTS",
            message: "請求過於頻繁，請稍候再試。"
          }
        }, 429, {
          "Retry-After": String(devicesLimit.retryAfterSeconds),
          "X-RateLimit-Limit": String(devicesLimit.limit),
          "X-RateLimit-Remaining": "0"
        });
      }

      const parsedLang = parseLang(url.searchParams.get("lang"));
      if (!parsedLang.ok) {
        return jsonResponse({
          ok: false,
          error: {
            code: "INVALID_ARGUMENT",
            message: parsedLang.message
          }
        }, parsedLang.status);
      }

      if (!connectionString) {
        return jsonResponse({
          ok: false,
          error: {
            code: "DATABASE_NOT_CONFIGURED",
            message: "API 尚未設定資料庫連線。"
          }
        }, 503);
      }

      try {
        const items = await listHardwareDevices(connectionString, parsedLang.lang);
        return jsonResponse({
          ok: true,
          data: {
            items,
            total: items.length
          }
        });
      } catch (error) {
        console.error("[devices] Query failed:", error.message);
        return jsonResponse({
          ok: false,
          error: {
            code: "INTERNAL_ERROR",
            message: "暫時無法取得硬體節點列表，請稍後再試。"
          }
        }, 500);
      }
    }

    if (deviceAction && deviceAction.action === "state") {
      const parsedDevice = parseDeviceId(deviceAction.rawDeviceId);
      if (!parsedDevice.ok) {
        return jsonResponse({
          ok: false,
          error: {
            code: "INVALID_ARGUMENT",
            message: parsedDevice.message
          }
        }, parsedDevice.status);
      }

      if (!connectionString) {
        return jsonResponse({
          ok: false,
          error: {
            code: "DATABASE_NOT_CONFIGURED",
            message: "API 尚未設定資料庫連線。"
          }
        }, 503);
      }

      try {
        const state = await getDeviceState(connectionString, parsedDevice.deviceId);
        if (!state) {
          return jsonResponse({
            ok: false,
            error: {
              code: "NOT_FOUND",
              message: "找不到這個啟用中的硬體節點。"
            }
          }, 404);
        }

        return jsonResponse({
          ok: true,
          data: state
        });
      } catch (error) {
        console.error("[device-state] Query failed:", error.message);
        return jsonResponse({
          ok: false,
          error: {
            code: "INTERNAL_ERROR",
            message: "暫時無法取得節點狀態，請稍後再試。"
          }
        }, 500);
      }
    }

    const detailPathId = extractPlaceIdPath(url.pathname);

    if (url.pathname === "/api/v1/places" || detailPathId !== null) {
      const placesLimit = rateLimiter.check(
        `places:${getClientIdentifier(request)}`,
        PLACES_RATE_LIMIT
      );

      if (!placesLimit.allowed) {
        return jsonResponse({
          ok: false,
          error: {
            code: "TOO_MANY_REQUESTS",
            message: "請求過於頻繁，請稍候再試。"
          }
        }, 429, {
          "Retry-After": String(placesLimit.retryAfterSeconds),
          "X-RateLimit-Limit": String(placesLimit.limit),
          "X-RateLimit-Remaining": "0"
        });
      }
    }

    if (detailPathId !== null) {
      const parsedId = parsePlaceId(detailPathId);

      if (!parsedId.ok) {
        return jsonResponse({
          ok: false,
          error: {
            code: "INVALID_ARGUMENT",
            message: parsedId.message
          }
        }, parsedId.status);
      }

      const parsedLang = parseLang(url.searchParams.get("lang"));
      if (!parsedLang.ok) {
        return jsonResponse({
          ok: false,
          error: {
            code: "INVALID_ARGUMENT",
            message: parsedLang.message
          }
        }, parsedLang.status);
      }

      if (!connectionString) {
        return jsonResponse({
          ok: false,
          error: {
            code: "DATABASE_NOT_CONFIGURED",
            message: "API 尚未設定資料庫連線。"
          }
        }, 503);
      }

      try {
        const place = await getPlaceDetail(connectionString, parsedId.placeId, parsedLang.lang);

        if (!place) {
          return jsonResponse({
            ok: false,
            error: {
              code: "NOT_FOUND",
              message: "找不到這個地點。"
            }
          }, 404);
        }

        return jsonResponse({
          ok: true,
          data: place
        });
      } catch (error) {
        console.error("[place-detail] Query failed:", error.message);
        return jsonResponse({
          ok: false,
          error: {
            code: "INTERNAL_ERROR",
            message: "暫時無法取得地點詳情，請稍後再試。"
          }
        }, 500);
      }
    }

    if (url.pathname !== "/api/v1/places") {
      return jsonResponse({
        ok: false,
        error: {
          code: "NOT_FOUND",
          message: "找不到這個 API 路徑。"
        }
      }, 404);
    }

    const parsed = parsePlaceFilters(url.searchParams);

    if (!parsed.ok) {
      return jsonResponse({
        ok: false,
        error: {
          code: "INVALID_ARGUMENT",
          message: parsed.message
        }
      }, parsed.status);
    }

    if (!connectionString) {
      return jsonResponse({
        ok: false,
        error: {
          code: "DATABASE_NOT_CONFIGURED",
          message: "API 尚未設定資料庫連線。"
        }
      }, 503);
    }

    try {
      const data = await listPlaces(connectionString, parsed.filters);
      return jsonResponse({
        ok: true,
        data,
        meta: {
          audience: parsed.filters.audience,
          lang: parsed.filters.lang
        }
      });
    } catch (error) {
      console.error("[places] Query failed:", error.message);
      return jsonResponse({
        ok: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "暫時無法取得地點資料，請稍後再試。"
        }
      }, 500);
    }
  }
};
