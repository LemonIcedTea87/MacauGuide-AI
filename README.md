# MacauGuide AI

An AI-powered information platform for Macau residents and visitors.

## Technology Stack

- WeChat Mini Program (native JavaScript / WXML / WXSS)
- Cloudflare Workers (API)
- Neon PostgreSQL (database)
- Node.js tooling
- LLM API (planned)

## Current Features

- Tourist and resident modes
- Cloud API client (`miniprogram/config/api.js`, `miniprogram/services/api.js`, `miniprogram/services/places.js`) connected to the deployed Cloudflare Worker API
- Home, search results, and place detail pages with loading, empty, network-error/retry, and clearly labeled demo-fallback states
- Keyword, category, and area filtering with result count and reset filters

> While the Neon `places` table currently contains 0 imported real records, the Mini Program transparently falls back to clearly labeled prototype demo data (`示範資料`). Demo records are never presented as verified official information.

## Data Foundation

- PostgreSQL schema: `database/schema.sql`
- Initial category seed: `database/seed-categories.sql`
- Data model and source-verification rules: `docs/data-model.md`

## Backend Foundation

- Cloudflare Worker API: `workers/api/`
- Neon + Cloudflare setup guide: `docs/neon-cloudflare-setup.md`

The Neon PostgreSQL schema (`database/schema.sql`) and initial category seed (`database/seed-categories.sql`) have been applied and verified on the `production` branch (0 real place records imported so far). The Cloudflare Worker API is deployed to Cloudflare Workers (`https://macauguide-api.oitmewpro87yt.workers.dev`), connected to Neon via Cloudflare Hyperdrive, and verified end-to-end on `/health`, `/api/v1/places`, and `/api/v1/places/:placeId`. The Mini Program now calls the Worker API with explicit demo-data fallback until verified real Macau place records are imported.

## Project Status

Development — Neon PostgreSQL schema & category seed applied, Cloudflare Worker API (list + detail endpoints) deployed and verified via Hyperdrive, and WeChat Mini Program connected to the API with explicit demo fallback (pending WeChat DevTools testing, request domain allowlisting, and real verified place data import).
