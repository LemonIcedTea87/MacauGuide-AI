const { getPool } = require("./db");
const {
  normaliseListInput,
  buildListQuery
} = require("./query");

async function main(event = {}) {
  const parsed = normaliseListInput(event);

  if (!parsed.ok) {
    return {
      ok: false,
      error: {
        code: "INVALID_ARGUMENT",
        message: parsed.error
      }
    };
  }

  try {
    const pool = getPool();
    const query = buildListQuery(parsed.filters);

    const [countResult, rowsResult] = await Promise.all([
      pool.query(query.countText, query.countValues),
      pool.query(query.rowsText, query.rowsValues)
    ]);

    return {
      ok: true,
      data: {
        items: rowsResult.rows,
        total: countResult.rows[0].total,
        limit: parsed.filters.limit,
        offset: parsed.filters.offset
      }
    };
  } catch (error) {
    // Details stay in server logs; do not expose database information to clients.
    console.error("[getPlaces] Request failed:", error.message);

    return {
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "暫時無法取得地點資料，請稍後再試。"
      }
    };
  }
}

exports.main = main;
