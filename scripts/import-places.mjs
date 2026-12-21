import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { validatePlacesDataset } from "./validate-places-data.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function loadEnvValueFromFile(filePath, key) {
  if (!fs.existsSync(filePath)) {
    return "";
  }

  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) {
      continue;
    }

    const name = trimmed.slice(0, eqIndex).trim();
    if (name !== key) {
      continue;
    }

    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith("\"") && value.endsWith("\"")) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    return value;
  }

  return "";
}

function resolveDatabaseUrl() {
  return (
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.DATABASE_URL ||
    loadEnvValueFromFile(path.join(repoRoot, ".env.local"), "DATABASE_URL_UNPOOLED") ||
    loadEnvValueFromFile(path.join(repoRoot, ".env.local"), "DATABASE_URL") ||
    ""
  );
}

function loadPgClient() {
  const workerPkgPath = path.join(repoRoot, "workers/api/package.json");
  const requireFromWorker = createRequire(workerPkgPath);
  const pg = requireFromWorker("pg");
  return pg.Client;
}

async function importDataset(dataset, { apply }) {
  const validation = validatePlacesDataset(dataset);

  if (!validation.ok) {
    console.error("Refusing to import invalid dataset:");
    validation.errors.forEach(err => console.error(" - " + err));
    process.exit(1);
  }

  console.log("Dataset validation passed:", validation.summary);

  if (!apply) {
    console.log("Dry-run mode (no database writes performed). Pass --apply to import into Neon.");
    return;
  }

  const connectionString = resolveDatabaseUrl();

  if (!connectionString) {
    console.error("Missing DATABASE_URL / DATABASE_URL_UNPOOLED in environment or root .env.local.");
    process.exit(1);
  }

  const Client = loadPgClient();
  const client = new Client({ connectionString });
  await client.connect();

  try {
    await client.query("BEGIN");

    for (const d of dataset.districts) {
      await client.query(
        `INSERT INTO districts (district_id, name_zh, name_pt, name_en, sort_order, is_active)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         ON CONFLICT (district_id) DO UPDATE SET
           name_zh = EXCLUDED.name_zh,
           name_pt = EXCLUDED.name_pt,
           name_en = EXCLUDED.name_en,
           sort_order = EXCLUDED.sort_order,
           is_active = TRUE`,
        [d.districtId, d.nameZh, d.namePt || null, d.nameEn || null, d.sortOrder || 0]
      );
    }

    for (const ft of dataset.facilityTypes || []) {
      await client.query(
        `INSERT INTO facility_types (facility_type_id, name_zh, name_pt, name_en, description, is_active)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         ON CONFLICT (facility_type_id) DO UPDATE SET
           name_zh = EXCLUDED.name_zh,
           name_pt = COALESCE(EXCLUDED.name_pt, facility_types.name_pt),
           name_en = EXCLUDED.name_en,
           description = EXCLUDED.description,
           is_active = TRUE`,
        [ft.facilityTypeId, ft.nameZh, ft.namePt || null, ft.nameEn || null, ft.description || null]
      );
    }

    for (const s of dataset.sources) {
      await client.query(
        `INSERT INTO data_sources (source_id, name, publisher, source_type, source_url, license_info, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (source_id) DO UPDATE SET
           name = EXCLUDED.name,
           publisher = EXCLUDED.publisher,
           source_type = EXCLUDED.source_type,
           source_url = EXCLUDED.source_url,
           license_info = EXCLUDED.license_info,
           notes = EXCLUDED.notes`,
        [
          s.sourceId,
          s.name,
          s.publisher || null,
          s.sourceType,
          s.sourceUrl || null,
          s.licenseInfo || null,
          s.notes || null
        ]
      );
    }

    for (const p of dataset.places) {
      await client.query(
        `INSERT INTO places (
           place_id, name_zh, name_pt, name_en, category_id, district_id, audience,
           summary_zh, summary_en, summary_pt,
           description_zh, description_en, description_pt,
           address_zh, address_en, address_pt,
           image_url, image_credit,
           latitude, longitude, coordinate_system,
           data_status, publication_status, last_verified_at, updated_at
         )
         VALUES (
           $1, $2, $3, $4, $5, $6, $7,
           $8, $9, $10,
           $11, $12, $13,
           $14, $15, $16,
           $17, $18,
           $19, $20, $21,
           $22, $23, $24, NOW()
         )
         ON CONFLICT (place_id) DO UPDATE SET
           name_zh = EXCLUDED.name_zh,
           name_pt = EXCLUDED.name_pt,
           name_en = EXCLUDED.name_en,
           category_id = EXCLUDED.category_id,
           district_id = EXCLUDED.district_id,
           audience = EXCLUDED.audience,
           summary_zh = EXCLUDED.summary_zh,
           summary_en = EXCLUDED.summary_en,
           summary_pt = EXCLUDED.summary_pt,
           description_zh = EXCLUDED.description_zh,
           description_en = EXCLUDED.description_en,
           description_pt = EXCLUDED.description_pt,
           address_zh = EXCLUDED.address_zh,
           address_en = EXCLUDED.address_en,
           address_pt = EXCLUDED.address_pt,
           image_url = EXCLUDED.image_url,
           image_credit = EXCLUDED.image_credit,
           latitude = EXCLUDED.latitude,
           longitude = EXCLUDED.longitude,
           coordinate_system = EXCLUDED.coordinate_system,
           data_status = EXCLUDED.data_status,
           publication_status = EXCLUDED.publication_status,
           last_verified_at = EXCLUDED.last_verified_at,
           updated_at = NOW()`,
        [
          p.placeId,
          p.nameZh,
          p.namePt || null,
          p.nameEn || null,
          p.categoryId,
          p.districtId || null,
          p.audience,
          p.summaryZh || null,
          p.summaryEn || null,
          p.summaryPt || null,
          p.descriptionZh || null,
          p.descriptionEn || null,
          p.descriptionPt || null,
          p.addressZh || null,
          p.addressEn || null,
          p.addressPt || null,
          p.imageUrl || null,
          p.imageCredit || null,
          p.latitude ?? null,
          p.longitude ?? null,
          p.coordinateSystem || null,
          p.dataStatus,
          p.publicationStatus,
          p.lastVerifiedAt || null
        ]
      );

      // Replace child rows for this specific place_id within the transaction for idempotency.
      await client.query("DELETE FROM place_opening_hours WHERE place_id = $1", [p.placeId]);
      for (const h of p.openingHours || []) {
        await client.query(
          `INSERT INTO place_opening_hours (place_id, day_of_week, specific_date, is_closed, open_time, close_time, note)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            p.placeId,
            h.dayOfWeek ?? null,
            h.specificDate || null,
            Boolean(h.isClosed),
            h.isClosed ? null : h.openTime,
            h.isClosed ? null : h.closeTime,
            h.note || null
          ]
        );
      }

      await client.query("DELETE FROM place_facilities WHERE place_id = $1", [p.placeId]);
      for (const f of p.facilities || []) {
        await client.query(
          `INSERT INTO place_facilities (place_id, facility_type_id, availability, notes, updated_at)
           VALUES ($1, $2, $3, $4, NOW())`,
          [p.placeId, f.facilityTypeId, f.availability, f.notes || null]
        );
      }

      await client.query("DELETE FROM place_field_sources WHERE place_id = $1", [p.placeId]);
      for (const fsRow of p.fieldSources || []) {
        await client.query(
          `INSERT INTO place_field_sources (
             place_id, field_key, source_id, evidence_url, verification_status, checked_at, notes
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            p.placeId,
            fsRow.fieldKey,
            fsRow.sourceId,
            fsRow.evidenceUrl || null,
            fsRow.verificationStatus,
            fsRow.checkedAt,
            fsRow.notes || null
          ]
        );
      }
    }

    await client.query("COMMIT");

    const counts = await client.query(`
      SELECT
        (SELECT COUNT(*)::INTEGER FROM districts) AS districts,
        (SELECT COUNT(*)::INTEGER FROM facility_types) AS facility_types,
        (SELECT COUNT(*)::INTEGER FROM data_sources) AS data_sources,
        (SELECT COUNT(*)::INTEGER FROM places WHERE publication_status = 'published') AS published_places,
        (SELECT COUNT(*)::INTEGER FROM place_opening_hours) AS opening_hours,
        (SELECT COUNT(*)::INTEGER FROM place_facilities) AS place_facilities,
        (SELECT COUNT(*)::INTEGER FROM place_field_sources) AS field_sources
    `);

    console.log("Import committed successfully. Database counts:", counts.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Import failed and rolled back:", error.message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const customFile = args.find(arg => !arg.startsWith("--"));
const filePath = customFile
  ? path.resolve(customFile)
  : path.join(repoRoot, "data/verified-places.json");

const dataset = JSON.parse(fs.readFileSync(filePath, "utf8"));
await importDataset(dataset, { apply });
