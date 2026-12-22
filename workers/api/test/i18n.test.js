import test from "node:test";
import assert from "node:assert/strict";
import { parseAiSearchBody, parseLang, parsePlaceFilters } from "../src/filters.js";
import { buildPlaceDetailQueries, buildPlaceQueries } from "../src/queries.js";
import { generateGroundedAnswer, rankRelevantPlaces } from "../src/ai.js";

test("parseLang validates zh/en/pt and defaults to zh", () => {
  assert.deepEqual(parseLang(null), { ok: true, lang: "zh" });
  assert.deepEqual(parseLang("EN"), { ok: true, lang: "en" });
  assert.deepEqual(parseLang("pt"), { ok: true, lang: "pt" });
  assert.equal(parseLang("fr").ok, false);

  const f = parsePlaceFilters(new URLSearchParams("audience=tourist&lang=pt"));
  assert.equal(f.ok, true);
  assert.equal(f.filters.lang, "pt");

  const ai = parseAiSearchBody({ query: "Museu de Macau", audience: "tourist", lang: "pt" });
  assert.equal(ai.ok, true);
  assert.equal(ai.request.lang, "pt");
});

test("SQL builders select localized EN/PT columns when requested", () => {
  const enList = buildPlaceQueries({
    audience: "tourist",
    lang: "en",
    query: "",
    categoryId: "",
    districtId: "",
    limit: 20,
    offset: 0
  });
  assert.match(enList.items.text, /p\.name_en/);
  assert.match(enList.items.text, /p\.summary_en/);

  const ptDetail = buildPlaceDetailQueries("ruins_of_st_paul", "pt");
  assert.match(ptDetail.place.text, /p\.name_pt/);
  assert.match(ptDetail.place.text, /p\.address_pt/);
  assert.match(ptDetail.facilities.text, /ft\.name_pt/);
});

test("AI retrieval matches English and Portuguese queries and localizes fallback/refusal", async () => {
  const catalog = [
    {
      id: "ruins_of_st_paul",
      name: "Ruins of St. Paul's",
      nameZh: "大三巴牌坊",
      nameEn: "Ruins of St. Paul's",
      namePt: "Ruínas de São Paulo",
      categoryId: "heritage",
      categoryLabel: "Heritage & Culture",
      district: "Macao Peninsula",
      address: "Largo da Companhia de Jesus, Macao",
      summary: "UNESCO World Heritage facade.",
      dataStatus: "verified",
      openingHours: [],
      facilities: [],
      fieldSources: []
    }
  ];

  const ptMatch = rankRelevantPlaces(catalog, "Onde ficam as Ruínas de São Paulo?");
  assert.equal(ptMatch.matchedPlaces.length, 1);
  assert.equal(ptMatch.matchedPlaces[0].id, "ruins_of_st_paul");

  const enRefusal = await generateGroundedAnswer({
    query: "Tell me about Tokyo Tower",
    catalogPlaces: catalog,
    lang: "en"
  });
  assert.equal(enRefusal.sufficientData, false);
  assert.match(enRefusal.answer, /officially verified records/i);
  assert.match(enRefusal.disclaimer, /officially verified Macao SAR/i);

  const ptFallback = await generateGroundedAnswer({
    query: "Ruínas de São Paulo",
    catalogPlaces: catalog,
    lang: "pt"
  });
  assert.equal(ptFallback.sufficientData, true);
  assert.match(ptFallback.answer, /registos oficiais verificados/i);
  assert.match(ptFallback.disclaimer, /registos oficiais verificados de Macau/i);
});

test("AI retrieval handles broad EN and PT live-open & discovery queries while still rejecting uncatalogued places", () => {
  const tuesday1810Macau = new Date("2026-12-22T10:10:00Z"); // 18:10 UTC+8 (Tue)
  const catalog = [
    {
      id: "senado_square",
      name: "Senado Square",
      nameZh: "議事亭前地",
      nameEn: "Senado Square",
      namePt: "Largo do Senado",
      categoryId: "landmark",
      categoryLabel: "Landmarks",
      district: "Macao Peninsula",
      address: "Largo do Senado, Macao",
      summary: "Open 24 hours.",
      dataStatus: "verified",
      openingHours: [{ dayOfWeek: 2, isClosed: false, openTime: "00:00", closeTime: "24:00", note: "" }],
      facilities: [],
      fieldSources: []
    },
    {
      id: "macao_museum",
      name: "Macao Museum",
      nameZh: "澳門博物館",
      nameEn: "Macao Museum",
      namePt: "Museu de Macau",
      categoryId: "museum",
      categoryLabel: "Museums",
      district: "Macao Peninsula",
      address: "112 Praceta do Museu de Macau",
      summary: "Open 10:00-18:00.",
      dataStatus: "verified",
      openingHours: [{ dayOfWeek: 2, isClosed: false, openTime: "10:00", closeTime: "18:00", note: "" }],
      facilities: [],
      fieldSources: []
    }
  ];

  const enLive = rankRelevantPlaces(catalog, "Which attractions are open right now?", { nowDate: tuesday1810Macau });
  assert.equal(enLive.matchType, "live_open_discovery");
  assert.deepEqual(enLive.matchedPlaces.map(p => p.id), ["senado_square"]);

  const enAllLive = rankRelevantPlaces(catalog, "What places are open right now?", { nowDate: tuesday1810Macau });
  assert.equal(enAllLive.matchType, "live_open_discovery");
  assert.deepEqual(enAllLive.matchedPlaces.map(p => p.id), ["senado_square"]);

  const ptLive = rankRelevantPlaces(catalog, "Que atrações estão abertas agora?", { nowDate: tuesday1810Macau });
  assert.equal(ptLive.matchType, "live_open_discovery");
  assert.deepEqual(ptLive.matchedPlaces.map(p => p.id), ["senado_square"]);

  const ptAllLive = rankRelevantPlaces(catalog, "Que locais estão abertos agora?", { nowDate: tuesday1810Macau });
  assert.equal(ptAllLive.matchType, "live_open_discovery");
  assert.deepEqual(ptAllLive.matchedPlaces.map(p => p.id), ["senado_square"]);

  const enDiscover = rankRelevantPlaces(catalog, "What places do you recommend visiting in Macau?");
  assert.equal(enDiscover.matchType, "discovery");
  assert.equal(enDiscover.matchedPlaces.length, 2);

  // Uncatalogued entities must STILL be rejected!
  const enStarbucks = rankRelevantPlaces(catalog, "Is Starbucks open right now?", { nowDate: tuesday1810Macau });
  assert.equal(enStarbucks.matchType, "none");
  assert.equal(enStarbucks.matchedPlaces.length, 0);

  const ptStarbucks = rankRelevantPlaces(catalog, "O Starbucks está aberto agora?", { nowDate: tuesday1810Macau });
  assert.equal(ptStarbucks.matchType, "none");
  assert.equal(ptStarbucks.matchedPlaces.length, 0);
});
