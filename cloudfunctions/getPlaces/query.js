const ALLOWED_AUDIENCES = ["tourist", "resident"];

function normaliseText(value, maxLength) {
  if (typeof value !== "string") {
    return "";
  }

  return value.trim().slice(0, maxLength);
}

function parseInteger(value, fallback, min, max) {
  const parsed = Number(value);

  if (!Number.isInteger(parsed)) {
    return fallback;
  }

  return Math.min(Math.max(parsed, min), max);
}

function normaliseListInput(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    input = {};
  }

  const audience = input.audience;

  if (!ALLOWED_AUDIENCES.includes(audience)) {
    return {
      ok: false,
      error: "audience must be either 'tourist' or 'resident'."
    };
  }

  return {
    ok: true,
    filters: {
      audience,
      query: normaliseText(input.query, 100),
      categoryId: normaliseText(input.categoryId, 64),
      districtId: normaliseText(input.districtId, 64),
      limit: parseInteger(input.limit, 20, 1, 50),
      offset: parseInteger(input.offset, 0, 0, 100000)
    }
  };
}

function buildListQuery(filters) {
  const values = [filters.audience];
  const conditions = [
    "p.publication_status = 'published'",
    "(p.audience = $1 OR p.audience = 'both')",
    "c.is_active = TRUE"
  ];

  if (filters.categoryId) {
    values.push(filters.categoryId);
    conditions.push(`p.category_id = $${values.length}`);
  }

  if (filters.districtId) {
    values.push(filters.districtId);
    conditions.push(`p.district_id = $${values.length}`);
  }

  if (filters.query) {
    values.push(filters.query);
    const parameter = `$${values.length}`;

    conditions.push(`(
      POSITION(LOWER(${parameter}) IN LOWER(COALESCE(p.name_zh, ''))) > 0
      OR POSITION(LOWER(${parameter}) IN LOWER(COALESCE(p.name_pt, ''))) > 0
      OR POSITION(LOWER(${parameter}) IN LOWER(COALESCE(p.name_en, ''))) > 0
      OR POSITION(LOWER(${parameter}) IN LOWER(COALESCE(p.summary_zh, ''))) > 0
      OR POSITION(LOWER(${parameter}) IN LOWER(COALESCE(p.description_zh, ''))) > 0
      OR POSITION(LOWER(${parameter}) IN LOWER(COALESCE(p.address_zh, ''))) > 0
    )`);
  }

  const whereClause = conditions.join("\n      AND ");

  const countText = `
    SELECT COUNT(*)::INTEGER AS total
    FROM places p
    INNER JOIN categories c
      ON c.category_id = p.category_id
    WHERE ${whereClause}
  `;

  const limitParameter = values.length + 1;
  const offsetParameter = values.length + 2;

  const rowsText = `
    SELECT
      p.place_id AS id,
      p.name_zh AS name,
      p.category_id AS "categoryId",
      c.name_zh AS "categoryLabel",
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
        COUNT(*)::INTEGER AS sourced_field_count,
        COUNT(*) FILTER (
          WHERE verification_status = 'verified'
        )::INTEGER AS verified_field_count
      FROM place_field_sources
      GROUP BY place_id
    ) evidence
      ON evidence.place_id = p.place_id
    WHERE ${whereClause}
    ORDER BY p.name_zh ASC, p.place_id ASC
    LIMIT $${limitParameter}
    OFFSET $${offsetParameter}
  `;

  return {
    countText,
    countValues: values,
    rowsText,
    rowsValues: [...values, filters.limit, filters.offset]
  };
}

module.exports = {
  normaliseListInput,
  buildListQuery
};
