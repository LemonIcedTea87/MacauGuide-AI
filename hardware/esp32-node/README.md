# MacauGuide AI — ESP32 智慧感知節點韌體

本目錄提供可直接燒錄至 **ESP32-DevKitC** 的開源 Arduino C++ 韌體，採用 **5V USB 低壓安全供電**，支援現場溫濕度／人流採集、OLED 螢幕顯示、RGB 開放狀態指示燈、BLE 藍牙近場廣播，以及來自微信小程序的遠端「藍燈閃爍定位」雙向互動。

## 1. 所需 Arduino 函式庫

於 Arduino IDE（建議安裝 `esp32 by Espressif Systems` 開發板套件）的 Library Manager 安裝以下開源套件：

- `DHT sensor library`（by Adafruit）
- `Adafruit SSD1306`（by Adafruit）
- `Adafruit GFX Library`（by Adafruit）
- `ArduinoJson`（v7.x，by Benoit Blanchon）

> `WiFi`、`WiFiClientSecure`、`HTTPClient`、`Wire`、`BLEDevice` 均已內建於 ESP32 Arduino Core。

## 2. 設定裝置金鑰（不會提交至 Git）

1. 先在專案根目錄註冊裝置並產生隨機金鑰（只將 SHA-256 雜湊寫入 Neon，明文僅存於本機 `.device-local.json`）：

   ```bash
   node scripts/provision-device.mjs --device-id esp32_ruins_01 --place-id ruins_of_st_paul --name "大三巴現場感知盒 #1"
   ```

2. 複製 [secrets.example.h](file:///c:/Users/abc/source/MacauGuide-AI/hardware/esp32-node/secrets.example.h) 為同目錄下的 `secrets.h`（已被 `.gitignore` 排除）。
3. 填入 2.4GHz Wi-Fi SSID／密碼，以及 `.device-local.json` 中的 `deviceKey`。

## 3. 燒錄與測試

1. 使用 USB 數據線連接 ESP32（5V 低壓供電），選擇開發板 `ESP32 Dev Module`。
2. 編譯並上傳 [macauguide_node.ino](file:///c:/Users/abc/source/MacauGuide-AI/hardware/esp32-node/macauguide_node.ino)。
3. 開啟 Serial Monitor（`115200 baud`），即可看見：
   - `[BLE] Advertising beacon as MG-NODE-ruins_of_st_paul`
   - `[Telemetry] POST 201 | T=...C H=...% Crowd=...`
4. 打開微信小程序「智慧硬體與 NFC 導覽」頁或「大三巴牌坊」詳情頁，點擊 **💡 亮燈找節點**，ESP32 上的 RGB LED 會立即閃爍藍燈 20 秒，OLED 顯示 `>> LOCATING NODE <<`！

> 完整物料清單（BOM）、GPIO 接線圖與 NTAG215 NFC 寫卡教學請見 [docs/HARDWARE_GUIDE.md](file:///c:/Users/abc/source/MacauGuide-AI/docs/HARDWARE_GUIDE.md)。
