# Neon + Cloudflare Workers 後端設定

## 已建立的 Neon 專案

本專案使用現有 Neon 專案，不要另建重複專案：

- Organization：`org-raspy-snow-35707454`
- Project：`misty-credit-24058733`（`macauguide-dev`）
- Region：`aws-ap-southeast-1`（Singapore）
- Default branch：`production`
- PostgreSQL：18

## 1. 在 repository root 執行 Neon CLI

Windows PowerShell：

```powershell
npm.cmd install -g neon@latest
neon.cmd --version

neon.cmd init -y --org-id org-raspy-snow-35707454 --project-id misty-credit-24058733 --branch production --services postgres
neon.cmd deploy
```

> Windows PowerShell 可能會因 execution policy 阻擋 `neon.ps1`，建議使用 `neon.cmd`。

若全域安裝失敗，使用 `npx.cmd neon@latest` 代替 `neon.cmd` 執行命令。若 CLI 開啟瀏覽器登入，請完成登入再返回終端機；若登入逾時或失敗，執行 `neon.cmd login` 後重試。

這會連結現有專案、建立 `.neon` 連結資訊和 `neon.ts` 宣告，並在 repository root 拉取 Neon 環境變數。指定 `--services postgres` 只宣告 PostgreSQL；不會啟用 Auth、Data API、Object Storage、Functions 或 AI Gateway。

`neon deploy` 套用 `neon.ts` 設定並拉取 Neon 環境變數，不會部署 Cloudflare Worker，也不會建立 Cloudflare Hyperdrive。

Neon CLI 會將環境變數寫入 repository root 的 `.env.local`（若已有 `.env`，可能使用該檔）。目前根目錄 `.gitignore` 已忽略 `.env` 及 `.env.*`。切勿提交或分享這些檔案。

Neon 常用變數：
- `DATABASE_URL`：pooled URL，一般應用連線可用。
- `DATABASE_URL_UNPOOLED`：direct URL，建立 Cloudflare Hyperdrive 時使用。

## 2. Worker driver 選擇

Neon 官方 Cloudflare Workers 指引建議使用 **node-postgres（`pg`）搭配 Cloudflare Hyperdrive**。Hyperdrive 提供連線池及連線代理，所以 Worker 不另建長時間存活的 pool。本專案每次 request 建立一個 `pg.Client`，查詢後關閉。

Worker connection resolution：
- 預設（正式環境與本機 `wrangler dev`）：`env.HYPERDRIVE.connectionString`（`workers/api/wrangler.jsonc` 已為 `HYPERDRIVE` 設定 `remote: true`）。
- 本機備援（未啟用 Hyperdrive 時）：`env.DATABASE_URL`，由被 gitignore 的 `workers/api/.dev.vars` 提供。

`workers/api/wrangler.jsonc` 已啟用 `nodejs_compat`。

## 3. 本機 build 與測試

在 `workers/api` 目錄執行：

```powershell
npm.cmd install
npm.cmd test
npm.cmd run build
```

因為 `workers/api/wrangler.jsonc` 已設定遠端 `HYPERDRIVE` binding（`remote: true`），執行 `npm.cmd run dev` 時會直接透過 Cloudflare Hyperdrive 連線至 Neon，通常不需要另外建立 `.dev.vars`。

只有在需要繞過 Hyperdrive、直接由本機連線 Neon 時，才在 `workers/api` 建立被 gitignore 的 `.dev.vars`，內容使用 Neon `.env.local` 的連線字串，並暫時停用 Hyperdrive remote 模式：

```dotenv
DATABASE_URL=postgresql://...
```

不要將連線字串貼到聊天或提交 Git。

啟動 Worker：

```powershell
npm.cmd run dev
```

另一個 PowerShell 視窗測試：

```powershell
Invoke-RestMethod http://localhost:8787/health
Invoke-RestMethod "http://localhost:8787/api/v1/places?audience=tourist"
Invoke-RestMethod "http://localhost:8787/api/v1/places?audience=resident&q=%E5%9C%96%E6%9B%B8%E9%A4%A8"
```

`/health` 應回傳 `ok: true` 和 `database: connected`。Place API 在資料表已建立但沒有正式地點資料時，可以回傳 `items: []` 和 `total: 0`。

## 4. Cloudflare Hyperdrive（已建立並設定）

Neon CLI 不會建立 Hyperdrive。本專案已完成 Hyperdrive configuration 建立，並在 `workers/api/wrangler.jsonc` 中綁定為 `HYPERDRIVE`（使用 Neon 的 direct / unpooled connection string，因為 Hyperdrive 自己負責 pooling）：

```jsonc
"hyperdrive": [
  {
    "binding": "HYPERDRIVE",
    "id": "b34a697670d24ff098e22d4aacff793a",
    "remote": true
  }
]
```

> 正式部署前請在 Cloudflare Dashboard 確認該 Hyperdrive configuration 使用唯讀角色 `macauguide_api_reader`（不要使用具過高權限的舊角色 `macauguide_api`），且連線指向 Neon `production` 的 direct / unpooled endpoint。

本專案目前使用 Wrangler 4.176。這裡的 `remote: true` 是 **本機開發時的 remote binding**：Worker 程式仍在本機執行，但 `HYPERDRIVE` 會連到 Cloudflare 上已建立的 Hyperdrive configuration。這和 `wrangler dev --remote` 不同；後者會把整個 Worker 放到 Cloudflare 的 remote preview 環境執行。

本機測試請在 `workers/api` 執行：

```powershell
npm.cmd run dev
```

然後測試 `http://localhost:8787/health` 和 `/api/v1/places`。若需要直接連 Neon 而不經 Hyperdrive，才使用本機 `.dev.vars` 的 `DATABASE_URL`，並移除/停用該 binding 的 remote 模式。

不要把 connection string 放進 `wrangler.jsonc`。正式環境使用 Hyperdrive binding，不要把 `DATABASE_URL` 當成公開 Worker variable。

部署前執行：

```powershell
npm.cmd run cf-typegen
npm.cmd run build
npx.cmd wrangler whoami
```

確認帳號及部署環境無誤後，才執行 `npm.cmd run deploy`。部署後，測試公開 Worker URL 的 `/health` 及 `/api/v1/places`。

## 目前進度（已完成）

- 已在本機 repository root 完成 Neon CLI `init` / `deploy`（連結既有專案並拉取本機 `.env.local`）。
- `database/schema.sql`（8 張資料表）與 `database/seed-categories.sql`（8 個分類）已套用至 Neon `production` branch 並驗證。
- 已建立唯讀資料庫角色 `macauguide_api_reader` 並驗證權限。
- 已建立並驗證 Cloudflare Hyperdrive configuration（`b34a697670d24ff098e22d4aacff793a`，使用 `macauguide_api_reader` 與 Neon direct / unpooled endpoint），並在 `workers/api/wrangler.jsonc` 設定 `remote: true`。
- 已完成 `workers/api` 單元測試、dry-run build，並部署至 Cloudflare Workers（`https://macauguide-api.oitmewpro87yt.workers.dev`），已通過公開 HTTPS `/health`、`/api/v1/places` 與 `/api/v1/places/:placeId` 端到端實測。
- 微信小程序已新增共用 API Client（`miniprogram/config/api.js`、`miniprogram/services/api.js`、`miniprogram/services/places.js`），首頁、搜尋頁與詳情頁已改為串接 Worker API，並具備 loading、空結果、網路錯誤／重試及清楚標示的示範資料 fallback 狀態。

## 尚未完成

- 在微信開發者工具實測小程序頁面，並於微信公眾平台後台將正式 HTTPS API 網域加入 `request` 合法網域。
- 公開上線前補強 rate limiting、自訂網域與 CORS 策略。
- 真實澳門地點資料尚未匯入（目前 `places` 為 0 筆）。
