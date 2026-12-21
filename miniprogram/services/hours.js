// Compute live Macau (UTC+8) opening status from structured place_opening_hours rows.
// Never fabricates hours: returns 'unknown' whenever openingHours is empty.

const MACAU_UTC_OFFSET_MS = 8 * 60 * 60 * 1000;

const WEEKDAY_LABELS = [
  "星期日",
  "星期一",
  "星期二",
  "星期三",
  "星期四",
  "星期五",
  "星期六"
];

function pad2(n) {
  return n < 10 ? `0${n}` : String(n);
}

function getMacauDateParts(nowDate) {
  const baseMs = nowDate instanceof Date ? nowDate.getTime() : Date.now();
  const shifted = new Date(baseMs + MACAU_UTC_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const dayOfWeek = shifted.getUTCDay();
  const minutesOfDay = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();

  return {
    dateString: `${year}-${pad2(month)}-${pad2(day)}`,
    dayOfWeek,
    dayLabel: WEEKDAY_LABELS[dayOfWeek],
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

function evaluateOpeningStatus(rawOpeningHours, nowDate) {
  if (!Array.isArray(rawOpeningHours) || rawOpeningHours.length === 0) {
    return {
      state: "unknown",
      tone: "unknown",
      badgeText: "開放時間尚未核實",
      todayLabel: "",
      todayHoursText: "尚未核實",
      todayNote: "",
      todayDayOfWeek: getMacauDateParts(nowDate).dayOfWeek
    };
  }

  const macau = getMacauDateParts(nowDate);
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
      badgeText: "今日開放時間未列明",
      todayLabel: macau.dayLabel,
      todayHoursText: "未列明",
      todayNote: "",
      todayDayOfWeek: macau.dayOfWeek
    };
  }

  if (todayRow.isClosed) {
    return {
      state: "closed_today",
      tone: "closed",
      badgeText: "今日休館",
      todayLabel: macau.dayLabel,
      todayHoursText: "今日休息",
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
      badgeText: `今日 ${hoursText}`,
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
      badgeText: "全日開放中",
      todayLabel: macau.dayLabel,
      todayHoursText: "00:00 - 24:00（全日開放）",
      todayNote: todayRow.note || "",
      todayDayOfWeek: macau.dayOfWeek
    };
  }

  const nowMin = macau.minutesOfDay;
  const isOvernight = closeMinutes < openMinutes;

  if (isOvernight) {
    const overnightText = `${todayRow.openTime} - 次日 ${todayRow.closeTime}`;
    const isOpenNow = nowMin >= openMinutes || nowMin < closeMinutes;

    if (isOpenNow) {
      const remaining = nowMin < closeMinutes
        ? closeMinutes - nowMin
        : (1440 - nowMin) + closeMinutes;

      if (remaining <= 45) {
        return {
          state: "closing_soon",
          tone: "warning",
          badgeText: `即將關閉 · 至次日 ${todayRow.closeTime}`,
          todayLabel: macau.dayLabel,
          todayHoursText: overnightText,
          todayNote: todayRow.note || "",
          todayDayOfWeek: macau.dayOfWeek
        };
      }

      return {
        state: "open",
        tone: "open",
        badgeText: `開放中 · ${overnightText}`,
        todayLabel: macau.dayLabel,
        todayHoursText: overnightText,
        todayNote: todayRow.note || "",
        todayDayOfWeek: macau.dayOfWeek
      };
    }

    return {
      state: "closed_now",
      tone: "closed",
      badgeText: `尚未開放 · 今日 ${overnightText}`,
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
        badgeText: `即將休館 · 今日至 ${todayRow.closeTime}`,
        todayLabel: macau.dayLabel,
        todayHoursText: hoursText,
        todayNote: todayRow.note || "",
        todayDayOfWeek: macau.dayOfWeek
      };
    }

    return {
      state: "open",
      tone: "open",
      badgeText: `開放中 · 今日 ${hoursText}`,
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
      ? `尚未開放 · 今日 ${hoursText}`
      : `今日已結束開放 · ${hoursText}`,
    todayLabel: macau.dayLabel,
    todayHoursText: hoursText,
    todayNote: todayRow.note || "",
    todayDayOfWeek: macau.dayOfWeek
  };
}

module.exports = {
  evaluateOpeningStatus,
  getMacauDateParts,
  parseTimeToMinutes
};
