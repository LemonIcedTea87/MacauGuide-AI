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
- Local demo place list and detail pages
- Dedicated search results page
- Keyword, category, and area filtering
- Result count, reset filters, and empty state

> The current place records are prototype data. They are not presented as verified official information.

## Data Foundation

- PostgreSQL schema: `database/schema.sql`
- Initial category seed: `database/seed-categories.sql`
- Data model and source-verification rules: `docs/data-model.md`

## Backend Foundation

- Cloudflare Worker API: `workers/api/`
- Neon + Cloudflare setup guide: `docs/neon-cloudflare-setup.md`

The Neon PostgreSQL schema (`database/schema.sql`) and initial category seed (`database/seed-categories.sql`) have been applied and verified on the `production` branch (0 real place records imported so far). The Cloudflare Worker API is deployed to Cloudflare Workers (`https://macauguide-api.oitmewpro87yt.workers.dev`), connected to Neon via Cloudflare Hyperdrive, and verified end-to-end on `/health` and `/api/v1/places`. The Mini Program continues to use local demo data until frontend API integration and real place data import are completed.

## Project Status

Development — frontend prototype (local demo data), Neon PostgreSQL schema & category seed applied, and Cloudflare Worker API deployed and verified via Hyperdrive (pending frontend API integration and real place data import).
