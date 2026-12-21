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
| 前端 | 原生微信小程序（澳門葡韻瓷磚風 + 日間／黑暗模式） | 6 頁全串通：首頁、進階搜尋、地點詳情、AI 助手、全螢幕地圖、我的收藏 + 共用底部 `<tab-bar>` |
| API | Cloudflare Workers（`macauguide-api`） | 已部署：`https://macauguide-api.oitmewpro87yt.workers.dev` |
| AI 推論 | Cloudflare Workers AI（`env.AI`） | `@cf/meta/llama-3.3-70b-instruct-fp8-fast`，支援多輪追問上下文與澳門即時時間（UTC+8）判斷 |
| 資料庫 | Neon PostgreSQL 18（`macauguide-dev` / `production`） | Project `misty-credit-24058733`，Region `aws-ap-southeast-1`，Database `neondb` |
| 連線池 | Cloudflare Hyperdrive（`macauguide-prod-db`） | ID：`b34a697670d24ff098e22d4aacff793a`（使用 `macauguide_api_reader` 與 Neon unpooled endpoint） |

### 已上線 API 端點

- `GET /health`：資料庫連線健康檢查。
- `GET /api/v1/places`：支援 `audience`（`tourist` / `resident` / `all`）、`q`、`categoryId`、`districtId`、`limit`、`offset`。
- `GET /api/v1/places/:placeId`：單一已發佈地點完整詳情（含 `imageUrl`、`imageCredit`、`openingHours`、`facilities`、`fieldSources`）。
- `POST /api/v1/ai/search`：Grounded AI 問答，支援多輪 `history`、澳門即時開放判斷、回答對齊地點過濾、來源引用與無依據拒答。
- `POST /api/v1/reports`：社群勘誤／過時資料回報（寫入 `place_reports`，限流 5 次 / 5 分鐘）。

### Neon 資料庫現況（9 張資料表）

1. `categories`（8 個分類，全覆蓋）
2. `districts`（4 個分區：澳門半島、氹仔、路氹城、路環，全覆蓋）
3. `data_sources`（12 個官方／公開來源）
4. `places`（**18 筆已核實已發佈地點**：旅客 8、居民 10；18 筆 Wikimedia 實地相片、15 筆 WGS84 座標）
5. `place_field_sources`（54 筆欄位來源證據）
6. `facility_types`（8 種設施字典）
7. `place_facilities`（2 筆已核實設施）
8. `place_opening_hours`（126 筆每週開放時間，含跨日口岸時段）
9. `place_reports`（社群勘誤回報表）

### 角色權限隔離

- `macauguide_api_reader`（Hyperdrive 使用）：對所有核心資料表僅有 `SELECT` 權限，僅對 `place_reports` 擁有 append-only `INSERT` 權限（無 `UPDATE`/`DELETE`）。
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

# 全套自動化測試（45 項）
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
