# CloudBase 後端接入筆記

## 建議架構

微信小程式 → CloudBase 雲函數 → CloudBase PostgreSQL。

地點列表與詳情等公開讀取 API 先經雲函數處理。小程式不直接持有資料庫帳密，也不把管理員資料庫權限放在客戶端。

目前第一個雲函數是 `cloudfunctions/getPlaces`，負責讀取已發佈地點。

## 建立環境前要留意

截至 2026-12-21，CloudBase 文件指出新建環境逐步採用 PostgreSQL PG 模式；傳統模式的既有環境不支援轉成 PG 模式。建立環境時要確認選到 PostgreSQL，不能預設舊環境與新環境能力相同。

Cloud Functions V2 正逐步用於新環境，V2 只支援 Node.js 24；若選用 V1，則可用的 Node.js 版本更多。第一版函數先以 Node.js 24 作共同目標，但部署前仍要在控制台確認該環境實際使用的函數形態與 runtime。

## PostgreSQL 連線

本專案雲函數透過 PostgreSQL wire protocol 使用 `pg` 套件連線，而非在小程式內直接連線。

在 CloudBase 函數設定中配置：

- `PGHOST`
- `PGPORT`（通常為 5432，依控制台顯示）
- `PGDATABASE`
- `PGUSER`
- `PGPASSWORD`
- `PGSSL`
- `PGSSL_REJECT_UNAUTHORIZED`
- `PGPOOL_MAX`

主機、資料庫名稱、帳號、密碼和 TLS 要求必須以控制台提供的連線資訊為準。為應用程式建立獨立、最低權限的資料庫帳號；讀取地點的函數只需讀取權限。密碼只存在 CloudBase 函數環境變數或密鑰管理中。

雲函數會在模組層級重用連線池，避免每次呼叫都建立新連線。初始池大小設為 3，並限制為最多 5；真正上線時仍要按函數實例數及資料庫連線上限調整。

## 小程式呼叫方式

函數部署後，透過 `wx.cloud.callFunction({ name: "getPlaces", data })` 呼叫。接入前還需要在小程式啟動時初始化 CloudBase，並設定正確環境 ID；環境 ID 尚未建立，因此目前沒有寫入任何佔位 ID。

## 重要限制

- SQL schema 和 seed script 尚未在真實 CloudBase 資料庫執行。
- 取得 CloudBase 環境 ID、確認 PG 連線資料、建立資料庫使用者和部署函數仍待完成。
- 此函數只回傳 `publication_status = 'published'` 的地點。
- 任何使用者提供的篩選值都以參數化查詢處理；不允許模型生成 SQL 後直接執行。
