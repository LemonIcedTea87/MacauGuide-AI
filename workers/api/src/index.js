import pg from "pg";
import { parsePlaceFilters, parsePlaceId } from "./filters.js";
import { buildPlaceDetailQueries, buildPlaceQueries } from "./queries.js";

const { Client } = pg;

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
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

    if (request.method !== "GET") {
      return jsonResponse({
        ok: false,
        error: {
          code: "METHOD_NOT_ALLOWED",
          message: "只支援 GET 請求。"
        }
      }, 405, { Allow: "GET, OPTIONS" });
    }

    const connectionString = getConnectionString(env);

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
