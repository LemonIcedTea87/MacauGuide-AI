# MacauGuide AI — 微信小程序正式上架與維運檢查清單

> 更新日期：2026-12-22

## 1. 微信小程序後台設定（mp.weixin.qq.com）

- [ ] **伺服器域名白名單（`request 合法域名`）**：
  - 建議為 Cloudflare Worker 綁定自訂網域（例如 `https://api.macauguide.app`）並完成備案／HTTPS 憑證設定，再加入微信公眾平台「開發管理 → 開發設定 → 伺服器域名 → request 合法域名」。
  - 並同步更新 `miniprogram/config/api.js` 中的 `API_BASE_URL`（目前為 `https://macauguide-api.oitmewpro87yt.workers.dev`）。
- [ ] **用戶隱私保護指引**：
  - 聲明已使用 `scope.userLocation`（僅於地圖頁 `<map show-location>` 顯示使用者與澳門地點的相對位置，不將使用者精確位置上傳至伺服器）。
  - 聲明 `wx.setClipboardData`（一鍵複製地址、來源網址與 AI 回答）。
  - 聲明勘誤回報表單不收集姓名、電話或個人身份資料。
- [ ] **關閉開發階段選項**：
  - 於微信開發者工具取消勾選「不校驗合法域名」，實測真機預覽（iOS / Android）皆可正常連線 API、載入實地相片、切換日間／黑暗模式及送出勘誤回報。

## 2. Cloudflare Workers 正式環境加固

- [ ] **自訂網域與 WAF 全域限流**：
  - 目前 Worker 已內建單實例滑動視窗限流（`/api/v1/places*` 120/min、`/api/v1/ai/search` 20/min、`/api/v1/reports` 5/5min）。
  - 公開上線高流量前，建議綁定自訂網域並於 Cloudflare WAF 設定全域 Rate Limiting Rule（跨全邊緣節點生效）。
- [ ] **Workers AI 用量監控**：
  - 於 Cloudflare Dashboard → Workers AI 檢視每日 Neurons 用量，必要時於 `workers/api/src/ai.js` 加上 AI Gateway 快取或調整 `max_tokens`。
- [ ] **資料庫角色權限稽核**：
  - 確認 Cloudflare Hyperdrive（`b34a697670d24ff098e22d4aacff793a`）持續使用 `macauguide_api_reader`（對核心資料表僅有 `SELECT`，僅對 `place_reports` 有 append-only `INSERT`）。

## 3. 資料維護與定期核查流程

- [ ] **每週檢視社群勘誤回報**：
  ```powershell
  node scripts/manage-reports.mjs list pending
  ```
  核對澳門官方網站後，更新 `data/verified-places.json` 並執行：
  ```powershell
  node scripts/validate-places-data.mjs
  node scripts/import-places.mjs --apply
  node scripts/manage-reports.mjs set <report_id> resolved
  ```
- [ ] **定期過時核查**：
  - 建議每季核對一次口岸通關時間、輕軌營運時間、政府服務中心辦公安排與各館休館日，更新 `lastVerifiedAt` 與 `checkedAt`。

## 4. 發佈前自動化檢查指令

```powershell
# 1. 資料規則與覆蓋驗證
node scripts/validate-places-data.mjs

# 2. 後端 Worker 單元測試（29 項）
npm.cmd --prefix workers/api test

# 3. 資料管道與小程序服務層測試（16 項）
node --test scripts/test-data-pipeline.mjs scripts/test-miniprogram-services.mjs

# 4. Worker 乾跑建置檢查
npm.cmd --prefix workers/api run build
```
