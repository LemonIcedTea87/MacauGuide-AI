import test from "node:test";
import assert from "node:assert/strict";
import { parseAiSearchBody } from "../src/filters.js";
import {
  generateGroundedAnswer,
  rankRelevantPlaces
} from "../src/ai.js";

const SAMPLE_CATALOG = [
  {
    id: "ruins_of_st_paul",
    name: "大三巴牌坊",
    namePt: "Ruínas de São Paulo",
    nameEn: "Ruins of St. Paul's",
    categoryId: "heritage",
    categoryLabel: "歷史文化",
    districtId: "macau_peninsula",
    district: "澳門半島",
    summary: "世界遺產文物。",
    description: "前地全日開放；遺址及墓室 09:00-18:00，逢星期二下午 14:00 後休館。",
    address: "澳門耶穌會紀念廣場（炮台山下）",
    audience: "tourist",
    latitude: null,
    longitude: null,
    coordinateSystem: null,
    dataStatus: "verified",
    lastVerifiedAt: "2026-12-21T13:58:00.000Z",
    openingHours: [
      { dayOfWeek: 2, specificDate: null, isClosed: false, openTime: "09:00", closeTime: "14:00", note: "逢星期二下午 14:00 後休館" }
    ],
    facilities: [],
    fieldSources: [
      {
        fieldKey: "opening_hours",
        sourceId: "icm_world_heritage",
        sourceName: "澳門世界遺產官方網站",
        publisher: "澳門特別行政區政府文化局",
        verificationStatus: "verified",
        checkedAt: "2026-12-21T13:58:00.000Z",
        evidenceUrl: "https://www.wh.mo/cn/"
      }
    ]
  },
  {
    id: "public_services_centre",
    name: "政府綜合服務中心",
    namePt: "Centro de Serviços da RAEM",
    nameEn: "Macao Government Services Centre",
    categoryId: "public_service",
    categoryLabel: "公共服務",
    districtId: "macau_peninsula",
    district: "澳門半島",
    summary: "已於 2025 年 10 月搬遷至慕拉士大馬路 222 號地下。",
    description: "週一至週五 09:00-18:00 辦公。",
    address: "澳門慕拉士大馬路222號地下（慕拉士社屋望信樓）",
    audience: "resident",
    latitude: null,
    longitude: null,
    coordinateSystem: null,
    dataStatus: "verified",
    lastVerifiedAt: "2026-12-21T13:58:00.000Z",
    openingHours: [
      { dayOfWeek: 1, specificDate: null, isClosed: false, openTime: "09:00", closeTime: "18:00", note: "中午照常辦公" }
    ],
    facilities: [],
    fieldSources: [
      {
        fieldKey: "address_zh",
        sourceId: "iam_csraem",
        sourceName: "政府綜合服務中心官方網站",
        publisher: "澳門特別行政區政府市政署",
        verificationStatus: "verified",
        checkedAt: "2026-12-21T13:58:00.000Z",
        evidenceUrl: "https://www.csraem.gov.mo/"
      }
    ]
  }
];

test("parseAiSearchBody validates query, audience, and optional history", () => {
  const valid = parseAiSearchBody({
    query: "  大三巴星期二幾點休館？ ",
    audience: "tourist",
    history: [
      { role: "user", content: "大三巴在哪？" },
      { role: "assistant", content: "在耶穌會紀念廣場。", placeIds: ["ruins_of_st_paul", "INVALID!!"] }
    ]
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.request.query, "大三巴星期二幾點休館？");
  assert.equal(valid.request.history.length, 2);
  assert.deepEqual(valid.request.history[1].placeIds, ["ruins_of_st_paul"]);

  const defaultAudience = parseAiSearchBody({ query: "政府綜合服務中心地址" });
  assert.equal(defaultAudience.ok, true);
  assert.equal(defaultAudience.request.audience, "all");
  assert.deepEqual(defaultAudience.request.history, []);

  assert.equal(parseAiSearchBody({ query: "   " }).ok, false);
  assert.equal(parseAiSearchBody({ query: "a".repeat(201) }).ok, false);
  assert.equal(parseAiSearchBody({ query: "hello", audience: "admin" }).ok, false);
  assert.equal(parseAiSearchBody({ query: "hello", history: "not-array" }).ok, false);
});

test("rankRelevantPlaces matches verified places and rejects uncatalogued places", () => {
  const specific = rankRelevantPlaces(SAMPLE_CATALOG, "政府綜合服務大樓搬去邊度？");
  assert.equal(specific.matchType, "specific");
  assert.equal(specific.matchedPlaces[0].id, "public_services_centre");

  const uncatalogued = rankRelevantPlaces(SAMPLE_CATALOG, "威尼斯人酒店幾點開門？");
  assert.equal(uncatalogued.matchType, "none");
  assert.equal(uncatalogued.matchedPlaces.length, 0);

  const discovery = rankRelevantPlaces(SAMPLE_CATALOG, "澳門有咩地方推薦？");
  assert.equal(discovery.matchType, "discovery");
  assert.equal(discovery.matchedPlaces.length, 2);

  const specificUncataloguedDiscovery = rankRelevantPlaces(SAMPLE_CATALOG, "威尼斯人附近有咩地方推薦？");
  assert.equal(specificUncataloguedDiscovery.matchType, "none");
});

test("generateGroundedAnswer refuses to hallucinate when no verified place matches", async () => {
  let aiCalled = false;
  const result = await generateGroundedAnswer({
    query: "黑沙海灘附近有冇停車場？",
    catalogPlaces: SAMPLE_CATALOG,
    aiBinding: {
      async run() {
        aiCalled = true;
        return { response: "Should never be called" };
      }
    }
  });

  assert.equal(aiCalled, false);
  assert.equal(result.sufficientData, false);
  assert.equal(result.mode, "insufficient_data");
  assert.equal(result.matchedPlaces.length, 0);
  assert.match(result.answer, /尚未收錄/);
  assert.match(result.answer, /大三巴牌坊/);
});

test("generateGroundedAnswer uses Workers AI with strict grounding context and citations", async () => {
  let capturedPrompt = "";
  const result = await generateGroundedAnswer({
    query: "大三巴星期二幾點休館？",
    catalogPlaces: SAMPLE_CATALOG,
    aiBinding: {
      async run(model, input) {
        assert.equal(model, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
        capturedPrompt = input.messages[1].content;
        return { response: "大三巴遺址及墓室逢星期二下午 14:00 後休館，前地及石階則全日開放。" };
      }
    }
  });

  assert.equal(result.sufficientData, true);
  assert.equal(result.mode, "ai");
  assert.match(capturedPrompt, /澳門耶穌會紀念廣場/);
  assert.equal(result.matchedPlaces[0].id, "ruins_of_st_paul");
  assert.equal(result.citations.length, 1);
  assert.equal(result.citations[0].sourceName, "澳門世界遺產官方網站");
});

test("generateGroundedAnswer falls back cleanly when AI binding fails", async () => {
  const result = await generateGroundedAnswer({
    query: "政府綜合服務中心新址在哪裡？",
    catalogPlaces: SAMPLE_CATALOG,
    aiBinding: {
      async run() {
        throw new Error("Simulated AI outage");
      }
    }
  });

  assert.equal(result.sufficientData, true);
  assert.equal(result.mode, "grounded_fallback");
  assert.match(result.answer, /慕拉士大馬路222號地下/);
  assert.equal(result.citations[0].sourceId, "iam_csraem");
});

test("rankRelevantPlaces carries over previous place on follow-up without leaking to unrelated places", () => {
  const history = [
    { role: "user", content: "大三巴星期二幾點休館？" },
    { role: "assistant", content: "逢星期二下午 14:00 後休館。", placeIds: ["ruins_of_st_paul"] }
  ];

  const followup = rankRelevantPlaces(SAMPLE_CATALOG, "那它地址在哪裡？", { history });
  assert.equal(followup.matchType, "followup");
  assert.equal(followup.matchedPlaces[0].id, "ruins_of_st_paul");

  // Unrelated uncatalogued topic must NOT inherit previous turn's place!
  const unrelated = rankRelevantPlaces(SAMPLE_CATALOG, "黑沙海灘幾點開門？", { history });
  assert.equal(unrelated.matchType, "none");
  assert.equal(unrelated.matchedPlaces.length, 0);
});

test("rankRelevantPlaces filters open places on live 'open right now' Macau time queries", () => {
  // Tuesday 11:00 Macau (2026-12-22T03:00:00Z): ruins_of_st_paul is open (09:00-14:00), public_services_centre has no Tuesday row
  const live = rankRelevantPlaces(SAMPLE_CATALOG, "而家仲有邊啲地方開緊？", {
    nowDate: new Date("2026-12-22T03:00:00Z")
  });
  assert.equal(live.matchType, "live_open_discovery");
  assert.equal(live.wantsLiveOpen, true);
  assert.equal(live.matchedPlaces.length, 1);
  assert.equal(live.matchedPlaces[0].id, "ruins_of_st_paul");
  assert.equal(live.matchedPlaces[0].liveStatus.isOpen, true);
});

test("generateGroundedAnswer narrows matchedPlaces and citations to places mentioned in the AI answer", async () => {
  const history = [
    {
      role: "assistant",
      content: "目前開放的地點包括大三巴牌坊和政府綜合服務中心。",
      placeIds: ["ruins_of_st_paul", "public_services_centre"]
    }
  ];

  const result = await generateGroundedAnswer({
    query: "位置在哪裡？",
    catalogPlaces: SAMPLE_CATALOG,
    history,
    aiBinding: {
      async run() {
        return { response: "政府綜合服務中心位於澳門慕拉士大馬路222號地下。" };
      }
    }
  });

  assert.equal(result.mode, "ai");
  assert.equal(result.matchedPlaces.length, 1);
  assert.equal(result.matchedPlaces[0].id, "public_services_centre");
  assert.equal(result.citations.length, 1);
  assert.equal(result.citations[0].placeId, "public_services_centre");
});
