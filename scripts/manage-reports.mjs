import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const VALID_STATUSES = new Set(["pending", "reviewed", "resolved", "dismissed"]);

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

function getConnectionString() {
  return (
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.DATABASE_URL ||
    loadEnvValue(path.join(repoRoot, ".env.local"), "DATABASE_URL_UNPOOLED") ||
    loadEnvValue(path.join(repoRoot, ".env.local"), "DATABASE_URL") ||
    ""
  );
}

function printUsage() {
  console.log([
    "MacauGuide AI — Community Reports CLI",
    "",
    "Usage:",
    "  node scripts/manage-reports.mjs list [pending|reviewed|resolved|dismissed|all]",
    "  node scripts/manage-reports.mjs set <report_id> <pending|reviewed|resolved|dismissed>",
    "",
    "Examples:",
    "  node scripts/manage-reports.mjs list",
    "  node scripts/manage-reports.mjs list all",
    "  node scripts/manage-reports.mjs set 2 resolved"
  ].join("\n"));
}

async function run() {
  const [command = "list", arg1, arg2] = process.argv.slice(2);

  if (command === "--help" || command === "-h") {
    printUsage();
    return;
  }

  const connectionString = getConnectionString();
  if (!connectionString) {
    console.error("Missing DATABASE_URL_UNPOOLED / DATABASE_URL in environment or root .env.local.");
    process.exit(1);
  }

  const requireFromWorker = createRequire(path.join(repoRoot, "workers/api/package.json"));
  const { Client } = requireFromWorker("pg");
  const client = new Client({ connectionString });
  await client.connect();

  try {
    if (command === "list") {
      const filter = arg1 || "pending";
      const isAll = filter === "all";
      if (!isAll && !VALID_STATUSES.has(filter)) {
        console.error(`Invalid status filter: ${filter}`);
        printUsage();
        process.exit(1);
      }

      const query = isAll
        ? {
          text: `
            SELECT
              r.report_id,
              p.name_zh AS place_name,
              r.place_id,
              r.report_type,
              r.description,
              r.suggested_source_url,
              r.status,
              r.created_at
            FROM place_reports r
            JOIN places p ON p.place_id = r.place_id
            ORDER BY r.created_at DESC
            LIMIT 50
          `,
          values: []
        }
        : {
          text: `
            SELECT
              r.report_id,
              p.name_zh AS place_name,
              r.place_id,
              r.report_type,
              r.description,
              r.suggested_source_url,
              r.status,
              r.created_at
            FROM place_reports r
            JOIN places p ON p.place_id = r.place_id
            WHERE r.status = $1
            ORDER BY r.created_at DESC
            LIMIT 50
          `,
          values: [filter]
        };

      const res = await client.query(query.text, query.values);

      if (res.rows.length === 0) {
        console.log(`No reports found (filter: ${filter}).`);
        return;
      }

      console.log(`Found ${res.rows.length} report(s) (filter: ${filter}):\n`);
      for (const row of res.rows) {
        const created = row.created_at instanceof Date
          ? row.created_at.toISOString().slice(0, 19).replace("T", " ")
          : String(row.created_at);
        console.log(`#${row.report_id} [${row.status}] ${row.place_name} (${row.place_id}) — ${row.report_type}`);
        console.log(`   說明：${row.description}`);
        if (row.suggested_source_url) {
          console.log(`   參考網址：${row.suggested_source_url}`);
        }
        console.log(`   時間：${created} UTC\n`);
      }
      return;
    }

    if (command === "set") {
      const reportId = Number(arg1);
      const nextStatus = arg2;

      if (!Number.isInteger(reportId) || reportId <= 0 || !VALID_STATUSES.has(nextStatus)) {
        console.error("Invalid arguments for 'set'.");
        printUsage();
        process.exit(1);
      }

      const res = await client.query(
        `UPDATE place_reports
         SET status = $1
         WHERE report_id = $2
         RETURNING report_id, place_id, status`,
        [nextStatus, reportId]
      );

      if (res.rowCount === 0) {
        console.error(`Report #${reportId} not found.`);
        process.exit(1);
      }

      console.log("Updated report:", res.rows[0]);
      return;
    }

    console.error(`Unknown command: ${command}`);
    printUsage();
    process.exit(1);
  } finally {
    await client.end();
  }
}

await run();
