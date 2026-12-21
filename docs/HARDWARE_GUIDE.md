# MacauGuide AI 開源硬體整合指南（參賽專章）

本文件對應 **《微信小程序全球創新挑戰賽澳門區域賽 參賽手冊（26-27 賽季）》** 第 5 頁評分標準中的 **「擴展性（15%）— 是否結合開源硬體或結合實際運用場景」** 及第 9 頁安全規範（5V 安全低壓供電、禁止明火及高壓電），完整說明 **方案 1：ESP32 智慧感知盒 ＋ NTAG215 葡磚 NFC 導覽卡** 的架構、採購清單、接線、寫卡與現場演示流程。

---

## 1. 軟硬一體雙向互動架構

```mermaid
flowchart LR
  subgraph Physical["線下實體層（5V USB 安全低壓）"]
    NFC["NTAG215 澳門葡磚 NFC 導覽卡<br/>macauguide:place:&lt;id&gt;"]
    ESP["ESP32 智慧感知盒<br/>DHT22 + HC-SR04 + OLED + RGB LED + 按鍵"]
  end

  subgraph Edge["雲端與資料庫層"]
    Worker["Cloudflare Worker API<br/>POST /api/v1/telemetry<br/>GET /api/v1/devices/:id/state<br/>POST /api/v1/devices/:id/locate<br/>POST /api/v1/ai/search"]
    Neon[("Neon PostgreSQL<br/>places + place_devices + place_telemetry")]
    AI["Workers AI<br/>Llama 3.3 70B 接地問答"]
  end

  subgraph Client["微信小程序端"]
    MP["MacauGuide AI 小程式<br/>NFC 一碰開啟 / BLE 掃描 / 詳情頁即時卡片 / 遠端亮燈定位"]
  end

  NFC -- "一碰感應 (Android NFC)" --> MP
  ESP -- "BLE 廣播 MG-NODE-*" --> MP
  ESP -- "HTTPS POST 溫濕度／人流<br/>(SHA-256 X-Device-Key)" --> Worker
  Worker -- "即時開放狀態 + 亮燈指令" --> ESP
  Worker <--> Neon
  Worker <--> AI
  MP <--> Worker
```

### 核心誠信與資料治理設計
- **實機與模擬明確區分**：`place_telemetry.source_mode` 嚴格標記 `hardware`（ESP32 實機）與 `simulator`（開發模擬節點），小程式介面與 AI 回答均如實揭露，絕不以測試數據充當實地感測。
- **過期離線自動保護**：若感測節點超過 **15 分鐘**未回報，API 與小程式自動切換為「節點離線」，AI 也會明確回覆「目前沒有即時感測數據」而非推測。
- **最小權限隔離**：`macauguide_api_reader` 對所有官方核實地點表（`places`、`data_sources` 等）維持嚴格 `SELECT` 唯讀，僅對 `place_telemetry` 授權 `INSERT`、對 `place_devices` 授權更新心跳與 `led_override` 欄位。
- **獨立裝置金鑰雜湊**：每個 ESP32 擁有獨立 `X-Device-Key`，資料庫只存 `SHA-256` 雜湊值（`token_hash`），以常數時間比對驗證。

---

## 2. BOM 物料採購清單（全 5V 安全低壓）

| 項目 | 建議型號／規格 | 數量 | 預估費用 (MOP) | 用途 |
| --- | --- | --- | --- | --- |
| 主控開發板 | ESP32-DevKitC（30/38-pin，支援 Wi-Fi + BLE） | 1 | 35–45 | 感測採集、HTTPS 上報、BLE 廣播、OLED／LED 控制 |
| 溫濕度感測器 | DHT22（AM2302 模組，附拉高電阻） | 1 | 18–25 | 採集現場氣溫（°C）與相對濕度（%） |
| 超聲波測距模組 | HC-SR04（或 HC-SR04P 3.3V 兼容版） | 1 | 8–12 | 偵測通道距離以推算現場人流等級（舒適／適中／繁忙） |
| 迷你顯示幕 | 0.96 吋 I2C OLED（SSD1306，128x64） | 1 | 15–20 | 顯示景點名稱、澳門即時時間、開放狀態、溫濕度與定位提示 |
| 狀態指示燈 | 共陰 RGB LED 模組（或單顆 RGB LED + 3×220Ω 電阻） | 1 | 5 | 綠＝開放中、琥珀＝即將休館、紅＝未開放、藍燈閃爍＝遠端尋點定位 |
| 實體互動按鍵 | 輕觸微動開關（Tactile Button） | 1 | 2 | 按下立即重新採集並上報雲端 |
| NFC 導覽卡 | NTAG215 空白貼紙／卡片（搭配澳門葡磚彩印卡套） | 5–10 | 15–25 | 手機一碰直達對應景點官方詳情頁 |
| 接線與供電 | 400 孔麵包板 + 杜邦線若干 + 5V USB 行動電源／數據線 | 1 套 | 20–30 | 免焊接快速搭建，符合賽場 5V 低壓電氣安全規定 |
| **合計** | | | **約 MOP 120–160** | 輕便易攜、可裝入澳門風格紙盒／3D 列印葡磚外殼 |

---

## 3. ESP32 GPIO 接線對照表

| 模組 | 模組引腳 | ESP32 引腳 | 備註 |
| --- | --- | --- | --- |
| **DHT22** | VCC / DATA / GND | `3.3V` / `GPIO 4` / `GND` | 建議使用內建 10kΩ 上拉電阻的模組版本 |
| **HC-SR04** | VCC / TRIG / ECHO / GND | `5V (VIN)` / `GPIO 5` / `GPIO 18` / `GND` | 若使用 5V ECHO 舊版 HC-SR04，建議於 ECHO 加 1kΩ + 2kΩ 分壓電阻保護 GPIO 18（3.3V 邏輯）；若為 HC-SR04P 可直接接 `3.3V` |
| **0.96" OLED (I2C)** | VCC / GND / SDA / SCL | `3.3V` / `GND` / `GPIO 21` / `GPIO 22` | 預設 I2C 位址 `0x3C` |
| **RGB LED（共陰）** | R / G / B / GND | `GPIO 25` / `GPIO 26` / `GPIO 27` / `GND` | 若為散裝 LED，R/G/B 需各串聯一顆 `220Ω` 限流電阻 |
| **實體按鍵** | Pin 1 / Pin 2 | `GPIO 19` / `GND` | 韌體已啟用 `INPUT_PULLUP`，無需外接電阻 |

---

## 4. NTAG215 葡磚 NFC 導覽卡寫卡教學

使用手機 App **NFC Tools**（Android / iOS 免費版）：

1. 打開 **NFC Tools** → 切換至 **「寫入 (Write)」** → **「新增記錄 (Add a record)」**。
2. 選擇 **「純文字 (Text)」** 或 **「自訂 URL / URI」**。
3. 輸入下列對應的澳門地點代碼（與 Neon 資料庫 `place_id` 完全一致）：
   - 大三巴牌坊：`macauguide:place:ruins_of_st_paul`
   - 議事亭前地：`macauguide:place:senado_square`
   - 澳門博物館：`macauguide:place:macao_museum`
   - 龍環葡韻：`macauguide:place:taipa_houses`
   - 政府綜合服務中心：`macauguide:place:public_services_centre`
   - 青茂口岸：`macauguide:place:qingmao_port`
4. 點擊 **「寫入」** 並將 `NTAG215` 卡片貼近手機 NFC 感應區即完成。
5. 將貼紙貼於印有澳門青花葡磚圖案的卡片背面，即成「澳門葡磚智慧導覽卡」。

> **平台相容說明**：Android 微信真機可直接透過小程式「智慧硬體與 NFC 導覽」頁使用 `wx.getNFCAdapter()` 一碰開啟；iOS 微信因平台限制未對一般小程式開放 NFC 讀卡，因此同一頁面亦提供 **BLE 藍牙靠近自動發現** 與 **模擬葡磚導覽卡測試入口**，確保跨平台皆可流暢展示。

---

## 5. 無硬體時的本機端對端測試（ESP32 模擬器）

即使實體零件尚未到貨，也可用專案內建的模擬器完整測試雲端、資料庫、AI 問答與小程式雙向亮燈互動：

```bash
# 1. 註冊節點（首次執行即可，明文金鑰存於被 git 忽略的 .device-local.json）
node scripts/provision-device.mjs

# 2. 啟動即時 ESP32 模擬器（每 8 秒上報一次溫濕度／人流，並同步 OLED 與 RGB 燈號）
node scripts/simulate-esp32.mjs

# 3. 打開微信開發者工具 → 進入「大三巴牌坊」詳情頁或「智慧硬體與 NFC 導覽」頁
#    點擊「💡 亮燈找節點」，觀察終端機立即顯示：
#    RGB Output : [LED: BLUE BLINKING - LOCATE (20s left)]
```

---

## 6. 澳門區域賽現場 90 秒評審演示劇本

1. **一碰直達（20 秒）**：拿出青花葡磚 NFC 導覽卡輕觸 Android 手機（或在模擬頁點擊），小程式立即開啟「大三巴牌坊」官方核實頁，顯示實地照片、澳門即時開放倒數與現場 ESP32 實測溫濕度。
2. **實體環境即時上報（25 秒）**：將手靠近 ESP32 超聲波感測器模擬人潮聚集（或輕觸 DHT22），按下實體按鍵立即上報；小程式下拉刷新立刻由「舒適寬鬆」切換為「較為繁忙」。
3. **軟硬結合 AI 接地問答（25 秒）**：打開 AI 助手詢問 *「大三巴而家現場熱唔熱？多人唔多人？今日幾點休館？」*，AI 同時結合 **官方核實的星期二休館時段** 與 **ESP32 剛剛測得的現場溫濕度與人流** 給出精準回答，並附上官方來源引用。
4. **雙向控制 — 遠端亮燈找節點（20 秒）**：在小程式點擊 **「💡 亮燈找節點」**，展台上的 ESP32 感知盒 RGB LED 立刻由開館狀態燈切換為 **藍燈閃爍 20 秒**、OLED 顯示 `>> LOCATING NODE <<`，展現完整的「雲—邊—端」雙向閉環，同時強調全套 5V USB 供電與開源可複用設計。
