import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const localDevicesPath = path.join(repoRoot, ".device-local.json");
const DEFAULT_API_BASE = "https://macauguide-api.oitmewpro87yt.workers.dev";

function parseArgs(argv) {
  const args = {
    deviceId: "esp32_ruins_01",
    apiBase: DEFAULT_API_BASE,
    once: false,
    intervalSec: 8,
    temp: null,
    humidity: null,
    crowd: "",
    buttonPressed: false
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--device-id" && argv[i + 1]) {
      args.deviceId = argv[++i].trim();
    } else if (token === "--api" && argv[i + 1]) {
      args.apiBase = argv[++i].trim().replace(/\/+$/, "");
    } else if (token === "--once") {
      args.once = true;
    } else if (token === "--interval" && argv[i + 1]) {
      args.intervalSec = Math.max(3, Number(argv[++i]) || 8);
    } else if (token === "--temp" && argv[i + 1]) {
      args.temp = Number(argv[++i]);
    } else if (token === "--humidity" && argv[i + 1]) {
      args.humidity = Number(argv[++i]);
    } else if (token === "--crowd" && argv[i + 1]) {
      args.crowd = argv[++i].trim();
    } else if (token === "--button") {
      args.buttonPressed = true;
    }
  }

  return args;
}

function loadDeviceCredentials(deviceId) {
  if (!fs.existsSync(localDevicesPath)) {
    throw new Error("Missing .device-local.json. Run `node scripts/provision-device.mjs` first.");
  }
  const devices = JSON.parse(fs.readFileSync(localDevicesPath, "utf8"));
  const device = devices[deviceId];
  if (!device || !device.deviceKey) {
    throw new Error(`Device '${deviceId}' not found in .device-local.json. Run provision-device.mjs first.`);
  }
  return device;
}

function generateReading(args, tick) {
  const crowdCycle = ["comfortable", "moderate", "busy"];
  const crowdLevel = args.crowd || crowdCycle[tick % crowdCycle.length];
  const distanceByCrowd = {
    comfortable: 265.4,
    moderate: 128.0,
    busy: 48.5
  };

  const temperatureC = Number.isFinite(args.temp)
    ? args.temp
    : Number((22.5 + Math.sin(tick / 2) * 1.4).toFixed(1));
  const humidityPct = Number.isFinite(args.humidity)
    ? args.humidity
    : Number((72.0 + Math.cos(tick / 2) * 3.5).toFixed(1));

  return {
    deviceId: args.deviceId,
    temperatureC,
    humidityPct,
    crowdLevel,
    distanceCm: distanceByCrowd[crowdLevel] || 180.0,
    buttonPressed: args.buttonPressed,
    sourceMode: "simulator"
  };
}

function formatLedBadge(state) {
  if (state.ledMode === "locate") {
    return `[LED: BLUE BLINKING - LOCATE (${state.overrideRemainingSec}s left)]`;
  }
  const map = {
    green: "[LED: GREEN SOLID - OPEN]",
    amber: "[LED: AMBER SOLID - CLOSING SOON]",
    red: "[LED: RED SOLID - CLOSED]",
    white: "[LED: WHITE SOLID - STANDBY]"
  };
  return map[state.ledColor] || `[LED: ${String(state.ledColor || "UNKNOWN").toUpperCase()}]`;
}

async function runCycle(args, creds, tick) {
  const payload = generateReading(args, tick);

  const postRes = await fetch(`${args.apiBase}/api/v1/telemetry`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Device-Key": creds.deviceKey
    },
    body: JSON.stringify(payload)
  });

  const postJson = await postRes.json();
  if (!postRes.ok || !postJson.ok) {
    console.error(`[ESP32-SIM] Telemetry POST failed (${postRes.status}):`, postJson.error?.message || "Unknown error");
    return false;
  }

  const stateRes = await fetch(`${args.apiBase}/api/v1/devices/${encodeURIComponent(args.deviceId)}/state`);
  const stateJson = await stateRes.json();

  if (!stateRes.ok || !stateJson.ok) {
    console.error(`[ESP32-SIM] State GET failed (${stateRes.status}):`, stateJson.error?.message || "Unknown error");
    return false;
  }

  const s = stateJson.data;
  console.log("==================================================");
  console.log(`[ESP32-SIM OLED] ${s.placeName} (${s.deviceId})`);
  console.log(`Macau Time : ${s.macauDateTime}`);
  console.log(`Status     : ${s.openingLabel} (${s.openingState})`);
  console.log(`Sensors    : ${payload.temperatureC}C | ${payload.humidityPct}% RH | Crowd: ${payload.crowdLevel} (${payload.distanceCm}cm)`);
  console.log(`BLE Beacon : ${s.bleName}`);
  console.log(`RGB Output : ${formatLedBadge(s)}`);
  console.log("==================================================");
  return true;
}

const args = parseArgs(process.argv.slice(2));
const creds = loadDeviceCredentials(args.deviceId);

console.log(`Starting MacauGuide ESP32 Simulator for ${creds.deviceName} (${creds.deviceId}) -> ${args.apiBase}`);

let tick = 0;
const firstOk = await runCycle(args, creds, tick);

if (args.once) {
  process.exit(firstOk ? 0 : 1);
}

console.log(`Streaming telemetry every ${args.intervalSec}s (Press Ctrl+C to stop)...`);
setInterval(async () => {
  tick += 1;
  try {
    await runCycle(args, creds, tick);
  } catch (error) {
    console.error("[ESP32-SIM] Network error:", error.message);
  }
}, args.intervalSec * 1000);
