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
