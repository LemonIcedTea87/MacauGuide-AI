# MacauGuide AI — 專案現況與交接快照

> 狀態快照：2026-12-22（Asia/Taipei）
> 所有已開發功能均已合併至 `main` 並部署至 Cloudflare Workers 正式環境與 Neon `production`。開始新工作前請仍先檢查 `git status` 與遠端最新 commit。

## 1. 產品定位與核心原則

MacauGuide AI 是面向澳門旅客及居民的微信小程序資訊平台，核心差異化為**基於可追溯、經官方來源核實的結構化澳門地點資料提供搜尋、地圖探索與 Grounded AI 問答**：

- 每筆已發佈地點均須具官方來源、欄位證據（`place_field_sources`）與核實日期；未核實項目不可設為 `published`。
- 缺乏來源證據的欄位（如未核實之設施或精確座標）一律留空／標示未核實，絕不自行補造。
- AI 回答嚴格接地於資料庫已核實紀錄，查無依據時明確拒絕編造。

## 2. 線上正式環境現況

| 層 | 技術 / 資源 | 目前狀態 |
|---|---|---|
| 前端 | 原生微信小程序（澳門葡韻瓷磚風 + 日間／黑暗模式 + 繁／EN／PT 三語即時切換） | 7 頁全串通：首頁、進階搜尋、地點詳情、AI 助手、全螢幕地圖、我的收藏、智慧硬體與 NFC 導覽 + 共用底部 `<tab-bar>` |
| 硬體 | 開源 ESP32 智慧感知盒 ＋ NTAG215 葡磚 NFC 卡 | 完整 Arduino 韌體（`hardware/esp32-node/`）+ 本機模擬器（`scripts/simulate-esp32.mjs`）+ 5V 低壓安全規格（`docs/HARDWARE_GUIDE.md`） |
| API | Cloudflare Workers（`macauguide-api`） | 已部署：`https://macauguide-api.oitmewpro87yt.workers.dev` |
| AI 推論 | Cloudflare Workers AI（`env.AI`） | `@cf/meta/llama-3.3-70b-instruct-fp8-fast`，支援多輪追問上下文與澳門即時時間（UTC+8）判斷 |
| 資料庫 | Neon PostgreSQL 18（`macauguide-dev` / `production`） | Project `misty-credit-24058733`，Region `aws-ap-southeast-1`，Database `neondb` |
| 連線池 | Cloudflare Hyperdrive（`macauguide-prod-db`） | ID：`b34a697670d24ff098e22d4aacff793a`（使用 `macauguide_api_reader` 與 Neon unpooled endpoint） |

### 已上線 API 端點

- `GET /health`：資料庫連線健康檢查。
- `GET /api/v1/places`：支援 `audience`（`tourist` / `resident` / `all`）、`q`、`categoryId`、`districtId`、`limit`、`offset`。
- `GET /api/v1/places/:placeId`：單一已發佈地點完整詳情（含 `imageUrl`、`imageCredit`、`openingHours`、`facilities`、`fieldSources`、`liveTelemetry`）。
- `POST /api/v1/ai/search`：Grounded AI 問答，支援多輪 `history`、澳門即時開放判斷、現場硬體感測數據接地、回答對齊地點過濾、來源引用與無依據拒答。
- `POST /api/v1/reports`：社群勘誤／過時資料回報（寫入 `place_reports`，限流 5 次 / 5 分鐘）。
- `POST /api/v1/telemetry`：ESP32 現場溫濕度與人流上報（獨立裝置 `X-Device-Key` SHA-256 驗證）。
- `GET /api/v1/devices`：列出所有啟用中硬體節點與最新感測數據（超過 15 分鐘自動標示離線）。
- `GET /api/v1/devices/:deviceId/state`：供 ESP32 輪詢同步澳門即時開放狀態、OLED 資訊與 RGB LED 燈號。
- `POST /api/v1/devices/:deviceId/locate`：從小程式遠端觸發現場 ESP32 藍燈閃爍定位 20 秒。

### Neon 資料庫現況（11 張資料表）

1. `categories`（8 個分類，全覆蓋）
2. `districts`（4 個分區：澳門半島、氹仔、路氹城、路環，全覆蓋）
3. `data_sources`（21 個官方／公開來源，含地圖繪製暨地籍局 `webmap.gis.gov.mo`）
4. `places`（**51 筆已核實已發佈地點**：涵蓋全 8 大分類與 4 個分區；51/51 筆 Wikimedia 實地相片、51/51 筆 WGS84 座標）
5. `place_field_sources`（189 筆欄位來源證據）
6. `facility_types`（8 種設施字典）
7. `place_facilities`（5 筆已核實設施）
8. `place_opening_hours`（357 筆每週開放時間，含跨日口岸時段）
9. `place_reports`（社群勘誤回報表）
10. `place_devices`（開源硬體節點註冊表，僅存 SHA-256 `token_hash` 與 `led_override`）
11. `place_telemetry`（硬體溫濕度／人流遙測紀錄，區分 `hardware` 與 `simulator`）

### 角色權限隔離

- `macauguide_api_reader`（Hyperdrive 使用）：對所有核心官方地點資料表僅有 `SELECT` 權限；僅對 `place_reports`、`place_telemetry` 擁有 append-only `INSERT` 權限，並對 `place_devices` 僅限更新 `last_seen_at`、`led_override`、`led_override_until`。
- 舊角色 `macauguide_api` 具過高權限，請勿使用。

## 3. 常用開發與維運指令

```powershell
# 驗證官方地點資料與規則
node scripts/validate-places-data.mjs

# 冪等匯入更新後的資料（先 dry-run，加 --apply 寫入 Neon）
node scripts/import-places.mjs
node scripts/import-places.mjs --apply

# 執行累加 SQL migration
node scripts/run-migration.mjs database/migrations/<file>.sql

# 查看與處理使用者勘誤回報
node scripts/manage-reports.mjs list pending
node scripts/manage-reports.mjs list all
node scripts/manage-reports.mjs set <report_id> resolved

# 註冊與模擬 ESP32 硬體節點
node scripts/provision-device.mjs
node scripts/simulate-esp32.mjs --once

# 全套自動化測試（53 項）
npm.cmd --prefix workers/api test
node --test scripts/test-data-pipeline.mjs scripts/test-miniprogram-services.mjs

# 部署 Cloudflare Worker
npm.cmd --prefix workers/api run build
npm.cmd --prefix workers/api run deploy
```

## 4. 安全與 Secrets 注意事項

- 切勿提交或貼出 `.env.local`、`.neon`、`workers/api/.dev.vars`、資料庫連線字串或任何 API token。
- 根目錄 `.gitignore` 已忽略 `.env.*`、`.neon`、`.agents/`、`skills-lock.json`、`workers/**/worker-configuration.d.ts` 與 `workers/**/.dev.vars*`。
- 本機未追蹤的舊 `cloudfunctions/getPlaces/` 依專案負責人指示保留於本機，未納入版控。

## 5. 正式上架待辦

詳見 [docs/LAUNCH_CHECKLIST.md](./LAUNCH_CHECKLIST.md)（微信公眾平台合法域名、隱私保護指引、自訂網域與 Cloudflare WAF 全域限流）。
