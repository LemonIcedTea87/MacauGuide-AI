import pg from "pg";
import {
  parseAiSearchBody,
  parsePlaceFilters,
  parsePlaceId,
  parsePlaceReportBody
} from "./filters.js";
import {
  buildBatchChildrenQueries,
  buildCreateReportQueries,
  buildGroundedCatalogQueries,
  buildPlaceDetailQueries,
  buildPlaceQueries
} from "./queries.js";
import { generateGroundedAnswer } from "./ai.js";
import { createRateLimiter, getClientIdentifier } from "./ratelimit.js";

const { Client } = pg;
const rateLimiter = createRateLimiter();

const AI_RATE_LIMIT = { limit: 20, windowMs: 60_000 };
const PLACES_RATE_LIMIT = { limit: 120, windowMs: 60_000 };
const REPORT_RATE_LIMIT = { limit: 5, windowMs: 300_000 };

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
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

async function getPlaceDetail(connectionString, placeId) {
  const queries = buildPlaceDetailQueries(placeId);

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

    return {
      ...place,
      openingHours: openingHoursResult.rows,
      facilities: facilitiesResult.rows,
      fieldSources: fieldSourcesResult.rows
    };
  });
}

async function fetchGroundedCatalog(connectionString, audience) {
  const { places: placesQuery } = buildGroundedCatalogQueries(audience);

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

    const hoursByPlace = new Map();
    const facilitiesByPlace = new Map();
    const sourcesByPlace = new Map();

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

    return places.map(place => ({
      ...place,
      openingHours: hoursByPlace.get(place.id) || [],
      facilities: facilitiesByPlace.get(place.id) || [],
      fieldSources: sourcesByPlace.get(place.id) || []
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
          parsed.request.audience
        );
        const data = await generateGroundedAnswer({
          query: parsed.request.query,
          catalogPlaces,
          history: parsed.request.history,
          aiBinding: env.AI
        });

        return jsonResponse({
          ok: true,
          data,
          meta: {
            audience: parsed.request.audience,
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
        const place = await getPlaceDetail(connectionString, parsedId.placeId);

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
          audience: parsed.filters.audience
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
