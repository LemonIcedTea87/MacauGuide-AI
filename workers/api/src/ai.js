import { evaluatePlaceLiveStatus, getMacauNow } from "./hours.js";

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
  heritage: ["大三巴", "聖保祿", "圣保禄", "牌坊", "聖方濟各", "圣方济各", "教堂", "聖堂", "圣堂", "媽閣廟", "妈阁庙", "媽祖", "妈祖", "玫瑰堂", "鄭家大屋", "郑家大屋", "大炮台", "東望洋", "东望洋", "燈塔", "灯塔", "市政署大樓", "市政署大楼", "崗頂劇院", "岗顶剧院", "盧家大屋", "卢家大屋", "聖老楞佐", "圣老楞佐", "風順堂", "风顺堂", "路環", "路环", "世遺", "世界遺產", "歷史", "历史", "古蹟", "古迹", "文物", "heritage", "st paul", "ruins", "chapel", "church", "churches", "temple", "temples", "a-ma", "guia", "fortress", "patrimonio", "ruinas", "igreja", "igrejas", "templo", "templos", "fortaleza", "capela"],
  museum: ["博物館", "博物馆", "龍環葡韻", "龙环葡韵", "科學館", "科学馆", "大賽車", "大赛车", "藝術博物館", "艺术博物馆", "藝博館", "艺博馆", "海事博物館", "海事博物馆", "展覽", "展览", "免費日", "免费日", "museum", "museums", "taipa houses", "science", "grand prix", "maritime", "museu", "museus", "ciencia", "arte", "casas da taipa"],
  landmark: ["議事亭", "议事亭", "噴水池", "喷水池", "新馬路", "新马路", "旅遊塔", "旅游塔", "觀光塔", "观光塔", "笨豬跳", "漁人碼頭", "渔人码头", "金蓮花", "金莲花", "巴黎人", "巴黎鐵塔", "巴黎铁塔", "廣場", "广场", "地標", "地标", "senado", "tower", "wharf", "lotus", "parisian", "eiffel", "landmark", "landmarks", "torre", "praca", "doca", "marcos"],
  shopping: ["購物", "购物", "商場", "商场", "百貨", "百货", "官也街", "手信", "美食街", "威尼斯人", "大運河", "大运河", "新八佰伴", "八佰伴", "倫敦人", "伦敦人", "路氹", "路氹城", "shopping", "mall", "malls", "shops", "venetian", "londoner", "yaohan", "cunha", "compras", "centro comercial", "lojas"],
  library: ["圖書館", "图书馆", "閱覽", "阅览", "自修", "借書", "借书", "溫書", "温书", "荷蘭園", "荷兰园", "中央公園", "中央公园", "何東", "何东", "沙梨頭", "沙梨头", "路環圖書館", "路环图书馆", "library", "libraries", "biblioteca", "bibliotecas", "leitura"],
  park: ["公園", "公园", "園林", "园林", "海灘", "海滩", "沙灘", "沙滩", "盧廉若", "卢廉若", "羅利老", "罗利老", "石排灣", "石排湾", "熊貓", "熊猫", "氹仔中央公園", "氹仔中央公园", "白鴿巢", "白鸽巢", "賈梅士", "贾梅士", "黑沙", "二龍喉", "二龙喉", "松山纜車", "松山缆车", "孫中山", "孙中山", "散步", "休憩", "park", "parks", "garden", "gardens", "beach", "beaches", "panda", "parque", "parques", "jardim", "jardins", "praia", "praias"],
  public_service: ["政府", "綜合服務", "综合服务", "服務中心", "服务中心", "服務大樓", "服务大楼", "公共服務", "公共服务", "黑沙環", "黑沙环", "慕拉士", "離島", "离岛", "濠珀", "哥英布拉", "辦公", "办公", "public service", "government", "services", "servicos", "raem"],
  transport: ["交通", "口岸", "通關", "通关", "過關", "过关", "關閘", "关闸", "青茂", "港珠澳", "大橋", "大桥", "橫琴", "横琴", "碼頭", "码头", "北安", "外港", "渡輪", "船", "機場", "机场", "飛機", "飞机", "航班", "輕軌", "轻轨", "媽閣", "妈阁", "首班車", "尾班車", "transport", "border", "borders", "port", "ports", "qingmao", "hzmb", "bridge", "hengqin", "ferry", "ferries", "airport", "lrt", "barra", "aeroporto", "terminal", "terminais", "fronteira", "fronteiras", "metro", "postos"]
};

const TASK_INTENT_RULES = [
  {
    id: "macao_id_passport_dsi",
    placeIds: ["dsi_headquarters", "public_services_centre", "islands_services_centre"],
    primaryPlaceId: "dsi_headquarters",
    keywords: [
      "身份證", "澳門居民身份證", "居民身份證", "永久性居民身份證", "非永久性居民身份證",
      "換證", "換身份證", "更換身份證", "身份證更換", "身份證續期", "續期身份證", "續證",
      "補領身份證", "身份證補領", "補辦身份證", "遺失身份證", "申領身份證", "申請身份證",
      "辦證", "自助辦證", "一戶通辦證", "一戶通續期",
      "身份證明局", "中華廣場",
      "特區護照", "澳門護照", "護照", "旅行證件",
      "行為紙", "刑事紀錄", "無犯罪",
      "id card", "identity card", "macao id", "macau id", "resident id", "bir", "dsi",
      "passport", "travel document", "criminal record",
      "bilhete de identidade", "identidade", "passaporte", "registo criminal"
    ]
  },
  {
    id: "hospital_emergency",
    placeIds: ["conde_s_januario_hospital", "kiang_wu_hospital", "macau_union_hospital"],
    keywords: [
      "急診", "急诊", "急症", "睇醫生", "看醫生", "看医生", "看病", "求診", "求诊",
      "醫院", "医院", "山頂", "山顶", "仁伯爵", "鏡湖", "镜湖", "協和", "协和", "急救", "掛號", "挂号",
      "hospital", "hospitals", "kiang wu", "kwh", "emergency", "urgent care", "doctor", "medical",
      "urgencia", "urgencias", "medico"
    ]
  },
  {
    id: "post_mail_stamps",
    placeIds: ["macao_post_headquarters"],
    keywords: [
      "寄信", "寄包裹", "寄件", "寄明信片", "郵寄", "邮寄", "郵票", "邮票", "集郵", "集邮",
      "郵局", "邮局", "郵政", "邮政", "郵電局", "邮电局", "特快專遞", "特快专递",
      "post office", "send mail", "parcel", "postcard", "stamps", "ctt",
      "correios", "encomenda", "selos"
    ]
  },
  {
    id: "giant_panda",
    placeIds: ["seac_pai_van_park"],
    keywords: [
      "睇熊貓", "看熊貓", "看熊猫", "大熊貓", "大熊猫", "熊貓館", "熊猫馆",
      "giant panda", "panda", "pandas"
    ]
  },
  {
    id: "border_24h",
    placeIds: ["qingmao_port", "hengqin_port_macao", "hzmb_macao_port"],
    keywords: [
      "24小時通關", "24小时通关", "24小時過關", "24小时过关", "通宵過關", "通宵过关", "半夜過關", "半夜过关",
      "24 hour border", "24-hour border", "24h border", "fronteira 24 horas"
    ]
  }
];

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
  "place",
  "places",
  "visit",
  "attraction",
  "attractions",
  "spot",
  "spots",
  "sight",
  "sights",
  "sightseeing",
  "things to do",
  "recomendar",
  "recomenda",
  "lugar",
  "lugares",
  "local",
  "locais",
  "visitar",
  "atracao",
  "atracoes",
  "sitios",
  "pontos"
];

const LIVE_TIME_KEYWORDS = [
  "現在",
  "现在",
  "而家",
  "依家",
  "目前",
  "仲開",
  "還開",
  "还开",
  "開緊",
  "开紧",
  "營業中",
  "营业中",
  "開著",
  "开着",
  "open now",
  "open right now",
  "currently open",
  "still open",
  "right now",
  "open today",
  "aberto agora",
  "aberta agora",
  "abertos agora",
  "abertas agora",
  "esta aberto",
  "esta aberta",
  "estao abertos",
  "estao abertas",
  "neste momento"
];

const SENSOR_KEYWORDS = [
  "溫度",
  "温度",
  "幾度",
  "几度",
  "熱唔熱",
  "熱不熱",
  "热不热",
  "凍唔凍",
  "冷不冷",
  "濕度",
  "湿度",
  "潮濕",
  "潮湿",
  "人流",
  "多人",
  "擁擠",
  "拥挤",
  "排隊",
  "排队",
  "逼唔逼",
  "感測",
  "感测",
  "感應",
  "感应",
  "硬體",
  "硬件",
  "現場",
  "现场",
  "實時",
  "实时",
  "esp32",
  "sensor",
  "temperature",
  "humidity",
  "crowd",
  "busy",
  "hot",
  "temperatura",
  "humidade",
  "multidao",
  "movimento"
];

const PROXIMITY_KEYWORDS = [
  "最近",
  "離我最近",
  "离我最近",
  "距離我",
  "距离我",
  "離我",
  "离我",
  "我附近",
  "附近",
  "身邊",
  "身边",
  "周圍",
  "周围",
  "周邊",
  "周边",
  "邊間近",
  "邊個近",
  "哪間近",
  "哪家近",
  "哪個近",
  "最近嘅",
  "最近的",
  "有多遠",
  "有多远",
  "幾遠",
  "几远",
  "距離",
  "距离",
  "nearest",
  "closest",
  "near me",
  "nearby",
  "around me",
  "how far",
  "distance",
  "mais proximo",
  "mais proxima",
  "mais perto",
  "perto de mim",
  "nas proximidades",
  "distancia"
];

const FOLLOWUP_PRONOUNS = [
  "那它",
  "它",
  "佢",
  "呢度",
  "這裡",
  "這裏",
  "这里",
  "這間",
  "这间",
  "呢間",
  "這座",
  "呢座",
  "上述",
  "剛才",
  "刚才",
  "頭先",
  "那个",
  "那個",
  "嗰個",
  "lá",
  "ele",
  "ela",
  "esse",
  "essa"
];

const DISCLAIMER_BY_LANG = {
  zh: "回答僅依據本平台已核實之澳門官方地點資料生成；未標註來源的資訊均視為待核實，出發前請以最新官方公告為準。",
  en: "Generated strictly from officially verified Macao SAR place records on this platform. Uncited details are treated as unverified; please confirm latest official notices before visiting.",
  pt: "Resposta gerada estritamente a partir de registos oficiais verificados de Macau nesta plataforma. Informações sem fonte são consideradas por verificar; confirme sempre os avisos oficiais antes da visita."
};

function getDisclaimer(lang) {
  return DISCLAIMER_BY_LANG[lang] || DISCLAIMER_BY_LANG.zh;
}

const TYPO_REPLACEMENTS = [
  ["大三八", "大三巴"],
  ["大山巴", "大三巴"],
  ["大三芭", "大三巴"],
  ["大三吧", "大三巴"],
  ["官野街", "官也街"],
  ["觀也街", "官也街"],
  ["官爺街", "官也街"],
  ["威尼期", "威尼斯"],
  ["維尼斯", "威尼斯"],
  ["倫頓人", "倫敦人"],
  ["輪敦人", "倫敦人"],
  ["巴黎鐵踏", "巴黎鐵塔"],
  ["馬閣廟", "媽閣廟"],
  ["媽各廟", "媽閣廟"],
  ["馬各廟", "媽閣廟"],
  ["馬閣站", "媽閣站"],
  ["媽各站", "媽閣站"],
  ["科雪館", "科學館"],
  ["科學管", "科學館"],
  ["可學館", "科學館"],
  ["博物管", "博物館"],
  ["博務館", "博物館"],
  ["圖書管", "圖書館"],
  ["塗書館", "圖書館"],
  ["議事廳前地", "議事亭前地"],
  ["議事停前地", "議事亭前地"],
  ["意識亭", "議事亭"],
  ["旅遊踏", "旅遊塔"],
  ["觀光踏", "觀光塔"],
  ["東望羊", "東望洋"],
  ["東忘洋", "東望洋"],
  ["大砲台", "大炮台"],
  ["大炮臺", "大炮台"],
  ["潭仔", "氹仔"],
  ["淡仔", "氹仔"],
  ["凼仔", "氹仔"],
  ["路還", "路環"],
  ["青冒", "青茂"],
  ["清茂", "青茂"],
  ["關炸", "關閘"],
  ["關扎", "關閘"],
  ["橫情", "橫琴"],
  ["黑紗海灘", "黑沙海灘"],
  ["漁人馬頭", "漁人碼頭"],
  ["魚人碼頭", "漁人碼頭"],
  ["龍還葡韻", "龍環葡韻"],
  ["龍環蒲韻", "龍環葡韻"],
  ["盧連若", "盧廉若"],
  ["魯廉若", "盧廉若"],
  ["石排彎", "石排灣"],
  ["聖方濟閣", "聖方濟各"],
  ["人伯爵", "仁伯爵"],
  ["競湖", "鏡湖"],
  ["境湖", "鏡湖"],
  ["正家大屋", "鄭家大屋"],
  ["中華廣塲", "中華廣場"],
  ["中花廣場", "中華廣場"]
];

const VARIANT_CHAR_NORMALIZATIONS = [
  ["身份証", "身份證"],
  ["身分證", "身份證"],
  ["身分証", "身份證"],
  ["身份证", "身份證"],
  ["護炤", "護照"],
  ["护照", "護照"],
  ["續証", "續證"],
  ["续证", "續證"],
  ["续期", "續期"],
  ["換証", "換證"],
  ["换证", "換證"],
  ["更换", "更換"],
  ["補証", "補證"],
  ["补证", "補證"],
  ["补领", "補領"],
  ["补办", "補辦"],
  ["辦証", "辦證"],
  ["办证", "辦證"],
  ["证件", "證件"],
  ["身份证明局", "身份證明局"],
  ["行为纸", "行為紙"],
  ["刑事记录", "刑事紀錄"],
  ["无犯罪", "無犯罪"],
  ["一户通", "一戶通"],
  ["中华广场", "中華廣場"],
  ["特区", "特區"]
];

function normalizeVariantChars(text) {
  let out = String(text || "");
  for (const [variant, canonical] of VARIANT_CHAR_NORMALIZATIONS) {
    if (out.includes(variant)) {
      out = out.split(variant).join(canonical);
    }
  }
  return out;
}

const GENERIC_FUZZY_ASCII_WORDS = new Set([
  "macao", "macau", "center", "centre", "museum", "museu", "square", "praca", "largo",
  "park", "parque", "garden", "jardim", "library", "biblioteca", "tower", "torre",
  "church", "igreja", "chapel", "capela", "temple", "templo", "port", "porto", "posto",
  "station", "terminal", "hospital", "street", "road", "building", "house", "houses",
  "shoppes", "shopping", "plaza", "centro", "ferry", "beach", "praia", "fortress", "fortaleza"
]);

function applyCommonTypoFixes(text) {
  let fixed = String(text || "");
  for (const [wrong, right] of TYPO_REPLACEMENTS) {
    if (fixed.includes(wrong)) {
      fixed = fixed.split(wrong).join(right);
    }
  }
  return fixed;
}

function damerauLevenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) {
    return 3;
  }

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }

  return dp[m][n];
}

function computeCjkNameFuzzyScore(compactQuery, placeNameZh) {
  if (!placeNameZh || !compactQuery) {
    return 0;
  }

  // Build candidate core Chinese names (full name + stripped common prefix/suffix).
  const rawCjk = String(placeNameZh).replace(/[^\u4e00-\u9fff]/g, "");
  if (rawCjk.length < 3) {
    return 0;
  }

  const candidates = new Set([rawCjk]);
  const stripped = rawCjk
    .replace(/^澳門|^澳门/, "")
    .replace(/(購物中心|邊檢大樓|客運碼頭|綜合服務中心|郊野公園|中央公園)$/, "");
  if (stripped.length >= 3) {
    candidates.add(stripped);
  }

  const queryCjk = compactQuery.replace(/[^\u4e00-\u9fff]/g, "");
  if (queryCjk.length < 3) {
    return 0;
  }

  let bestScore = 0;

  for (const name of candidates) {
    const chars = [...name];
    const winLen = Math.min(queryCjk.length, chars.length + 1);

    for (let start = 0; start <= queryCjk.length - Math.min(3, chars.length); start += 1) {
      const windowStr = queryCjk.slice(start, start + winLen);
      const winChars = new Set([...windowStr]);
      let matchedAll = 0;
      let matchedDistinctive = 0;
      let totalDistinctive = 0;

      for (const ch of chars) {
        const isGeneric = ch === "澳" || ch === "門" || ch === "门";
        if (!isGeneric) {
          totalDistinctive += 1;
        }
        if (winChars.has(ch)) {
          matchedAll += 1;
          if (!isGeneric) {
            matchedDistinctive += 1;
          }
        }
      }

      if (totalDistinctive < 2) {
        continue;
      }

      const ratioAll = matchedAll / chars.length;
      const ratioDistinct = matchedDistinctive / totalDistinctive;

      // Require >= 2 distinctive chars and strong overlap (>= 65%, allowing 1 typo in 3-5 char names).
      if (
        matchedDistinctive >= 2 &&
        matchedAll >= chars.length - 1 &&
        ratioAll >= 0.65 &&
        ratioDistinct >= 0.65
      ) {
        const candidateScore = ratioAll >= 0.8 ? 28 : 22;
        if (candidateScore > bestScore) {
          bestScore = candidateScore;
        }
      }
    }
  }

  return bestScore;
}

function normalizeText(text) {
  return normalizeVariantChars(text)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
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

const BROAD_ASCII_STOPWORDS = new Set([
  // English question / grammar / time / broad discovery terms
  "the", "and", "for", "with", "from", "into", "that", "this", "these", "those",
  "which", "where", "when", "what", "who", "how", "is", "are", "was", "were", "be",
  "can", "could", "would", "do", "does", "did", "you", "your", "me", "us", "we",
  "there", "here", "tell", "show", "give", "find", "list", "any", "all", "some",
  "good", "best", "top", "nice", "around", "near", "in", "on", "at", "of", "to", "or", "by", "as", "an",
  "open", "opened", "opening", "close", "closed", "closing", "hours", "hour", "time",
  "now", "right", "currently", "still", "today", "tonight", "moment", "macau", "macao",
  "place", "places", "attraction", "attractions", "spot", "spots", "sight", "sights",
  "sightseeing", "visit", "visiting", "recommend", "recommended", "recommendation",
  "things", "go", "see", "have", "has", "live", "online", "tourist", "tourists", "resident", "residents",
  "nearest", "closest", "nearby", "distance", "far", "my",
  // Portuguese question / grammar / time / broad discovery terms
  "os", "as", "um", "uma", "uns", "umas", "de", "do", "da", "dos", "das", "em",
  "no", "na", "nos", "nas", "por", "para", "com", "ou", "que", "qual", "quais",
  "onde", "quando", "como", "fica", "ficam", "esta", "estao", "sao", "pode", "posso",
  "aberto", "aberta", "abertos", "abertas", "fechado", "fechada", "fecham", "encerra", "encerram",
  "horario", "horarios", "horas", "hora", "agora", "hoje", "neste", "momento", "ainda",
  "local", "locais", "lugar", "lugares", "atracao", "atracoes", "sitio", "sitios",
  "ponto", "pontos", "visitar", "recomendar", "recomenda", "recomendacoes",
  "ha", "tem", "algum", "alguma", "alguns", "algumas", "todos", "todas", "turistas", "residentes",
  "mais", "proximo", "proxima", "perto", "mim", "proximidades", "distancia"
]);

const SENSOR_ASCII_TERMS = new Set(
  SENSOR_KEYWORDS.filter(k => /^[a-z0-9\s]+$/i.test(k)).flatMap(k => k.toLowerCase().split(/\s+/))
);

function extractAsciiTokens(normalized) {
  return (normalized.match(/[a-z0-9]{2,}/g) || []).filter(
    token => !BROAD_ASCII_STOPWORDS.has(token)
  );
}

function getUnknownAsciiTokens(asciiTokens, extraAllowedSet) {
  return asciiTokens.filter(token =>
    !BROAD_ASCII_STOPWORDS.has(token) && (!extraAllowedSet || !extraAllowedSet.has(token))
  );
}

function getCjkRemainder(compactQuery, keywordsToStrip, extraStripRegex) {
  let remainder = compactQuery.replace(/[a-z0-9]/g, "");
  for (const kw of keywordsToStrip) {
    const cjkOnly = kw.replace(/[a-z0-9\s]/gi, "");
    if (cjkOnly) {
      remainder = remainder.split(cjkOnly).join("");
    }
  }
  if (extraStripRegex) {
    remainder = remainder.replace(extraStripRegex, "");
  }
  return remainder;
}

const GENERIC_QUESTION_BIGRAMS = new Set([
  "澳門", "澳门", "地方", "地點", "地点", "什麼", "什么", "甚麼", "幾點", "几点",
  "時間", "时间", "開放", "开放", "開門", "开门", "關門", "关门", "休息", "休館",
  "休馆", "地址", "在哪", "哪裡", "哪里", "邊度", "边度", "點去", "怎么", "怎麼",
  "請問", "请问", "可以", "有沒有", "有没有", "是否", "提供", "免費", "免费", "星期",
  "週一", "週二", "週三", "週四", "週五", "週六", "週日", "今日", "今天", "晚上",
  "夜晚", "下午", "上午", "早上", "附近", "最近", "距離", "距离", "離我", "离我", "身邊", "身边", "服務", "服务", "中心", "資料", "资料"
]);

export function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = deg => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function formatDistanceLabel(meters, lang = "zh") {
  if (!Number.isFinite(meters) || meters < 0) {
    return "";
  }
  if (meters < 1000) {
    const rounded = meters < 50 ? Math.max(10, Math.round(meters)) : Math.round(meters / 10) * 10;
    if (lang === "en") return `approx. ${rounded} m`;
    if (lang === "pt") return `cerca de ${rounded} m`;
    return `約 ${rounded} 公尺`;
  }
  const km = meters >= 10000 ? (meters / 1000).toFixed(1) : (meters / 1000).toFixed(2);
  if (lang === "en") return `approx. ${km} km`;
  if (lang === "pt") return `cerca de ${km} km`;
  return `約 ${km} 公里`;
}

function computePlaceDistanceMeters(place, userLocation) {
  if (!userLocation || !place) {
    return null;
  }
  if (place.latitude === null || place.latitude === undefined || place.longitude === null || place.longitude === undefined) {
    return null;
  }
  const lat = Number(place.latitude);
  const lng = Number(place.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  return haversineMeters(userLocation.latitude, userLocation.longitude, lat, lng);
}

function sortByNearest(places) {
  return [...places].sort((a, b) => {
    const da = Number.isFinite(a.distanceMeters) ? a.distanceMeters : Number.POSITIVE_INFINITY;
    const db = Number.isFinite(b.distanceMeters) ? b.distanceMeters : Number.POSITIVE_INFINITY;
    return da - db;
  });
}

function isProximityQuery(compactQuery, normalizedQuery) {
  return PROXIMITY_KEYWORDS.some(keyword => {
    const lower = keyword.toLowerCase();
    if (/^[a-z0-9\s]+$/i.test(lower)) {
      const escaped = lower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`).test(normalizedQuery);
    }
    return compactQuery.includes(lower);
  });
}

function isLiveTimeQuery(compactQuery, normalizedQuery) {
  return LIVE_TIME_KEYWORDS.some(keyword =>
    compactQuery.includes(keyword.toLowerCase()) || normalizedQuery.includes(keyword.toLowerCase())
  );
}

function isSensorQuery(compactQuery, normalizedQuery) {
  return SENSOR_KEYWORDS.some(keyword =>
    compactQuery.includes(keyword.toLowerCase()) || normalizedQuery.includes(keyword.toLowerCase())
  );
}

const ATTRACTION_KEYWORDS = [
  "景點",
  "景点",
  "旅遊景點",
  "旅游景点",
  "好玩",
  "必去",
  "打卡",
  "觀光",
  "观光",
  "遊覽",
  "游览",
  "attraction",
  "attractions",
  "sight",
  "sights",
  "sightseeing",
  "atracao",
  "atracoes",
  "pontos turisticos"
];

const ATTRACTION_CATEGORY_IDS = new Set([
  "heritage",
  "museum",
  "landmark",
  "park",
  "shopping"
]);

const NON_FOLLOWUP_DISCOVERY_TERMS = [
  "景點",
  "景点",
  "地方",
  "地點",
  "地点",
  "推薦",
  "推荐",
  "有咩",
  "有什麼",
  "有什么",
  "邊啲",
  "哪些",
  "全部",
  "列表",
  "清單",
  "清单",
  "好玩",
  "attraction",
  "attractions",
  "place",
  "places",
  "spot",
  "spots",
  "sight",
  "sights",
  "sightseeing",
  "recommend",
  "lugar",
  "lugares",
  "local",
  "locais",
  "atracao",
  "atracoes",
  "sitio",
  "sitios",
  "recomendar"
];

function isAttractionQuery(compactQuery, normalizedQuery) {
  return ATTRACTION_KEYWORDS.some(keyword => {
    const lower = keyword.toLowerCase();
    if (/^[a-z0-9\s]+$/i.test(lower)) {
      const escaped = lower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`).test(normalizedQuery);
    }
    return compactQuery.includes(lower);
  });
}

function filterDiscoveryCandidates(places, wantsAttractions) {
  if (!wantsAttractions) {
    return places;
  }
  const attractions = places.filter(p => ATTRACTION_CATEGORY_IDS.has(p.categoryId));
  return attractions.length > 0 ? attractions : places;
}

function isFollowUpQuery(compactQuery, normalizedQuery, asciiTokens) {
  if (FOLLOWUP_PRONOUNS.some(p => compactQuery.includes(p.toLowerCase()))) {
    return true;
  }

  if (/\b(it|there|that|they)\b/.test(normalizedQuery)) {
    return true;
  }

  // Fresh discovery / nearby-places queries (e.g., "最近的景點", "我附近有咩地方？", "而家仲有邊啲景點開緊？")
  // must NEVER hijack the previous turn's unrelated places unless an explicit pronoun is used.
  const hasDiscoverySubject = NON_FOLLOWUP_DISCOVERY_TERMS.some(term => {
    const lower = term.toLowerCase();
    if (/^[a-z0-9\s]+$/i.test(lower)) {
      const escaped = lower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`).test(normalizedQuery);
    }
    return compactQuery.includes(lower);
  });
  if (hasDiscoverySubject) {
    return false;
  }

  if (asciiTokens.length > 0) {
    return false;
  }

  let remainder = compactQuery;
  for (const kw of [...GENERIC_QUESTION_BIGRAMS, ...LIVE_TIME_KEYWORDS]) {
    if (kw === "最近" || kw === "附近" || kw === "地方" || kw === "地點" || kw === "地点") {
      continue;
    }
    remainder = remainder.split(kw.toLowerCase()).join("");
  }
  remainder = remainder.replace(/[的嗎吗呢呀啦啊喔吧係唔咩邊點同有冇開關幾時哪裡里]/g, "");

  return remainder.length <= 2;
}

function getLastHistoryPlaceIds(history) {
  if (!Array.isArray(history) || history.length === 0) {
    return [];
  }

  for (let i = history.length - 1; i >= 0; i -= 1) {
    const ids = history[i] && Array.isArray(history[i].placeIds) ? history[i].placeIds : [];
    if (ids.length > 0) {
      return ids;
    }
  }

  return [];
}

export function rankRelevantPlaces(places, query, options = {}) {
  const { history = [], nowDate, userLocation = null } = options;
  const typoNormalizedRaw = applyCommonTypoFixes(query);
  const normalizedQuery = normalizeText(typoNormalizedRaw);
  const compactQuery = normalizedQuery.replace(/\s+/g, "");
  const asciiTokens = extractAsciiTokens(normalizedQuery);
  const cjkBigrams = extractCjkBigrams(compactQuery).filter(
    bg => !GENERIC_QUESTION_BIGRAMS.has(bg)
  );
  const wantsLiveOpen = isLiveTimeQuery(compactQuery, normalizedQuery);
  const wantsSensor = isSensorQuery(compactQuery, normalizedQuery);
  const wantsProximity = isProximityQuery(compactQuery, normalizedQuery);
  const wantsAttractions = isAttractionQuery(compactQuery, normalizedQuery);

  const enrichedPlaces = (places || []).map(place => ({
    ...place,
    liveStatus: evaluatePlaceLiveStatus(place.openingHours, nowDate),
    distanceMeters: computePlaceDistanceMeters(place, userLocation)
  }));

  const matchedTaskRules = TASK_INTENT_RULES.filter(rule =>
    rule.keywords.some(kw => {
      const kwNorm = normalizeText(kw);
      const kwCompact = kwNorm.replace(/\s+/g, "");
      if (!kwCompact) {
        return false;
      }
      if (/^[a-z0-9\s-]+$/i.test(kwNorm)) {
        const escaped = kwNorm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return new RegExp(`\\b${escaped}\\b`).test(normalizedQuery);
      }
      return compactQuery.includes(kwCompact);
    })
  );

  const scored = enrichedPlaces.map(place => {
    let score = 0;
    let usedFuzzy = false;
    let directNameMatch = false;
    let taskIntentMatch = false;

    const nameNorm = normalizeText(place.name);
    const nameCompact = nameNorm.replace(/\s+/g, "");
    const altNames = normalizeText(`${place.nameZh || ""} ${place.nameEn || ""} ${place.namePt || ""}`);
    const altAsciiWords = (altNames.match(/[a-z0-9]{4,}/g) || []).filter(
      w => !BROAD_ASCII_STOPWORDS.has(w) && !GENERIC_FUZZY_ASCII_WORDS.has(w)
    );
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
      score += 55;
      directNameMatch = true;
    }

    let taskBonus = 0;
    for (const rule of matchedTaskRules) {
      if (rule.placeIds.includes(place.id)) {
        taskBonus += rule.primaryPlaceId === place.id ? 38 : 36;
        taskIntentMatch = true;
      }
    }
    score += taskBonus;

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
      } else if (token.length >= 4 && altAsciiWords.length > 0) {
        // Fuzzy Damerau-Levenshtein match for English / Portuguese spelling typos (e.g. "sceince", "pual", "muesu").
        for (const word of altAsciiWords) {
          const maxDist = word.length >= 7 ? 2 : 1;
          if (damerauLevenshtein(token, word) <= maxDist) {
            score += 18;
            usedFuzzy = true;
            break;
          }
        }
      }
    }

    for (const bg of cjkBigrams) {
      if (nameCompact.includes(bg)) {
        score += 12;
      } else if (fullCompact.includes(bg)) {
        score += 4;
      }
    }

    // Fuzzy CJK character-overlap match for unseen single-character Chinese typos (e.g. "澳門科血館").
    if (score < 12) {
      const cjkFuzzy = computeCjkNameFuzzyScore(compactQuery, place.nameZh || place.name);
      if (cjkFuzzy > 0) {
        score += cjkFuzzy;
        usedFuzzy = true;
      }
    }

    if (wantsLiveOpen && score >= 8 && place.liveStatus.isOpen === true) {
      score += 10;
    }

    if (wantsSensor && score >= 8 && place.liveTelemetry && place.liveTelemetry.isOnline) {
      score += 6;
    }

    return { place, score, scoreWithoutTask: score - taskBonus, usedFuzzy, directNameMatch, taskIntentMatch };
  });

  const positive = scored
    .filter(item => item.score >= 8)
    .sort((a, b) => b.score - a.score);

  let matched = [];
  let matchedByFuzzy = false;
  if (positive.length > 0) {
    const hasDirectName = positive.some(item => item.directNameMatch);
    const hasTaskIntent = positive.some(item => item.taskIntentMatch);
    // If the query directly names one or more specific places, exclude category/task bystanders.
    // If it matches a civic/service task intent (e.g. Macao ID card renewal), keep all venues serving that task.
    const kept = (hasDirectName
      ? positive.filter(item => item.directNameMatch || item.scoreWithoutTask >= 45)
      : positive.filter(item => item.score >= (hasTaskIntent ? 30 : 8))
    ).slice(0, 6);
    matched = kept.map(item => item.place);
    matchedByFuzzy = kept.some(item => item.usedFuzzy) || typoNormalizedRaw !== String(query || "");
  }

  if (matched.length > 0) {
    if (wantsProximity && userLocation) {
      matched = sortByNearest(matched);
    }
    return {
      matchedPlaces: matched,
      matchType: matchedByFuzzy ? "fuzzy" : "specific",
      wantsLiveOpen,
      wantsSensor,
      wantsProximity
    };
  }

  // Follow-up reference carryover from recent conversation history (preserving previous turn's relevance order).
  const prevPlaceIds = getLastHistoryPlaceIds(history);
  if (prevPlaceIds.length > 0 && isFollowUpQuery(compactQuery, normalizedQuery, asciiTokens)) {
    const byId = new Map(enrichedPlaces.map(place => [place.id, place]));
    const carried = prevPlaceIds.map(id => byId.get(id)).filter(Boolean);
    if (carried.length > 0) {
      const ordered = wantsProximity && userLocation ? sortByNearest(carried) : carried;
      return {
        matchedPlaces: ordered.slice(0, 5),
        matchType: "followup",
        wantsLiveOpen,
        wantsSensor,
        wantsProximity
      };
    }
  }

  // Broad real-time hardware sensor discovery (e.g., "邊度有現場感測器？" / "Which places have live sensors?")
  if (wantsSensor && enrichedPlaces.length > 0) {
    const sensorPlaces = enrichedPlaces.filter(place => Boolean(place.liveTelemetry));
    if (sensorPlaces.length > 0) {
      const unknownSensorTokens = getUnknownAsciiTokens(asciiTokens, SENSOR_ASCII_TERMS);
      const cjkRemainder = getCjkRemainder(
        compactQuery,
        [...DISCOVERY_KEYWORDS, ...GENERIC_QUESTION_BIGRAMS, ...LIVE_TIME_KEYWORDS, ...SENSOR_KEYWORDS],
        /[的嗎吗呢呀啦啊喔吧好玩去邊边啲些有冇部署數據数据器節点節點少大高低熱热冷]/g
      );

      if (unknownSensorTokens.length === 0 && cjkRemainder.length <= 3) {
        return {
          matchedPlaces: sensorPlaces.slice(0, 6),
          matchType: "sensor_discovery",
          wantsLiveOpen,
          wantsSensor: true,
          wantsProximity
        };
      }
    }
  }

  const unknownBroadTokens = getUnknownAsciiTokens(asciiTokens);

  // Broad "what's near me?" / "nearest attractions" discovery when userLocation is provided without naming an uncatalogued place.
  if (wantsProximity && userLocation && unknownBroadTokens.length === 0 && enrichedPlaces.length > 0) {
    const cjkRemainder = getCjkRemainder(
      compactQuery,
      [...DISCOVERY_KEYWORDS, ...ATTRACTION_KEYWORDS, ...GENERIC_QUESTION_BIGRAMS, ...LIVE_TIME_KEYWORDS, ...PROXIMITY_KEYWORDS],
      /[的嗎吗呢呀啦啊喔吧好玩去仲還还開开著着緊紧邊边啲些有我係喺個間家]/g
    );

    if (cjkRemainder.length <= 2) {
      const scoped = filterDiscoveryCandidates(enrichedPlaces, wantsAttractions);
      const candidates = wantsLiveOpen
        ? scoped.filter(place => place.liveStatus.isOpen === true && Number.isFinite(place.distanceMeters))
        : scoped.filter(place => Number.isFinite(place.distanceMeters));
      const nearby = sortByNearest(candidates.length > 0 ? candidates : scoped);
      return {
        matchedPlaces: nearby.slice(0, 6),
        matchType: "nearby_discovery",
        wantsLiveOpen,
        wantsSensor,
        wantsProximity: true
      };
    }
  }

  // Broad "what's open right now?" query without naming an uncatalogued place (zh / en / pt).
  if (wantsLiveOpen && unknownBroadTokens.length === 0 && enrichedPlaces.length > 0) {
    const cjkRemainder = getCjkRemainder(
      compactQuery,
      [...DISCOVERY_KEYWORDS, ...ATTRACTION_KEYWORDS, ...GENERIC_QUESTION_BIGRAMS, ...LIVE_TIME_KEYWORDS],
      /[的嗎吗呢呀啦啊喔吧好玩去仲還还開开著着緊紧邊边啲些有]/g
    );

    if (cjkRemainder.length <= 2) {
      const scoped = filterDiscoveryCandidates(enrichedPlaces, wantsAttractions);
      const openNowPlaces = scoped.filter(place => place.liveStatus.isOpen === true);
      const base = openNowPlaces.length > 0 ? openNowPlaces : scoped;
      const ordered = wantsProximity && userLocation ? sortByNearest(base) : base;
      return {
        matchedPlaces: ordered.slice(0, 8),
        matchType: "live_open_discovery",
        wantsLiveOpen: true,
        wantsSensor,
        wantsProximity
      };
    }
  }

  const isBroadDiscovery = DISCOVERY_KEYWORDS.some(keyword =>
    compactQuery.includes(keyword.replace(/\s+/g, "").toLowerCase()) || normalizedQuery.includes(keyword.toLowerCase())
  ) || wantsAttractions;

  if (isBroadDiscovery && unknownBroadTokens.length === 0 && enrichedPlaces.length > 0) {
    const cjkRemainder = getCjkRemainder(
      compactQuery,
      [...DISCOVERY_KEYWORDS, ...ATTRACTION_KEYWORDS, ...GENERIC_QUESTION_BIGRAMS, ...PROXIMITY_KEYWORDS],
      /[的嗎吗呢呀啦啊喔吧好玩去我]/g
    );

    if (cjkRemainder.length <= 2) {
      const scoped = filterDiscoveryCandidates(enrichedPlaces, wantsAttractions);
      const ordered = wantsProximity && userLocation ? sortByNearest(scoped) : scoped;
      return {
        matchedPlaces: ordered.slice(0, 6),
        matchType: "discovery",
        wantsLiveOpen,
        wantsSensor,
        wantsProximity
      };
    }
  }

  return {
    matchedPlaces: [],
    matchType: "none",
    wantsLiveOpen,
    wantsSensor,
    wantsProximity
  };
}

function summarizeOpeningHours(openingHours) {
  if (!Array.isArray(openingHours) || openingHours.length === 0) {
    return "尚未核實";
  }

  // Group identical daily schedules to keep grounding prompts compact and neuron-efficient.
  const groups = [];
  for (const row of openingHours) {
    const day = row.specificDate
      ? row.specificDate
      : (WEEKDAY_LABELS[row.dayOfWeek] || "");
    const desc = row.isClosed
      ? (row.note ? `休息（${row.note}）` : "休息")
      : (row.note ? `${row.openTime}-${row.closeTime}（${row.note}）` : `${row.openTime}-${row.closeTime}`);
    const existing = groups.find(g => g.desc === desc);
    if (existing) {
      existing.days.push(day);
    } else {
      groups.push({ days: [day], desc });
    }
  }

  if (groups.length === 1 && groups[0].days.length === 7) {
    return `每日 ${groups[0].desc}`;
  }

  return groups
    .map(g => `${g.days.join("、")} ${g.desc}`)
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

function summarizeTelemetry(liveTelemetry) {
  if (!liveTelemetry) {
    return "尚未部署現場開源硬體感測節點（無即時溫濕度與人流數據）";
  }

  if (!liveTelemetry.hasTelemetry || !liveTelemetry.isOnline) {
    return `已部署硬體節點「${liveTelemetry.deviceName}」（${liveTelemetry.deviceId}），但目前離線或超過 ${liveTelemetry.staleThresholdMinutes || 15} 分鐘未回報，暫無最新即時現場感測數據`;
  }

  const metrics = [];
  if (liveTelemetry.temperatureC !== null && liveTelemetry.temperatureC !== undefined) {
    metrics.push(`溫度 ${liveTelemetry.temperatureC}°C`);
  }
  if (liveTelemetry.humidityPct !== null && liveTelemetry.humidityPct !== undefined) {
    metrics.push(`濕度 ${liveTelemetry.humidityPct}%`);
  }
  if (liveTelemetry.crowdLevel && liveTelemetry.crowdLevel !== "unknown") {
    metrics.push(`人流：${liveTelemetry.crowdLabel || liveTelemetry.crowdLevel}`);
  }

  const modeLabel = liveTelemetry.sourceMode === "simulator"
    ? "開發模擬節點測試數據"
    : "現場 ESP32 開源硬體實機感測器";
  const ageText = liveTelemetry.ageMinutes === 0
    ? "剛剛更新"
    : `${liveTelemetry.ageMinutes} 分鐘前更新`;

  return `${metrics.join("、") || "在線連線中"}（${ageText}；節點：${liveTelemetry.deviceName}；來源：${modeLabel}）`;
}

function formatGroundingContext(places, options = {}) {
  const { userLocation = null, lang = "zh" } = options;
  return places
    .map((p, index) => {
      const uniqueSources = [...new Set((p.fieldSources || []).map(s => s.sourceName).filter(Boolean))].join("、");
      const distanceLine = userLocation && Number.isFinite(p.distanceMeters)
        ? `- 與使用者目前定位之直線距離：${formatDistanceLabel(p.distanceMeters, lang)}（${p.distanceMeters} 公尺）`
        : null;
      const sensorLine = p.liveTelemetry
        ? `- 現場開源硬體感測數據：${summarizeTelemetry(p.liveTelemetry)}`
        : null;

      return [
        `[${index + 1}] ${p.name}（${p.categoryLabel}｜${p.district || "澳門"}）`,
        `- 地址：${p.address || "尚未提供"}`,
        distanceLine,
        `- 目前即時開放狀態：${p.liveStatus ? p.liveStatus.summary : "尚未核實"}`,
        sensorLine,
        `- 介紹：${p.description || p.summary || "尚未提供"}`,
        `- 開放時間：${summarizeOpeningHours(p.openingHours)}`,
        (p.facilities && p.facilities.length > 0) ? `- 設施：${summarizeFacilities(p.facilities)}` : null,
        uniqueSources ? `- 官方來源：${uniqueSources}` : null
      ].filter(Boolean).join("\n");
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
    verifiedFieldCount: verifiedKeys.size,
    hasHardwareNode: Boolean(place.liveTelemetry),
    hardwareOnline: Boolean(place.liveTelemetry && place.liveTelemetry.isOnline),
    distanceMeters: Number.isFinite(place.distanceMeters) ? place.distanceMeters : null
  };
}

export function buildDeterministicGroundedAnswer(matchedPlaces, lang = "zh", options = {}) {
  const { wantsProximity = false, userLocation = null } = options;
  const top = matchedPlaces[0];
  const hasTopDistance = Boolean(wantsProximity && userLocation && top && Number.isFinite(top.distanceMeters));

  const lines = matchedPlaces.slice(0, 3).map(place => {
    const distPart = Number.isFinite(place.distanceMeters)
      ? ` · ${formatDistanceLabel(place.distanceMeters, lang)}`
      : "";
    const parts = [`【${place.name}】（${place.categoryLabel} · ${place.district || "Macao"}${distPart}）`];
    if (place.address) {
      const addrPrefix = lang === "en" ? "Address: " : (lang === "pt" ? "Morada: " : "地址：");
      parts.push(`${addrPrefix}${place.address}`);
    }
    if (place.liveStatus && place.liveStatus.summary && place.liveStatus.state !== "unknown") {
      const statusPrefix = lang === "en" ? "Current status: " : (lang === "pt" ? "Estado atual: " : "目前狀態：");
      parts.push(`${statusPrefix}${place.liveStatus.summary}`);
    }
    if (place.liveTelemetry && place.liveTelemetry.isOnline) {
      const sensorPrefix = lang === "en" ? "Live sensor: " : (lang === "pt" ? "Sensor em tempo real: " : "現場感測：");
      parts.push(`${sensorPrefix}${summarizeTelemetry(place.liveTelemetry)}`);
    }
    if (place.summary) {
      parts.push(place.summary);
    }
    return parts.join("\n");
  });

  if (lang === "en") {
    const header = hasTopDistance
      ? `The closest verified place to your location is ${top.name} (${formatDistanceLabel(top.distanceMeters, "en")} straight-line distance). Nearest verified records:`
      : "Based on officially verified Macao place records currently in our database:";
    return `${header}\n\n${lines.join("\n\n")}`;
  }
  if (lang === "pt") {
    const header = hasTopDistance
      ? `O local oficial verificado mais próximo da sua localização é ${top.name} (${formatDistanceLabel(top.distanceMeters, "pt")} em linha reta). Registos mais próximos:`
      : "Com base nos registos oficiais verificados de Macau atualmente na nossa base de dados:";
    return `${header}\n\n${lines.join("\n\n")}`;
  }
  const header = hasTopDistance
    ? `距離您目前定位最近的是【${top.name}】（直線距離${formatDistanceLabel(top.distanceMeters, "zh")}），以下依距離由近至遠列出官方核實資料：`
    : "根據本平台目前收錄並核實的澳門官方地點資料，以下為相關資訊：";
  return `${header}\n\n${lines.join("\n\n")}`;
}

export function buildInsufficientDataAnswer(query, availablePlaces, lang = "zh") {
  const sep = lang === "zh" ? "、" : ", ";
  const availableNames = (availablePlaces || [])
    .slice(0, 8)
    .map(p => p.name)
    .join(sep);

  if (lang === "en") {
    if (!availableNames) {
      return `There are not enough officially verified place records to answer "${query}". We do not fabricate information without official sources.`;
    }
    return `We do not currently have officially verified records directly matching "${query}", so we cannot answer reliably without guessing.\n\nVerified places you can ask about include: ${availableNames}.`;
  }

  if (lang === "pt") {
    if (!availableNames) {
      return `Ainda não existem registos oficiais verificados suficientes para responder a "${query}". Não inventamos informações sem fontes oficiais.`;
    }
    return `Não temos atualmente registos oficiais verificados diretamente relacionados com "${query}", pelo que não podemos responder sem especular.\n\nLocais verificados disponíveis incluem: ${availableNames}.`;
  }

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

function filterPlacesMentionedInAnswer(places, answerText) {
  if (!Array.isArray(places) || places.length <= 1 || !answerText) {
    return places;
  }

  const normalizedAnswer = String(answerText).toLowerCase();
  const mentioned = [];

  for (const place of places) {
    const candidates = [place.name, place.nameZh, place.nameEn, place.namePt]
      .filter(Boolean)
      .map(s => String(s).toLowerCase());

    // Also match common short forms (e.g., "大三巴" for "大三巴牌坊", "身份證明局總辦事處" for "身份證明局總辦事處（中華廣場）")
    const zhName = place.nameZh || (place.name && /[\u4e00-\u9fff]/.test(place.name) ? place.name : "");
    if (zhName) {
      const baseZh = zhName.split("（")[0].split("(")[0].trim();
      if (baseZh.length >= 3) {
        candidates.push(baseZh.toLowerCase());
      }
      if (baseZh.length >= 4) {
        candidates.push(baseZh.slice(0, 3).toLowerCase());
      }
    }
    for (const latinName of [place.nameEn, place.namePt]) {
      if (latinName) {
        const baseLatin = String(latinName).split("(")[0].trim().toLowerCase();
        if (baseLatin.length >= 5) {
          candidates.push(baseLatin);
        }
      }
    }

    let firstIndex = -1;
    for (const term of candidates) {
      const idx = normalizedAnswer.indexOf(term);
      if (idx !== -1 && (firstIndex === -1 || idx < firstIndex)) {
        firstIndex = idx;
      }
    }

    if (firstIndex !== -1) {
      mentioned.push({ place, firstIndex });
    }
  }

  if (mentioned.length === 0) {
    return places;
  }

  return mentioned
    .sort((a, b) => a.firstIndex - b.firstIndex)
    .map(item => item.place);
}

async function resolvePlacesWithAi({ query, catalogPlaces, nowDate, userLocation = null, aiBinding }) {
  if (!aiBinding || typeof aiBinding.run !== "function" || !Array.isArray(catalogPlaces) || catalogPlaces.length === 0) {
    return [];
  }

  const catalogLines = catalogPlaces
    .map(p => {
      const shortSummary = String(p.summary || p.description || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 88);
      return `${p.id} | ${p.nameZh || p.name} | ${p.nameEn || ""} | ${p.namePt || ""} | ${p.categoryLabel || ""} | ${p.district || ""} | ${shortSummary}`;
    })
    .join("\n");

  const resolverSystemPrompt = [
    "You are a strict Macau place-ID resolver for MacauGuide AI.",
    "Given the user's question and the verified catalog below, identify 1 to 3 matching place IDs when the user:",
    "1) clearly refers to a catalogued place via typos, homophones, Cantonese nicknames, abbreviations, or unique descriptive clues (e.g., '貝聿銘設計嗰間館' -> macao_science_center, '大三八' -> ruins_of_st_paul, '有鐵塔嗰間酒店' -> parisian_eiffel_tower); OR",
    "2) asks where to handle a practical civic service, transport need, or activity that is explicitly covered by a catalogued place's summary (e.g., renewing/replacing a Macao ID card or passport -> dsi_headquarters, public_services_centre, islands_services_centre; seeing giant pandas -> seac_pai_van_park; emergency hospital -> conde_s_januario_hospital, kiang_wu_hospital, macau_union_hospital; mailing parcels/stamps -> macao_post_headquarters).",
    "CRITICAL ANTI-HALLUCINATION RULE: If the user asks about a place, brand, restaurant, hotel, attraction, or government procedure NOT explicitly covered in the catalog summaries (e.g. Starbucks, Disneyland, Tokyo Tower, McDonald's, or any uncatalogued venue/service), you MUST return {\"placeIds\":[]}. Never guess an unrelated place.",
    "Output ONLY valid minified JSON with no extra text: {\"placeIds\":[\"id1\"]}"
  ].join("\n");

  const resolverUserPrompt = `User query: ${query}\n\nVerified catalog (id | zh | en | pt | category | district | summary):\n${catalogLines}`;

  try {
    const aiResult = await aiBinding.run(AI_MODEL, {
      messages: [
        { role: "system", content: resolverSystemPrompt },
        { role: "user", content: resolverUserPrompt }
      ],
      temperature: 0,
      max_tokens: 96
    });

    const rawText = extractAiText(aiResult);
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return [];
    }

    const parsed = JSON.parse(jsonMatch[0]);
    if (!parsed || !Array.isArray(parsed.placeIds) || parsed.placeIds.length === 0) {
      return [];
    }

    const byId = new Map(catalogPlaces.map(p => [p.id, p]));
    const resolved = [];
    const seen = new Set();

    for (const id of parsed.placeIds) {
      if (typeof id === "string" && byId.has(id) && !seen.has(id)) {
        seen.add(id);
        const place = byId.get(id);
        resolved.push({
          ...place,
          liveStatus: evaluatePlaceLiveStatus(place.openingHours, nowDate),
          distanceMeters: computePlaceDistanceMeters(place, userLocation)
        });
        if (resolved.length >= 3) {
          break;
        }
      }
    }

    return resolved;
  } catch (error) {
    console.error("[ai-search] AI place resolver failed:", error.message);
    return [];
  }
}

export async function generateGroundedAnswer({ query, catalogPlaces, history = [], nowDate, userLocation = null, aiBinding, lang = "zh" }) {
  const macauNow = getMacauNow(nowDate, lang);
  const disclaimer = getDisclaimer(lang);
  let { matchedPlaces, matchType, wantsLiveOpen, wantsSensor, wantsProximity } = rankRelevantPlaces(catalogPlaces, query, {
    history,
    nowDate,
    userLocation
  });

  if (matchedPlaces.length === 0 && aiBinding && typeof aiBinding.run === "function") {
    const aiResolved = await resolvePlacesWithAi({
      query,
      catalogPlaces,
      nowDate,
      userLocation,
      aiBinding
    });
    if (aiResolved.length > 0) {
      matchedPlaces = wantsProximity && userLocation ? sortByNearest(aiResolved) : aiResolved;
      matchType = "ai_fuzzy";
    }
  }

  if (matchedPlaces.length === 0) {
    return {
      answer: buildInsufficientDataAnswer(query, catalogPlaces, lang),
      sufficientData: false,
      mode: "insufficient_data",
      macauTime: macauNow.displayText,
      matchedPlaces: [],
      citations: [],
      disclaimer
    };
  }

  const matchedSummaries = matchedPlaces.map(toPlaceCardSummary);
  const citations = buildCitations(matchedPlaces);

  if (!aiBinding || typeof aiBinding.run !== "function") {
    return {
      answer: buildDeterministicGroundedAnswer(matchedPlaces, lang, { wantsProximity, userLocation }),
      sufficientData: true,
      mode: "grounded_fallback",
      macauTime: macauNow.displayText,
      matchedPlaces: matchedSummaries,
      citations,
      disclaimer
    };
  }

  const languageDirective = lang === "en"
    ? "5. Reply naturally and concisely in clear English (unless the user explicitly writes in another language, in which case match the user's language). Never invent links or unverified organizations."
    : (lang === "pt"
      ? "5. Responde de forma natural, clara e concisa em Português (de Macau/Europeu), salvo se o utilizador escrever explicitamente noutra língua. Nunca inventes ligações ou entidades não listadas."
      : "5. 請用自然、簡潔、有條理的繁體中文回答（若使用者明確以英文或葡文提問，可配合其語言回覆），優先直接回應使用者的問題重點，不要編造連結或未列出的機構名稱。");

  const systemPrompt = [
    "你是 MacauGuide AI 的澳門資訊助手。",
    `目前澳門時間：${macauNow.displayText} (UTC+8)。`,
    "嚴格規則：",
    "1. 你只能根據下方提供的「已核實官方地點資料」回答，絕不可使用訓練記憶補充未在資料中出現的地點、地址、開放時間、票價、電話、交通路線或設施。",
    "2. 若使用者問到「現在／而家是否開放」或即時狀態，請嚴格依據每筆地點的「目前即時開放狀態」與目前澳門時間回答，切勿自行估算錯誤。",
    "3. 若使用者問到現場溫度、濕度或人流，只能依據「現場開源硬體感測數據」回答；若顯示未部署或離線，必須明確說明目前沒有即時感測數據，絕不可猜測；若標註為「開發模擬節點測試數據」，須如實說明其為測試模擬數據。",
    "4. 若使用者問到「在哪裡辦理／更換／申請某項服務」（例如更換澳門居民身份證、特區護照、急診、寄件等），請條理分明地列出資料中所有適用的已核實地點（含正式名稱、地址、辦公時間），以及資料內有記載的官方網上或自助辦理渠道（如「一戶通」、政府 24 小時自助辦證機等）；但絕不可補充資料中未記載的收費、電話、文件清單或未列出的地點。",
    "5. 若使用者問到「最近／附近／距離我」，且資料中已提供「與使用者目前定位之直線距離」，請直接以第 1 筆最近地點作為首選回答，明確標出直線距離、地址與目前開放狀態，並可依距離順序列出其他鄰近備選；若沒有提供定位距離，請直接簡潔說明目前尚未取得定位而無法計算最近地點，再列出符合條件的地點與地址——除非使用者明確詢問經緯度，否則切勿傾倒原始經緯度數字要使用者自行計算！",
    "6. 若使用者問到資料中未涵蓋的細節（例如設施標示為「尚未核實」或「未知」，或座標尚未核實），請明確告知「目前資料尚未核實／暫無官方紀錄」，切勿猜測。",
    languageDirective.replace(/^5\./, "7.")
  ].join("\n");

  const historyMessages = (history || [])
    .slice(-4)
    .map(item => ({
      role: item.role,
      content: item.content
    }));

  const proximityHint = wantsProximity
    ? (userLocation
      ? "（提示：系統已取得使用者即時 GPS 定位並依直線距離由近至遠排序，[1] 即為距離使用者最近的地點；請直接指出最近地點與直線距離，切勿輸出原始經緯度要使用者自行判斷。）"
      : "（提示：使用者正詢問最近／附近地點，但系統目前未能取得使用者的定位座標；請簡潔告知未能取得定位無法判斷最近，並直接列出候選地點與地址，切勿輸出原始經緯度叫使用者自行計算。）")
    : "";

  const userPrompt = [
    `使用者問題：${query}`,
    (matchType === "fuzzy" || matchType === "ai_fuzzy")
      ? "（提示：使用者輸入可能含錯字、同音字或口語別稱，系統已推斷最接近的官方核實地點；請在回答開頭自然確認該正式地點名稱後，嚴格依據官方資料回答。）"
      : "",
    proximityHint,
    wantsLiveOpen ? `（提示：使用者正詢問目前澳門時間 ${macauNow.timeString} 的即時開放狀態）` : "",
    wantsSensor ? "（提示：使用者正詢問現場溫濕度、人流或硬體感測數據，請嚴格依據「現場開源硬體感測數據」欄位作答）" : "",
    "",
    "已核實官方地點資料：",
    formatGroundingContext(matchedPlaces, { userLocation, lang })
  ].filter(Boolean).join("\n");

  try {
    const aiResult = await aiBinding.run(AI_MODEL, {
      messages: [
        { role: "system", content: systemPrompt },
        ...historyMessages,
        { role: "user", content: userPrompt }
      ],
      temperature: 0.1,
      max_tokens: 680
    });

    const text = extractAiText(aiResult);

    if (text) {
      const relevantPlaces = filterPlacesMentionedInAnswer(matchedPlaces, text);
      return {
        answer: text,
        sufficientData: true,
        mode: "ai",
        macauTime: macauNow.displayText,
        matchedPlaces: relevantPlaces.map(toPlaceCardSummary),
        citations: buildCitations(relevantPlaces),
        disclaimer
      };
    }
  } catch (error) {
    console.error("[ai-search] Workers AI inference failed:", error.message);
  }

  return {
    answer: buildDeterministicGroundedAnswer(matchedPlaces, lang, { wantsProximity, userLocation }),
    sufficientData: true,
    mode: "grounded_fallback",
    macauTime: macauNow.displayText,
    matchedPlaces: matchedSummaries,
    citations,
    disclaimer
  };
}
