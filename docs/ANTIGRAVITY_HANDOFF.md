# MacauGuide AI — Antigravity 專案交接文件

> 狀態快照：2026-12-21（Asia/Taipei）
> 本文件記錄目前已知實況。開始工作前請重新檢查 GitHub 分支、PR 和本機工作目錄；本文件不取代即時檢查。

## 0. 給 Antigravity 的第一步

請先完整閱讀本文件，再檢查 README.md、docs/data-model.md、docs/neon-cloudflare-setup.md、database/schema.sql、workers/api/README.md、workers/api/wrangler.jsonc 及 workers/api/src/。

**部分既有文件尚未跟上實際部署進度。若文件仍聲稱 schema 尚未匯入、Neon 尚未連線或 Worker 尚未連線，請以本文件所記錄的最新實測為準，並在後續工作中修正文檔。** 不要在未檢查現況前重建 Neon project、重複執行 schema migration 或建立第二個 Neon project。

本專案由學生獨立開發。請採取小步、可驗證、容易回滾的方式；每次修改前先檢查 Git status 和現有差異，保留使用者本機未提交檔案。

## 1. 專案目的與產品定位

MacauGuide AI 是面向澳門旅客及居民的資訊平台，以微信小程序為主要交付形式。

核心目標：
- 以旅客及居民兩種使用情境整理澳門地點資料。
- 支援關鍵字、分類、地區搜尋及地點詳情。
- 後續加入地圖和自然語言 AI 搜尋。
- 對重要資料保留來源、核實狀態及核實日期，避免把未核實內容說成事實。

主要差異化方向不是單純聊天機械人，而是**基於可追溯、經核實的結構化澳門地點資料提供搜尋和回答**。沒有來源支持的開放時間、設施、地址或交通資訊應顯示為未知／待核實，不可自行補造。

## 2. 技術架構

| 層 | 技術 | 目前用途 |
|---|---|---|
| 前端 | 原生微信小程序 JavaScript / WXML / WXSS | 首頁、搜尋結果、地點詳情；目前仍使用本地 demo data |
| API | Cloudflare Workers | JSON API |
| PostgreSQL | Neon PostgreSQL 18 | 地點、分類、來源證據及設施等資料 |
| DB driver | pg（node-postgres） | Worker 執行 PostgreSQL 查詢 |
| 連線池 | Cloudflare Hyperdrive | Worker 到 Neon 的連線代理及 pooling |
| AI | 尚未接入 | 未來自然語言搜尋／回答，不可假設已實作 |

預期資料流：

    WeChat Mini Program
            |
            | HTTPS requests
            v
    Cloudflare Worker API
            |
            | HYPERDRIVE binding
            v
    Cloudflare Hyperdrive
            |
            v
    Neon PostgreSQL (production)

Worker 本機開發時由 Wrangler 執行；Hyperdrive binding 設為 remote，讓本機 Worker 使用 Cloudflare 上的 Hyperdrive。這不等於使用 wrangler dev --remote 把整個 Worker 放上 Remote Preview。

## 3. Repository 與 Git 狀態

- Repository：LemonIcedTea87/MacauGuide-AI
- 本機路徑：C:\Users\abc\source\MacauGuide-AI
- 主要分支：main
- 目前後端整合分支：feature/neon-cloudflare-worker
- PR #5：feat: migrate backend prototype to Neon and Cloudflare Workers
  - https://github.com/LemonIcedTea87/MacauGuide-AI/pull/5
  - 最近檢查時仍為 Open，尚未合併。
  - PR 描述仍是早期版本，包含「未建立 Neon／未連線資料庫」等過時敘述；不要把 PR body 當成最新狀態。
- PR #4 CloudBase Function：已關閉，因改用 Neon + Cloudflare Workers 而被 PR #5 取代。
- PR #1、#2、#3：已合併。

不要直接合併 PR #5。先檢查完整 diff、測試、部署設定及文件一致性，再由專案負責人決定。

## 4. Neon 資料庫：現況已確認

使用既有 Neon project，不要另建重複 project。

| 欄位 | 值 |
|---|---|
| Organization ID | org-raspy-snow-35707454 |
| Project ID | misty-credit-24058733 |
| Project name | macauguide-dev |
| Region | aws-ap-southeast-1（Singapore） |
| PostgreSQL | 18 |
| Default branch | production |
| Production branch ID | br-cold-bread-biw53h4b |
| Database | neondb |

### Schema 與 seed 狀態

**Production schema 已成功套用並驗證**。目前有 8 張資料表：

1. categories
2. districts
3. data_sources
4. places
5. place_field_sources
6. facility_types
7. place_facilities
8. place_opening_hours

database/seed-categories.sql 已執行，8 個分類已存在：
- 旅客：heritage、museum、landmark、shopping
- 居民：library、park、public_service、transport

**目前 places 資料筆數為 0。** 尚未匯入真實澳門地點；API 回傳 items: []、total: 0 是預期結果。

Schema migration 曾先在暫存 branch 檢查，再套用至 production；production 表及分類 seed 均已驗證。不要再無條件重跑 migration，也不要執行 DROP／TRUNCATE 或重置 production branch。

### 資料模型原則

- publication_status：只回傳 published 地點。
- data_status：verified、unverified、outdated。
- place_field_sources：重要欄位需有可追溯來源。
- 座標必須記錄 WGS84 或 GCJ-02，不可猜測或重複轉換。
- 設施狀態 available、not_available、unknown 必須區分；unknown 不可當成 available。
- 開放時間要支援每週規律時間及特定日期例外；未知資料不要自行填入預設時間。
- 「全部」是前端 filter，不是資料庫 category。

詳見 docs/data-model.md 和 database/schema.sql。該文件部分章節仍有舊的「尚未部署」文字，需要後續更新。

## 5. Database role / 權限安全

目前有兩個相關角色，請不要混用：

- macauguide_api：舊角色，曾驗證是 neon_superuser 的成員，帶有過高權限。**不要把它當作 API 的唯讀帳號使用。**
- macauguide_api_reader：以 SQL 建立的專用登入角色，已授予 neondb CONNECT、public USAGE，以及現有資料表 SELECT；並為 neondb_owner 在 public schema 建立的未來資料表設定 default SELECT privileges。

曾透過該角色實際連線查詢，驗證：
- current_user = macauguide_api_reader
- 可連線 neondb
- 可使用 public
- 可 SELECT places
- 不可 CREATE schema objects
- rolsuper / rolcreatedb / rolcreaterole / rolreplication / rolbypassrls 均為 false

Cloudflare Hyperdrive configuration 更新後的測試已成功。建立／更新 Hyperdrive 時預期使用 macauguide_api_reader，但部署前仍應在 Cloudflare Dashboard 核對該 configuration 的 username 確實是此角色；不要輸出、複製或要求使用者分享完整 connection string、密碼或 API key。

## 6. Cloudflare Worker / Hyperdrive 現況

Worker 專案路徑：workers/api/

重要檔案：
- workers/api/src/index.js：Worker entrypoint、connection selection、HTTP handlers。
- workers/api/src/filters.js：query parameter validation。
- workers/api/src/queries.js：parameterized SQL builders。
- workers/api/test/：Node test runner tests。
- workers/api/wrangler.jsonc：Wrangler / Hyperdrive config。
- workers/api/package.json：scripts、pg 和 Wrangler dependencies。

### API

- GET /health：執行 DB connectivity check。
- GET /api/v1/places：依 audience、keyword、category、district、pagination 取得已發佈地點。

支援 query parameters：
- audience：必填，只接受 tourist 或 resident。
- q：選填，最多 100 字元。
- categoryId、districtId：選填，格式限制為小寫英數、底線、連字號。
- limit：預設 20，範圍 1–50。
- offset：預設 0，最大 100000。

SQL 使用 PostgreSQL placeholders，不應把使用者輸入串接進 SQL。查詢會限制為 published places、active categories，並回傳前端使用的名稱、分類、地區、摘要、描述、座標、核實狀態及來源證據摘要。

### Hyperdrive configuration

目前使用的 Hyperdrive Configuration ID：

    b34a697670d24ff098e22d4aacff793a

舊 ID 57b570cc5426444fb0bb60d3638ba9d7 已被新 ID 取代，不要再改回舊 ID。

workers/api/wrangler.jsonc 現在包含：

    {
      "hyperdrive": [
        {
          "binding": "HYPERDRIVE",
          "id": "b34a697670d24ff098e22d4aacff793a",
          "remote": true
        }
      ]
    }

remote: true 讓本機 wrangler dev 使用遠端 Hyperdrive binding。正式部署使用相同的 Hyperdrive binding；不要把 connection string 寫進設定檔。

Worker 的連線選擇：
- 有 env.HYPERDRIVE.connectionString 時使用 Hyperdrive。
- 本機 fallback 才使用 env.DATABASE_URL（來自被 gitignore 的 workers/api/.dev.vars）。

### 已完成的測試（2026-12-21）

- npm.cmd install：成功，0 vulnerabilities。
- npm.cmd test：9 tests passed、0 failed。
- npm.cmd run build：wrangler deploy --dry-run 成功。
- Wrangler build output 已識別 env.HYPERDRIVE，並顯示目前 Hyperdrive ID。
- 本地 wrangler dev + remote Hyperdrive binding 實際 E2E：
  - GET /health → ok: true、database: connected、connection: hyperdrive。
  - GET /api/v1/places?audience=tourist → ok: true、total: 0。
- 曾使用 wrangler dev --remote 測試，但在呼叫 localhost 時收到 Disallowed remote preview request。改用普通 wrangler dev + Hyperdrive 的 remote: true 後成功。

本機測試命令（PowerShell，Windows）：

    cd C:\Users\abc\source\MacauGuide-AI\workers\api
    npm.cmd install
    npm.cmd test
    npm.cmd run build
    npm.cmd run dev

另開 PowerShell 測試：

    Invoke-RestMethod http://localhost:8787/health | ConvertTo-Json -Depth 5
    Invoke-RestMethod "http://localhost:8787/api/v1/places?audience=tourist" | ConvertTo-Json -Depth 8

目前 **Worker 尚未正式部署至 Cloudflare**，沒有已確認的 production Worker URL，也未完成自訂網域／快取／rate limiting 設定。

## 7. 前端現況

微信小程序目錄：miniprogram/

頁面已註冊：
- pages/index/index：首頁，旅客／居民模式切換、搜尋輸入、分類篩選、地點卡片。
- pages/search/search：獨立搜尋結果頁，關鍵字、分類、地區篩選、重設篩選、結果數量及 empty state。
- pages/detail/detail：地點詳情頁。

目前首頁、搜尋頁和詳情頁仍直接從 miniprogram/data/places.js 載入 DEMO_PLACES，沒有接入 Worker API。示範資料不應冒充已核實的官方資料。

目前底部導覽的地圖、AI 助手、收藏功能仍是 placeholder／toast；尚未實作。
AI 搜尋、地圖、收藏、資料管理後台、真實地點匯入均未完成。

前端下一步需：
1. 新增共用 API client（base URL、timeout、錯誤處理）。
2. 將首頁及搜尋頁的 demo filtering 改為呼叫 GET /api/v1/places。
3. 地點詳情頁新增單一地點 API endpoint 或明確設計取得詳情方式（目前 API 只有列表 endpoint，不能假設 detail endpoint 已存在）。
4. 加入 loading、空結果、網路錯誤、重試狀態。
5. 在微信開發者工具測試；部署後再把正式 HTTPS API 網域加入微信小程序 request 合法網域。

不要讓小程序直接連 Neon；所有資料庫存取必須經 Worker API。

## 8. Neon CLI / Agent tooling

已在專案根目錄執行 Neon CLI：
- Neon CLI 已全域安裝（PowerShell execution policy 會阻擋 neon.ps1，請用 neon.cmd）。
- neon.cmd init -y --org-id ... --project-id ... --branch production --services postgres 成功連結既有 project。
- neon.cmd deploy 完成驗證，回報 production branch 與 config 相符，並將 5 個 Neon 變數拉到 root .env.local。
- Neon plugin 已安裝到 Codex、GitHub Copilot CLI、VS Code；Neon skills 亦寫入 Antigravity 及 Gemini CLI 的 user-level skills；Neon MCP config 寫入使用者的 Gemini config。
- 不要把 Neon credentials、root .env.local、.neon 或任何 connection string 放進 Git。

Cloudflare：
- 已在 repository 新增 .vscode/mcp.json，設定 Cloudflare MCP HTTP endpoint：https://mcp.cloudflare.com/mcp。
- 已建議在本機執行 npx.cmd skills add https://github.com/cloudflare/skills，以及在 VS Code MCP 面板啟動 server 並完成 OAuth；使用者尚未在此交接前回報這兩步是否完成。
- Antigravity 請先檢查自己可用的 MCP / skills，不要假設 VS Code 設定自動套用到 Antigravity。

## 9. 本機檔案與 secrets 注意事項

過去一次 git status -sb 曾看到下列本機變更／未追蹤項目：
- 修改：.gitignore
- 未追蹤：cloudfunctions/getPlaces/
- 未追蹤：miniprogram/pages/search/search.json
- 未追蹤：neon.ts
- 未追蹤：root package.json
- 未追蹤：root package-lock.json

這是使用者先前 Neon CLI 初始化前後的狀態快照；開始工作時請重新執行 git status -sb 確認，**不要執行 git clean -fd、不要覆蓋、不應擅自刪除或把所有 untracked 檔案一次提交**。確認每個檔案用途後再處理。

已知 gitignore 檢查曾確認：
- root .env.local 被 .env.* 忽略。
- root .neon 被忽略。
- Worker 的 .dev.vars 亦應保持本機私密。

絕對不要要求使用者將以下內容貼到聊天或提交到 GitHub：
- Neon .env.local／.dev.vars／connection strings／passwords
- Neon API key
- Cloudflare API token
- 其他第三方服務 secret

若要檢查環境變數，只檢查變數名稱或是否存在，不要輸出值。

## 10. 推薦執行順序

請按以下順序接手，不要一次改動太多：

### A. 先盤點和修正文檔
- 檢查目前 branch、working tree、PR #5 head、Wrangler config。
- 檢查 PR #5 diff；確認 HYPERDRIVE ID、remote: true 及 .vscode/mcp.json 均在 branch。
- 更新 README、docs/data-model.md、docs/neon-cloudflare-setup.md、PR #5 描述中的舊狀態。
- 保留本機未提交檔案。

### B. 完成安全檢查及部署準備
- 在 Cloudflare Dashboard 核對 Hyperdrive config 使用 macauguide_api_reader，且指向 Neon production 的 direct / unpooled endpoint。
- 確認 Worker 只需要 SELECT；若未來要寫入，先設計獨立的受限寫入角色，不要直接用 owner 或 neon_superuser。
- 檢查 CORS、rate limiting、錯誤日誌和資料庫查詢上限。
- 再跑 npm.cmd test、npm.cmd run build。

### C. 正式部署 Worker（須先由專案負責人批准）
- 用 Wrangler 確認 Cloudflare 帳戶：npx.cmd wrangler whoami。
- 核對 production Hyperdrive binding。
- 部署前先列明將部署的 Worker name、environment、URL 及資源。
- **沒有明確部署批准前，不要執行 npm.cmd run deploy。**
- 部署後用 HTTPS 公開 URL 實測 /health 及 /api/v1/places。

### D. 前端連接 API
- 先設計 API client 和列表／詳情 response contract。
- 保留 demo fallback 或開發模式，但清晰標示 demo data。
- 更新小程序頁面、loading/error/empty state，並於微信開發者工具實測。
- 設定正式 request 合法網域。

### E. 真實澳門資料與 AI
- 優先建立可追溯的官方資料匯入流程。
- 每筆資料需有來源、核實日期、欄位核實狀態。
- 未核實的資料不應設為 published。
- 只有在資料來源與查詢流程可靠後才加入 AI；AI 必須基於 API 返回的資料回答，找不到依據時應明確說明沒有足夠資料。

## 11. 本次交接的完成定義

目前可以確認的是：
- Neon production schema + 8 categories 已存在。
- Worker API 已能透過 Hyperdrive 查詢 Neon。
- Worker tests、dry-run build 和本地 E2E 均曾成功。
- 後端 PR #5 仍待完整 review／合併。
- Worker 尚未正式部署。
- 小程序尚未接入 API。
- 真實澳門地點資料尚未匯入。
- AI 搜尋尚未實作。

**Antigravity 的第一個任務應是盤點目前 branch / PR / working tree，修正過時文件並提出下一階段計畫；不要重新建立 Neon project、不要重做 schema migration、不要清理使用者未追蹤檔案，也不要未經批准部署 production。**
