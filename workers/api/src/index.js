import { neon } from "@neondatabase/serverless";
import { parsePlaceFilters } from "./filters.js";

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

async function checkDatabase(databaseUrl) {
  if (!databaseUrl) {
    return false;
  }

  const sql = neon(databaseUrl);
  await sql`SELECT 1 AS connected`;
  return true;
}

async function listPlaces(databaseUrl, filters) {
  const sql = neon(databaseUrl);
  const {
    audience,
    query,
    categoryId,
    districtId,
    limit,
    offset
  } = filters;

  const [countRows, items] = await Promise.all([
    sql`
      SELECT COUNT(*)::INTEGER AS total
      FROM places p
      INNER JOIN categories c
        ON c.category_id = p.category_id
      WHERE p.publication_status = 'published'
        AND (p.audience = ${audience} OR p.audience = 'both')
        AND c.is_active = TRUE
        AND (c.audience = ${audience} OR c.audience = 'both')
        AND (${categoryId} = '' OR p.category_id = ${categoryId})
        AND (${districtId} = '' OR p.district_id = ${districtId})
        AND (
          ${query} = ''
          OR POSITION(LOWER(${query}) IN LOWER(COALESCE(p.name_zh, ''))) > 0
          OR POSITION(LOWER(${query}) IN LOWER(COALESCE(p.name_pt, ''))) > 0
          OR POSITION(LOWER(${query}) IN LOWER(COALESCE(p.name_en, ''))) > 0
          OR POSITION(LOWER(${query}) IN LOWER(COALESCE(p.summary_zh, ''))) > 0
          OR POSITION(LOWER(${query}) IN LOWER(COALESCE(p.description_zh, ''))) > 0
          OR POSITION(LOWER(${query}) IN LOWER(COALESCE(p.address_zh, ''))) > 0
        )
    `,
    sql`
      SELECT
        p.place_id AS id,
        p.name_zh AS name,
        p.category_id AS "categoryId",
        c.name_zh AS "categoryLabel",
        COALESCE(d.district_id, '') AS "districtId",
        COALESCE(d.name_zh, '') AS district,
        COALESCE(p.summary_zh, '') AS summary,
        COALESCE(p.description_zh, '') AS description,
        p.audience,
        p.latitude,
        p.longitude,
        p.coordinate_system AS "coordinateSystem",
        p.data_status AS "dataStatus",
        p.last_verified_at AS "lastVerifiedAt",
        COALESCE(evidence.sourced_field_count, 0) AS "sourcedFieldCount",
        COALESCE(evidence.verified_field_count, 0) AS "verifiedFieldCount"
      FROM places p
      INNER JOIN categories c
        ON c.category_id = p.category_id
      LEFT JOIN districts d
        ON d.district_id = p.district_id
      LEFT JOIN (
        SELECT
          place_id,
          COUNT(DISTINCT field_key)::INTEGER AS sourced_field_count,
          COUNT(DISTINCT field_key) FILTER (
            WHERE verification_status = 'verified'
          )::INTEGER AS verified_field_count
        FROM place_field_sources
        GROUP BY place_id
      ) evidence
        ON evidence.place_id = p.place_id
      WHERE p.publication_status = 'published'
        AND (p.audience = ${audience} OR p.audience = 'both')
        AND c.is_active = TRUE
        AND (c.audience = ${audience} OR c.audience = 'both')
        AND (${categoryId} = '' OR p.category_id = ${categoryId})
        AND (${districtId} = '' OR p.district_id = ${districtId})
        AND (
          ${query} = ''
          OR POSITION(LOWER(${query}) IN LOWER(COALESCE(p.name_zh, ''))) > 0
          OR POSITION(LOWER(${query}) IN LOWER(COALESCE(p.name_pt, ''))) > 0
          OR POSITION(LOWER(${query}) IN LOWER(COALESCE(p.name_en, ''))) > 0
          OR POSITION(LOWER(${query}) IN LOWER(COALESCE(p.summary_zh, ''))) > 0
          OR POSITION(LOWER(${query}) IN LOWER(COALESCE(p.description_zh, ''))) > 0
          OR POSITION(LOWER(${query}) IN LOWER(COALESCE(p.address_zh, ''))) > 0
        )
      ORDER BY p.name_zh ASC, p.place_id ASC
      LIMIT ${limit}
      OFFSET ${offset}
    `
  ]);

  const total = countRows[0]?.total || 0;

  return {
    items,
    total,
    limit,
    offset,
    hasMore: offset + items.length < total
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
        const connected = await checkDatabase(env.DATABASE_URL);
        return jsonResponse({
          ok: connected,
          data: {
            service: "MacauGuide API",
            database: connected ? "connected" : "not_configured"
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

    if (!env.DATABASE_URL) {
      return jsonResponse({
        ok: false,
        error: {
          code: "DATABASE_NOT_CONFIGURED",
          message: "API 尚未設定資料庫連線。"
        }
      }, 503);
    }

    try {
      const data = await listPlaces(env.DATABASE_URL, parsed.filters);
      return jsonResponse({
        ok: true,
        data,
        meta: {
          audience: parsed.filters.audience
        }
      });
    } catch (error) {
      // Keep database details out of the public response.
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
