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

The Worker code and SQL are prepared for review. They have not yet been deployed or connected to a live Neon database. The Mini Program continues to use local demo data until the cloud API passes end-to-end testing.

## Project Status

Development — frontend prototype, PostgreSQL data model, and first Worker API prototype.
