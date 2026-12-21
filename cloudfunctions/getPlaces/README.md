# getPlaces Cloud Function

Returns published place records for the tourist or resident search page.

## Request

Called from the Mini Program with `wx.cloud.callFunction`:

```js
const response = await wx.cloud.callFunction({
  name: "getPlaces",
  data: {
    audience: "tourist",
    query: "大三巴",
    categoryId: "heritage",
    districtId: "",
    limit: 20,
    offset: 0
  }
});

const result = response.result;
if (!result.ok) {
  throw new Error(result.error.message);
}

console.log(result.data.items, result.data.total);
```

Only `audience` is required. Valid values are `tourist` and `resident`.

## Environment variables

Configure these in the CloudBase function settings. Never commit real values.

| Variable | Required | Description |
| --- | --- | --- |
| `PGHOST` | Yes | PostgreSQL host shown in the CloudBase console |
| `PGPORT` | No | PostgreSQL port; defaults to `5432` |
| `PGDATABASE` | Yes | Database name |
| `PGUSER` | Yes | Restricted application database user |
| `PGPASSWORD` | Yes | Password for that user |
| `PGSSL` | No | SSL is enabled unless set to `false` |
| `PGSSL_REJECT_UNAUTHORIZED` | No | Certificate verification is enabled unless set to `false` |
| `PGPOOL_MAX` | No | Pool size; defaults to `3` and is capped at `5` |

Use the connection details and TLS requirements shown by your own CloudBase PostgreSQL console. Do not paste passwords into GitHub, chat, or Mini Program files.

## Runtime and deployment

- Use a Node.js 24 runtime for the first deployment. CloudBase Cloud Functions V2 currently supports Node.js 24 only; V1 offers additional runtimes.
- Create the function in the same CloudBase environment as the PostgreSQL database.
- Install dependencies in this function directory with `npm install`.
- Deploy the `getPlaces` function from this directory.
- Ensure the database schema from `database/schema.sql` and category seed from `database/seed-categories.sql` have been applied before testing.

## Security

- SQL values use PostgreSQL placeholders (`$1`, `$2`, ...); user input is never interpolated into SQL text.
- Only published records are returned.
- The function requires a restricted database account with read-only access to the tables it needs.
- Database credentials must be configured as function environment variables, not included in the code.
- Internal database error details are written to server logs and are not returned to the client.

## Local checks

Run the pure query-builder tests with:

```powershell
npm test
```

The tests do not require a live database. End-to-end testing requires a configured CloudBase PostgreSQL database.
