import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ID_PATTERN = /^[a-z0-9_-]{1,64}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const VALID_AUDIENCES = new Set(["tourist", "resident", "both"]);
const VALID_CATEGORIES = new Set([
  "heritage",
  "museum",
  "landmark",
  "shopping",
  "library",
  "park",
  "public_service",
  "transport"
]);
const VALID_SOURCE_TYPES = new Set([
  "official_website",
  "open_data",
  "public_organization",
  "field_survey",
  "other"
]);
const VALID_DATA_STATUS = new Set(["verified", "unverified", "outdated"]);
const VALID_PUBLICATION_STATUS = new Set(["draft", "published", "archived"]);
const VALID_COORD_SYSTEMS = new Set(["WGS84", "GCJ-02"]);
const VALID_AVAILABILITY = new Set(["available", "not_available", "unknown"]);

export function validatePlacesDataset(dataset) {
  const errors = [];

  if (!dataset || typeof dataset !== "object") {
    return { ok: false, errors: ["Dataset root must be an object."] };
  }

  const districtIds = new Set();
  const facilityTypeIds = new Set();
  const sourceIds = new Set();
  const placeIds = new Set();

  if (!Array.isArray(dataset.districts) || dataset.districts.length === 0) {
    errors.push("districts must be a non-empty array.");
  } else {
    dataset.districts.forEach((d, idx) => {
      if (!ID_PATTERN.test(d.districtId || "")) {
        errors.push(`districts[${idx}].districtId is invalid.`);
      } else if (districtIds.has(d.districtId)) {
        errors.push(`Duplicate districtId: ${d.districtId}`);
      } else {
        districtIds.add(d.districtId);
      }
      if (!d.nameZh) {
        errors.push(`districts[${idx}].nameZh is required.`);
      }
    });
  }

  if (Array.isArray(dataset.facilityTypes)) {
    dataset.facilityTypes.forEach((ft, idx) => {
      if (!ID_PATTERN.test(ft.facilityTypeId || "")) {
        errors.push(`facilityTypes[${idx}].facilityTypeId is invalid.`);
      } else if (facilityTypeIds.has(ft.facilityTypeId)) {
        errors.push(`Duplicate facilityTypeId: ${ft.facilityTypeId}`);
      } else {
        facilityTypeIds.add(ft.facilityTypeId);
      }
      if (!ft.nameZh) {
        errors.push(`facilityTypes[${idx}].nameZh is required.`);
      }
    });
  }

  if (!Array.isArray(dataset.sources) || dataset.sources.length === 0) {
    errors.push("sources must be a non-empty array.");
  } else {
    dataset.sources.forEach((s, idx) => {
      if (!ID_PATTERN.test(s.sourceId || "")) {
        errors.push(`sources[${idx}].sourceId is invalid.`);
      } else if (sourceIds.has(s.sourceId)) {
        errors.push(`Duplicate sourceId: ${s.sourceId}`);
      } else {
        sourceIds.add(s.sourceId);
      }
      if (!s.name) {
        errors.push(`sources[${idx}].name is required.`);
      }
      if (!VALID_SOURCE_TYPES.has(s.sourceType)) {
        errors.push(`sources[${idx}].sourceType is invalid: ${s.sourceType}`);
      }
      if (!s.sourceUrl && !s.notes) {
        errors.push(`sources[${idx}] must provide sourceUrl or notes for traceability.`);
      }
      if (s.sourceUrl && s.sourceUrl.includes("vertexaisearch.cloud.google.com")) {
        errors.push(`sources[${idx}].sourceUrl must be a permanent canonical URL, not a redirect.`);
      }
    });
  }

  if (!Array.isArray(dataset.places) || dataset.places.length === 0) {
    errors.push("places must be a non-empty array.");
  } else {
    dataset.places.forEach((p, idx) => {
      const prefix = `places[${idx}] (${p.placeId || "unknown"})`;

      if (!ID_PATTERN.test(p.placeId || "")) {
        errors.push(`${prefix}: placeId is invalid.`);
      } else if (placeIds.has(p.placeId)) {
        errors.push(`${prefix}: duplicate placeId.`);
      } else {
        placeIds.add(p.placeId);
      }

      if (!p.nameZh || !String(p.nameZh).trim()) {
        errors.push(`${prefix}: nameZh is required.`);
      }

      if (p.imageUrl !== undefined && p.imageUrl !== null && p.imageUrl !== "") {
        if (typeof p.imageUrl !== "string" || !p.imageUrl.startsWith("https://")) {
          errors.push(`${prefix}: imageUrl must be an HTTPS URL.`);
        }
        if (!p.imageCredit || !String(p.imageCredit).trim()) {
          errors.push(`${prefix}: imageUrl requires imageCredit attribution.`);
        }
      }

      if (!VALID_CATEGORIES.has(p.categoryId)) {
        errors.push(`${prefix}: invalid categoryId '${p.categoryId}'.`);
      }

      if (p.districtId && !districtIds.has(p.districtId)) {
        errors.push(`${prefix}: unknown districtId '${p.districtId}'.`);
      }

      if (!VALID_AUDIENCES.has(p.audience)) {
        errors.push(`${prefix}: invalid audience '${p.audience}'.`);
      }

      if (!VALID_DATA_STATUS.has(p.dataStatus)) {
        errors.push(`${prefix}: invalid dataStatus '${p.dataStatus}'.`);
      }

      if (!VALID_PUBLICATION_STATUS.has(p.publicationStatus)) {
        errors.push(`${prefix}: invalid publicationStatus '${p.publicationStatus}'.`);
      }

      const hasLat = p.latitude !== null && p.latitude !== undefined;
      const hasLng = p.longitude !== null && p.longitude !== undefined;

      if (hasLat !== hasLng) {
        errors.push(`${prefix}: latitude and longitude must both be set or both be null.`);
      }

      if (hasLat && !VALID_COORD_SYSTEMS.has(p.coordinateSystem)) {
        errors.push(`${prefix}: coordinates require coordinateSystem 'WGS84' or 'GCJ-02'.`);
      }

      if (!hasLat && p.coordinateSystem !== null && p.coordinateSystem !== undefined) {
        errors.push(`${prefix}: coordinateSystem must be null when coordinates are null.`);
      }

      if (p.publicationStatus === "published") {
        if (!p.addressZh && !hasLat) {
          errors.push(`${prefix}: published place must have addressZh or coordinates.`);
        }
        if (p.dataStatus === "unverified") {
          errors.push(`${prefix}: unverified place cannot have publicationStatus 'published'.`);
        }
      }

      const openingHours = Array.isArray(p.openingHours) ? p.openingHours : [];
      openingHours.forEach((row, hIdx) => {
        const hasDay = row.dayOfWeek !== null && row.dayOfWeek !== undefined;
        const hasDate = row.specificDate !== null && row.specificDate !== undefined;

        if (hasDay === hasDate) {
          errors.push(`${prefix}.openingHours[${hIdx}]: must set exactly one of dayOfWeek or specificDate.`);
        }
        if (hasDay && (!Number.isInteger(row.dayOfWeek) || row.dayOfWeek < 0 || row.dayOfWeek > 6)) {
          errors.push(`${prefix}.openingHours[${hIdx}]: dayOfWeek must be integer 0..6.`);
        }
        if (hasDate && !DATE_PATTERN.test(row.specificDate)) {
          errors.push(`${prefix}.openingHours[${hIdx}]: specificDate must match YYYY-MM-DD.`);
        }
        if (row.isClosed) {
          if (row.openTime !== null || row.closeTime !== null) {
            errors.push(`${prefix}.openingHours[${hIdx}]: closed row must have null openTime and closeTime.`);
          }
        } else {
          if (!TIME_PATTERN.test(row.openTime || "") || !TIME_PATTERN.test(row.closeTime || "")) {
            errors.push(`${prefix}.openingHours[${hIdx}]: open row must have valid HH:MM openTime and closeTime.`);
          }
        }
      });

      const facilities = Array.isArray(p.facilities) ? p.facilities : [];
      facilities.forEach((f, fIdx) => {
        if (!facilityTypeIds.has(f.facilityTypeId)) {
          errors.push(`${prefix}.facilities[${fIdx}]: unknown facilityTypeId '${f.facilityTypeId}'.`);
        }
        if (!VALID_AVAILABILITY.has(f.availability)) {
          errors.push(`${prefix}.facilities[${fIdx}]: invalid availability '${f.availability}'.`);
        }
      });

      const fieldSources = Array.isArray(p.fieldSources) ? p.fieldSources : [];
      let verifiedCount = 0;

      fieldSources.forEach((fsRow, sIdx) => {
        if (!fsRow.fieldKey) {
          errors.push(`${prefix}.fieldSources[${sIdx}]: fieldKey is required.`);
        }
        if (!sourceIds.has(fsRow.sourceId)) {
          errors.push(`${prefix}.fieldSources[${sIdx}]: unknown sourceId '${fsRow.sourceId}'.`);
        }
        if (!VALID_DATA_STATUS.has(fsRow.verificationStatus)) {
          errors.push(`${prefix}.fieldSources[${sIdx}]: invalid verificationStatus.`);
        }
        if (!fsRow.checkedAt || Number.isNaN(Date.parse(fsRow.checkedAt))) {
          errors.push(`${prefix}.fieldSources[${sIdx}]: checkedAt must be a valid ISO timestamp.`);
        }
        if (!fsRow.evidenceUrl && !fsRow.notes) {
          errors.push(`${prefix}.fieldSources[${sIdx}]: must provide evidenceUrl or notes.`);
        }
        if (fsRow.verificationStatus === "verified") {
          verifiedCount += 1;
        }
      });

      if (p.publicationStatus === "published" && verifiedCount === 0) {
        errors.push(`${prefix}: published place must have at least one verified fieldSource.`);
      }

      if (openingHours.length > 0 && !fieldSources.some(row => row.fieldKey === "opening_hours")) {
        errors.push(`${prefix}: openingHours must be backed by an 'opening_hours' entry in fieldSources.`);
      }
    });
  }

  return {
    ok: errors.length === 0,
    errors,
    summary: {
      districts: districtIds.size,
      facilityTypes: facilityTypeIds.size,
      sources: sourceIds.size,
      places: placeIds.size
    }
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const defaultPath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../data/verified-places.json"
  );
  const filePath = process.argv[2] ? path.resolve(process.argv[2]) : defaultPath;
  const raw = fs.readFileSync(filePath, "utf8");
  const dataset = JSON.parse(raw);
  const result = validatePlacesDataset(dataset);

  if (!result.ok) {
    console.error("Validation failed:");
    result.errors.forEach(err => console.error(" - " + err));
    process.exit(1);
  }

  console.log("Validation passed:", result.summary);
}
