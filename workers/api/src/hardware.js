import { evaluatePlaceLiveStatus, getMacauNow } from "./hours.js";

export const TELEMETRY_STALE_MINUTES = 15;

export const CROWD_LABELS = {
  comfortable: "舒適寬鬆",
  moderate: "人流適中",
  busy: "較為繁忙",
  unknown: "暫無數據"
};

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

export async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(String(input || ""));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
}

export function constantTimeEqual(a, b) {
  const left = String(a || "");
  const right = String(b || "");

  if (left.length === 0 || left.length !== right.length) {
    return false;
  }

  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyDeviceKey(rawKey, expectedTokenHash) {
  if (typeof rawKey !== "string" || rawKey.trim().length < 8) {
    return false;
  }
  if (typeof expectedTokenHash !== "string" || !/^[a-f0-9]{64}$/i.test(expectedTokenHash)) {
    return false;
  }

  const computed = await sha256Hex(rawKey.trim());
  return constantTimeEqual(computed.toLowerCase(), expectedTokenHash.toLowerCase());
}

export function formatTelemetrySnapshot(row, nowDate = new Date()) {
  if (!row || !row.deviceId) {
    return null;
  }

  const recordedAt = row.recordedAt ? new Date(row.recordedAt) : null;
  const lastSeenAt = row.lastSeenAt ? new Date(row.lastSeenAt) : recordedAt;
  const referenceTime = recordedAt || lastSeenAt;
  const hasTelemetry = Boolean(recordedAt && !Number.isNaN(recordedAt.getTime()));

  let ageMinutes = null;
  let isOnline = false;

  if (referenceTime && !Number.isNaN(referenceTime.getTime())) {
    ageMinutes = Math.max(0, Math.round((nowDate.getTime() - referenceTime.getTime()) / 60000));
    isOnline = ageMinutes <= TELEMETRY_STALE_MINUTES;
  }

  const crowdLevel = CROWD_LABELS[row.crowdLevel] ? row.crowdLevel : "unknown";
  const sourceMode = row.sourceMode === "simulator" ? "simulator" : "hardware";

  return {
    deviceId: row.deviceId,
    deviceName: row.deviceName || row.deviceId,
    hardwareModel: row.hardwareModel || "ESP32",
    bleName: row.bleName || "",
    nfcTagUid: row.nfcTagUid || "",
    hasTelemetry,
    isOnline,
    ageMinutes,
    staleThresholdMinutes: TELEMETRY_STALE_MINUTES,
    temperatureC: hasTelemetry ? toNumberOrNull(row.temperatureC) : null,
    humidityPct: hasTelemetry ? toNumberOrNull(row.humidityPct) : null,
    crowdLevel: hasTelemetry ? crowdLevel : "unknown",
    crowdLabel: hasTelemetry ? CROWD_LABELS[crowdLevel] : CROWD_LABELS.unknown,
    distanceCm: hasTelemetry ? toNumberOrNull(row.distanceCm) : null,
    buttonPressed: hasTelemetry ? Boolean(row.buttonPressed) : false,
    sourceMode,
    recordedAt: hasTelemetry ? recordedAt.toISOString() : null,
    lastSeenAt: lastSeenAt && !Number.isNaN(lastSeenAt.getTime()) ? lastSeenAt.toISOString() : null
  };
}

export function classifyDeviceLocateResult(row) {
  if (!row || !row.isActive) {
    return { status: "not_found" };
  }

  if (!row.updated) {
    return { status: "offline" };
  }

  return {
    status: "updated",
    data: {
      deviceId: row.deviceId,
      placeId: row.placeId,
      deviceName: row.deviceName,
      ledOverride: row.ledOverride,
      ledOverrideUntil: row.ledOverrideUntil
    }
  };
}

export function computeDeviceLedState({
  openingHours = [],
  ledOverride = "auto",
  ledOverrideUntil = null,
  nowDate = new Date()
}) {
  const macauNow = getMacauNow(nowDate);
  const liveStatus = evaluatePlaceLiveStatus(openingHours, nowDate);

  const overrideUntilDate = ledOverrideUntil ? new Date(ledOverrideUntil) : null;
  const overrideActive = Boolean(
    ledOverride &&
    ledOverride !== "auto" &&
    overrideUntilDate &&
    !Number.isNaN(overrideUntilDate.getTime()) &&
    overrideUntilDate.getTime() > nowDate.getTime()
  );

  if (overrideActive) {
    const overrideRemainingSec = Math.max(
      1,
      Math.ceil((overrideUntilDate.getTime() - nowDate.getTime()) / 1000)
    );
    return {
      macauNow,
      liveStatus,
      ledMode: ledOverride,
      ledColor: ledOverride === "locate" ? "blue" : "red",
      blink: true,
      overrideRemainingSec
    };
  }

  let ledColor = "white";
  if (liveStatus.state === "open") {
    ledColor = "green";
  } else if (liveStatus.state === "closing_soon") {
    ledColor = "amber";
  } else if (liveStatus.state === "closed_now" || liveStatus.state === "closed_today") {
    ledColor = "red";
  }

  return {
    macauNow,
    liveStatus,
    ledMode: "auto",
    ledColor,
    blink: false,
    overrideRemainingSec: 0
  };
}
