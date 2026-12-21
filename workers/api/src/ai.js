const AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

const WEEKDAY_LABELS = [
  "星期日",
  "星期一",
  "星期二",
  "星期三",
  "星期四",
  "星期五",
  "星期六"
];

const CATEGORY_HINTS = {
  heritage: ["大三巴", "聖保祿", "圣保禄", "牌坊", "聖方濟各", "圣方济各", "教堂", "聖堂", "圣堂", "路環", "路环", "世遺", "世界遺產", "歷史", "历史", "古蹟", "古迹", "文物", "heritage", "st paul", "chapel"],
  museum: ["博物館", "博物馆", "龍環葡韻", "龙环葡韵", "展覽", "展览", "炮台", "大炮台", "免費日", "免费日", "museum", "taipa houses"],
  landmark: ["議事亭", "议事亭", "噴水池", "喷水池", "新馬路", "新马路", "旅遊塔", "旅游塔", "觀光塔", "观光塔", "笨豬跳", "廣場", "广场", "地標", "地标", "senado", "tower", "landmark"],
  shopping: ["購物", "购物", "商場", "商场", "官也街", "手信", "美食街", "威尼斯人", "大運河", "大运河", "路氹", "路氹城", "shopping", "venetian", "cunha"],
  library: ["圖書館", "图书馆", "閱覽", "阅览", "自修", "借書", "借书", "溫書", "温书", "荷蘭園", "荷兰园", "中央公園", "中央公园", "library"],
  park: ["公園", "公园", "園林", "园林", "盧廉若", "卢廉若", "羅利老", "罗利老", "石排灣", "石排湾", "熊貓", "熊猫", "散步", "休憩", "park", "garden", "panda"],
  public_service: ["政府", "綜合服務", "综合服务", "服務中心", "服务中心", "服務大樓", "服务大楼", "黑沙環", "黑沙环", "慕拉士", "離島", "离岛", "濠珀", "哥英布拉", "辦證", "办证", "辦公", "办公", "public service"],
  transport: ["交通", "口岸", "通關", "通关", "過關", "过关", "關閘", "关闸", "青茂", "碼頭", "码头", "北安", "渡輪", "船", "輕軌", "轻轨", "媽閣", "妈阁", "首班車", "尾班車", "transport", "border", "qingmao", "ferry", "lrt", "barra"]
};

const DISCOVERY_KEYWORDS = [
  "推薦",
  "推荐",
  "介紹",
  "介绍",
  "有咩",
  "有什麼",
  "有什么",
  "邊度好玩",
  "去邊",
  "去哪",
  "景點",
  "景点",
  "全部",
  "列表",
  "清單",
  "清单",
  "地方",
  "recommend",
  "places"
];

const DISCLAIMER_TEXT = "回答僅依據本平台已核實之澳門官方地點資料生成；未標註來源的資訊均視為待核實，出發前請以最新官方公告為準。";

function normalizeText(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[\s，。！？、,.;:!?()（）「」『』《》\[\]"'`~～—–-]+/g, " ")
    .trim();
}

function extractCjkBigrams(compact) {
  const segments = compact.match(/[\u4e00-\u9fff]{2,}/g) || [];
  const bigrams = new Set();

  for (const seg of segments) {
    if (seg.length <= 4) {
      bigrams.add(seg);
    }
    for (let i = 0; i < seg.length - 1; i += 1) {
      bigrams.add(seg.slice(i, i + 2));
    }
  }

  return [...bigrams];
}

function extractAsciiTokens(normalized) {
  return (normalized.match(/[a-z0-9]{2,}/g) || []).filter(
    token => !["the", "and", "for", "where", "when", "what", "how", "is", "are", "open", "hours", "macau", "macao"].includes(token)
  );
}

const GENERIC_QUESTION_BIGRAMS = new Set([
  "澳門", "澳门", "地方", "地點", "地点", "什麼", "什么", "甚麼", "幾點", "几点",
  "時間", "时间", "開放", "开放", "開門", "开门", "關門", "关门", "休息", "休館",
  "休馆", "地址", "在哪", "哪裡", "哪里", "邊度", "边度", "點去", "怎么", "怎麼",
  "請問", "请问", "可以", "有沒有", "有没有", "是否", "提供", "免費", "免费", "星期",
  "週一", "週二", "週三", "週四", "週五", "週六", "週日", "今日", "今天", "晚上",
  "夜晚", "下午", "上午", "早上", "附近", "服務", "服务", "中心", "資料", "资料"
]);

export function rankRelevantPlaces(places, query) {
  const normalizedQuery = normalizeText(query);
  const compactQuery = normalizedQuery.replace(/\s+/g, "");
  const asciiTokens = extractAsciiTokens(normalizedQuery);
  const cjkBigrams = extractCjkBigrams(compactQuery).filter(
    bg => !GENERIC_QUESTION_BIGRAMS.has(bg)
  );

  const scored = (places || []).map(place => {
    let score = 0;

    const nameNorm = normalizeText(place.name);
    const nameCompact = nameNorm.replace(/\s+/g, "");
    const altNames = normalizeText(`${place.nameEn || ""} ${place.namePt || ""}`);
    const fullText = normalizeText([
      place.name,
      place.nameEn,
      place.namePt,
      place.categoryLabel,
      place.district,
      place.address,
      place.summary,
      place.description,
      ...(place.facilities || []).map(f => `${f.name} ${f.notes}`),
      ...(place.openingHours || []).map(h => h.note)
    ].join(" "));
    const fullCompact = fullText.replace(/\s+/g, "");

    if (nameCompact && compactQuery.includes(nameCompact)) {
      score += 50;
    }

    const hints = CATEGORY_HINTS[place.categoryId] || [];
    for (const hint of hints) {
      if (compactQuery.includes(hint.replace(/\s+/g, "").toLowerCase()) || normalizedQuery.includes(hint.toLowerCase())) {
        score += 18;
      }
    }

    for (const token of asciiTokens) {
      if (altNames.includes(token)) {
        score += 20;
      } else if (fullText.includes(token)) {
        score += 8;
      }
    }

    for (const bg of cjkBigrams) {
      if (nameCompact.includes(bg)) {
        score += 12;
      } else if (fullCompact.includes(bg)) {
        score += 4;
      }
    }

    return { place, score };
  });

  const matched = scored
    .filter(item => item.score >= 8)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(item => item.place);

  if (matched.length > 0) {
    return {
      matchedPlaces: matched,
      matchType: "specific"
    };
  }

  const isBroadDiscovery = DISCOVERY_KEYWORDS.some(keyword =>
    compactQuery.includes(keyword.toLowerCase()) || normalizedQuery.includes(keyword.toLowerCase())
  );

  if (isBroadDiscovery && asciiTokens.length === 0 && places.length > 0) {
    let remainder = compactQuery;
    for (const kw of [...DISCOVERY_KEYWORDS, ...GENERIC_QUESTION_BIGRAMS]) {
      remainder = remainder.split(kw.toLowerCase()).join("");
    }
    remainder = remainder.replace(/[的嗎吗呢呀啦啊喔吧好玩去]/g, "");

    if (remainder.length <= 2) {
      return {
        matchedPlaces: places.slice(0, 6),
        matchType: "discovery"
      };
    }
  }

  return {
    matchedPlaces: [],
    matchType: "none"
  };
}

function summarizeOpeningHours(openingHours) {
  if (!Array.isArray(openingHours) || openingHours.length === 0) {
    return "尚未核實";
  }

  return openingHours
    .map(row => {
      const day = row.specificDate
        ? row.specificDate
        : (WEEKDAY_LABELS[row.dayOfWeek] || "");
      const time = row.isClosed
        ? "休息"
        : `${row.openTime}-${row.closeTime}`;
      return row.note ? `${day} ${time}（${row.note}）` : `${day} ${time}`;
    })
    .join("；");
}

function summarizeFacilities(facilities) {
  if (!Array.isArray(facilities) || facilities.length === 0) {
    return "尚未核實（無已核實設施紀錄）";
  }

  const labels = {
    available: "提供",
    not_available: "不提供",
    unknown: "未知／待核實"
  };

  return facilities
    .map(f => `${f.name}：${labels[f.availability] || "未知／待核實"}${f.notes ? `（${f.notes}）` : ""}`)
    .join("；");
}

function formatGroundingContext(places) {
  return places
    .map((p, index) => {
      const sources = (p.fieldSources || [])
        .map(s => `${s.fieldKey}=${s.sourceName}(${s.publisher || ""}${s.checkedAt ? `, ${String(s.checkedAt).slice(0, 10)}` : ""})`)
        .join("；");

      return [
        `[${index + 1}] ${p.name}（ID: ${p.id}）`,
        `- 類別：${p.categoryLabel}｜地區：${p.district || "澳門"}｜對象：${p.audience}`,
        `- 核實狀態：${p.dataStatus}${p.lastVerifiedAt ? `（核實日期：${String(p.lastVerifiedAt).slice(0, 10)}）` : ""}`,
        `- 地址：${p.address || "尚未提供"}`,
        `- 簡介與介紹：${p.description || p.summary || "尚未提供"}`,
        `- 開放時間：${summarizeOpeningHours(p.openingHours)}`,
        `- 設施資訊：${summarizeFacilities(p.facilities)}`,
        `- 座標：${p.latitude !== null && p.longitude !== null ? `${p.latitude}, ${p.longitude} (${p.coordinateSystem})` : "尚未核實"}`,
        `- 官方來源：${sources || "尚未提供"}`
      ].join("\n");
    })
    .join("\n\n");
}

export function buildCitations(places) {
  const seen = new Set();
  const citations = [];

  for (const place of places) {
    for (const src of place.fieldSources || []) {
      const dedupeKey = `${place.id}|${src.fieldKey}|${src.sourceId}`;
      if (seen.has(dedupeKey)) {
        continue;
      }
      seen.add(dedupeKey);
      citations.push({
        placeId: place.id,
        placeName: place.name,
        fieldKey: src.fieldKey,
        sourceId: src.sourceId,
        sourceName: src.sourceName,
        publisher: src.publisher || "",
        verificationStatus: src.verificationStatus,
        checkedAt: src.checkedAt || null,
        evidenceUrl: src.evidenceUrl || ""
      });
    }
  }

  return citations;
}

export function toPlaceCardSummary(place) {
  const fieldKeys = new Set();
  const verifiedKeys = new Set();

  for (const src of place.fieldSources || []) {
    fieldKeys.add(src.fieldKey);
    if (src.verificationStatus === "verified") {
      verifiedKeys.add(src.fieldKey);
    }
  }

  return {
    id: place.id,
    name: place.name,
    categoryId: place.categoryId,
    categoryLabel: place.categoryLabel,
    districtId: place.districtId || "",
    district: place.district || "",
    summary: place.summary || "",
    description: place.description || "",
    imageUrl: place.imageUrl || "",
    imageCredit: place.imageCredit || "",
    audience: place.audience,
    dataStatus: place.dataStatus,
    lastVerifiedAt: place.lastVerifiedAt || null,
    sourcedFieldCount: fieldKeys.size,
    verifiedFieldCount: verifiedKeys.size
  };
}

export function buildDeterministicGroundedAnswer(matchedPlaces) {
  const lines = matchedPlaces.slice(0, 3).map(place => {
    const parts = [`【${place.name}】（${place.categoryLabel} · ${place.district || "澳門"}）`];
    if (place.address) {
      parts.push(`地址：${place.address}`);
    }
    if (place.summary) {
      parts.push(place.summary);
    }
    return parts.join("\n");
  });

  return `根據本平台目前收錄並核實的澳門官方地點資料，以下為相關資訊：\n\n${lines.join("\n\n")}`;
}

export function buildInsufficientDataAnswer(query, availablePlaces) {
  const availableNames = (availablePlaces || [])
    .slice(0, 8)
    .map(p => p.name)
    .join("、");

  if (!availableNames) {
    return `目前資料庫尚未收錄足夠的已核實官方地點資料來回答「${query}」。我們不會在缺少官方來源時自行補造資訊。`;
  }

  return `目前資料庫尚未收錄與「${query}」直接相關的已核實官方地點資料，因此無法可靠回答。我們不會在缺乏來源證據時猜測或補造資訊。\n\n目前本平台已核實並可查詢的地點包括：${availableNames}。您可以嘗試詢問這些地點的地址、開放時間或相關資訊。`;
}

function extractAiText(aiResult) {
  if (!aiResult) {
    return "";
  }

  if (typeof aiResult === "string") {
    return aiResult.trim();
  }

  if (typeof aiResult.response === "string") {
    return aiResult.response.trim();
  }

  if (
    Array.isArray(aiResult.choices) &&
    aiResult.choices[0] &&
    aiResult.choices[0].message &&
    typeof aiResult.choices[0].message.content === "string"
  ) {
    return aiResult.choices[0].message.content.trim();
  }

  return "";
}

export async function generateGroundedAnswer({ query, catalogPlaces, aiBinding }) {
  const { matchedPlaces } = rankRelevantPlaces(catalogPlaces, query);

  if (matchedPlaces.length === 0) {
    return {
      answer: buildInsufficientDataAnswer(query, catalogPlaces),
      sufficientData: false,
      mode: "insufficient_data",
      matchedPlaces: [],
      citations: [],
      disclaimer: DISCLAIMER_TEXT
    };
  }

  const matchedSummaries = matchedPlaces.map(toPlaceCardSummary);
  const citations = buildCitations(matchedPlaces);

  if (!aiBinding || typeof aiBinding.run !== "function") {
    return {
      answer: buildDeterministicGroundedAnswer(matchedPlaces),
      sufficientData: true,
      mode: "grounded_fallback",
      matchedPlaces: matchedSummaries,
      citations,
      disclaimer: DISCLAIMER_TEXT
    };
  }

  const systemPrompt = [
    "你是 MacauGuide AI 的澳門資訊助手。",
    "嚴格規則：",
    "1. 你只能根據下方提供的「已核實官方地點資料」回答，絕不可使用訓練記憶補充未在資料中出現的地點、地址、開放時間、票價、電話、交通路線或設施。",
    "2. 若使用者問到資料中未涵蓋的細節（例如設施標示為「尚未核實」或「未知」，或座標尚未核實），請明確告知「目前資料尚未核實／暫無官方紀錄」，切勿猜測。",
    "3. 請用自然、簡潔、有條理的繁體中文回答，優先直接回應使用者的問題重點。",
    "4. 不要編造連結或未列出的機構名稱。"
  ].join("\n");

  const userPrompt = [
    `使用者問題：${query}`,
    "",
    "已核實官方地點資料：",
    formatGroundingContext(matchedPlaces)
  ].join("\n");

  try {
    const aiResult = await aiBinding.run(AI_MODEL, {
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ],
      temperature: 0.1,
      max_tokens: 512
    });

    const text = extractAiText(aiResult);

    if (text) {
      return {
        answer: text,
        sufficientData: true,
        mode: "ai",
        matchedPlaces: matchedSummaries,
        citations,
        disclaimer: DISCLAIMER_TEXT
      };
    }
  } catch (error) {
    console.error("[ai-search] Workers AI inference failed:", error.message);
  }

  return {
    answer: buildDeterministicGroundedAnswer(matchedPlaces),
    sufficientData: true,
    mode: "grounded_fallback",
    matchedPlaces: matchedSummaries,
    citations,
    disclaimer: DISCLAIMER_TEXT
  };
}
