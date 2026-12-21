# MacauGuide AI

An AI-powered information platform for Macau residents and visitors.

## Technology Stack

- WeChat Mini Program (native JavaScript / WXML / WXSS)
- Cloudflare Workers (API + Workers AI)
- Neon PostgreSQL (database)
- Node.js tooling

## Current Features

- Tourist and resident modes
- Cloud API client (`miniprogram/config/api.js`, `miniprogram/services/api.js`, `miniprogram/services/places.js`) connected to the deployed Cloudflare Worker API
- Home, search results, place detail, and grounded AI assistant pages with loading, empty, network-error/retry, and clearly labeled demo-fallback states
- Grounded AI smart search (`POST /api/v1/ai/search`) powered by Cloudflare Workers AI (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`) strictly grounded in verified Neon records, returning official source citations and refusing to fabricate when data is insufficient
- Keyword, category, and area filtering with result count and reset filters

> All published place records in Neon are backed by verifiable Macau SAR official sources (`data/verified-places.json`), with per-field verification status and check dates. Unverified fields (such as unconfirmed facilities or coordinates) remain empty/unknown rather than being fabricated. Demo fallback is retained strictly for offline/empty-database preview and is explicitly labeled.

## Data Foundation

- PostgreSQL schema: `database/schema.sql`
- Initial category, district, and facility seeds: `database/seed-categories.sql`, `database/seed-districts.sql`, `database/seed-facility-types.sql`
- Verified initial Macau places dataset: `data/verified-places.json`
- Automated validation & idempotent importer: `scripts/validate-places-data.mjs`, `scripts/import-places.mjs`
- Data model and source-verification rules: `docs/data-model.md`

## Backend Foundation

- Cloudflare Worker API: `workers/api/`
- Neon + Cloudflare setup guide: `docs/neon-cloudflare-setup.md`

The Neon PostgreSQL schema (`database/schema.sql`), seeds, and initial 6 officially verified Macau places (`data/verified-places.json`: 3 tourist, 3 resident, 5 official Macau SAR government sources, 16 field-level source citations) are live on the `production` branch. The Cloudflare Worker API is deployed to Cloudflare Workers (`https://macauguide-api.oitmewpro87yt.workers.dev`), connected to Neon via Cloudflare Hyperdrive, and verified end-to-end on `/health`, `/api/v1/places`, and `/api/v1/places/:placeId`.

## Project Status

Development — Neon PostgreSQL live with initial verified Macau places, Cloudflare Worker API (list + detail + grounded AI search endpoints) deployed via Hyperdrive & Workers AI, and WeChat Mini Program connected end-to-end (next: expand verified official dataset, map/favorites features, WeChat MP request domain allowlisting, and production rate limiting).
