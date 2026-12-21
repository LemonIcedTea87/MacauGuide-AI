import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const localDevicesPath = path.join(repoRoot, ".device-local.json");

function loadEnvValue(filePath, key) {
  if (!fs.existsSync(filePath)) {
    return "";
  }
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    if (trimmed.slice(0, eq).trim() !== key) continue;
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith("\"") && val.endsWith("\"")) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    return val;
  }
  return "";
}

function parseArgs(argv) {
  const args = {
    deviceId: "esp32_ruins_01",
    placeId: "ruins_of_st_paul",
    name: "大三巴現場感知盒 #1",
    hardwareModel: "ESP32-DevKitC + DHT22 + HC-SR04 + OLED",
    bleName: "",
    nfcTagUid: "",
    rotate: false
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--device-id" && argv[i + 1]) {
      args.deviceId = argv[++i].trim();
    } else if (token === "--place-id" && argv[i + 1]) {
      args.placeId = argv[++i].trim();
    } else if (token === "--name" && argv[i + 1]) {
      args.name = argv[++i].trim();
    } else if (token === "--model" && argv[i + 1]) {
      args.hardwareModel = argv[++i].trim();
    } else if (token === "--ble-name" && argv[i + 1]) {
      args.bleName = argv[++i].trim();
    } else if (token === "--nfc-uid" && argv[i + 1]) {
      args.nfcTagUid = argv[++i].trim();
    } else if (token === "--rotate") {
      args.rotate = true;
    }
  }

  if (!args.bleName) {
    args.bleName = `MG-NODE-${args.placeId}`;
  }

  return args;
}

function readLocalDevices() {
  if (!fs.existsSync(localDevicesPath)) {
    return {};
  }
  try {
    return JSON.parse(fs.readFileSync(localDevicesPath, "utf8"));
  } catch {
    return {};
  }
}

function writeLocalDevices(map) {
  fs.writeFileSync(localDevicesPath, `${JSON.stringify(map, null, 2)}\n`, "utf8");
}

const options = parseArgs(process.argv.slice(2));
const idPattern = /^[a-z0-9_-]{1,64}$/;
if (!idPattern.test(options.deviceId) || !idPattern.test(options.placeId)) {
  console.error("Invalid --device-id or --place-id format.");
  process.exit(1);
}

const connectionString =
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.DATABASE_URL ||
  loadEnvValue(path.join(repoRoot, ".env.local"), "DATABASE_URL_UNPOOLED") ||
  loadEnvValue(path.join(repoRoot, ".env.local"), "DATABASE_URL");

if (!connectionString) {
  console.error("Missing DATABASE_URL_UNPOOLED / DATABASE_URL.");
  process.exit(1);
}

const localDevices = readLocalDevices();
const existing = localDevices[options.deviceId];
const deviceKey = !options.rotate && existing && existing.deviceKey
  ? existing.deviceKey
  : `mg_${crypto.randomBytes(24).toString("hex")}`;

const tokenHash = crypto.createHash("sha256").update(deviceKey).digest("hex");

const requireFromWorker = createRequire(path.join(repoRoot, "workers/api/package.json"));
const { Client } = requireFromWorker("pg");
const client = new Client({ connectionString });
await client.connect();

try {
  const placeCheck = await client.query(
    "SELECT place_id, name_zh FROM places WHERE place_id = $1 AND publication_status = 'published' LIMIT 1",
    [options.placeId]
  );

  if (!placeCheck.rows[0]) {
    console.error(`Published place not found: ${options.placeId}`);
    process.exit(1);
  }

  await client.query(
    `INSERT INTO place_devices (
      device_id,
      place_id,
      device_name,
      hardware_model,
      ble_name,
      nfc_tag_uid,
      token_hash,
      is_active
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
    ON CONFLICT (device_id) DO UPDATE SET
      place_id = EXCLUDED.place_id,
      device_name = EXCLUDED.device_name,
      hardware_model = EXCLUDED.hardware_model,
      ble_name = EXCLUDED.ble_name,
      nfc_tag_uid = COALESCE(NULLIF(EXCLUDED.nfc_tag_uid, ''), place_devices.nfc_tag_uid),
      token_hash = EXCLUDED.token_hash,
      is_active = TRUE`,
    [
      options.deviceId,
      options.placeId,
      options.name,
      options.hardwareModel,
      options.bleName,
      options.nfcTagUid || null,
      tokenHash
    ]
  );

  localDevices[options.deviceId] = {
    deviceId: options.deviceId,
    placeId: options.placeId,
    placeName: placeCheck.rows[0].name_zh,
    deviceName: options.name,
    bleName: options.bleName,
    deviceKey,
    updatedAt: new Date().toISOString()
  };
  writeLocalDevices(localDevices);

  console.log(`Provisioned hardware node: ${options.deviceId} -> ${placeCheck.rows[0].name_zh} (${options.placeId})`);
  console.log(`BLE Name: ${options.bleName}`);
  console.log("SHA-256 token_hash stored in Neon; local key saved to ignored .device-local.json (not printed for safety).");
} finally {
  await client.end();
}
