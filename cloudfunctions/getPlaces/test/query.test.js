const test = require("node:test");
const assert = require("node:assert/strict");

const {
  normaliseListInput,
  buildListQuery
} = require("../query");

test("rejects unsupported audience values", () => {
  const result = normaliseListInput({ audience: "admin" });

  assert.equal(result.ok, false);
  assert.match(result.error, /audience/);
});

test("normalises defaults and caps pagination", () => {
  const result = normaliseListInput({
    audience: "tourist",
    query: "  大三巴  ",
    limit: 500,
    offset: -5
  });

  assert.equal(result.ok, true);
  assert.equal(result.filters.query, "大三巴");
  assert.equal(result.filters.limit, 50);
  assert.equal(result.filters.offset, 0);
});

test("builds parameterised SQL for all optional filters", () => {
  const query = buildListQuery({
    audience: "resident",
    query: "圖書館",
    categoryId: "library",
    districtId: "macau_peninsula",
    limit: 10,
    offset: 20
  });

  assert.match(query.countText, /p\.publication_status = 'published'/);
  assert.match(query.countText, /p\.category_id = \$2/);
  assert.match(query.countText, /p\.district_id = \$3/);
  assert.match(query.countText, /POSITION\(LOWER\(\$4\)/);
  assert.equal(query.countValues[0], "resident");
  assert.equal(query.countValues[1], "library");
  assert.equal(query.countValues[2], "macau_peninsula");
  assert.equal(query.countValues[3], "圖書館");
  assert.deepEqual(query.rowsValues, [
    "resident",
    "library",
    "macau_peninsula",
    "圖書館",
    10,
    20
  ]);
});

test("keeps user input out of SQL text", () => {
  const userInput = "'; DROP TABLE places; --";
  const query = buildListQuery({
    audience: "tourist",
    query: userInput,
    categoryId: "",
    districtId: "",
    limit: 20,
    offset: 0
  });

  assert.equal(query.countText.includes(userInput), false);
  assert.equal(query.countValues.includes(userInput), true);
});
