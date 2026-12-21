import test from "node:test";
import assert from "node:assert/strict";
import { parsePlaceFilters, parsePlaceId, parsePlaceReportBody } from "../src/filters.js";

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
    lang: "zh",
    query: "圖書館",
    categoryId: "library",
    districtId: "",
    limit: 50,
    offset: 0
  });
});

test("caps invalid pagination rather than allowing unbounded queries", () => {
  const invalidLimit = parsePlaceFilters(new URLSearchParams(
    "audience=tourist&limit=101"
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

test("validates placeId format and URI encoding", () => {
  const valid = parsePlaceId("ruins_of_st_paul-01");
  assert.equal(valid.ok, true);
  assert.equal(valid.placeId, "ruins_of_st_paul-01");

  const invalidChars = parsePlaceId("INVALID!!");
  assert.equal(invalidChars.ok, false);
  assert.equal(invalidChars.status, 400);

  const invalidEncoding = parsePlaceId("%E0%A4%A");
  assert.equal(invalidEncoding.ok, false);
  assert.equal(invalidEncoding.status, 400);

  const tooLong = parsePlaceId("a".repeat(65));
  assert.equal(tooLong.ok, false);
  assert.equal(tooLong.status, 400);
});

test("validates place report payloads strictly", () => {
  const valid = parsePlaceReportBody({
    placeId: "ruins_of_st_paul",
    reportType: "outdated_hours",
    description: "星期二下午已改為正常開放，請核查最新公告。",
    suggestedSourceUrl: "https://www.wh.mo/cn/"
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.report.placeId, "ruins_of_st_paul");

  assert.equal(parsePlaceReportBody({ placeId: "BAD!", reportType: "other", description: "12345" }).ok, false);
  assert.equal(parsePlaceReportBody({ placeId: "ruins_of_st_paul", reportType: "unknown", description: "12345" }).ok, false);
  assert.equal(parsePlaceReportBody({ placeId: "ruins_of_st_paul", reportType: "other", description: "短" }).ok, false);
  assert.equal(parsePlaceReportBody({
    placeId: "ruins_of_st_paul",
    reportType: "other",
    description: "有效回報內容描述",
    suggestedSourceUrl: "javascript:alert(1)"
  }).ok, false);
});
