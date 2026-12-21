import test from "node:test";
import assert from "node:assert/strict";
import { parsePlaceFilters } from "../src/filters.js";

test("requires a supported audience", () => {
  const result = parsePlaceFilters(new URLSearchParams("audience=admin"));

  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
});

test("parses valid filters and applies defaults", () => {
  const result = parsePlaceFilters(new URLSearchParams(
    "audience=resident&q=%20%E5%9C%96%E6%9B%B8%E9%A4%A8%20&categoryId=library"
  ));

  assert.equal(result.ok, true);
  assert.deepEqual(result.filters, {
    audience: "resident",
    query: "圖書館",
    categoryId: "library",
    districtId: "",
    limit: 20,
    offset: 0
  });
});

test("caps invalid pagination rather than allowing unbounded queries", () => {
  const invalidLimit = parsePlaceFilters(new URLSearchParams(
    "audience=tourist&limit=51"
  ));
  const invalidOffset = parsePlaceFilters(new URLSearchParams(
    "audience=tourist&offset=100001"
  ));

  assert.equal(invalidLimit.ok, false);
  assert.equal(invalidOffset.ok, false);
});

test("rejects excessively long search text and malformed IDs", () => {
  const longQuery = parsePlaceFilters(new URLSearchParams(
    `audience=tourist&q=${"a".repeat(101)}`
  ));
  const malformedId = parsePlaceFilters(new URLSearchParams(
    "audience=tourist&categoryId=not%20valid"
  ));

  assert.equal(longQuery.ok, false);
  assert.equal(malformedId.ok, false);
});

test("accepts both supported audiences", () => {
  for (const audience of ["tourist", "resident"]) {
    const result = parsePlaceFilters(new URLSearchParams(
      `audience=${audience}`
    ));
    assert.equal(result.ok, true);
  }
});
