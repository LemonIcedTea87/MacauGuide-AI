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

- Production & default local development: `env.HYPERDRIVE.connectionString` from the `HYPERDRIVE` binding in `wrangler.jsonc` (configured with `"remote": true` for local `wrangler dev`).
- Local-only fallback (when Hyperdrive is not used): `env.DATABASE_URL` from the ignored `.dev.vars` file.

Do not set a production `DATABASE_URL` secret when Hyperdrive is configured. Never commit `.dev.vars` or connection strings.

## Local checks

From this directory:

```powershell
npm.cmd install
npm.cmd test
npm.cmd run build
```

Because `wrangler.jsonc` already binds `HYPERDRIVE` with `"remote": true`, `npm.cmd run dev` connects to Neon through Cloudflare Hyperdrive without needing `.dev.vars`. Only create a local-only `.dev.vars` file if you want to bypass Hyperdrive and connect directly from your machine:

```dotenv
DATABASE_URL=postgresql://...
```

Start the local Worker:

```powershell
npm.cmd run dev
```

Test in another PowerShell window:

```powershell
Invoke-RestMethod http://localhost:8787/health
Invoke-RestMethod "http://localhost:8787/api/v1/places?audience=tourist"
Invoke-RestMethod "http://localhost:8787/api/v1/places?audience=resident&q=%E5%9C%96%E6%9B%B8%E9%A4%A8"
```

When connected to the current Neon `production` schema (8 categories seeded, 0 places imported), `/health` returns `ok: true` with `connection: "hyperdrive"` and `/api/v1/places?audience=tourist` returns `items: []` and `total: 0`.

## Hyperdrive and deployment

`wrangler.jsonc` already configures the `HYPERDRIVE` binding (`b34a697670d24ff098e22d4aacff793a`). Before deploying to production:

1. Verify in the Cloudflare Dashboard that the Hyperdrive configuration uses the least-privilege read-only role (`macauguide_api_reader`) and the **direct / unpooled** Neon connection string (`DATABASE_URL_UNPOOLED`). Hyperdrive manages pooling itself.
2. Confirm your Cloudflare account with `npx.cmd wrangler whoami`.
3. Run `npm.cmd run cf-typegen`, `npm.cmd test`, and `npm.cmd run build`.
4. Deploy with `npm.cmd run deploy` once ready.
5. Verify the deployed `/health` and `/api/v1/places` endpoints.

The Neon CLI provisions Neon services only; it does not create Cloudflare Hyperdrive or deploy this Worker.

## Security

- All dynamic SQL values use PostgreSQL placeholders.
- Audience, IDs, query length, limit, and offset are validated.
- Database errors are logged server-side; detailed errors are not returned to callers.
- Before public launch, add rate limiting and replace wildcard CORS with an allowlist where applicable.
