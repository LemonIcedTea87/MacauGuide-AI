# MacauGuide AI API

Cloudflare Worker API backed by Neon PostgreSQL.

## Endpoints

### Health check

`GET /health`

Checks whether the Worker can connect to Neon. It does not expose connection details.

### List places

`GET /api/v1/places`

Query parameters:

| Parameter | Required | Default | Rule |
| --- | --- | --- | --- |
| `audience` | Yes | — | `tourist` or `resident` |
| `q` | No | empty | Up to 100 characters |
| `categoryId` | No | empty | Category ID |
| `districtId` | No | empty | District ID |
| `limit` | No | 20 | Integer from 1 to 50 |
| `offset` | No | 0 | Integer from 0 to 100000 |

Example:

```text
/api/v1/places?audience=tourist&q=%E5%A4%A7%E4%B8%89%E5%B7%B4&limit=20&offset=0
```

Successful response:

```json
{
  "ok": true,
  "data": {
    "items": [],
    "total": 0,
    "limit": 20,
    "offset": 0,
    "hasMore": false
  },
  "meta": {
    "audience": "tourist"
  }
}
```

Only `publication_status = 'published'` records are returned. Unverified or outdated status is not silently promoted to verified; each record includes its data status and verification summary.

## Local development

Requirements:
- Node.js (a current release supported by Wrangler)
- npm

From this directory:

```powershell
npm.cmd install
npm.cmd test
npm.cmd run dev
```

Set the local database connection in a local-only `.dev.vars` file:

```dotenv
DATABASE_URL=postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require
```

The `.dev.vars` file is ignored by Git. Never commit it, paste the connection string into chat, or put it in Mini Program code.

## Deploy

1. Create a Neon project and database.
2. Apply `../../database/schema.sql` and `../../database/seed-categories.sql` in the Neon SQL Editor.
3. Add the database connection string as the Worker secret:

```powershell
npx wrangler login
npx wrangler secret put DATABASE_URL
npx wrangler deploy
```

Paste the Neon connection string only into the secure Wrangler prompt. Do not add it to `wrangler.jsonc` or source files.

After deployment, test `/health` and `/api/v1/places?audience=tourist`.

## Design and security notes

- Uses Neon's serverless HTTP driver, suitable for Cloudflare Workers.
- Every dynamic SQL value is passed through the driver's parameterized template tag.
- Public endpoint is read-only and returns only published rows.
- Audience, IDs, query length, limit, and offset are validated.
- Database errors are logged server-side; detailed error messages are not returned to clients.
- Public read APIs may still need application-level rate limiting before production use.
- The Worker is not yet connected to the Mini Program. Configure and verify the deployment URL and WeChat request domain before client integration.
