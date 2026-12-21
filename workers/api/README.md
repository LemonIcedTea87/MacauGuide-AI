# MacauGuide AI API

Cloudflare Worker API backed by Neon PostgreSQL.

## Endpoints

- `GET /health`: checks the database connection.
- `GET /api/v1/places`: lists published places by audience (`tourist`, `resident`, or `all`), keyword, category, district, and pagination.
- `GET /api/v1/places/:placeId`: returns full details for a single published place, including `openingHours`, `facilities`, and `fieldSources` (`400` for invalid ID format, `404` when not found or unpublished).
- `POST /api/v1/ai/search`: grounded natural-language search powered by Cloudflare Workers AI (`env.AI`, `@cf/meta/llama-3.3-70b-instruct-fp8-fast`) over published Neon records; supports bounded multi-turn `history` (up to 6 recent turns) and live Macau (UTC+8) open-now status evaluation. Returns `answer`, `sufficientData`, `mode` (`ai` / `grounded_fallback` / `insufficient_data`), `macauTime`, `matchedPlaces`, `citations`, and `disclaimer`. Refuses to hallucinate when no matching verified place exists.
- `POST /api/v1/reports`: appends community correction / outdated-info reports into `place_reports` (`status = 'pending'`, rate-limited to `5 req / 5 min` per IP; verified place tables remain strictly read-only for the Worker DB role).

Examples:

```text
GET  /api/v1/places?audience=tourist&q=%E5%A4%A7%E4%B8%89%E5%B7%B4&limit=20&offset=0
GET  /api/v1/places/ruins_of_st_paul
POST /api/v1/ai/search   {"query":"政府綜合服務大樓搬去邊度？","audience":"resident"}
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

`wrangler.jsonc` configures the `HYPERDRIVE` binding (`b34a697670d24ff098e22d4aacff793a`, verified to use the read-only `macauguide_api_reader` role and Neon's direct / unpooled endpoint).

Current deployed Worker URL: `https://macauguide-api.oitmewpro87yt.workers.dev`

To redeploy after changes:

1. Confirm your Cloudflare account with `npx.cmd wrangler whoami`.
2. Run `npm.cmd run cf-typegen`, `npm.cmd test`, and `npm.cmd run build`.
3. Deploy with `npm.cmd run deploy`.
4. Verify the deployed `/health`, `/api/v1/places`, and `/api/v1/places/:placeId` endpoints.

The Neon CLI provisions Neon services only; it does not create Cloudflare Hyperdrive or deploy this Worker.

## Security

- All dynamic SQL values use PostgreSQL placeholders.
- Audience, IDs, query length, limit, and offset are validated.
- Database errors are logged server-side; detailed errors are not returned to callers.
- Per-isolate sliding-window rate limiting (`120 req/min` on `/api/v1/places*`, `20 req/min` on `/api/v1/ai/search`) returns `429 TOO_MANY_REQUESTS` with `Retry-After`. Before high-traffic public launch, add a custom domain with Cloudflare WAF global rate limiting rules and restrict CORS if serving web browsers.
