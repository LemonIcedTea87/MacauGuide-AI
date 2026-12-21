// Live Macau (UTC+8) opening-status evaluator for Worker grounded AI retrieval.

const MACAU_UTC_OFFSET_MS = 8 * 60 * 60 * 1000;

const WEEKDAY_LABELS_BY_LANG = {
  zh: ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"],
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  pt: ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]
};

function pad2(n) {
  return n < 10 ? `0${n}` : String(n);
}

export function getMacauNow(nowDate, lang = "zh") {
  const baseMs = nowDate instanceof Date ? nowDate.getTime() : Date.now();
  const shifted = new Date(baseMs + MACAU_UTC_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const dayOfWeek = shifted.getUTCDay();
  const hours = shifted.getUTCHours();
  const minutes = shifted.getUTCMinutes();
  const labels = WEEKDAY_LABELS_BY_LANG[lang] || WEEKDAY_LABELS_BY_LANG.zh;
  const dayLabel = labels[dayOfWeek];

  return {
    dateString: `${year}-${pad2(month)}-${pad2(day)}`,
    timeString: `${pad2(hours)}:${pad2(minutes)}`,
    dayOfWeek,
    dayLabel,
    minutesOfDay: hours * 60 + minutes,
    displayText: `${year}-${pad2(month)}-${pad2(day)} ${dayLabel} ${pad2(hours)}:${pad2(minutes)}`
  };
}

function parseTimeToMinutes(timeStr) {
  if (!timeStr || typeof timeStr !== "string") {
    return null;
  }

  const parts = timeStr.split(":");
  if (parts.length < 2) {
    return null;
  }

  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);

  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) {
    return null;
  }

  if (hours === 24 && minutes === 0) {
    return 1440;
  }

  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }

  return hours * 60 + minutes;
}

export function evaluatePlaceLiveStatus(openingHours, nowDate) {
  const macau = getMacauNow(nowDate);

  if (!Array.isArray(openingHours) || openingHours.length === 0) {
    return {
      isOpen: null,
      state: "unknown",
      summary: "開放時間尚未核實"
    };
  }

  const specific = openingHours.find(r => r.specificDate && r.specificDate === macau.dateString);
  const weekly = openingHours.find(r => !r.specificDate && Number(r.dayOfWeek) === macau.dayOfWeek);
  const todayRow = specific || weekly || null;

  if (!todayRow) {
    return {
      isOpen: null,
      state: "unknown",
      summary: "今日開放時間未列明"
    };
  }

  if (todayRow.isClosed) {
    return {
      isOpen: false,
      state: "closed_today",
      summary: `今日休館／休息${todayRow.note ? `（${todayRow.note}）` : ""}`
    };
  }

  const openMin = parseTimeToMinutes(todayRow.openTime);
  const closeMin = parseTimeToMinutes(todayRow.closeTime);

  if (openMin === null || closeMin === null) {
    return {
      isOpen: null,
      state: "unknown",
      summary: "開放時間格式待核實"
    };
  }

  if (openMin === 0 && closeMin === 1440) {
    return {
      isOpen: true,
      state: "open",
      summary: `目前開放中（全日 24 小時開放${todayRow.note ? `；${todayRow.note}` : ""}）`
    };
  }

  const nowMin = macau.minutesOfDay;
  const isOvernight = closeMin < openMin;

  if (isOvernight) {
    const spanText = `${todayRow.openTime}-次日 ${todayRow.closeTime}`;
    const openNow = nowMin >= openMin || nowMin < closeMin;
    if (openNow) {
      const remaining = nowMin < closeMin ? closeMin - nowMin : (1440 - nowMin) + closeMin;
      return {
        isOpen: true,
        state: remaining <= 45 ? "closing_soon" : "open",
        summary: remaining <= 45
          ? `目前開放中但即將關閉（今日 ${spanText}）`
          : `目前開放中（今日 ${spanText}）`
      };
    }

    return {
      isOpen: false,
      state: "closed_now",
      summary: `目前未開放（常規時段 ${spanText}）`
    };
  }

  const spanText = `${todayRow.openTime}-${todayRow.closeTime}`;
  if (nowMin >= openMin && nowMin < closeMin) {
    const remaining = closeMin - nowMin;
    return {
      isOpen: true,
      state: remaining <= 45 ? "closing_soon" : "open",
      summary: remaining <= 45
        ? `目前開放中但即將休館（今日 ${spanText}）`
        : `目前開放中（今日 ${spanText}）`
    };
  }

  return {
    isOpen: false,
    state: "closed_now",
    summary: nowMin < openMin
      ? `目前尚未開放（今日 ${spanText}）`
      : `今日已結束開放（今日 ${spanText}）`
  };
}
