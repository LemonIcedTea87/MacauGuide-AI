import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validatePlacesDataset } from "./validate-places-data.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const datasetPath = path.resolve(__dirname, "../data/verified-places.json");

function loadDataset() {
  return JSON.parse(fs.readFileSync(datasetPath, "utf8"));
}

test("data/verified-places.json passes all verification and integrity rules", () => {
  const dataset = loadDataset();
  const result = validatePlacesDataset(dataset);

  assert.equal(result.ok, true, result.errors.join("\n"));
  assert.equal(result.summary.districts, 4);
  assert.ok(result.summary.places >= 51, `Expected at least 51 verified places, got ${result.summary.places}`);
  assert.equal(dataset.places.filter(p => p.latitude !== null && p.longitude !== null).length, dataset.places.length);
  assert.equal(dataset.places.filter(p => Boolean(p.imageUrl)).length, dataset.places.length);
  assert.equal(
    dataset.places.filter(p => p.nameEn && p.namePt && p.summaryEn && p.summaryPt && p.descriptionEn && p.descriptionPt && p.addressEn && p.addressPt).length,
    dataset.places.length,
    "All places must have complete trilingual (zh/en/pt) fields"
  );

  const coveredCategories = new Set(dataset.places.map(p => p.categoryId));
  const coveredDistricts = new Set(dataset.places.map(p => p.districtId));
  assert.equal(coveredCategories.size, 8, "All 8 categories must have verified places");
  assert.equal(coveredDistricts.size, 4, "All 4 Macau districts must have verified places");
});

test("rejects unverified places marked as published", () => {
  const dataset = loadDataset();
  dataset.places[0].dataStatus = "unverified";

  const result = validatePlacesDataset(dataset);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(err => err.includes("unverified place cannot have publicationStatus 'published'")));
});

test("rejects coordinates without explicit coordinateSystem", () => {
  const dataset = loadDataset();
  dataset.places[0].latitude = 22.1975;
  dataset.places[0].longitude = 113.5408;
  dataset.places[0].coordinateSystem = null;

  const result = validatePlacesDataset(dataset);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(err => err.includes("coordinateSystem")));
});

test("rejects openingHours without matching opening_hours fieldSource", () => {
  const dataset = loadDataset();
  dataset.places[0].fieldSources = dataset.places[0].fieldSources.filter(
    row => row.fieldKey !== "opening_hours"
  );

  const result = validatePlacesDataset(dataset);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(err => err.includes("opening_hours")));
});

test("rejects closed openingHours rows that still include open/close times", () => {
  const dataset = loadDataset();
  dataset.places[1].openingHours[1] = {
    dayOfWeek: 1,
    specificDate: null,
    isClosed: true,
    openTime: "10:00",
    closeTime: "18:00",
    note: ""
  };

  const result = validatePlacesDataset(dataset);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(err => err.includes("closed row")));
});
