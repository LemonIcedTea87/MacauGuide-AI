# MacauGuide AI

An AI-powered information platform for Macau residents and visitors.

## Technology Stack

- WeChat Mini Program (native JavaScript / WXML / WXSS)
- Cloudflare Workers (API + Workers AI)
- Neon PostgreSQL (database)
- Open-Source IoT Hardware (`ESP32` + `DHT22` + `HC-SR04` + `SSD1306 OLED` + `RGB LED` + `NTAG215` NFC Azulejo cards)
- Node.js tooling

## Current Features

- Tourist and resident modes
- Cloud API client (`miniprogram/config/api.js`, `miniprogram/services/api.js`, `miniprogram/services/places.js`) connected to the deployed Cloudflare Worker API
- **Trilingual Support (`繁體中文 / English / Português`)**: instant one-tap language switching (`繁 / EN / PT`) persisted across all 7 Mini Program pages, tab bar, live opening-hour badges, hardware telemetry, Worker API (`?lang=zh|en|pt`), Grounded AI answers, and all 51 verified Neon records
- Macau Azulejo & Editorial UI design with **Light & Night Dark Mode** (`☾ 夜間 / ☀ 日間` instant toggle + system darkmode support), persistent bottom tab bar (`miniprogram/components/tab-bar/`), and cross-tab tourist/resident mode sync
- Home (pull-to-refresh, quick-ask AI shortcuts, one-tap card favorites, IoT hardware hub entry), Search, Detail (real on-site photo preview, live Macau UTC+8 opening status, collapsible weekly hours, live ESP32 sensor telemetry card with remote LED locate, one-tap copy address & official source URLs, and community outdated-info reporting via `POST /api/v1/reports`), Hardware Hub (`pages/hardware`: Android NFC NTAG215 tap-to-open, BLE `MG-NODE-*` nearby discovery, cloud sensor nodes & remote locate), multi-turn Grounded AI chat (with live telemetry grounding and collapsible citations), full-screen interactive Map (WGS84 → GCJ-02 conversion for WeChat `<map>`), and Favorites pages
- Grounded AI smart search (`POST /api/v1/ai/search`) powered by Cloudflare Workers AI (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`) strictly grounded in verified Neon records and live hardware telemetry, returning official source citations and refusing to fabricate when data is insufficient or sensors are offline
- Open-source IoT hardware integration (`hardware/esp32-node/`, `docs/HARDWARE_GUIDE.md`, `scripts/provision-device.mjs`, `scripts/simulate-esp32.mjs`) with per-device SHA-256 `X-Device-Key` authentication (`POST /api/v1/telemetry`, `GET /api/v1/devices`, `GET /api/v1/devices/:deviceId/state`, `POST /api/v1/devices/:deviceId/locate`)
- Per-IP sliding-window rate limiting on API endpoints (`120/min` places, `20/min` AI search)
- Keyword, category, and area filtering across Macao Peninsula, Taipa, and Coloane with result count and reset filters

> All published place records in Neon are backed by verifiable Macau SAR official sources (`data/verified-places.json`), with per-field verification status and check dates. Unverified fields (such as unconfirmed facilities or coordinates) remain empty/unknown rather than being fabricated. Demo fallback is retained strictly for offline/empty-database preview and is explicitly labeled.

## Data Foundation

- PostgreSQL schema: `database/schema.sql`
- Initial category, district, and facility seeds: `database/seed-categories.sql`, `database/seed-districts.sql`, `database/seed-facility-types.sql`
- Verified initial Macau places dataset: `data/verified-places.json`
- Automated validation, migration, import & report review scripts: `scripts/validate-places-data.mjs`, `scripts/run-migration.mjs`, `scripts/import-places.mjs`, `scripts/manage-reports.mjs`
- Data model, launch checklist, and handoff docs: `docs/data-model.md`, `docs/LAUNCH_CHECKLIST.md`, `docs/ANTIGRAVITY_HANDOFF.md`

## Backend Foundation

- Cloudflare Worker API: `workers/api/`
- Neon + Cloudflare setup guide: `docs/neon-cloudflare-setup.md`

The Neon PostgreSQL schema (`database/schema.sql`), migrations, seeds, and **51 officially verified Macau places** (`data/verified-places.json`: covering all **8 categories** and all **4 districts** — Macao Peninsula, Taipa, Cotai, and Coloane — with 21 official/open-data sources including DSCC Macao Online Map `webmap.gis.gov.mo`, 189 field-level source citations, 357 opening-hour records, and 51/51 CC/public-domain Wikimedia on-site photos and WGS84 coordinates) are live on the `production` branch. The Cloudflare Worker API is deployed to Cloudflare Workers (`https://macauguide-api.oitmewpro87yt.workers.dev`), connected to Neon via Cloudflare Hyperdrive, and verified end-to-end on `/health`, `/api/v1/places`, `/api/v1/places/:placeId`, `/api/v1/ai/search`, `/api/v1/reports`, and hardware telemetry endpoints.

## Project Status

Active Development — Full end-to-end MVP live across WeChat Mini Program (Home, Search, Detail, Grounded AI Assistant, Map, Favorites), Cloudflare Workers + Hyperdrive + Workers AI, and Neon PostgreSQL with verified official Macau records (next: expand official dataset, WeChat MP production domain allowlisting, custom domain + Cloudflare WAF rules).
