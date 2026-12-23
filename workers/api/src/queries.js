import { TELEMETRY_STALE_MINUTES } from "./hardware.js";

const SEARCH_FIELDS = [
  "p.name_zh",
  "p.name_pt",
  "p.name_en",
  "p.summary_zh",
  "p.summary_en",
  "p.summary_pt",
  "p.description_zh",
  "p.description_en",
  "p.description_pt",
  "p.address_zh",
  "p.address_en",
  "p.address_pt"
];

function localizedColumns(lang) {
  if (lang === "en") {
    return {
      placeName: "COALESCE(NULLIF(p.name_en, ''), p.name_zh)",
      categoryLabel: "COALESCE(NULLIF(c.name_en, ''), c.name_zh)",
      district: "COALESCE(NULLIF(d.name_en, ''), d.name_zh, '')",
      distAlias: "COALESCE(NULLIF(dist.name_en, ''), dist.name_zh, '')",
      summary: "COALESCE(NULLIF(p.summary_en, ''), p.summary_zh, '')",
      description: "COALESCE(NULLIF(p.description_en, ''), p.description_zh, '')",
      address: "COALESCE(NULLIF(p.address_en, ''), p.address_zh, '')",
      facilityName: "COALESCE(NULLIF(ft.name_en, ''), ft.name_zh)"
    };
  }
  if (lang === "pt") {
    return {
      placeName: "COALESCE(NULLIF(p.name_pt, ''), p.name_zh)",
      categoryLabel: "COALESCE(NULLIF(c.name_pt, ''), NULLIF(c.name_en, ''), c.name_zh)",
      district: "COALESCE(NULLIF(d.name_pt, ''), d.name_zh, '')",
      distAlias: "COALESCE(NULLIF(dist.name_pt, ''), dist.name_zh, '')",
      summary: "COALESCE(NULLIF(p.summary_pt, ''), p.summary_zh, '')",
      description: "COALESCE(NULLIF(p.description_pt, ''), p.description_zh, '')",
      address: "COALESCE(NULLIF(p.address_pt, ''), p.address_zh, '')",
      facilityName: "COALESCE(NULLIF(ft.name_pt, ''), NULLIF(ft.name_en, ''), ft.name_zh)"
    };
  }
  return {
    placeName: "p.name_zh",
    categoryLabel: "c.name_zh",
    district: "COALESCE(d.name_zh, '')",
    distAlias: "COALESCE(dist.name_zh, '')",
    summary: "COALESCE(p.summary_zh, '')",
    description: "COALESCE(p.description_zh, '')",
    address: "COALESCE(p.address_zh, '')",
    facilityName: "ft.name_zh"
  };
}

function buildWhereClause(filters) {
  const values = [];
  const conditions = [
    "p.publication_status = 'published'",
    "c.is_active = TRUE"
  ];

  if (filters.audience === "tourist" || filters.audience === "resident") {
    values.push(filters.audience);
    const audienceParam = "$" + values.length;
    conditions.push(`(p.audience = ${audienceParam} OR p.audience = 'both')`);
    conditions.push(`(c.audience = ${audienceParam} OR c.audience = 'both')`);
  }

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
  const cols = localizedColumns(filters.lang);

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
      `  ${cols.placeName} AS name,`,
      "  p.name_zh AS \"nameZh\",",
      "  p.name_pt AS \"namePt\",",
      "  p.name_en AS \"nameEn\",",
      "  p.category_id AS \"categoryId\",",
      `  ${cols.categoryLabel} AS "categoryLabel",`,
      "  COALESCE(d.district_id, '') AS \"districtId\",",
      `  ${cols.district} AS district,`,
      `  ${cols.summary} AS summary,`,
      `  ${cols.description} AS description,`,
      "  COALESCE(p.image_url, '') AS \"imageUrl\",",
      "  COALESCE(p.image_credit, '') AS \"imageCredit\",",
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
      `ORDER BY ${cols.placeName} ASC, p.place_id ASC`,
      "LIMIT $" + limitParameter,
      "OFFSET $" + offsetParameter
    ].join("\n"),
    values: [...where.values, filters.limit, filters.offset]
  };

  return { count, items };
}

export function buildPlaceDetailQueries(placeId, lang = "zh") {
  const cols = localizedColumns(lang);

  const place = {
    text: [
      "SELECT",
      "  p.place_id AS id,",
      `  ${cols.placeName} AS name,`,
      "  p.name_zh AS \"nameZh\",",
      "  p.name_pt AS \"namePt\",",
      "  p.name_en AS \"nameEn\",",
      "  p.category_id AS \"categoryId\",",
      `  ${cols.categoryLabel} AS "categoryLabel",`,
      "  COALESCE(d.district_id, '') AS \"districtId\",",
      `  ${cols.district} AS district,`,
      `  ${cols.summary} AS summary,`,
      `  ${cols.description} AS description,`,
      `  ${cols.address} AS address,`,
      "  COALESCE(p.image_url, '') AS \"imageUrl\",",
      "  COALESCE(p.image_credit, '') AS \"imageCredit\",",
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
      "  WHERE place_id = $1",
      "  GROUP BY place_id",
      ") evidence ON evidence.place_id = p.place_id",
      "WHERE p.place_id = $1",
      "  AND p.publication_status = 'published'",
      "  AND c.is_active = TRUE",
      "LIMIT 1"
    ].join("\n"),
    values: [placeId]
  };

  const openingHours = {
    text: [
      "SELECT",
      "  day_of_week AS \"dayOfWeek\",",
      "  TO_CHAR(specific_date, 'YYYY-MM-DD') AS \"specificDate\",",
      "  is_closed AS \"isClosed\",",
      "  TO_CHAR(open_time, 'HH24:MI') AS \"openTime\",",
      "  TO_CHAR(close_time, 'HH24:MI') AS \"closeTime\",",
      "  COALESCE(note, '') AS note",
      "FROM place_opening_hours",
      "WHERE place_id = $1",
      "ORDER BY specific_date NULLS FIRST, day_of_week ASC, open_time ASC"
    ].join("\n"),
    values: [placeId]
  };

  const facilities = {
    text: [
      "SELECT",
      "  pf.facility_type_id AS id,",
      `  ${cols.facilityName} AS name,`,
      "  pf.availability,",
      "  COALESCE(pf.notes, '') AS notes",
      "FROM place_facilities pf",
      "INNER JOIN facility_types ft ON ft.facility_type_id = pf.facility_type_id",
      "WHERE pf.place_id = $1",
      "  AND ft.is_active = TRUE",
      `ORDER BY ${cols.facilityName} ASC, pf.facility_type_id ASC`
    ].join("\n"),
    values: [placeId]
  };

  const fieldSources = {
    text: [
      "SELECT",
      "  pfs.field_key AS \"fieldKey\",",
      "  pfs.verification_status AS \"verificationStatus\",",
      "  pfs.checked_at AS \"checkedAt\",",
      "  COALESCE(pfs.evidence_url, ds.source_url, '') AS \"evidenceUrl\",",
      "  COALESCE(pfs.notes, '') AS notes,",
      "  ds.source_id AS \"sourceId\",",
      "  ds.name AS \"sourceName\",",
      "  COALESCE(ds.publisher, '') AS publisher,",
      "  ds.source_type AS \"sourceType\"",
      "FROM place_field_sources pfs",
      "INNER JOIN data_sources ds ON ds.source_id = pfs.source_id",
      "WHERE pfs.place_id = $1",
      "ORDER BY pfs.field_key ASC, pfs.checked_at DESC NULLS LAST, pfs.evidence_id ASC"
    ].join("\n"),
    values: [placeId]
  };

  return {
    place,
    openingHours,
    facilities,
    fieldSources
  };
}

export function buildGroundedCatalogQueries(audience = "all", lang = "zh") {
  const cols = localizedColumns(lang);
  const values = [];
  const conditions = [
    "p.publication_status = 'published'",
    "c.is_active = TRUE"
  ];

  if (audience === "tourist" || audience === "resident") {
    values.push(audience);
    conditions.push("(p.audience = $1 OR p.audience = 'both')");
    conditions.push("(c.audience = $1 OR c.audience = 'both')");
  }

  const places = {
    text: [
      "SELECT",
      "  p.place_id AS id,",
      `  ${cols.placeName} AS name,`,
      "  p.name_zh AS \"nameZh\",",
      "  p.name_pt AS \"namePt\",",
      "  p.name_en AS \"nameEn\",",
      "  p.category_id AS \"categoryId\",",
      `  ${cols.categoryLabel} AS "categoryLabel",`,
      "  COALESCE(d.district_id, '') AS \"districtId\",",
      `  ${cols.district} AS district,`,
      `  ${cols.summary} AS summary,`,
      `  ${cols.description} AS description,`,
      `  ${cols.address} AS address,`,
      "  COALESCE(p.image_url, '') AS \"imageUrl\",",
      "  COALESCE(p.image_credit, '') AS \"imageCredit\",",
      "  p.audience,",
      "  p.latitude,",
      "  p.longitude,",
      "  p.coordinate_system AS \"coordinateSystem\",",
      "  p.data_status AS \"dataStatus\",",
      "  p.last_verified_at AS \"lastVerifiedAt\"",
      "FROM places p",
      "INNER JOIN categories c ON c.category_id = p.category_id",
      "LEFT JOIN districts d ON d.district_id = p.district_id",
      "WHERE " + conditions.join("\n  AND "),
      "ORDER BY p.name_zh ASC, p.place_id ASC",
      "LIMIT 100"
    ].join("\n"),
    values
  };

  return { places };
}

export function buildBatchChildrenQueries(placeIds) {
  const openingHours = {
    text: [
      "SELECT",
      "  place_id AS \"placeId\",",
      "  day_of_week AS \"dayOfWeek\",",
      "  TO_CHAR(specific_date, 'YYYY-MM-DD') AS \"specificDate\",",
      "  is_closed AS \"isClosed\",",
      "  TO_CHAR(open_time, 'HH24:MI') AS \"openTime\",",
      "  TO_CHAR(close_time, 'HH24:MI') AS \"closeTime\",",
      "  COALESCE(note, '') AS note",
      "FROM place_opening_hours",
      "WHERE place_id = ANY($1::text[])",
      "ORDER BY place_id ASC, specific_date NULLS FIRST, day_of_week ASC, open_time ASC"
    ].join("\n"),
    values: [placeIds]
  };

  const facilities = {
    text: [
      "SELECT",
      "  pf.place_id AS \"placeId\",",
      "  pf.facility_type_id AS id,",
      "  ft.name_zh AS name,",
      "  pf.availability,",
      "  COALESCE(pf.notes, '') AS notes",
      "FROM place_facilities pf",
      "INNER JOIN facility_types ft ON ft.facility_type_id = pf.facility_type_id",
      "WHERE pf.place_id = ANY($1::text[])",
      "  AND ft.is_active = TRUE",
      "ORDER BY pf.place_id ASC, ft.name_zh ASC"
    ].join("\n"),
    values: [placeIds]
  };

  const fieldSources = {
    text: [
      "SELECT",
      "  pfs.place_id AS \"placeId\",",
      "  pfs.field_key AS \"fieldKey\",",
      "  pfs.verification_status AS \"verificationStatus\",",
      "  pfs.checked_at AS \"checkedAt\",",
      "  COALESCE(pfs.evidence_url, ds.source_url, '') AS \"evidenceUrl\",",
      "  COALESCE(pfs.notes, '') AS notes,",
      "  ds.source_id AS \"sourceId\",",
      "  ds.name AS \"sourceName\",",
      "  COALESCE(ds.publisher, '') AS publisher,",
      "  ds.source_type AS \"sourceType\"",
      "FROM place_field_sources pfs",
      "INNER JOIN data_sources ds ON ds.source_id = pfs.source_id",
      "WHERE pfs.place_id = ANY($1::text[])",
      "ORDER BY pfs.place_id ASC, pfs.field_key ASC, pfs.checked_at DESC NULLS LAST"
    ].join("\n"),
    values: [placeIds]
  };

  return { openingHours, facilities, fieldSources };
}

export function buildCreateReportQueries(report) {
  const verifyPlace = {
    text: [
      "SELECT place_id AS id",
      "FROM places",
      "WHERE place_id = $1",
      "  AND publication_status = 'published'",
      "LIMIT 1"
    ].join("\n"),
    values: [report.placeId]
  };

  const insertReport = {
    text: [
      "INSERT INTO place_reports (",
      "  place_id,",
      "  report_type,",
      "  description,",
      "  suggested_source_url,",
      "  status",
      ")",
      "VALUES ($1, $2, $3, $4, 'pending')",
      "RETURNING",
      "  report_id AS \"reportId\",",
      "  place_id AS \"placeId\",",
      "  report_type AS \"reportType\",",
      "  status,",
      "  created_at AS \"createdAt\""
    ].join("\n"),
    values: [
      report.placeId,
      report.reportType,
      report.description,
      report.suggestedSourceUrl
    ]
  };

  return { verifyPlace, insertReport };
}

export function buildDeviceAuthQuery(deviceId) {
  return {
    text: [
      "SELECT",
      "  device_id AS \"deviceId\",",
      "  place_id AS \"placeId\",",
      "  device_name AS \"deviceName\",",
      "  token_hash AS \"tokenHash\",",
      "  is_active AS \"isActive\"",
      "FROM place_devices",
      "WHERE device_id = $1",
      "LIMIT 1"
    ].join("\n"),
    values: [deviceId]
  };
}

export function buildInsertTelemetryQueries(telemetry, placeId) {
  const insertTelemetry = {
    text: [
      "INSERT INTO place_telemetry (",
      "  device_id,",
      "  place_id,",
      "  temperature_c,",
      "  humidity_pct,",
      "  crowd_level,",
      "  distance_cm,",
      "  button_pressed,",
      "  source_mode",
      ")",
      "VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
      "RETURNING",
      "  telemetry_id AS \"telemetryId\",",
      "  device_id AS \"deviceId\",",
      "  place_id AS \"placeId\",",
      "  temperature_c AS \"temperatureC\",",
      "  humidity_pct AS \"humidityPct\",",
      "  crowd_level AS \"crowdLevel\",",
      "  distance_cm AS \"distanceCm\",",
      "  button_pressed AS \"buttonPressed\",",
      "  source_mode AS \"sourceMode\",",
      "  recorded_at AS \"recordedAt\""
    ].join("\n"),
    values: [
      telemetry.deviceId,
      placeId,
      telemetry.temperatureC,
      telemetry.humidityPct,
      telemetry.crowdLevel,
      telemetry.distanceCm,
      telemetry.buttonPressed,
      telemetry.sourceMode
    ]
  };

  const touchDevice = {
    text: [
      "UPDATE place_devices",
      "SET last_seen_at = NOW()",
      "WHERE device_id = $1"
    ].join("\n"),
    values: [telemetry.deviceId]
  };

  return { insertTelemetry, touchDevice };
}

export function buildLatestTelemetryForPlaceQuery(placeId) {
  return {
    text: [
      "SELECT",
      "  d.device_id AS \"deviceId\",",
      "  d.place_id AS \"placeId\",",
      "  d.device_name AS \"deviceName\",",
      "  d.hardware_model AS \"hardwareModel\",",
      "  COALESCE(d.ble_name, '') AS \"bleName\",",
      "  COALESCE(d.nfc_tag_uid, '') AS \"nfcTagUid\",",
      "  d.last_seen_at AS \"lastSeenAt\",",
      "  t.temperature_c AS \"temperatureC\",",
      "  t.humidity_pct AS \"humidityPct\",",
      "  t.crowd_level AS \"crowdLevel\",",
      "  t.distance_cm AS \"distanceCm\",",
      "  t.button_pressed AS \"buttonPressed\",",
      "  t.source_mode AS \"sourceMode\",",
      "  t.recorded_at AS \"recordedAt\"",
      "FROM place_devices d",
      "LEFT JOIN LATERAL (",
      "  SELECT",
      "    temperature_c,",
      "    humidity_pct,",
      "    crowd_level,",
      "    distance_cm,",
      "    button_pressed,",
      "    source_mode,",
      "    recorded_at",
      "  FROM place_telemetry",
      "  WHERE device_id = d.device_id",
      "  ORDER BY recorded_at DESC",
      "  LIMIT 1",
      ") t ON TRUE",
      "WHERE d.place_id = $1",
      "  AND d.is_active = TRUE",
      "ORDER BY t.recorded_at DESC NULLS LAST, d.last_seen_at DESC NULLS LAST, d.device_id ASC",
      "LIMIT 1"
    ].join("\n"),
    values: [placeId]
  };
}

export function buildLatestTelemetryBatchQuery(placeIds) {
  return {
    text: [
      "SELECT DISTINCT ON (d.place_id)",
      "  d.device_id AS \"deviceId\",",
      "  d.place_id AS \"placeId\",",
      "  d.device_name AS \"deviceName\",",
      "  d.hardware_model AS \"hardwareModel\",",
      "  COALESCE(d.ble_name, '') AS \"bleName\",",
      "  COALESCE(d.nfc_tag_uid, '') AS \"nfcTagUid\",",
      "  d.last_seen_at AS \"lastSeenAt\",",
      "  t.temperature_c AS \"temperatureC\",",
      "  t.humidity_pct AS \"humidityPct\",",
      "  t.crowd_level AS \"crowdLevel\",",
      "  t.distance_cm AS \"distanceCm\",",
      "  t.button_pressed AS \"buttonPressed\",",
      "  t.source_mode AS \"sourceMode\",",
      "  t.recorded_at AS \"recordedAt\"",
      "FROM place_devices d",
      "LEFT JOIN LATERAL (",
      "  SELECT",
      "    temperature_c,",
      "    humidity_pct,",
      "    crowd_level,",
      "    distance_cm,",
      "    button_pressed,",
      "    source_mode,",
      "    recorded_at",
      "  FROM place_telemetry",
      "  WHERE device_id = d.device_id",
      "  ORDER BY recorded_at DESC",
      "  LIMIT 1",
      ") t ON TRUE",
      "WHERE d.place_id = ANY($1::text[])",
      "  AND d.is_active = TRUE",
      "ORDER BY d.place_id ASC, t.recorded_at DESC NULLS LAST, d.last_seen_at DESC NULLS LAST"
    ].join("\n"),
    values: [placeIds]
  };
}

export function buildListDevicesQuery(lang = "zh") {
  const cols = localizedColumns(lang);
  return {
    text: [
      "SELECT",
      "  d.device_id AS \"deviceId\",",
      "  d.place_id AS \"placeId\",",
      "  d.device_name AS \"deviceName\",",
      "  d.hardware_model AS \"hardwareModel\",",
      "  COALESCE(d.ble_name, '') AS \"bleName\",",
      "  COALESCE(d.nfc_tag_uid, '') AS \"nfcTagUid\",",
      "  d.last_seen_at AS \"lastSeenAt\",",
      `  ${cols.placeName} AS "placeName",`,
      "  p.category_id AS \"categoryId\",",
      `  ${cols.categoryLabel} AS "categoryLabel",`,
      `  ${cols.distAlias} AS district,`,
      "  COALESCE(p.image_url, '') AS \"imageUrl\",",
      "  t.temperature_c AS \"temperatureC\",",
      "  t.humidity_pct AS \"humidityPct\",",
      "  t.crowd_level AS \"crowdLevel\",",
      "  t.distance_cm AS \"distanceCm\",",
      "  t.button_pressed AS \"buttonPressed\",",
      "  t.source_mode AS \"sourceMode\",",
      "  t.recorded_at AS \"recordedAt\"",
      "FROM place_devices d",
      "INNER JOIN places p ON p.place_id = d.place_id",
      "INNER JOIN categories c ON c.category_id = p.category_id",
      "LEFT JOIN districts dist ON dist.district_id = p.district_id",
      "LEFT JOIN LATERAL (",
      "  SELECT",
      "    temperature_c,",
      "    humidity_pct,",
      "    crowd_level,",
      "    distance_cm,",
      "    button_pressed,",
      "    source_mode,",
      "    recorded_at",
      "  FROM place_telemetry",
      "  WHERE device_id = d.device_id",
      "  ORDER BY recorded_at DESC",
      "  LIMIT 1",
      ") t ON TRUE",
      "WHERE d.is_active = TRUE",
      "  AND p.publication_status = 'published'",
      "ORDER BY t.recorded_at DESC NULLS LAST, d.device_name ASC"
    ].join("\n"),
    values: []
  };
}

export function buildDeviceStateQueries(deviceId) {
  const device = {
    text: [
      "SELECT",
      "  d.device_id AS \"deviceId\",",
      "  d.place_id AS \"placeId\",",
      "  d.device_name AS \"deviceName\",",
      "  d.hardware_model AS \"hardwareModel\",",
      "  COALESCE(d.ble_name, '') AS \"bleName\",",
      "  d.led_override AS \"ledOverride\",",
      "  d.led_override_until AS \"ledOverrideUntil\",",
      "  d.last_seen_at AS \"lastSeenAt\",",
      "  p.name_zh AS \"placeName\",",
      "  COALESCE(p.name_en, '') AS \"placeNameEn\",",
      "  t.temperature_c AS \"temperatureC\",",
      "  t.humidity_pct AS \"humidityPct\",",
      "  t.crowd_level AS \"crowdLevel\",",
      "  t.source_mode AS \"sourceMode\",",
      "  t.recorded_at AS \"recordedAt\"",
      "FROM place_devices d",
      "INNER JOIN places p ON p.place_id = d.place_id",
      "LEFT JOIN LATERAL (",
      "  SELECT",
      "    temperature_c,",
      "    humidity_pct,",
      "    crowd_level,",
      "    source_mode,",
      "    recorded_at",
      "  FROM place_telemetry",
      "  WHERE device_id = d.device_id",
      "  ORDER BY recorded_at DESC",
      "  LIMIT 1",
      ") t ON TRUE",
      "WHERE d.device_id = $1",
      "  AND d.is_active = TRUE",
      "  AND p.publication_status = 'published'",
      "LIMIT 1"
    ].join("\n"),
    values: [deviceId]
  };

  const openingHours = {
    text: [
      "SELECT",
      "  day_of_week AS \"dayOfWeek\",",
      "  TO_CHAR(specific_date, 'YYYY-MM-DD') AS \"specificDate\",",
      "  is_closed AS \"isClosed\",",
      "  TO_CHAR(open_time, 'HH24:MI') AS \"openTime\",",
      "  TO_CHAR(close_time, 'HH24:MI') AS \"closeTime\",",
      "  COALESCE(note, '') AS note",
      "FROM place_opening_hours",
      "WHERE place_id = $1",
      "ORDER BY specific_date NULLS FIRST, day_of_week ASC, open_time ASC"
    ].join("\n"),
    values: []
  };

  return { device, openingHours };
}

export function buildTriggerDeviceLocateQuery(deviceId, staleMinutes = TELEMETRY_STALE_MINUTES) {
  return {
    text: [
      "WITH target AS (",
      "  SELECT",
      "    d.device_id,",
      "    d.is_active,",
      "    COALESCE(",
      "      (",
      "        SELECT MAX(t.recorded_at)",
      "        FROM place_telemetry t",
      "        WHERE t.device_id = d.device_id",
      "      ),",
      "      d.last_seen_at",
      "    ) AS last_activity_at",
      "  FROM place_devices d",
      "  WHERE d.device_id = $1",
      "),",
      "updated AS (",
      "  UPDATE place_devices d",
      "  SET",
      "    led_override = 'locate',",
      "    led_override_until = NOW() + INTERVAL '20 seconds'",
      "  FROM target",
      "  WHERE d.device_id = target.device_id",
      "    AND target.is_active = TRUE",
      "    AND target.last_activity_at IS NOT NULL",
      "    AND target.last_activity_at >= NOW() - ($2::int * INTERVAL '1 minute')",
      "  RETURNING",
      "    d.device_id,",
      "    d.place_id,",
      "    d.device_name,",
      "    d.led_override,",
      "    d.led_override_until",
      ")",
      "SELECT",
      "  t.is_active AS \"isActive\",",
      "  (u.device_id IS NOT NULL) AS \"updated\",",
      "  COALESCE(u.device_id, t.device_id) AS \"deviceId\",",
      "  u.place_id AS \"placeId\",",
      "  u.device_name AS \"deviceName\",",
      "  u.led_override AS \"ledOverride\",",
      "  u.led_override_until AS \"ledOverrideUntil\",",
      "  CASE",
      "    WHEN t.last_activity_at IS NULL THEN FALSE",
      "    ELSE t.last_activity_at >= NOW() - ($2::int * INTERVAL '1 minute')",
      "  END AS \"isOnline\"",
      "FROM target t",
      "LEFT JOIN updated u ON u.device_id = t.device_id"
    ].join("\n"),
    values: [deviceId, staleMinutes]
  };
}
