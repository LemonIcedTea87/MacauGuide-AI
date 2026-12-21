const { Pool } = require("pg");

let pool;

function getPool() {
  if (pool) {
    return pool;
  }

  const requiredVariables = [
    "PGHOST",
    "PGDATABASE",
    "PGUSER",
    "PGPASSWORD"
  ];

  const missing = requiredVariables.filter(
    name => !process.env[name]
  );

  if (missing.length > 0) {
    throw new Error(
      `Missing required PostgreSQL environment variables: ${missing.join(", ")}`
    );
  }

  const port = Number(process.env.PGPORT || 5432);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PGPORT must be a valid TCP port.");
  }

  const requestedPoolSize = Number(process.env.PGPOOL_MAX || 3);
  const poolMax = Number.isInteger(requestedPoolSize)
    ? Math.min(Math.max(requestedPoolSize, 1), 5)
    : 3;

  const ssl = process.env.PGSSL === "false"
    ? false
    : {
        rejectUnauthorized:
          process.env.PGSSL_REJECT_UNAUTHORIZED !== "false"
      };

  pool = new Pool({
    host: process.env.PGHOST,
    port,
    database: process.env.PGDATABASE,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    ssl,
    max: poolMax,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000
  });

  pool.on("error", error => {
    // Do not log credentials or connection strings.
    console.error("[getPlaces] Idle PostgreSQL client error:", error.message);
  });

  return pool;
}

module.exports = {
  getPool
};
