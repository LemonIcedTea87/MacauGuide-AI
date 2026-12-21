const SEARCH_FIELDS = [
  "p.name_zh",
  "p.name_pt",
  "p.name_en",
  "p.summary_zh",
  "p.description_zh",
  "p.address_zh"
];

function buildWhereClause(filters) {
  const values = [filters.audience];
  const conditions = [
    "p.publication_status = 'published'",
    "(p.audience = $1 OR p.audience = 'both')",
    "c.is_active = TRUE",
    "(c.audience = $1 OR c.audience = 'both')"
  ];

  if (filters.categoryId) {
    values.push(filters.categoryId);
    conditions.push("p.category_id = $" + values.length);
  }

  if (filters.districtId) {
    values.push(filters.districtId);
    conditions.push("p.district_id = $" + values.length);
  }

  if (filters.query) {
    values.push(filters.query);
    const parameter = "$" + values.length;
    const searchConditions = SEARCH_FIELDS.map(
      field => "POSITION(LOWER(" + parameter + ") IN LOWER(COALESCE(" + field + ", ''))) > 0"
    );

    conditions.push("(" + searchConditions.join("\n      OR ") + ")");
  }

  return {
    text: conditions.join("\n      AND "),
    values
  };
}

export function buildPlaceQueries(filters) {
  const where = buildWhereClause(filters);

  const count = {
    text:
      "SELECT COUNT(*)::INTEGER AS total\n" +
      "FROM places p\n" +
      "INNER JOIN categories c ON c.category_id = p.category_id\n" +
      "WHERE " + where.text,
    values: [...where.values]
  };

  const limitParameter = where.values.length + 1;
  const offsetParameter = where.values.length + 2;

  const items = {
    text: [
      "SELECT",
      "  p.place_id AS id,",
      "  p.name_zh AS name,",
      "  p.category_id AS \"categoryId\",",
      "  c.name_zh AS \"categoryLabel\",",
      "  COALESCE(d.district_id, '') AS \"districtId\",",
      "  COALESCE(d.name_zh, '') AS district,",
      "  COALESCE(p.summary_zh, '') AS summary,",
      "  COALESCE(p.description_zh, '') AS description,",
      "  p.audience,",
      "  p.latitude,",
      "  p.longitude,",
      "  p.coordinate_system AS \"coordinateSystem\",",
      "  p.data_status AS \"dataStatus\",",
      "  p.last_verified_at AS \"lastVerifiedAt\",",
      "  COALESCE(evidence.sourced_field_count, 0) AS \"sourcedFieldCount\",",
      "  COALESCE(evidence.verified_field_count, 0) AS \"verifiedFieldCount\"",
      "FROM places p",
      "INNER JOIN categories c ON c.category_id = p.category_id",
      "LEFT JOIN districts d ON d.district_id = p.district_id",
      "LEFT JOIN (",
      "  SELECT",
      "    place_id,",
      "    COUNT(DISTINCT field_key)::INTEGER AS sourced_field_count,",
      "    COUNT(DISTINCT field_key) FILTER (WHERE verification_status = 'verified')::INTEGER AS verified_field_count",
      "  FROM place_field_sources",
      "  GROUP BY place_id",
      ") evidence ON evidence.place_id = p.place_id",
      "WHERE " + where.text,
      "ORDER BY p.name_zh ASC, p.place_id ASC",
      "LIMIT $" + limitParameter,
      "OFFSET $" + offsetParameter
    ].join("\n"),
    values: [...where.values, filters.limit, filters.offset]
  };

  return { count, items };
}
