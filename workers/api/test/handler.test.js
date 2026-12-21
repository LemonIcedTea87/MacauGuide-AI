import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

test("responds 204 to OPTIONS preflight requests", async () => {
  const response = await worker.fetch(
    new Request("https://api.example.com/api/v1/places", { method: "OPTIONS" }),
    {}
  );

  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Methods"), "GET, POST, OPTIONS");
});

test("rejects non-GET methods with 405", async () => {
  const response = await worker.fetch(
    new Request("https://api.example.com/api/v1/places", { method: "POST" }),
    {}
  );
  const body = await response.json();

  assert.equal(response.status, 405);
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "METHOD_NOT_ALLOWED");
});

test("rejects invalid placeId on detail endpoint with 400", async () => {
  const response = await worker.fetch(
    new Request("https://api.example.com/api/v1/places/INVALID!!"),
    {}
  );
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "INVALID_ARGUMENT");
});

test("returns 503 on valid detail path when database is not configured", async () => {
  const response = await worker.fetch(
    new Request("https://api.example.com/api/v1/places/p001"),
    {}
  );
  const body = await response.json();

  assert.equal(response.status, 503);
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "DATABASE_NOT_CONFIGURED");
});

test("returns 404 for nested or unknown paths", async () => {
  const nested = await worker.fetch(
    new Request("https://api.example.com/api/v1/places/p001/extra"),
    {}
  );
  assert.equal(nested.status, 404);

  const unknown = await worker.fetch(
    new Request("https://api.example.com/api/v1/unknown"),
    {}
  );
  assert.equal(unknown.status, 404);
});

test("enforces POST and JSON validation on /api/v1/ai/search", async () => {
  const getRes = await worker.fetch(
    new Request("https://api.example.com/api/v1/ai/search", { method: "GET" }),
    {}
  );
  assert.equal(getRes.status, 405);

  const badJson = await worker.fetch(
    new Request("https://api.example.com/api/v1/ai/search", {
      method: "POST",
      body: "{bad"
    }),
    {}
  );
  assert.equal(badJson.status, 400);

  const emptyQuery = await worker.fetch(
    new Request("https://api.example.com/api/v1/ai/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "" })
    }),
    {}
  );
  assert.equal(emptyQuery.status, 400);

  const noDb = await worker.fetch(
    new Request("https://api.example.com/api/v1/ai/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "大三巴開放時間" })
    }),
    {}
  );
  assert.equal(noDb.status, 503);
});

test("enforces POST and validation on /api/v1/reports", async () => {
  const getRes = await worker.fetch(
    new Request("https://api.example.com/api/v1/reports", { method: "GET" }),
    {}
  );
  assert.equal(getRes.status, 405);

  const invalidRes = await worker.fetch(
    new Request("https://api.example.com/api/v1/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ placeId: "ruins_of_st_paul", reportType: "other", description: "12" })
    }),
    {}
  );
  assert.equal(invalidRes.status, 400);

  const noDb = await worker.fetch(
    new Request("https://api.example.com/api/v1/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        placeId: "ruins_of_st_paul",
        reportType: "outdated_hours",
        description: "官方時間近期有所微調，請核查。"
      })
    }),
    {}
  );
  assert.equal(noDb.status, 503);
});
