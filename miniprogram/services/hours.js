// Compute live Macau (UTC+8) opening status from structured place_opening_hours rows.
// Never fabricates hours: returns 'unknown' whenever openingHours is empty.

const { getCurrentLang, normalizeLang } = require("./i18n");

const MACAU_UTC_OFFSET_MS = 8 * 60 * 60 * 1000;

const WEEKDAY_LABELS = {
  zh: ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  pt: ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"]
};

const TEXTS = {
  zh: {
    unverifiedBadge: "開放時間尚未核實",
    unverifiedShort: "尚未核實",
    unlistedBadge: "今日開放時間未列明",
    unlistedShort: "未列明",
    closedTodayBadge: "今日休館",
    closedTodayShort: "今日休息",
    todayPrefix: "今日 ",
    open24Badge: "全日開放中",
    open24Text: "00:00 - 24:00（全日開放）",
    nextDayPrefix: "次日 ",
    closingSoonOvernight: close => `即將關閉 · 至次日 ${close}`,
    openWithSpan: span => `開放中 · ${span}`,
    closedBeforeOvernight: span => `尚未開放 · 今日 ${span}`,
    closingSoonToday: close => `即將休館 · 今日至 ${close}`,
    openToday: span => `開放中 · 今日 ${span}`,
    notYetOpen: span => `尚未開放 · 今日 ${span}`,
    closedAfter: span => `今日已結束開放 · ${span}`
  },
  en: {
    unverifiedBadge: "Hours unverified",
    unverifiedShort: "Unverified",
    unlistedBadge: "Today's hours unlisted",
    unlistedShort: "Unlisted",
    closedTodayBadge: "Closed today",
    closedTodayShort: "Closed today",
    todayPrefix: "Today ",
    open24Badge: "Open 24h",
    open24Text: "00:00 - 24:00 (24 hours)",
    nextDayPrefix: "next day ",
    closingSoonOvernight: close => `Closing soon · until ${close}`,
    openWithSpan: span => `Open · ${span}`,
    closedBeforeOvernight: span => `Closed now · ${span}`,
    closingSoonToday: close => `Closing soon · until ${close}`,
    openToday: span => `Open · ${span}`,
    notYetOpen: span => `Closed now · Opens ${span}`,
    closedAfter: span => `Closed for today · ${span}`
  },
  pt: {
    unverifiedBadge: "Horário por verificar",
    unverifiedShort: "Por verificar",
    unlistedBadge: "Horário de hoje não indicado",
    unlistedShort: "Não indicado",
    closedTodayBadge: "Encerrado hoje",
    closedTodayShort: "Encerrado hoje",
    todayPrefix: "Hoje ",
    open24Badge: "Aberto 24h",
    open24Text: "00:00 - 24:00 (24 horas)",
    nextDayPrefix: "dia seguinte ",
    closingSoonOvernight: close => `Fecha em breve · até ${close}`,
    openWithSpan: span => `Aberto · ${span}`,
    closedBeforeOvernight: span => `Fechado agora · ${span}`,
    closingSoonToday: close => `Fecha em breve · até ${close}`,
    openToday: span => `Aberto · ${span}`,
    notYetOpen: span => `Ainda fechado · ${span}`,
    closedAfter: span => `Encerrado hoje · ${span}`
  }
};

function pad2(n) {
  return n < 10 ? `0${n}` : String(n);
}

function getWeekdayLabels(lang) {
  const code = normalizeLang(lang || getCurrentLang());
  return WEEKDAY_LABELS[code] || WEEKDAY_LABELS.zh;
}

function getMacauDateParts(nowDate, lang) {
  const baseMs = nowDate instanceof Date ? nowDate.getTime() : Date.now();
  const shifted = new Date(baseMs + MACAU_UTC_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const dayOfWeek = shifted.getUTCDay();
  const minutesOfDay = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  const weekdays = getWeekdayLabels(lang);

  return {
    dateString: `${year}-${pad2(month)}-${pad2(day)}`,
    dayOfWeek,
    dayLabel: weekdays[dayOfWeek],
    minutesOfDay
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

function evaluateOpeningStatus(rawOpeningHours, nowDate, lang) {
  const code = normalizeLang(lang || getCurrentLang());
  const copy = TEXTS[code] || TEXTS.zh;

  if (!Array.isArray(rawOpeningHours) || rawOpeningHours.length === 0) {
    return {
      state: "unknown",
      tone: "unknown",
      badgeText: copy.unverifiedBadge,
      todayLabel: "",
      todayHoursText: copy.unverifiedShort,
      todayNote: "",
      todayDayOfWeek: getMacauDateParts(nowDate, code).dayOfWeek
    };
  }

  const macau = getMacauDateParts(nowDate, code);
  const matchingSpecific = rawOpeningHours.find(
    row => row.specificDate && row.specificDate === macau.dateString
  );
  const matchingWeekly = rawOpeningHours.find(
    row => !row.specificDate && Number(row.dayOfWeek) === macau.dayOfWeek
  );
  const todayRow = matchingSpecific || matchingWeekly || null;

  if (!todayRow) {
    return {
      state: "unknown",
      tone: "unknown",
      badgeText: copy.unlistedBadge,
      todayLabel: macau.dayLabel,
      todayHoursText: copy.unlistedShort,
      todayNote: "",
      todayDayOfWeek: macau.dayOfWeek
    };
  }

  if (todayRow.isClosed) {
    return {
      state: "closed_today",
      tone: "closed",
      badgeText: copy.closedTodayBadge,
      todayLabel: macau.dayLabel,
      todayHoursText: copy.closedTodayShort,
      todayNote: todayRow.note || "",
      todayDayOfWeek: macau.dayOfWeek
    };
  }

  const openMinutes = parseTimeToMinutes(todayRow.openTime);
  const closeMinutes = parseTimeToMinutes(todayRow.closeTime);
  const hoursText = `${todayRow.openTime || "--:--"} - ${todayRow.closeTime || "--:--"}`;

  if (openMinutes === null || closeMinutes === null) {
    return {
      state: "unknown",
      tone: "unknown",
      badgeText: `${copy.todayPrefix}${hoursText}`,
      todayLabel: macau.dayLabel,
      todayHoursText: hoursText,
      todayNote: todayRow.note || "",
      todayDayOfWeek: macau.dayOfWeek
    };
  }

  if (openMinutes === 0 && closeMinutes === 1440) {
    return {
      state: "open",
      tone: "open",
      badgeText: copy.open24Badge,
      todayLabel: macau.dayLabel,
      todayHoursText: copy.open24Text,
      todayNote: todayRow.note || "",
      todayDayOfWeek: macau.dayOfWeek
    };
  }

  const nowMin = macau.minutesOfDay;
  const isOvernight = closeMinutes < openMinutes;

  if (isOvernight) {
    const overnightText = `${todayRow.openTime} - ${copy.nextDayPrefix}${todayRow.closeTime}`;
    const isOpenNow = nowMin >= openMinutes || nowMin < closeMinutes;

    if (isOpenNow) {
      const remaining = nowMin < closeMinutes
        ? closeMinutes - nowMin
        : (1440 - nowMin) + closeMinutes;

      if (remaining <= 45) {
        return {
          state: "closing_soon",
          tone: "warning",
          badgeText: copy.closingSoonOvernight(todayRow.closeTime),
          todayLabel: macau.dayLabel,
          todayHoursText: overnightText,
          todayNote: todayRow.note || "",
          todayDayOfWeek: macau.dayOfWeek
        };
      }

      return {
        state: "open",
        tone: "open",
        badgeText: copy.openWithSpan(overnightText),
        todayLabel: macau.dayLabel,
        todayHoursText: overnightText,
        todayNote: todayRow.note || "",
        todayDayOfWeek: macau.dayOfWeek
      };
    }

    return {
      state: "closed_now",
      tone: "closed",
      badgeText: copy.closedBeforeOvernight(overnightText),
      todayLabel: macau.dayLabel,
      todayHoursText: overnightText,
      todayNote: todayRow.note || "",
      todayDayOfWeek: macau.dayOfWeek
    };
  }

  if (nowMin >= openMinutes && nowMin < closeMinutes) {
    const remaining = closeMinutes - nowMin;
    if (remaining <= 45) {
      return {
        state: "closing_soon",
        tone: "warning",
        badgeText: copy.closingSoonToday(todayRow.closeTime),
        todayLabel: macau.dayLabel,
        todayHoursText: hoursText,
        todayNote: todayRow.note || "",
        todayDayOfWeek: macau.dayOfWeek
      };
    }

    return {
      state: "open",
      tone: "open",
      badgeText: copy.openToday(hoursText),
      todayLabel: macau.dayLabel,
      todayHoursText: hoursText,
      todayNote: todayRow.note || "",
      todayDayOfWeek: macau.dayOfWeek
    };
  }

  return {
    state: "closed_now",
    tone: "closed",
    badgeText: nowMin < openMinutes
      ? copy.notYetOpen(hoursText)
      : copy.closedAfter(hoursText),
    todayLabel: macau.dayLabel,
    todayHoursText: hoursText,
    todayNote: todayRow.note || "",
    todayDayOfWeek: macau.dayOfWeek
  };
}

module.exports = {
  evaluateOpeningStatus,
  getMacauDateParts,
  getWeekdayLabels
};
