import test from "node:test";
import assert from "node:assert/strict";
import { buildPlaceDetailQueries, buildPlaceQueries } from "../src/queries.js";

const baseFilters = {
  audience: "tourist",
  query: "",
  categoryId: "",
  districtId: "",
  limit: 20,
  offset: 0
};

test("builds a published-only query for the selected audience", () => {
  const query = buildPlaceQueries(baseFilters);

  assert.match(query.count.text, /p.publication_status = 'published'/);
  assert.match(query.count.text, /p.audience = \$1/);
  assert.match(query.count.text, /c.is_active = TRUE/);
  assert.deepEqual(query.count.values, ["tourist"]);
});

test("binds category, district, and keyword values as parameters", () => {
  const query = buildPlaceQueries({
    ...baseFilters,
    query: "大三巴",
    categoryId: "heritage",
    districtId: "macau_peninsula"
  });

  assert.match(query.items.text, /p.category_id = \$2/);
  assert.match(query.items.text, /p.district_id = \$3/);
  assert.match(query.items.text, /POSITION\(LOWER\(\$4\)/);
  assert.equal(query.items.text.includes("大三巴"), false);
  assert.deepEqual(query.items.values, [
    "tourist",
    "heritage",
    "macau_peninsula",
    "大三巴",
    20,
    0
  ]);
});

test("keeps SQL injection-looking input in bound values", () => {
  const input = "'; DROP TABLE places; --";
  const query = buildPlaceQueries({
    ...baseFilters,
    query: input
  });

  assert.equal(query.count.text.includes(input), false);
  assert.equal(query.count.values.includes(input), true);
});

test("uses bounded pagination parameters", () => {
  const query = buildPlaceQueries({
    ...baseFilters,
    audience: "resident",
    limit: 10,
    offset: 30
  });

  assert.deepEqual(query.items.values, ["resident", 10, 30]);
  assert.match(query.items.text, /LIMIT \$2\s+OFFSET \$3/);
});

test("omits audience filter when audience is 'all'", () => {
  const query = buildPlaceQueries({
    ...baseFilters,
    audience: "all"
  });

  assert.equal(query.count.text.includes("p.audience ="), false);
  assert.deepEqual(query.count.values, []);
  assert.deepEqual(query.items.values, [20, 0]);
  assert.match(query.items.text, /LIMIT \$1\s+OFFSET \$2/);
});

test("builds published-only detail queries with parameterized placeId", () => {
  const queries = buildPlaceDetailQueries("ruins_st_paul");

  assert.match(queries.place.text, /p\.place_id = \$1/);
  assert.match(queries.place.text, /p\.publication_status = 'published'/);
  assert.match(queries.place.text, /c\.is_active = TRUE/);
  assert.deepEqual(queries.place.values, ["ruins_st_paul"]);

  assert.match(queries.openingHours.text, /FROM place_opening_hours/);
  assert.deepEqual(queries.openingHours.values, ["ruins_st_paul"]);

  assert.match(queries.facilities.text, /FROM place_facilities/);
  assert.match(queries.facilities.text, /ft\.is_active = TRUE/);
  assert.deepEqual(queries.facilities.values, ["ruins_st_paul"]);

  assert.match(queries.fieldSources.text, /FROM place_field_sources/);
  assert.deepEqual(queries.fieldSources.values, ["ruins_st_paul"]);
});
