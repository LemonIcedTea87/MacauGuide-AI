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

## Installation & Build Guide（安裝與編譯說明）

### 1. 環境需求（Prerequisites）

- **Node.js**：v18 或以上（含 `npm`）
- **Git**
- **微信開發者工具**（標準版或教育版，建議基礎庫 `3.18.3` 或以上）
- **（選配）Cloudflare Wrangler CLI**：已收錄於 `workers/api` 開發依賴，部署 Worker 時使用
- **（選配）Arduino IDE 2.x**：僅編譯與燒錄 ESP32 開源硬體感測節點時需要

---

### 2. 下載專案與安裝依賴

```bash
git clone https://github.com/LemonIcedTea87/MacauGuide-AI.git
cd MacauGuide-AI

# 安裝根目錄資料腳本依賴
npm install

# 安裝 Cloudflare Worker API 依賴
npm --prefix workers/api install
```

---

### 3. 微信小程序編譯與運行

小程序已預先連接至線上 Cloudflare Worker API（`miniprogram/config/api.js`），安裝後可直接開啟預覽，不需本機架設資料庫。

#### 方式 A：一般本機開發（微信開發者工具）

1. 開啟微信開發者工具 → 點擊 **「導入項目」**。
2. 專案目錄選擇本倉庫根目錄（`MacauGuide-AI/`），工具會依 `project.config.json` 自動識別 `miniprogram/`。
3. 填入你的測試號或小程序 AppID 後點擊編譯即可預覽。
   - 若開發期間尚未於微信公眾平台設定合法域名，請在右側 **「詳情 → 本地設置」** 勾選 **「不校驗合法域名」**；正式發佈前需將 `https://macauguide-api.oitmewpro87yt.workers.dev`（或自訂網域）加入 `request` 合法域名。

#### 方式 B：匯入微信教育版「在線項目（雲存儲項目）」

因根目錄包含 `workers/` 與 `node_modules/`（超過 200 MB），請先執行一鍵乾淨匯出腳本，產出僅約 **283 KB（49 個檔案）**、且完全不含後端依賴與機密設定檔的小程序目錄：

```bash
npm run export:miniprogram
```

執行後會生成 `dist/miniprogram-export/`（該目錄已列於 `.gitignore`，不會重複提交至 Git）：
1. 在微信開發者工具（教育版）的 **「本地項目」** 匯入 `dist/miniprogram-export/` 並編譯確認一次。
2. 切到 **「在線項目」** → 點擊 **「導入 → 從本地項目導入」** → 選擇 **`MacauGuide-AI-Export`** 即可成功上傳。
3. 每次更新 `miniprogram/` 程式碼後，重新執行 `npm run export:miniprogram` 即可同步匯出目錄。

---

### 4. Cloudflare Worker API 編譯、測試與部署

```bash
# 執行 Worker API 單元測試（39 項測試）
npm --prefix workers/api test

# 乾跑編譯檢查（確認打包與設定無誤，不會上傳）
npm --prefix workers/api run build

# 本機啟動開發伺服器（需先設定 workers/api/.dev.vars，參考 .dev.vars.example）
npm --prefix workers/api run dev

# 部署至 Cloudflare Workers 正式環境（需先完成 wrangler login）
npm --prefix workers/api run deploy
```

---

### 5. 資料驗證、自動化測試與 Neon 資料庫工具

```bash
# 驗證 51 個官方核實地點 JSON 結構與中／英／葡欄位完整性
node scripts/validate-places-data.mjs

# 執行資料管線與小程序服務測試（19 項測試）
node --test scripts/test-data-pipeline.mjs scripts/test-miniprogram-services.mjs
```

如需在本機執行資料庫遷移或匯入 Neon PostgreSQL，請先在根目錄建立 `.env.local`（已被 `.gitignore` 忽略，**切勿提交**）並填入 **Direct（非 `-pooler`）** 連線字串：

```env
DATABASE_URL=postgresql://<role>:<password>@<neon-direct-host>/neondb?sslmode=require
```

常用資料庫維護指令：

```bash
# 執行指定 SQL 遷移檔
node scripts/run-migration.mjs database/migrations/005_add_i18n_fields.sql

# 將已驗證的官方地點資料安全匯入（UPSERT）至 Neon
node scripts/import-places.mjs --apply

# 查看並審核用戶提交的資料勘誤回報
node scripts/manage-reports.mjs list
```

---

### 6. ESP32 開源硬體韌體編譯與燒錄（選配）

1. 複製 `hardware/esp32-node/secrets.example.h` 為 `hardware/esp32-node/secrets.h`（已被 `.gitignore` 忽略），填入 Wi-Fi SSID／密碼、Worker API 網址與 `DEVICE_KEY`（可用 `node scripts/provision-device.mjs` 註冊裝置）。
2. 以 Arduino IDE 開啟 `hardware/esp32-node/macauguide_node.ino`，選擇開發板 **`ESP32 Dev Module`**，安裝 `DHT sensor library`、`Adafruit SSD1306`、`Adafruit GFX` 與 `ArduinoJson` 後即可編譯並燒錄。
3. 未接實體開發板時，亦可使用 `node scripts/simulate-esp32.mjs` 模擬上傳即時溫濕度與人流遙測數據。
4. 完整接線圖、NFC 寫卡與藍牙規範請參閱 `hardware/esp32-node/README.md` 與 `docs/HARDWARE_GUIDE.md`。

---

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
