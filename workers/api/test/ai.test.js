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
  let answerModelCalled = false;
  let resolverCalled = false;
  const result = await generateGroundedAnswer({
    query: "黑沙海灘附近有冇停車場？",
    catalogPlaces: SAMPLE_CATALOG,
    aiBinding: {
      async run(_model, input) {
        const sys = (input && input.messages && input.messages[0] && input.messages[0].content) || "";
        if (sys.includes("place-ID resolver")) {
          resolverCalled = true;
          return { response: "{\"placeIds\":[]}" };
        }
        answerModelCalled = true;
        return { response: "Should never be called" };
      }
    }
  });

  assert.equal(resolverCalled, true);
  assert.equal(answerModelCalled, false);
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

test("rankRelevantPlaces handles Chinese, English, and Portuguese typos without false positives", () => {
  const typoCatalog = [
    ...SAMPLE_CATALOG,
    {
      id: "macao_science_center",
      name: "澳門科學館",
      nameZh: "澳門科學館",
      nameEn: "Macao Science Center",
      namePt: "Centro de Ciência de Macau",
      categoryId: "museum",
      categoryLabel: "博物館",
      district: "澳門半島",
      address: "澳門孫逸仙大馬路",
      summary: "科普館",
      description: "貝聿銘設計。",
      dataStatus: "verified",
      openingHours: [],
      facilities: [],
      fieldSources: []
    },
    {
      id: "rua_do_cunha",
      name: "官也街",
      nameZh: "官也街",
      nameEn: "Cunha Street",
      namePt: "Rua do Cunha",
      categoryId: "shopping",
      categoryLabel: "購物",
      district: "氹仔",
      address: "氹仔官也街",
      summary: "手信美食街",
      description: "氹仔知名手信街。",
      dataStatus: "verified",
      openingHours: [],
      facilities: [],
      fieldSources: []
    }
  ];

  // Chinese homophone typo in table
  const zhTypo1 = rankRelevantPlaces(typoCatalog, "大三八牌坊星期二幾點休館？");
  assert.equal(zhTypo1.matchedPlaces[0].id, "ruins_of_st_paul");

  const zhTypo2 = rankRelevantPlaces(typoCatalog, "官野街點去？");
  assert.equal(zhTypo2.matchedPlaces[0].id, "rua_do_cunha");

  // Unseen single-character Chinese typo handled by CJK character-overlap fuzzy matching
  const zhTypo3 = rankRelevantPlaces(typoCatalog, "澳門科血館幾點開？");
  assert.equal(zhTypo3.matchedPlaces[0].id, "macao_science_center");

  // English / Portuguese spelling typos handled by Damerau-Levenshtein
  const enTypo1 = rankRelevantPlaces(typoCatalog, "Macao Sceince Center hours?");
  assert.equal(enTypo1.matchedPlaces[0].id, "macao_science_center");

  const enTypo2 = rankRelevantPlaces(typoCatalog, "Ruins of St Pual address?");
  assert.equal(enTypo2.matchedPlaces[0].id, "ruins_of_st_paul");

  // Uncatalogued places must STILL be rejected!
  const uncatalogued = rankRelevantPlaces(typoCatalog, "澳門迪士尼或者星巴克幾點開？");
  assert.equal(uncatalogued.matchedPlaces.length, 0);
});

test("generateGroundedAnswer uses AI semantic resolver for descriptive clues and ignores invalid IDs", async () => {
  let calls = 0;
  const result = await generateGroundedAnswer({
    query: "貝聿銘設計嗰間場館星期幾休館？",
    catalogPlaces: [
      ...SAMPLE_CATALOG,
      {
        id: "macao_science_center",
        name: "澳門科學館",
        nameZh: "澳門科學館",
        nameEn: "Macao Science Center",
        namePt: "Centro de Ciência de Macau",
        categoryId: "museum",
        categoryLabel: "博物館",
        district: "澳門半島",
        address: "澳門孫逸仙大馬路",
        summary: "逢星期四休館",
        description: "逢星期四休館",
        dataStatus: "verified",
        openingHours: [],
        facilities: [],
        fieldSources: []
      }
    ],
    aiBinding: {
      async run(_model, input) {
        calls += 1;
        const sys = input.messages[0].content;
        if (sys.includes("place-ID resolver")) {
          // Even if the model hallucinates an unknown ID alongside a valid one, invalid IDs are filtered out.
          return { response: "{\"placeIds\":[\"macao_science_center\",\"fake_place_999\"]}" };
        }
        return { response: "你應該係想問「澳門科學館」。澳門科學館逢星期四休館。" };
      }
    }
  });

  assert.equal(calls, 2);
  assert.equal(result.sufficientData, true);
  assert.equal(result.mode, "ai");
  assert.equal(result.matchedPlaces.length, 1);
  assert.equal(result.matchedPlaces[0].id, "macao_science_center");
});

const PUBLIC_SERVICE_CATALOG = [
  ...SAMPLE_CATALOG,
  {
    id: "dsi_headquarters",
    name: "身份證明局總辦事處（中華廣場）",
    nameZh: "身份證明局總辦事處（中華廣場）",
    nameEn: "Identification Services Bureau (China Plaza HQ)",
    namePt: "Direcção dos Serviços de Identificação (China Plaza)",
    categoryId: "public_service",
    categoryLabel: "公共服務",
    district: "澳門半島",
    address: "澳門南灣大馬路804號中華廣場1樓",
    summary: "專責辦理澳門居民身份證續期／更換／補領、特區護照及刑事紀錄證明書，週一至五 09:00–18:00。",
    description: "澳門特別行政區政府身份證明局總辦事處，合資格永久性居民亦可透過一戶通或 24 小時自助辦證機續期。",
    audience: "resident",
    dataStatus: "verified",
    openingHours: [],
    facilities: [],
    fieldSources: [
      {
        fieldKey: "address_zh",
        sourceId: "dsi_macao",
        sourceName: "澳門身份證明局官方網站",
        publisher: "澳門特別行政區政府身份證明局",
        verificationStatus: "verified",
        checkedAt: "2026-12-23T02:45:00.000Z",
        evidenceUrl: "https://www.dsi.gov.mo/"
      }
    ]
  },
  {
    id: "islands_services_centre",
    name: "離島政府綜合服務中心",
    nameZh: "離島政府綜合服務中心",
    nameEn: "Macao Government Services Centre in Islands",
    namePt: "Centro de Serviços da RAEM das Ilhas",
    categoryId: "public_service",
    categoryLabel: "公共服務",
    district: "氹仔",
    address: "澳門氹仔哥英布拉街225號3樓（濠珀3樓）",
    summary: "內設身份證明局服務專區可辦理澳門居民身份證續期／更換及特區護照，週一至五 09:00–18:00。",
    description: "位於氹仔哥英布拉街225號3樓。",
    audience: "resident",
    dataStatus: "verified",
    openingHours: [],
    facilities: [],
    fieldSources: [
      {
        fieldKey: "description_zh",
        sourceId: "dsi_macao",
        sourceName: "澳門身份證明局官方網站",
        publisher: "澳門特別行政區政府身份證明局",
        verificationStatus: "verified",
        checkedAt: "2026-12-23T02:45:00.000Z",
        evidenceUrl: "https://www.dsi.gov.mo/"
      }
    ]
  },
  {
    id: "conde_s_januario_hospital",
    name: "仁伯爵綜合醫院",
    nameZh: "仁伯爵綜合醫院",
    nameEn: "Conde S. Januário Hospital",
    namePt: "Centro Hospitalar Conde de São Januário",
    categoryId: "public_service",
    categoryLabel: "公共服務",
    district: "澳門半島",
    address: "澳門若憲馬路",
    summary: "俗稱山頂醫院，急診部 24 小時運作。",
    description: "澳門衛生局轄下主要公立綜合醫院。",
    audience: "both",
    dataStatus: "verified",
    openingHours: [],
    facilities: [],
    fieldSources: []
  },
  {
    id: "kiang_wu_hospital",
    name: "鏡湖醫院",
    nameZh: "鏡湖醫院",
    nameEn: "Kiang Wu Hospital",
    namePt: "Hospital Kiang Wu",
    categoryId: "public_service",
    categoryLabel: "公共服務",
    district: "澳門半島",
    address: "澳門鏡湖馬路33號",
    summary: "澳門非牟利綜合醫院，急診部 24 小時運作。",
    description: "位於鏡湖馬路33號，設 24 小時急診與門診。",
    audience: "resident",
    dataStatus: "verified",
    openingHours: [],
    facilities: [],
    fieldSources: []
  },
  {
    id: "macau_union_hospital",
    name: "澳門協和醫院",
    nameZh: "澳門協和醫院",
    nameEn: "Macao Union Hospital",
    namePt: "Complexo de Cuidados de Saúde das Ilhas",
    categoryId: "public_service",
    categoryLabel: "公共服務",
    district: "路氹城",
    address: "澳門離島醫院大馬路",
    summary: "設有急診及專科門診。",
    description: "離島醫療綜合體北京協和醫院澳門醫學中心。",
    audience: "both",
    dataStatus: "verified",
    openingHours: [],
    facilities: [],
    fieldSources: []
  },
  {
    id: "macao_post_headquarters",
    name: "澳門郵政總局",
    nameZh: "澳門郵政總局",
    nameEn: "Macao Post Headquarters",
    namePt: "Edifício Sede dos Correios de Macau",
    categoryId: "public_service",
    categoryLabel: "公共服務",
    district: "澳門半島",
    address: "澳門議事亭前地",
    summary: "提供寄信、包裹及集郵服務。",
    description: "澳門郵電局總部大樓。",
    audience: "both",
    dataStatus: "verified",
    openingHours: [],
    facilities: [],
    fieldSources: []
  }
];

test("rankRelevantPlaces routes civic service task queries cleanly without cross-bleeding", () => {
  // Traditional variant '証' + service question
  const idZh = rankRelevantPlaces(PUBLIC_SERVICE_CATALOG, "身份証要在哪裡更換？");
  assert.equal(idZh.matchedPlaces[0].id, "dsi_headquarters");
  assert.deepEqual(
    idZh.matchedPlaces.map(p => p.id).sort(),
    ["dsi_headquarters", "islands_services_centre", "public_services_centre"]
  );
  assert.equal(idZh.matchType, "specific");

  // Simplified Chinese
  const idSimp = rankRelevantPlaces(PUBLIC_SERVICE_CATALOG, "澳门身份证在哪里更换？");
  assert.equal(idSimp.matchedPlaces[0].id, "dsi_headquarters");
  assert.deepEqual(
    idSimp.matchedPlaces.map(p => p.id).sort(),
    ["dsi_headquarters", "islands_services_centre", "public_services_centre"]
  );

  // English & Portuguese ID card / BIR renewal queries
  const idEn = rankRelevantPlaces(PUBLIC_SERVICE_CATALOG, "Where can I renew my Macao ID card?");
  assert.equal(idEn.matchedPlaces[0].id, "dsi_headquarters");
  assert.deepEqual(
    idEn.matchedPlaces.map(p => p.id).sort(),
    ["dsi_headquarters", "islands_services_centre", "public_services_centre"]
  );

  const idPt = rankRelevantPlaces(PUBLIC_SERVICE_CATALOG, "Onde posso renovar o meu bilhete de identidade em Macau?");
  assert.equal(idPt.matchedPlaces[0].id, "dsi_headquarters");
  assert.deepEqual(
    idPt.matchedPlaces.map(p => p.id).sort(),
    ["dsi_headquarters", "islands_services_centre", "public_services_centre"]
  );

  // Emergency hospital query must NOT pull in DSI or Post Office
  const er = rankRelevantPlaces(PUBLIC_SERVICE_CATALOG, "半夜唔舒服去邊度睇急症？");
  assert.deepEqual(
    er.matchedPlaces.map(p => p.id).sort(),
    ["conde_s_januario_hospital", "kiang_wu_hospital", "macau_union_hospital"]
  );

  // Direct hospital name match should keep ONLY that specific hospital
  const exactHospital = rankRelevantPlaces(PUBLIC_SERVICE_CATALOG, "仁伯爵綜合醫院地址在哪裡？");
  assert.deepEqual(exactHospital.matchedPlaces.map(p => p.id), ["conde_s_januario_hospital"]);

  const exactKiangWu = rankRelevantPlaces(PUBLIC_SERVICE_CATALOG, "鏡湖醫院地址在哪裡？");
  assert.deepEqual(exactKiangWu.matchedPlaces.map(p => p.id), ["kiang_wu_hospital"]);

  // Post office query must NOT pull in DSI or hospitals
  const mail = rankRelevantPlaces(PUBLIC_SERVICE_CATALOG, "邊度可以寄明信片同買郵票？");
  assert.deepEqual(mail.matchedPlaces.map(p => p.id), ["macao_post_headquarters"]);
});

test("generateGroundedAnswer preserves all 3 DSI venues and passes summaries to AI resolver", async () => {
  const result = await generateGroundedAnswer({
    query: "身份証要在哪裡更換？",
    catalogPlaces: PUBLIC_SERVICE_CATALOG,
    aiBinding: {
      async run() {
        return {
          response: "更換澳門居民身份證可前往身份證明局總辦事處（中華廣場 1 樓）、政府綜合服務中心（慕拉士大馬路 222 號地下）或離島政府綜合服務中心（氹仔哥英布拉街 225 號 3 樓）。"
        };
      }
    }
  });

  assert.equal(result.sufficientData, true);
  assert.equal(result.mode, "ai");
  assert.deepEqual(
    result.matchedPlaces.map(p => p.id),
    ["dsi_headquarters", "public_services_centre", "islands_services_centre"]
  );
  assert.ok(result.citations.some(c => c.sourceId === "dsi_macao"));

  // Verify AI resolver prompt includes place summaries for general semantic task matching
  let resolverPrompt = "";
  const semanticRes = await generateGroundedAnswer({
    query: "想去領養寵物或者辦車牌要點做？",
    catalogPlaces: PUBLIC_SERVICE_CATALOG,
    aiBinding: {
      async run(_model, input) {
        resolverPrompt = input.messages[1].content;
        return { response: "{\"placeIds\":[]}" };
      }
    }
  });

  assert.equal(semanticRes.sufficientData, false);
  assert.match(resolverPrompt, /專責辦理澳門居民身份證續期/);
});

test("parseAiSearchBody validates optional userLocation coordinates", () => {
  const withLoc = parseAiSearchBody({
    query: "距離我最近的醫院",
    userLocation: { latitude: 22.1985, longitude: 113.5421 }
  });
  assert.equal(withLoc.ok, true);
  assert.deepEqual(withLoc.request.userLocation, { latitude: 22.1985, longitude: 113.5421 });

  assert.equal(parseAiSearchBody({ query: "最近醫院", userLocation: { latitude: 99, longitude: 113.5 } }).ok, false);
  assert.equal(parseAiSearchBody({ query: "最近醫院", userLocation: "bad" }).ok, false);
});

test("rankRelevantPlaces and generateGroundedAnswer sort by GPS distance and inject distance context", async () => {
  const geoCatalog = PUBLIC_SERVICE_CATALOG.map(place => {
    if (place.id === "conde_s_januario_hospital") return { ...place, latitude: "22.1937700", longitude: "113.5464700" };
    if (place.id === "kiang_wu_hospital") return { ...place, latitude: "22.1991400", longitude: "113.5426400" };
    if (place.id === "macau_union_hospital") return { ...place, latitude: "22.1362100", longitude: "113.5653800" };
    if (place.id === "ruins_of_st_paul") return { ...place, latitude: "22.1975000", longitude: "113.5405600" };
    return place;
  });

  // User near Ruins of St. Paul's -> Kiang Wu Hospital is closest (~280m), then CHCSJ (~730m), then Union (~7.3km).
  const userNearStPaul = { latitude: 22.1975, longitude: 113.54056 };
  const rankedPeninsula = rankRelevantPlaces(geoCatalog, "距離我最近的醫院", {
    userLocation: userNearStPaul
  });
  assert.deepEqual(
    rankedPeninsula.matchedPlaces.map(p => p.id),
    ["kiang_wu_hospital", "conde_s_januario_hospital", "macau_union_hospital"]
  );
  assert.ok(rankedPeninsula.matchedPlaces[0].distanceMeters < 400);
  assert.ok(rankedPeninsula.matchedPlaces[0].distanceMeters < rankedPeninsula.matchedPlaces[1].distanceMeters);

  // User in Cotai -> Macao Union Hospital is closest!
  const userInCotai = { latitude: 22.145, longitude: 113.562 };
  const rankedCotai = rankRelevantPlaces(geoCatalog, "Nearest hospital to me", {
    userLocation: userInCotai
  });
  assert.equal(rankedCotai.matchedPlaces[0].id, "macau_union_hospital");

  // Broad "what's near me?" discovery returns nearest catalog places sorted by distance.
  const nearbyBroad = rankRelevantPlaces(geoCatalog, "我附近有咩地方？", {
    userLocation: userNearStPaul
  });
  assert.equal(nearbyBroad.matchType, "nearby_discovery");
  assert.equal(nearbyBroad.matchedPlaces[0].id, "ruins_of_st_paul");

  // Verify grounding prompt receives exact computed distances and returns distanceMeters in matchedPlaces.
  let capturedUserPrompt = "";
  const aiRes = await generateGroundedAnswer({
    query: "距離我最近的醫院",
    catalogPlaces: geoCatalog,
    userLocation: userNearStPaul,
    aiBinding: {
      async run(_model, input) {
        capturedUserPrompt = input.messages[1].content;
        return { response: "距離你最近的醫院是鏡湖醫院（直線距離約 280 公尺），其次是仁伯爵綜合醫院。" };
      }
    }
  });
  assert.match(capturedUserPrompt, /與使用者目前定位之直線距離/);
  assert.match(capturedUserPrompt, /已取得使用者即時 GPS 定位/);
  assert.equal(aiRes.matchedPlaces[0].id, "kiang_wu_hospital");
  assert.ok(typeof aiRes.matchedPlaces[0].distanceMeters === "number");

  // Without userLocation, prompt explicitly forbids dumping raw coordinates for user to calculate.
  let noLocPrompt = "";
  await generateGroundedAnswer({
    query: "距離我最近的醫院",
    catalogPlaces: geoCatalog,
    aiBinding: {
      async run(_model, input) {
        noLocPrompt = input.messages[1].content;
        return { response: "目前未能取得您的定位，無法判斷哪間最近。" };
      }
    }
  });
  assert.match(noLocPrompt, /切勿輸出原始經緯度叫使用者自行計算/);
});

test("multi-turn fresh nearby/attraction queries never hijack previous turn's unrelated places", () => {
  const geoCatalog = PUBLIC_SERVICE_CATALOG.map(place => {
    if (place.id === "conde_s_januario_hospital") return { ...place, latitude: "22.1937700", longitude: "113.5464700" };
    if (place.id === "kiang_wu_hospital") return { ...place, latitude: "22.1991400", longitude: "113.5426400" };
    if (place.id === "macau_union_hospital") return { ...place, latitude: "22.1362100", longitude: "113.5653800" };
    if (place.id === "ruins_of_st_paul") return { ...place, latitude: "22.1975000", longitude: "113.5405600" };
    return place;
  });

  const hospitalHistory = [
    { role: "user", content: "距離我最近的醫院" },
    {
      role: "assistant",
      content: "距離你最近的醫院是鏡湖醫院。",
      placeIds: ["kiang_wu_hospital", "conde_s_januario_hospital", "macau_union_hospital"]
    }
  ];
  const userNearStPaul = { latitude: 22.1975, longitude: 113.54056 };

  // Asking "最近的景點" after asking about hospitals must return nearest attractions, NOT repeat hospitals!
  const nextAttractions = rankRelevantPlaces(geoCatalog, "最近的景點", {
    history: hospitalHistory,
    userLocation: userNearStPaul
  });
  assert.equal(nextAttractions.matchType, "nearby_discovery");
  assert.equal(nextAttractions.matchedPlaces[0].id, "ruins_of_st_paul");
  assert.ok(!nextAttractions.matchedPlaces.some(p => p.id === "kiang_wu_hospital"));

  // Asking "我附近有咩地方？" after hospitals must also start fresh nearby discovery, NOT hijack hospitals!
  const nextNearby = rankRelevantPlaces(geoCatalog, "我附近有咩地方？", {
    history: hospitalHistory,
    userLocation: userNearStPaul
  });
  assert.equal(nextNearby.matchType, "nearby_discovery");
  assert.equal(nextNearby.matchedPlaces[0].id, "ruins_of_st_paul");

  // Explicit pronoun follow-up ("那它地址在哪裡？") STILL carries over previous hospital cleanly!
  const trueFollowup = rankRelevantPlaces(geoCatalog, "那它地址在哪裡？", {
    history: hospitalHistory,
    userLocation: userNearStPaul
  });
  assert.equal(trueFollowup.matchType, "followup");
  assert.equal(trueFollowup.matchedPlaces[0].id, "kiang_wu_hospital");
});
