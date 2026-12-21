import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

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

const migrationArg = process.argv[2];
if (!migrationArg) {
  console.error("Usage: node scripts/run-migration.mjs <path-to-sql-file>");
  process.exit(1);
}

const sqlPath = path.resolve(migrationArg);
const sql = fs.readFileSync(sqlPath, "utf8");
const connectionString =
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.DATABASE_URL ||
  loadEnvValue(path.join(repoRoot, ".env.local"), "DATABASE_URL_UNPOOLED") ||
  loadEnvValue(path.join(repoRoot, ".env.local"), "DATABASE_URL");

if (!connectionString) {
  console.error("Missing DATABASE_URL_UNPOOLED / DATABASE_URL.");
  process.exit(1);
}

const requireFromWorker = createRequire(path.join(repoRoot, "workers/api/package.json"));
const { Client } = requireFromWorker("pg");
const client = new Client({ connectionString });
await client.connect();

try {
  await client.query("BEGIN");
  await client.query(sql);
  await client.query("COMMIT");
  console.log(`Migration applied successfully: ${path.relative(repoRoot, sqlPath)}`);
} catch (error) {
  await client.query("ROLLBACK");
  console.error("Migration failed:", error.message);
  process.exit(1);
} finally {
  await client.end();
}
