import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { buildQueryString, buildUrl, requestJson } = require("../miniprogram/services/api.js");
const {
  askAiAssistant,
  buildDistrictOptions,
  extractOfficialWebsite,
  fetchPlaceDetail,
  fetchPlaces,
  resetCatalogState,
  submitPlaceReport
} = require("../miniprogram/services/places.js");
const {
  buildGoogleMapsUrl,
  openNativeMapApp,
  toWeChatMapCoords,
  toWgs84Coords
} = require("../miniprogram/services/geo.js");
const {
  isFavorite,
  listFavorites,
  removeFavorite,
  toggleFavorite
} = require("../miniprogram/services/favorites.js");
const { evaluateOpeningStatus } = require("../miniprogram/services/hours.js");
const {
  fetchHardwareNodes,
  formatTelemetry,
  parseBleDeviceName,
  parseNfcPlaceId,
  triggerDeviceLocate
} = require("../miniprogram/services/hardware.js");
const {
  getCategories,
  getMessages,
  getTabItems,
  normalizeLang
} = require("../miniprogram/services/i18n.js");
const {
  DARK_PAGE_BG,
  LIGHT_PAGE_BG,
  getPageBgColor,
  getThemeState,
  resolveCurrentTheme
} = require("../miniprogram/services/theme.js");
const {
  computePinLabelLayout,
  computeActiveCalloutPlacement,
  estimateRegionForCenter,
  formatPinLabelText,
  withAlphaHex,
  interpolateHexColor,
  calibrateScaleModel,
  derivePropScale
} = require("../miniprogram/services/map-labels.js");

function mockRequester(handler) {
  return options => {
    const result = handler(options);
    if (result.fail) {
      options.fail(result.fail);
      return;
    }
    options.success(result.success);
  };
}

test("buildQueryString encodes values and skips empty entries", () => {
  const qs = buildQueryString({
    audience: "tourist",
    q: "大三巴",
    categoryId: "",
    districtId: null,
    limit: 20
  });

  assert.equal(qs, "audience=tourist&q=%E5%A4%A7%E4%B8%89%E5%B7%B4&limit=20");
  assert.equal(
    buildUrl("https://api.example.com/", "/api/v1/places", { audience: "resident" }),
    "https://api.example.com/api/v1/places?audience=resident"
  );
});

test("requestJson maps timeout, domain allowlist, and API error responses", async () => {
  const timeoutRes = await requestJson({
    path: "/health",
    requester: mockRequester(() => ({
      fail: { errMsg: "request:fail timeout" }
    }))
  });
  assert.equal(timeoutRes.ok, false);
  assert.equal(timeoutRes.error.code, "TIMEOUT");

  const domainRes = await requestJson({
    path: "/health",
    requester: mockRequester(() => ({
      fail: { errMsg: "request:fail url not in domain list" }
    }))
  });
  assert.equal(domainRes.ok, false);
  assert.equal(domainRes.error.code, "DOMAIN_NOT_ALLOWED");

  const notFoundRes = await requestJson({
    path: "/api/v1/places/missing",
    requester: mockRequester(() => ({
      success: {
        statusCode: 404,
        data: {
          ok: false,
          error: { code: "NOT_FOUND", message: "找不到這個地點。" }
        }
      }
    }))
  });
  assert.equal(notFoundRes.ok, false);
  assert.equal(notFoundRes.statusCode, 404);
  assert.equal(notFoundRes.error.code, "NOT_FOUND");
});

test("fetchPlaces returns normalized live API data when database has records", async () => {
  resetCatalogState();

  const res = await fetchPlaces({
    audience: "tourist",
    requester: mockRequester(() => ({
      success: {
        statusCode: 200,
        data: {
          ok: true,
          data: {
            items: [
              {
                id: "ruins_of_st_paul",
                name: "大三巴牌坊",
                categoryId: "heritage",
                categoryLabel: "歷史文化",
                districtId: "macau_peninsula",
                district: "澳門半島",
                summary: "澳門歷史城區核心地標。",
                description: "經官方核實的地點介紹。",
                audience: "tourist",
                dataStatus: "verified",
                lastVerifiedAt: "2026-12-20T08:00:00Z",
                sourcedFieldCount: 4,
                verifiedFieldCount: 4
              }
            ],
            total: 1,
            hasMore: false
          }
        }
      }
    }))
  });

  assert.equal(res.ok, true);
  assert.equal(res.source, "api");
  assert.equal(res.isDemo, false);
  assert.equal(res.total, 1);
  assert.equal(res.items[0].symbol, "🏛️");
  assert.equal(res.items[0].coverTone, "warm");
  assert.equal(res.items[0].badgeLabel, "已核實");
  assert.equal(res.items[0].lastVerifiedDate, "2026-12-20");

  // Once live catalog is known non-empty, a search returning 0 items stays real empty state.
  const emptySearch = await fetchPlaces({
    audience: "tourist",
    query: "完全不存在的關鍵字",
    requester: mockRequester(() => ({
      success: {
        statusCode: 200,
        data: {
          ok: true,
          data: { items: [], total: 0, hasMore: false }
        }
      }
    }))
  });

  assert.equal(emptySearch.ok, true);
  assert.equal(emptySearch.source, "api");
  assert.equal(emptySearch.isDemo, false);
  assert.equal(emptySearch.items.length, 0);
});

test("fetchPlaces falls back cleanly to labeled demo data when live DB is empty", async () => {
  resetCatalogState();
  const capturedUrls = [];

  const emptyDbRequester = mockRequester(options => {
    capturedUrls.push(options.url);
    return {
      success: {
        statusCode: 200,
        data: {
          ok: true,
          data: { items: [], total: 0, hasMore: false }
        }
      }
    };
  });

  const initial = await fetchPlaces({
    audience: "tourist",
    requester: emptyDbRequester
  });
  assert.equal(initial.ok, true);
  assert.equal(initial.source, "demo_empty_db");
  assert.equal(initial.isDemo, true);
  assert.ok(initial.items.length > 0);
  assert.equal(initial.items[0].badgeLabel, "示範");

  // Selecting a Chinese demo district must not send invalid districtId to Worker API.
  const filtered = await fetchPlaces({
    audience: "tourist",
    categoryId: "heritage",
    districtId: "澳門半島",
    requester: emptyDbRequester
  });
  assert.equal(filtered.ok, true);
  assert.equal(filtered.source, "demo_empty_db");
  assert.equal(filtered.items.length, 1);
  assert.equal(filtered.items[0].id, "p001");
  assert.equal(capturedUrls[1].includes("districtId="), false);
});

test("fetchPlaceDetail normalizes live detail with opening hours, facilities, and sources", async () => {
  const detail = await fetchPlaceDetail("macau_central_library", {
    requester: mockRequester(() => ({
      success: {
        statusCode: 200,
        data: {
          ok: true,
          data: {
            id: "macau_central_library",
            name: "澳門中央圖書館",
            nameEn: "Macao Central Library",
            categoryId: "library",
            categoryLabel: "圖書館",
            districtId: "macau_peninsula",
            district: "澳門半島",
            summary: "公共圖書館。",
            description: "詳細介紹。",
            address: "荷蘭園大馬路89號A-B",
            audience: "resident",
            dataStatus: "verified",
            lastVerifiedAt: "2026-12-20T00:00:00Z",
            sourcedFieldCount: 3,
            verifiedFieldCount: 3,
            openingHours: [
              {
                dayOfWeek: 1,
                specificDate: null,
                isClosed: false,
                openTime: "08:00",
                closeTime: "20:00",
                note: ""
              },
              {
                dayOfWeek: null,
                specificDate: "2026-12-25",
                isClosed: true,
                openTime: null,
                closeTime: null,
                note: "公眾假期"
              }
            ],
            facilities: [
              { id: "wifi", name: "免費 Wi-Fi", availability: "available", notes: "" },
              { id: "wheelchair", name: "無障礙通道", availability: "unknown", notes: "" }
            ],
            fieldSources: [
              {
                fieldKey: "opening_hours",
                verificationStatus: "verified",
                checkedAt: "2026-12-20T00:00:00Z",
                evidenceUrl: "https://example.gov.mo/library",
                notes: "",
                sourceId: "icm_web",
                sourceName: "文化局官方網站",
                publisher: "澳門特別行政區政府文化局",
                sourceType: "official_website"
              }
            ]
          }
        }
      }
    }))
  });

  assert.equal(detail.ok, true);
  assert.equal(detail.isDemo, false);
  assert.equal(detail.place.openingHours[0].dayLabel, "星期一");
  assert.equal(detail.place.openingHours[0].timeLabel, "08:00 - 20:00");
  assert.equal(detail.place.openingHours[1].timeLabel, "休息");
  assert.equal(detail.place.facilities[0].availabilityLabel, "提供");
  assert.equal(detail.place.facilities[1].availabilityLabel, "未知／待核實");
  assert.equal(detail.place.fieldSources[0].fieldLabel, "開放時間");
  assert.equal(detail.place.fieldSources[0].checkedDate, "2026-12-20");
  assert.equal(detail.place.officialWebsite.url, "https://example.gov.mo/library");

  // Venue-specific official website outranks general tourism portal and ignores OSM/DSCC map URLs.
  const ranked = extractOfficialWebsite([
    { sourceName: "OpenStreetMap", evidenceUrl: "https://www.openstreetmap.org/" },
    { sourceName: "澳門旅遊局", evidenceUrl: "https://www.macaotourism.gov.mo/" },
    { sourceName: "澳門倫敦人官網", evidenceUrl: "https://hk.londonermacao.com/" }
  ]);
  assert.equal(ranked.url, "https://hk.londonermacao.com/");
  assert.equal(extractOfficialWebsite([{ evidenceUrl: "https://www.openstreetmap.org/" }]), null);
});

test("fetchPlaceDetail handles demo hint and buildDistrictOptions deduplicates districts", async () => {
  const demoDetail = await fetchPlaceDetail("p001", { isDemoHint: true });
  assert.equal(demoDetail.ok, true);
  assert.equal(demoDetail.isDemo, true);
  assert.equal(demoDetail.place.heroBadgeLabel, "示範資料");

  const districts = buildDistrictOptions([
    { districtId: "macau_peninsula", district: "澳門半島" },
    { districtId: "macau_peninsula", district: "澳門半島" },
    { districtId: "taipa", district: "氹仔" }
  ]);
  assert.deepEqual(districts, [
    { id: "all", label: "全部地區" },
    { id: "macau_peninsula", label: "澳門半島" },
    { id: "taipa", label: "氹仔" }
  ]);
});

test("askAiAssistant sends POST request and normalizes grounded places and citations", async () => {
  let capturedMethod = "";
  let capturedData = null;

  const res = await askAiAssistant({
    query: "那它地址在哪？",
    audience: "resident",
    history: [
      { role: "user", content: "政府綜合服務大樓搬去邊度？" },
      { role: "assistant", content: "已搬遷至慕拉士大馬路。", placeIds: ["public_services_centre"] }
    ],
    requester: mockRequester(options => {
      capturedMethod = options.method;
      capturedData = options.data;
      return {
        success: {
          statusCode: 200,
          data: {
            ok: true,
            data: {
              answer: "已搬遷至澳門慕拉士大馬路222號地下。",
              sufficientData: true,
              mode: "ai",
              macauTime: "2026-12-21 星期一 23:50",
              matchedPlaces: [
                {
                  id: "public_services_centre",
                  name: "政府綜合服務中心",
                  categoryId: "public_service",
                  categoryLabel: "公共服務",
                  districtId: "macau_peninsula",
                  district: "澳門半島",
                  summary: "一站式公共服務中心。",
                  dataStatus: "verified"
                }
              ],
              citations: [
                {
                  placeId: "public_services_centre",
                  placeName: "政府綜合服務中心",
                  fieldKey: "address_zh",
                  sourceName: "政府綜合服務中心官方網站",
                  publisher: "澳門特別行政區政府市政署",
                  checkedAt: "2026-12-21T13:58:00.000Z"
                }
              ],
              disclaimer: "僅供參考。"
            }
          }
        }
      };
    })
  });

  assert.equal(capturedMethod, "POST");
  assert.equal(capturedData.query, "那它地址在哪？");
  assert.equal(capturedData.audience, "resident");
  assert.equal(capturedData.history.length, 2);
  assert.deepEqual(capturedData.history[1].placeIds, ["public_services_centre"]);
  assert.equal(res.ok, true);
  assert.equal(res.result.macauTime, "2026-12-21 星期一 23:50");
  assert.equal(res.result.modeLabel, "AI 依據官方資料回答");
  assert.equal(res.result.matchedPlaces[0].symbol, "🏢");
  assert.equal(res.result.citations[0].fieldLabel, "地址");
  assert.equal(res.result.citations[0].checkedDate, "2026-12-21");
});

test("toWeChatMapCoords converts WGS84 once and never double-converts GCJ-02", () => {
  const fromWgs = toWeChatMapCoords({
    latitude: "22.1975000",
    longitude: "113.5405600",
    coordinateSystem: "WGS84"
  });
  assert.ok(fromWgs);
  assert.equal(fromWgs.coordinateSystem, "GCJ-02");
  assert.equal(fromWgs.convertedFrom, "WGS84");
  assert.notEqual(fromWgs.latitude, 22.1975);
  assert.ok(Math.abs(fromWgs.latitude - 22.1975) < 0.01);

  const fromGcj = toWeChatMapCoords({
    latitude: 22.195,
    longitude: 113.545,
    coordinateSystem: "GCJ-02"
  });
  assert.deepEqual(fromGcj, {
    latitude: 22.195,
    longitude: 113.545,
    coordinateSystem: "GCJ-02",
    convertedFrom: null
  });

  // Missing coordinateSystem or null coords must return null instead of guessing.
  assert.equal(toWeChatMapCoords({ latitude: 22.19, longitude: 113.54, coordinateSystem: null }), null);
  assert.equal(toWeChatMapCoords({ latitude: null, longitude: null, coordinateSystem: null }), null);
});

test("favorites service toggles, lists, and removes places cleanly", () => {
  const mem = new Map();
  const storage = {
    get: k => mem.get(k),
    set: (k, v) => mem.set(k, v)
  };

  assert.deepEqual(listFavorites(storage), []);
  assert.equal(isFavorite("ruins_of_st_paul", storage), false);

  const added = toggleFavorite({
    id: "ruins_of_st_paul",
    name: "大三巴牌坊",
    categoryLabel: "歷史文化",
    district: "澳門半島"
  }, storage);
  assert.equal(added.saved, true);
  assert.equal(isFavorite("ruins_of_st_paul", storage), true);
  assert.equal(listFavorites(storage).length, 1);

  const removed = removeFavorite("ruins_of_st_paul", storage);
  assert.equal(removed.length, 0);
  assert.equal(isFavorite("ruins_of_st_paul", storage), false);
});

test("evaluateOpeningStatus computes live Macau UTC+8 open, closing_soon, closed, and 24h states", () => {
  const sampleHours = [
    { dayOfWeek: 1, specificDate: null, isClosed: true, openTime: null, closeTime: null, note: "逢星期一休館" },
    { dayOfWeek: 2, specificDate: null, isClosed: false, openTime: "10:00", closeTime: "18:00", note: "17:30 停止入場" }
  ];

  // Monday 12:00 Macau (2026-12-21T04:00:00Z) -> closed_today
  const monNoon = evaluateOpeningStatus(sampleHours, new Date("2026-12-21T04:00:00Z"));
  assert.equal(monNoon.state, "closed_today");
  assert.equal(monNoon.badgeText, "今日休館");

  // Tuesday 11:00 Macau (2026-12-22T03:00:00Z) -> open
  const tueMorning = evaluateOpeningStatus(sampleHours, new Date("2026-12-22T03:00:00Z"));
  assert.equal(tueMorning.state, "open");
  assert.match(tueMorning.badgeText, /開放中/);

  // Tuesday 17:30 Macau (2026-12-22T09:30:00Z) -> closing_soon (30 min left)
  const tueLate = evaluateOpeningStatus(sampleHours, new Date("2026-12-22T09:30:00Z"));
  assert.equal(tueLate.state, "closing_soon");
  assert.match(tueLate.badgeText, /即將休館/);

  // Tuesday 19:00 Macau (2026-12-22T11:00:00Z) -> closed_now
  const tueEvening = evaluateOpeningStatus(sampleHours, new Date("2026-12-22T11:00:00Z"));
  assert.equal(tueEvening.state, "closed_now");

  // 24h open place
  const allDay = evaluateOpeningStatus(
    [{ dayOfWeek: 2, specificDate: null, isClosed: false, openTime: "00:00", closeTime: "24:00", note: "" }],
    new Date("2026-12-22T15:00:00Z")
  );
  assert.equal(allDay.state, "open");
  assert.equal(allDay.badgeText, "全日開放中");

  // Empty hours must stay unknown
  const unknown = evaluateOpeningStatus([], new Date("2026-12-22T03:00:00Z"));
  assert.equal(unknown.state, "unknown");

  // Overnight port hours (06:00 - 01:00 next day)
  const portHours = [
    { dayOfWeek: 2, specificDate: null, isClosed: false, openTime: "06:00", closeTime: "01:00", note: "" }
  ];
  // 00:30 Macau (2026-12-21T16:30:00Z) -> closing_soon (30 mins left until 01:00)
  const afterMidnight = evaluateOpeningStatus(portHours, new Date("2026-12-21T16:30:00Z"));
  assert.equal(afterMidnight.state, "closing_soon");
  // 03:00 Macau (2026-12-21T19:00:00Z) -> closed_now
  const earlyClosed = evaluateOpeningStatus(portHours, new Date("2026-12-21T19:00:00Z"));
  assert.equal(earlyClosed.state, "closed_now");
  // 22:00 Macau (2026-12-22T14:00:00Z) -> open
  const lateEvening = evaluateOpeningStatus(portHours, new Date("2026-12-22T14:00:00Z"));
  assert.equal(lateEvening.state, "open");
});

test("submitPlaceReport validates description length and posts to /api/v1/reports", async () => {
  const shortRes = await submitPlaceReport({
    placeId: "ruins_of_st_paul",
    reportType: "outdated_hours",
    description: "短"
  });
  assert.equal(shortRes.ok, false);

  let captured = null;
  const okRes = await submitPlaceReport({
    placeId: "ruins_of_st_paul",
    reportType: "outdated_hours",
    description: "最新公告已更新開放時段，請核對。",
    suggestedSourceUrl: "https://www.wh.mo/cn/",
    requester: mockRequester(options => {
      captured = options;
      return {
        success: {
          statusCode: 201,
          data: {
            ok: true,
            data: { reportId: 1, placeId: "ruins_of_st_paul", status: "pending" }
          }
        }
      };
    })
  });

  assert.equal(okRes.ok, true);
  assert.equal(captured.method, "POST");
  assert.equal(okRes.report.status, "pending");
});

test("hardware service parses NFC NDEF payloads and BLE beacon names", () => {
  assert.equal(parseNfcPlaceId("macauguide:place:ruins_of_st_paul"), "ruins_of_st_paul");
  assert.equal(parseNfcPlaceId("https://macauguide-api.oitmewpro87yt.workers.dev/api/v1/places/macao_museum"), "macao_museum");
  assert.equal(parseNfcPlaceId("senado_square"), "senado_square");
  assert.equal(parseNfcPlaceId("invalid payload!!"), "");

  // NDEF Text record: [status=0x02 ('en'), 'e', 'n', ...payload]
  const textBytes = Buffer.from("\x02enmacauguide:place:taipa_library", "utf8");
  assert.equal(parseNfcPlaceId({ type: Buffer.from("T"), payload: new Uint8Array(textBytes) }), "taipa_library");

  // NDEF URI record: [prefix=0x04 ('https://'), ...rest]
  const uriBytes = Buffer.from("\x04macauguide.mo/places/qingmao_port", "utf8");
  assert.equal(parseNfcPlaceId({ type: Buffer.from("U"), payload: new Uint8Array(uriBytes) }), "qingmao_port");

  assert.equal(parseBleDeviceName("MG-NODE-ruins_of_st_paul"), "ruins_of_st_paul");
  assert.equal(parseBleDeviceName("mg-node-senado_square"), "senado_square");
  assert.equal(parseBleDeviceName("OtherBluetoothSpeaker"), "");
});

test("hardware service formats telemetry and calls /api/v1/devices and locate endpoints", async () => {
  const formatted = formatTelemetry({
    deviceId: "esp32_ruins_01",
    deviceName: "大三巴現場感知盒 #1",
    hasTelemetry: true,
    isOnline: true,
    ageMinutes: 2,
    temperatureC: 24.5,
    humidityPct: 73.2,
    crowdLevel: "comfortable",
    sourceMode: "simulator"
  });
  assert.equal(formatted.temperatureText, "24.5°C");
  assert.equal(formatted.humidityText, "73%");
  assert.equal(formatted.crowdLabel, "舒適寬鬆");
  assert.equal(formatted.sourceBadge, "開發模擬節點");
  assert.equal(formatted.freshnessText, "2 分鐘前更新");

  const offline = formatTelemetry({
    deviceId: "esp32_ruins_01",
    hasTelemetry: true,
    isOnline: false,
    ageMinutes: 40,
    temperatureC: 24.5,
    humidityPct: 73.2,
    crowdLevel: "busy"
  });
  assert.equal(offline.temperatureText, "--");
  assert.equal(offline.statusBadge, "節點離線");

  const nodesRes = await fetchHardwareNodes({
    requester: mockRequester(() => ({
      success: {
        statusCode: 200,
        data: {
          ok: true,
          data: {
            items: [
              {
                deviceId: "esp32_ruins_01",
                placeId: "ruins_of_st_paul",
                placeName: "大三巴牌坊",
                deviceName: "大三巴現場感知盒 #1",
                hasTelemetry: true,
                isOnline: true,
                ageMinutes: 0,
                temperatureC: 23.4,
                humidityPct: 71.5,
                crowdLevel: "comfortable",
                sourceMode: "hardware"
              }
            ],
            total: 1
          }
        }
      }
    }))
  });
  assert.equal(nodesRes.ok, true);
  assert.equal(nodesRes.items.length, 1);
  assert.equal(nodesRes.items[0].sourceBadge, "ESP32 實機");

  let locateMethod = "";
  const locateRes = await triggerDeviceLocate("esp32_ruins_01", {
    requester: mockRequester(options => {
      locateMethod = options.method;
      return {
        success: {
          statusCode: 200,
          data: {
            ok: true,
            data: { deviceId: "esp32_ruins_01", ledColor: "blue", durationSeconds: 20 }
          }
        }
      };
    })
  });
  assert.equal(locateRes.ok, true);
  assert.equal(locateMethod, "POST");
});

test("i18n service provides complete trilingual UI strings, tabs, hours, and hardware labels", () => {
  assert.equal(normalizeLang("en"), "en");
  assert.equal(normalizeLang("pt"), "pt");
  assert.equal(normalizeLang("invalid"), "zh");

  const zhMsg = getMessages("zh");
  const enMsg = getMessages("en");
  const ptMsg = getMessages("pt");
  assert.deepEqual(Object.keys(enMsg).sort(), Object.keys(zhMsg).sort());
  assert.deepEqual(Object.keys(ptMsg).sort(), Object.keys(zhMsg).sort());

  assert.equal(getTabItems("en")[0].label, "Home");
  assert.equal(getTabItems("pt")[0].label, "Início");
  assert.equal(getCategories("tourist", "en").some(c => c.id === "transport" && c.label === "Transport"), true);
  assert.equal(getCategories("tourist", "pt").some(c => c.id === "transport" && c.label === "Transportes"), true);

  const enHours = evaluateOpeningStatus(
    [{ dayOfWeek: 2, specificDate: null, isClosed: false, openTime: "00:00", closeTime: "24:00", note: "" }],
    new Date("2026-12-22T03:00:00Z"),
    "en"
  );
  assert.equal(enHours.badgeText, "Open 24h");

  const ptTelemetry = formatTelemetry({
    deviceId: "esp32_ruins_01",
    hasTelemetry: true,
    isOnline: true,
    ageMinutes: 0,
    temperatureC: 24.0,
    humidityPct: 70,
    crowdLevel: "comfortable",
    sourceMode: "hardware"
  }, "pt");
  assert.equal(ptTelemetry.crowdLabel, "Confortável");
  assert.equal(ptTelemetry.statusBadge, "Em linha");
});

test("geo native map helpers build POI-accurate Google Maps URL and handle WGS84/GCJ-02 openMapApp cleanly", () => {
  const place = {
    name: "澳門科學館",
    nameEn: "Macao Science Center",
    address: "澳門孫逸仙大馬路",
    latitude: 22.18625,
    longitude: 113.55708,
    coordinateSystem: "WGS84"
  };
  const mapCoords = toWeChatMapCoords(place);
  const wgs84 = toWgs84Coords(place, mapCoords);

  assert.deepEqual(wgs84, { latitude: 22.18625, longitude: 113.55708 });
  assert.equal(
    buildGoogleMapsUrl(place, mapCoords),
    "https://www.google.com/maps/search/?api=1&query=%E6%BE%B3%E9%96%80%E7%A7%91%E5%AD%B8%E9%A4%A8"
  );
  assert.equal(
    buildGoogleMapsUrl({ name: "大三巴牌坊" }, mapCoords),
    "https://www.google.com/maps/search/?api=1&query=%E5%A4%A7%E4%B8%89%E5%B7%B4%E7%89%8C%E5%9D%8A%2C%20Macau"
  );

  // Mock wx global for openNativeMapApp cancel vs non-cancel fallback checks.
  const prevWx = globalThis.wx;
  let openLocationCalls = 0;
  let lastOpenedLat = null;
  let toastCalls = 0;
  globalThis.wx = {
    openLocation: opts => {
      openLocationCalls += 1;
      lastOpenedLat = opts.latitude;
    },
    showToast: () => { toastCalls += 1; }
  };

  try {
    // 1. User cancels native picker -> must NOT fall back to wx.openLocation
    openNativeMapApp({
      mapCtx: {
        openMapApp: opts => opts.fail({ errMsg: "openMapApp:fail cancel" })
      },
      targetCoords: wgs84,
      mapCoords,
      place
    });
    assert.equal(openLocationCalls, 0);
    assert.equal(toastCalls, 0);

    // 2. Unsupported environment (e.g. simulator) -> falls back gracefully to wx.openLocation using GCJ-02 mapCoords
    openNativeMapApp({
      mapCtx: {
        openMapApp: opts => opts.fail({ errMsg: "openMapApp:fail not supported on devtools" })
      },
      targetCoords: wgs84,
      mapCoords,
      place
    });
    assert.equal(openLocationCalls, 1);
    assert.equal(lastOpenedLat, mapCoords.latitude);
    assert.equal(toastCalls, 0);
  } finally {
    if (prevWx === undefined) {
      delete globalThis.wx;
    } else {
      globalThis.wx = prevWx;
    }
  }
});

test("map-labels resolves collisions, landmark priority, and screen edges at any zoom level", () => {
  // No minimum scale cutoff: labels appear at any zoom whenever space is available,
  // and iconic landmarks (Tier 1) win priority over secondary places when crowded.
  const crowded = [
    { markerId: 1, id: "lou_kau_mansion", name: "盧家大屋", categoryId: "heritage", mapLatitude: 22.1975, mapLongitude: 113.5415 }, // sandwiched Tier 3
    { markerId: 2, id: "ruins_of_st_paul", name: "大三巴牌坊", categoryId: "heritage", mapLatitude: 22.1975, mapLongitude: 113.5405 }, // Tier 1 -> placed first!
    { markerId: 3, id: "macao_museum", name: "澳門博物館", categoryId: "museum", mapLatitude: 22.1975, mapLongitude: 113.5425 }      // Tier 2
  ];

  // Even at scale 12 overview, at least the highest-priority landmark gets shown if space permits.
  const at12 = computePinLabelLayout(crowded, { scale: 12, activeMarkerId: -1 });
  assert.ok(at12[2], "Tier 1 landmark (Ruins of St. Paul's) should display even at scale 12 when clear");
  assert.equal(at12[1], undefined, "Crowded lower-priority neighbor should hide at scale 12");

  const at15 = computePinLabelLayout(crowded, { scale: 15, activeMarkerId: -1 });
  // #2 (Tier 1) flips LEFT because #1's pin blocks its right side; #3 stays RIGHT; #1 is sandwiched -> hidden!
  assert.equal(at15[2].side, "left");
  assert.ok(at15[2].width > 60 && at15[2].width < 95);
  assert.ok(at15[2].anchorX < -40);
  assert.equal(at15[3].side, "right");
  assert.ok(at15[3].anchorX > 40);
  assert.equal(at15[1], undefined);

  // Screen-edge collision test using exact visible region + viewport:
  // Pin right next to the RIGHT screen edge must flip LEFT; pin next to LEFT edge with blocked right must hide.
  const region = {
    southwest: { latitude: 22.180, longitude: 113.530 },
    northeast: { latitude: 22.210, longitude: 113.560 }
  };
  const viewport = { width: 390, height: 700 };
  const edgePlaces = [
    { markerId: 10, name: "外港客運碼頭", mapLatitude: 22.195, mapLongitude: 113.558 }, // near right edge -> flips LEFT
    { markerId: 11, name: "海事博物館", mapLatitude: 22.195, mapLongitude: 113.5315 },  // near left edge -> stays RIGHT
    { markerId: 12, name: "右邊擋路", mapLatitude: 22.195, mapLongitude: 113.534 }     // blocks #11's right side
  ];
  const edgeLayout = computePinLabelLayout(edgePlaces, {
    scale: 15,
    region,
    viewport,
    activeMarkerId: -1,
    hasSheet: false
  });
  assert.equal(edgeLayout[10].side, "left");
  // #11 is blocked on right by #12 AND blocked on left by the left screen edge -> cleanly hidden!
  assert.equal(edgeLayout[11], undefined);

  assert.equal(formatPinLabelText("大三巴牌坊"), "大三巴牌坊");
  assert.equal(formatPinLabelText("Taipa Ferry Terminal"), "Taipa Ferry Terminal");
  assert.equal(formatPinLabelText("Macau International Airport"), "Macau International Airport");
  assert.equal(formatPinLabelText("Shoppes at Venetian"), "Shoppes at Venetian");
  assert.match(formatPinLabelText("Macao Medical Center of Peking Union Medical College Hospital"), /…$/);
  assert.equal(withAlphaHex("#FFFFFF", 0.5), "#FFFFFF80");
  assert.equal(withAlphaHex("#162231", 0), "#16223100");
  assert.equal(withAlphaHex("#162231", 1), "#162231FF");
});

test("calibrateScaleModel and derivePropScale cancel getScale offsets and integer rounding via getRegion", () => {
  const viewportWidth = 390;
  // Simulate a platform where <map scale="12"> displays lngSpan=0.24 while getScale() under-reports 11.
  const regionAt12 = {
    southwest: { latitude: 22.05, longitude: 113.43 },
    northeast: { latitude: 22.30, longitude: 113.67 }
  };
  const cal = calibrateScaleModel(12, regionAt12, viewportWidth, 11);
  assert.ok(cal);
  assert.equal(cal.scaleOffset, 1);

  // Zoomed in 3 levels -> prop scale 15 (lngSpan = 0.24 / 8 = 0.03), even if raw getScale() says 14.
  const regionAt15 = {
    southwest: { latitude: 22.17, longitude: 113.53 },
    northeast: { latitude: 22.21, longitude: 113.56 }
  };
  assert.equal(derivePropScale(regionAt15, viewportWidth, 14, cal, 12), 15);

  // Continuous fractional pinch zoom -> prop scale 17.5 (lngSpan = 0.24 / 2^5.5) even when getScale() floors to 16.
  const span175 = 0.24 / Math.pow(2, 5.5);
  const regionAt175 = {
    southwest: { latitude: 22.19, longitude: 113.54 },
    northeast: { latitude: 22.20, longitude: 113.54 + span175 }
  };
  assert.equal(derivePropScale(regionAt175, viewportWidth, 16, cal, 12), 17.5);

  // Fallback when region is unavailable still applies calibrated rawScale offset.
  assert.equal(derivePropScale(null, viewportWidth, 12, cal, 12), 13);
});

test("computeActiveCalloutPlacement keeps active pill fixed above pin and reserves space while selected", () => {
  const viewport = { width: 390, height: 700 };
  const scienceCenter = {
    markerId: 1,
    id: "macao_science_center",
    symbol: "🔬",
    name: "澳門科學館",
    mapLatitude: 22.18625,
    mapLongitude: 113.55708
  };
  const northPinA = {
    markerId: 2,
    id: "macao_museum_of_art",
    name: "澳門藝術博物館",
    mapLatitude: 22.1886,
    mapLongitude: 113.5565
  };
  const northPinB = {
    markerId: 3,
    id: "kun_iam_ecumenical_centre",
    name: "觀音蓮花苑",
    mapLatitude: 22.1881,
    mapLongitude: 113.5553
  };
  const ferryTerminal = {
    markerId: 4,
    id: "outer_harbour_ferry_terminal",
    name: "外港客運碼頭",
    mapLatitude: 22.1965,
    mapLongitude: 113.5592
  };
  const destRegion = estimateRegionForCenter(
    scienceCenter.mapLatitude,
    scienceCenter.mapLongitude,
    15,
    viewport,
    null
  );
  assert.ok(destRegion);

  const placement = computeActiveCalloutPlacement(
    [scienceCenter, northPinA, northPinB, ferryTerminal],
    scienceCenter,
    { scale: 15, region: destRegion, viewport, hasSheet: true }
  );
  assert.equal(placement.side, "top");
  assert.equal(placement.anchorX, 0);
  assert.equal(placement.anchorY, -4);
  assert.ok(placement.rect);

  // Verify computePinLabelLayout works cleanly while an active marker IS selected:
  // pins overlapping the top active pill stay hidden, while clear neighbors display normally.
  const layoutWithActive = computePinLabelLayout(
    [scienceCenter, northPinA, northPinB, ferryTerminal],
    { scale: 15, region: destRegion, viewport, activeMarkerId: 1, activePlacement: placement, hasSheet: true }
  );
  assert.equal(layoutWithActive[1], undefined, "Active marker uses its blue pill, not an unselected side pill");
  assert.ok(layoutWithActive[4], "Clear neighboring place still displays its label while a place is selected");

  const layoutAutoActive = computePinLabelLayout(
    [scienceCenter, northPinA, northPinB, ferryTerminal],
    { scale: 15, region: destRegion, viewport, activeMarkerId: 1, hasSheet: true }
  );
  assert.equal(layoutAutoActive[1], undefined);
  assert.ok(layoutAutoActive[4]);

  // Verify RGB color interpolation for smooth pill morphing.
  assert.equal(interpolateHexColor("#FFFFFF", "#1E4D7B", 0), "#FFFFFF");
  assert.equal(interpolateHexColor("#FFFFFF", "#1E4D7B", 1), "#1E4D7B");
  assert.equal(interpolateHexColor("#000000", "#FFFFFF", 0.5), "#808080");
});

test("askAiAssistant forwards userLocation and formats returned distanceMeters", async () => {
  let sentBody = null;
  const res = await askAiAssistant({
    query: "距離我最近的醫院",
    audience: "all",
    lang: "zh",
    userLocation: { latitude: 22.1975, longitude: 113.54056 },
    requester: mockRequester(opts => {
      sentBody = opts.data;
      return {
        success: {
          statusCode: 200,
          data: {
            ok: true,
            data: {
              answer: "最近的是鏡湖醫院。",
              sufficientData: true,
              mode: "ai",
              macauTime: "2026-12-23 03:40",
              matchedPlaces: [
                {
                  id: "kiang_wu_hospital",
                  name: "鏡湖醫院",
                  categoryId: "public_service",
                  categoryLabel: "公共服務",
                  district: "澳門半島",
                  dataStatus: "verified",
                  distanceMeters: 280
                }
              ],
              citations: []
            }
          }
        }
      };
    })
  });

  assert.equal(res.ok, true);
  assert.deepEqual(sentBody.userLocation, { latitude: 22.1975, longitude: 113.54056 });
  assert.equal(res.result.matchedPlaces[0].distanceMeters, 280);
  assert.equal(res.result.matchedPlaces[0].distanceLabel, "約 280 公尺");
});

test("theme service resolves dark/light page backgrounds without flashing default light", () => {
  const prevWx = globalThis.wx;
  const prevGetApp = globalThis.getApp;
  try {
    assert.equal(getPageBgColor("dark"), DARK_PAGE_BG);
    assert.equal(getPageBgColor("light"), LIGHT_PAGE_BG);
    assert.deepEqual(getThemeState("dark"), {
      theme: "dark",
      themeClass: "theme-dark",
      pageBgColor: "#111214"
    });
    assert.deepEqual(getThemeState("light"), {
      theme: "light",
      themeClass: "theme-light",
      pageBgColor: "#FAF8F4"
    });

    // Respects OS dark mode when no explicit user override is saved.
    globalThis.getApp = undefined;
    globalThis.wx = {
      getStorageSync: () => "",
      getAppBaseInfo: () => ({ theme: "dark" })
    };
    assert.equal(resolveCurrentTheme(), "dark");
    assert.equal(getThemeState().themeClass, "theme-dark");

    // Respects saved manual preference over OS dark mode.
    globalThis.wx = {
      getStorageSync: () => "light",
      getAppBaseInfo: () => ({ theme: "dark" })
    };
    assert.equal(resolveCurrentTheme(), "light");

    // Prefers live App instance state when initialized.
    globalThis.getApp = () => ({ getTheme: () => "dark" });
    assert.equal(resolveCurrentTheme(), "dark");
  } finally {
    globalThis.wx = prevWx;
    globalThis.getApp = prevGetApp;
  }
});
