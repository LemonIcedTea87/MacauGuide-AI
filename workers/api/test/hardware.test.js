import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { parseDeviceId, parseTelemetryBody } from "../src/filters.js";
import {
  classifyDeviceLocateResult,
  computeDeviceLedState,
  formatTelemetrySnapshot,
  TELEMETRY_STALE_MINUTES,
  sha256Hex,
  verifyDeviceKey
} from "../src/hardware.js";
import { buildTriggerDeviceLocateQuery } from "../src/queries.js";
import { generateGroundedAnswer } from "../src/ai.js";

test("verifies device key via SHA-256 constant-time digest", async () => {
  const hash = await sha256Hex("mg-secret-demo-key-2026");
  assert.equal(hash.length, 64);

  assert.equal(await verifyDeviceKey("mg-secret-demo-key-2026", hash), true);
  assert.equal(await verifyDeviceKey("mg-wrong-key-2026", hash), false);
  assert.equal(await verifyDeviceKey("short", hash), false);
  assert.equal(await verifyDeviceKey("mg-secret-demo-key-2026", "not-a-hash"), false);
});

test("validates deviceId and telemetry request bodies strictly", () => {
  assert.equal(parseDeviceId("esp32_ruins_01").ok, true);
  assert.equal(parseDeviceId("INVALID!").ok, false);

  const valid = parseTelemetryBody({
    deviceId: "esp32_ruins_01",
    temperatureC: 27.46,
    humidityPct: 78.2,
    crowdLevel: "moderate",
    distanceCm: 145.6,
    buttonPressed: false,
    sourceMode: "simulator"
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.telemetry.temperatureC, 27.5);
  assert.equal(valid.telemetry.sourceMode, "simulator");

  assert.equal(parseTelemetryBody({ deviceId: "esp32_ruins_01" }).ok, false);
  assert.equal(parseTelemetryBody({ deviceId: "esp32_ruins_01", temperatureC: 99 }).ok, false);
  assert.equal(parseTelemetryBody({ deviceId: "esp32_ruins_01", humidityPct: 120 }).ok, false);
  assert.equal(parseTelemetryBody({ deviceId: "esp32_ruins_01", crowdLevel: "packed" }).ok, false);
  assert.equal(parseTelemetryBody({ deviceId: "esp32_ruins_01", buttonPressed: true }).ok, true);
});

test("formats telemetry snapshots with freshness online/offline threshold", () => {
  const now = new Date("2026-12-22T06:00:00Z");

  const fresh = formatTelemetrySnapshot({
    deviceId: "esp32_ruins_01",
    deviceName: "大三巴現場感知盒 #1",
    hardwareModel: "ESP32",
    bleName: "MG-NODE-ruins_of_st_paul",
    temperatureC: "24.5",
    humidityPct: "72.0",
    crowdLevel: "comfortable",
    sourceMode: "hardware",
    recordedAt: "2026-12-22T05:55:00Z"
  }, now);

  assert.equal(fresh.isOnline, true);
  assert.equal(fresh.ageMinutes, 5);
  assert.equal(fresh.temperatureC, 24.5);
  assert.equal(fresh.crowdLabel, "舒適寬鬆");

  const stale = formatTelemetrySnapshot({
    deviceId: "esp32_ruins_01",
    deviceName: "大三巴現場感知盒 #1",
    temperatureC: "24.5",
    humidityPct: "72.0",
    crowdLevel: "busy",
    recordedAt: "2026-12-22T05:30:00Z"
  }, now);

  assert.equal(stale.isOnline, false);
  assert.equal(stale.ageMinutes, 30);
});

test("computes LED state from opening hours and active locate override", () => {
  // 2026-12-22 is Tuesday; 02:00Z = 10:00 Macau UTC+8
  const openingHours = [
    { dayOfWeek: 2, specificDate: null, isClosed: false, openTime: "09:00", closeTime: "18:00", note: "" }
  ];

  const openNow = computeDeviceLedState({
    openingHours,
    ledOverride: "auto",
    nowDate: new Date("2026-12-22T02:00:00Z")
  });
  assert.equal(openNow.ledColor, "green");
  assert.equal(openNow.blink, false);

  const closingSoon = computeDeviceLedState({
    openingHours,
    ledOverride: "auto",
    nowDate: new Date("2026-12-22T09:30:00Z") // 17:30 Macau
  });
  assert.equal(closingSoon.ledColor, "amber");

  const closedNow = computeDeviceLedState({
    openingHours,
    ledOverride: "auto",
    nowDate: new Date("2026-12-21T16:50:00Z") // 00:50 Macau Tuesday
  });
  assert.equal(closedNow.ledColor, "red");
  assert.equal(closedNow.liveStatus.state, "closed_now");

  const locating = computeDeviceLedState({
    openingHours,
    ledOverride: "locate",
    ledOverrideUntil: "2026-12-22T02:00:15Z",
    nowDate: new Date("2026-12-22T02:00:00Z")
  });
  assert.equal(locating.ledMode, "locate");
  assert.equal(locating.ledColor, "blue");
  assert.equal(locating.blink, true);
  assert.equal(locating.overrideRemainingSec, 15);
});

test("rejects locate updates for inactive or stale hardware nodes", () => {
  const query = buildTriggerDeviceLocateQuery("esp32_ruins_01");

  assert.deepEqual(query.values, ["esp32_ruins_01", TELEMETRY_STALE_MINUTES]);
  assert.match(query.text, /target\.is_active = TRUE/);
  assert.match(query.text, /target\.last_activity_at IS NOT NULL/);
  assert.match(query.text, /target\.last_activity_at >= NOW\(\) - \(\$2::int \* INTERVAL '1 minute'\)/);
  assert.match(query.text, /\(u\.device_id IS NOT NULL\) AS "updated"/);
  assert.doesNotMatch(query.text, /d\.last_seen_at,\s*\)/);

  assert.equal(classifyDeviceLocateResult(null).status, "not_found");
  assert.equal(classifyDeviceLocateResult({ isActive: false, updated: false }).status, "not_found");
  assert.equal(classifyDeviceLocateResult({ isActive: true, updated: false, isOnline: false }).status, "offline");

  const updated = classifyDeviceLocateResult({
    isActive: true,
    updated: true,
    deviceId: "esp32_ruins_01",
    placeId: "ruins_of_st_paul",
    deviceName: "Ruins node",
    ledOverride: "locate",
    ledOverrideUntil: "2026-12-22T02:00:20Z"
  });
  assert.equal(updated.status, "updated");
  assert.equal(updated.data.deviceId, "esp32_ruins_01");
  assert.equal(updated.data.ledOverride, "locate");
});

test("enforces auth, methods, and validation on hardware endpoints", async () => {
  const telemetryGet = await worker.fetch(
    new Request("https://api.example.com/api/v1/telemetry", { method: "GET" }),
    {}
  );
  assert.equal(telemetryGet.status, 405);

  const missingKey = await worker.fetch(
    new Request("https://api.example.com/api/v1/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: "esp32_ruins_01", temperatureC: 25 })
    }),
    {}
  );
  assert.equal(missingKey.status, 401);

  const invalidBody = await worker.fetch(
    new Request("https://api.example.com/api/v1/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Device-Key": "demo-key-123456" },
      body: JSON.stringify({ deviceId: "esp32_ruins_01" })
    }),
    {}
  );
  assert.equal(invalidBody.status, 400);

  const devicesNoDb = await worker.fetch(
    new Request("https://api.example.com/api/v1/devices"),
    {}
  );
  assert.equal(devicesNoDb.status, 503);

  const badStateId = await worker.fetch(
    new Request("https://api.example.com/api/v1/devices/BAD!!/state"),
    {}
  );
  assert.equal(badStateId.status, 400);

  const locateGet = await worker.fetch(
    new Request("https://api.example.com/api/v1/devices/esp32_ruins_01/locate", { method: "GET" }),
    {}
  );
  assert.equal(locateGet.status, 405);

  const locateNoDb = await worker.fetch(
    new Request("https://api.example.com/api/v1/devices/esp32_ruins_01/locate", { method: "POST" }),
    {}
  );
  assert.equal(locateNoDb.status, 503);
});

test("grounds AI search with live hardware telemetry context", async () => {
  let capturedPrompt = "";
  const mockAi = {
    async run(_model, input) {
      capturedPrompt = input.messages.map(m => m.content).join("\n");
      return {
        response: "大三巴牌坊現場感知節點目前測得溫度 25.2°C、濕度 74%、人流舒適寬鬆（開發模擬節點測試數據）。"
      };
    }
  };

  const catalog = [
    {
      id: "ruins_of_st_paul",
      name: "大三巴牌坊",
      categoryId: "heritage",
      categoryLabel: "歷史文化",
      district: "澳門半島",
      audience: "tourist",
      address: "澳門大三巴斜巷",
      summary: "澳門世界遺產地標。",
      dataStatus: "verified",
      openingHours: [],
      facilities: [],
      fieldSources: [],
      liveTelemetry: {
        deviceId: "esp32_ruins_01",
        deviceName: "大三巴現場感知盒 #1",
        hasTelemetry: true,
        isOnline: true,
        ageMinutes: 1,
        staleThresholdMinutes: 15,
        temperatureC: 25.2,
        humidityPct: 74,
        crowdLevel: "comfortable",
        crowdLabel: "舒適寬鬆",
        sourceMode: "simulator"
      }
    }
  ];

  const result = await generateGroundedAnswer({
    query: "大三巴而家現場熱唔熱？多人唔多人？",
    catalogPlaces: catalog,
    aiBinding: mockAi
  });

  assert.equal(result.mode, "ai");
  assert.equal(result.matchedPlaces.length, 1);
  assert.equal(result.matchedPlaces[0].hardwareOnline, true);
  assert.match(capturedPrompt, /溫度 25\.2°C/);
  assert.match(capturedPrompt, /開發模擬節點測試數據/);
});
