# Neon + Cloudflare Workers 後端設定

## 架構

微信小程式 → Cloudflare Worker → Neon PostgreSQL。

- Neon 保存 PostgreSQL 資料。
- Cloudflare Worker 提供 HTTPS API。
- Worker 使用 `@neondatabase/serverless` 的 HTTP driver 查詢 Neon。
- 資料庫連線字串只放在 Worker secret 或本機被 Git 忽略的 `.dev.vars`。

目前 API 專案位於 `workers/api`。

## 免費方案與帳戶注意事項

截至 2026-12-21，Neon Free 官方頁列出免費使用、無需信用卡，以及每個專案 100 CU-hours／月、1 GB 儲存和 5 GB egress。超出免費計算額度時，專案可能暫停計算資源直至下一個計費週期；因此開發時要留意使用量，不要把免費方案當成無限資源。

Cloudflare Workers Free 預設可用；官方定價頁列出每天 100,000 次 Worker 請求，Hyperdrive 免費方案每天 100,000 次資料庫查詢。本專案第一版使用 Neon serverless HTTP driver，不依賴 Hyperdrive。

帳戶使用必須遵守平台條款：
- Neon 條款要求未滿 18 歲使用者取得家長或法定監護人許可。
- Cloudflare 於 2026 年更新服務年齡門檻為 16 歲，仍受當地法律約束。
- 不可填寫虛假出生日期或繞過驗證；建立帳戶前應由家長／監護人一起確認適用條款與責任。

## 建立 Neon 專案

1. 開啟 Neon 官方網站並登入。
2. 新建一個開發專案，例如 `macauguide-dev`。
3. 選擇可用且距離目標使用者較近的區域；若沒有香港／澳門近端選項，選擇亞洲可用區並在部署後實測延遲。
4. 建立後，在 Dashboard 的 SQL Editor 執行：
   - `database/schema.sql`
   - `database/seed-categories.sql`
5. 從 Connect／Connection Details 複製 connection string。此字串包含密碼，視同秘密，不要提交到 Git。

## Cloudflare Worker 開發

在 `workers/api`：

```powershell
npm.cmd install
npm.cmd test
```

建立本機 `.dev.vars`：

```dotenv
DATABASE_URL=貼上Neon連線字串
```

此檔已加入根目錄 `.gitignore`。不要把 connection string 寫進 Worker 原始碼、Mini Program 或截圖。

本機啟動：

```powershell
npm.cmd run dev
```

Wrangler 會提供本機 URL，常見為 `http://localhost:8787`。可以測試：

```text
GET /health
GET /api/v1/places?audience=tourist
GET /api/v1/places?audience=resident&q=圖書館
```

## 部署 Worker

在 Cloudflare 帳戶符合平台條款且已完成授權後：

```powershell
npx wrangler login
npx wrangler secret put DATABASE_URL
npx wrangler deploy
```

`secret put` 會提示輸入 Neon connection string；不要把字串貼在指令本身或聊天紀錄。部署後先驗證 `/health`，再測試列表 API。

## 微信小程式接入前

正式環境要把 Worker HTTPS 網址加入微信小程式的 request 合法域名。微信平台可能要求使用符合條件的已備案域名；`workers.dev` URL 不應假設一定能直接作正式小程式 request 域名。

在確認微信開發者平台要求及實際域名可用前，前端繼續使用本地示範資料。可先在開發者工具用本機 Worker 作 API 單元測試，但本機測試不代表真機或正式版已可連接。

## 目前尚未完成

- 尚未建立 Neon 帳戶／資料庫。
- 尚未執行 SQL schema 或 seed。
- 尚未建立 Cloudflare Worker 帳戶及部署。
- 尚未配置 DATABASE_URL。
- 尚未設定微信合法 request 域名。
- 小程式尚未改為讀取 API；保留示範資料直到端到端測試成功。
