# MacauGuide AI API

Cloudflare Worker API backed by Neon PostgreSQL.

## Endpoints

- `GET /health`: checks the database connection.
- `GET /api/v1/places`: lists published places by audience, keyword, category, district, and pagination.

Example:

```text
/api/v1/places?audience=tourist&q=%E5%A4%A7%E4%B8%89%E5%B7%B4&limit=20&offset=0
```

Only `publication_status = 'published'` records and active categories are returned.

## Database driver and connection

This Worker uses `pg` (node-postgres) with Cloudflare Hyperdrive in deployed environments. Hyperdrive owns connection pooling, so the Worker creates a short-lived `pg.Client` per request and closes it after the query.

- Production: `env.HYPERDRIVE.connectionString` from the Hyperdrive binding.
- Local development: `env.DATABASE_URL` from the ignored `.dev.vars` file.

Do not set a production `DATABASE_URL` secret when Hyperdrive is configured. Never commit `.dev.vars` or connection strings.

## Local checks

From this directory:

```powershell
npm.cmd install
npm.cmd test
npm.cmd run build
```

Create a local-only `.dev.vars` file:

```dotenv
DATABASE_URL=postgresql://...
```

Then start:

```powershell
npm.cmd run dev
```

Test in another PowerShell window:

```powershell
Invoke-RestMethod http://localhost:8787/health
Invoke-RestMethod "http://localhost:8787/api/v1/places?audience=tourist"
Invoke-RestMethod "http://localhost:8787/api/v1/places?audience=resident&q=%E5%9C%96%E6%9B%B8%E9%A4%A8"
```

These are end-to-end database tests once the schema exists and `.dev.vars` is configured.

## Configure Hyperdrive for deployment

1. Sign in to Cloudflare Wrangler.
2. Create a Hyperdrive configuration using the **direct / unpooled** Neon connection string (`DATABASE_URL_UNPOOLED`). Hyperdrive manages pooling itself.
3. Add the returned ID as a `HYPERDRIVE` binding in `wrangler.jsonc`.
4. Run `npm.cmd run cf-typegen`.
5. Deploy with `npm.cmd run deploy`.
6. Verify the deployed `/health` and `/api/v1/places` endpoints.

The Neon CLI provisions Neon services only; it does not create Cloudflare Hyperdrive or deploy this Worker.

## Security

- All dynamic SQL values use PostgreSQL placeholders.
- Audience, IDs, query length, limit, and offset are validated.
- Database errors are logged server-side; detailed errors are not returned to callers.
- Before public launch, add rate limiting and replace wildcard CORS with an allowlist where applicable.
