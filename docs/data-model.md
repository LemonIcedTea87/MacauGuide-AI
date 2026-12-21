# MacauGuide AI — 資料模型 v1

## 1. 設計目的

資料模型要同時支援旅客與居民模式、分類及地區篩選、地點詳情、地圖定位，以及資料來源追溯。

這個版本先建立 PostgreSQL 結構，不會把目前的示範地點當成正式資料匯入。每項可變動或重要的資訊都應保留來源及核實紀錄，避免把沒有證據的內容顯示成已確認資訊。

## 2. 主要資料表

| 資料表 | 用途 |
| --- | --- |
| `categories` | 旅客／居民的地點分類 |
| `districts` | 地區名稱及排序 |
| `places` | 地點基本資料、位置及整體資料狀態 |
| `data_sources` | 官方網站、開放資料、公共機構或實地核查等來源 |
| `place_field_sources` | 某個地點的某個欄位由哪個來源支持 |
| `facility_types` | 設施種類字典 |
| `place_facilities` | 地點具有、沒有或尚不清楚的設施 |
| `place_opening_hours` | 每週開放時間及指定日期例外 |

SQL 定義位於 `database/schema.sql`；目前首頁使用的分類可由 `database/seed-categories.sql` 匯入。

## 3. 重要欄位及規則

### 地點（places）

- `place_id`：穩定且唯一的應用程式識別碼。
- `name_zh / name_pt / name_en`：繁體中文、葡文及英文名稱；未知語言版本保持 `NULL`，不要自行翻譯後冒充官方名稱。
- `category_id`、`district_id`：連接分類與地區。
- `audience`：`tourist`、`resident` 或 `both`。
- `latitude / longitude`：兩者必須同時存在或同時為 `NULL`。
- `coordinate_system`：必須明確記錄 `WGS84` 或 `GCJ-02`；不可在不知道原座標系統時猜測，也不可對已是 GCJ-02 的座標重複轉換。
- `data_status`：地點層級的整體資料狀態。
- `publication_status`：`draft`、`published` 或 `archived`；未完成基本核實的資料應留在草稿狀態。

### 資料來源與欄位證據

`data_sources` 儲存來源本身；`place_field_sources` 把來源連到地點的具體欄位。例子：

- 大三巴牌坊的地址 → 某官方地點頁面。
- 某圖書館的開放時間 → 該館官方開放時間頁面。
- 某設施是否存在 → 官方設施清單或有日期的實地核查紀錄。

常用 `field_key`：

- `name_zh`
- `summary_zh`
- `description_zh`
- `address_zh`
- `coordinates`
- `opening_hours`
- `contact`
- `facility:<facility_type_id>`（例如 `facility:wheelchair_access`）

同一欄位可以連接多個來源。來源頁面網址、核查日期和備註應一併保留；若資料來自不提供永久網址的文件或實地核查，則在 `notes` 記錄可追溯的文件名稱或核查方式。

## 4. 狀態語意

### 資料核實狀態

| 狀態 | 意義 | 前端處理 |
| --- | --- | --- |
| `verified` | 有可追溯來源，且在核實日期時確認 | 可按欄位顯示已核實 |
| `unverified` | 未找到足夠證據或尚未核查 | 標示尚待核實；不可當成事實 |
| `outdated` | 曾有證據，但來源或內容已過時，需要重新核查 | 顯示資料可能過時，不應當作目前狀態 |

欄位級證據狀態應優先於整體地點狀態。整體 `places.data_status` 只是列表和詳情頁使用的摘要，不代表每個欄位都已核實。正式上線前應定義各類資料的重新核查週期。

### 設施可用狀態

- `available`：有證據確認設施存在或可用。
- `not_available`：有證據確認設施不存在或不提供。
- `unknown`：沒有足夠資料。

**篩選時，`unknown` 不得視為 `available`。** 例如使用者要求無障礙設施時，只能把已確認有該設施的地點列入符合結果。

## 5. 開放時間

`place_opening_hours` 同時支援：

- 每週規律時間：`day_of_week` 使用 0–6 表示星期日到星期六。
- 指定日期例外：填寫 `specific_date`，例如特別休館或節日安排。
- 休息日：`is_closed = TRUE`，並且不填開放及關閉時間。

開放時間必須連結 `place_field_sources` 中的 `opening_hours` 證據。沒有時間資料時應保持未知，不要用空陣列或預設時間假裝已知。

## 6. 座標與地圖

座標必須連同座標系統儲存。資料匯入時先辨認來源座標系統，再決定是否需要轉換。地圖顯示層應明確要求所需座標格式；不要只因地圖看似偏移就反覆套用轉換。

## 7. 發佈前核對

一筆地點資料在發佈前至少需要：

1. 唯一 ID、名稱、分類及適用對象。
2. 能辨認地點的地址或座標（座標必須有座標系統）。
3. 對外顯示的名稱、地址、開放時間、設施等重要欄位具備來源證據，或明確標示未知／未核實。
4. 沒有把示範資料、推測內容或已過時資料標成已核實。
5. 來源授權及使用條款已記錄，並確認允許在本專案使用。

## 8. 與目前前端示範資料的對照

目前 `miniprogram/data/places.js` 使用：

- `id` → `place_id`
- `name` → `name_zh`
- `categoryId` → `category_id`
- `categoryLabel` → 由 categories 查詢或在 API 層組合
- `district` → 由 districts 查詢或在 API 層組合
- `summary` → `summary_zh`
- `description` → `description_zh`
- `audience` → `audience`

`symbol` 和 `coverTone` 是現階段純前端展示欄位，不屬於核心地點資料；正式版本可由圖片欄位或前端展示設定取代。

## 9. 可追溯匯入流程與後續項目

本專案已建立可重複驗證與冪等匯入流程：

- 地區與設施字典：`database/seed-districts.sql`、`database/seed-facility-types.sql`。
- 經官方來源核實之地點資料：`data/verified-places.json`（每筆發佈資料均附官方 `data_sources`、欄位級 `place_field_sources` 與核實日期）。
- 資料規則檢查：`node scripts/validate-places-data.mjs`（禁止將 `unverified` 設為 `published`、禁止缺座標系統的座標、強制開放時間具備 `opening_hours` 來源證據）。
- 冪等交易匯入：`node scripts/import-places.mjs`（預設 dry-run，加 `--apply` 才寫入 Neon）。

尚未在此版本實作：

- 擴充更多澳門半島、氹仔、路氹城及路環之已核實地點與官方座標（WGS84）。
- 使用者回報、收藏及管理後台資料表。
- API 限流、資料快取策略調整及正式全文搜尋。
- 資料更新排程與過時判定週期。

## 後端部署備註

本專案使用 Neon PostgreSQL 作為資料庫，並由 Cloudflare Workers API 透過 Hyperdrive 存取。`database/schema.sql`（8 張資料表）、分類／地區／設施字典及首批 6 筆經澳門官方來源核實的地點資料已套用至 Neon `production` branch 並完成線上 API 驗證；後續結構變更請透過獨立 migration 流程處理，切勿無條件重跑初始化腳本或重置 `production` branch。
