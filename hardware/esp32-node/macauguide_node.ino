/*
 * MacauGuide AI - Open-Source ESP32 Smart Sensing Node Firmware
 * Hardware: ESP32-DevKitC + DHT22 + HC-SR04 + 0.96" SSD1306 OLED + RGB LED + Push Button
 * Power: Strictly 5V USB low-voltage (<= 500mA), compliant with Macao competition safety rules.
 *
 * Features:
 * 1. Reads real-time temperature/humidity (DHT22) and proximity-based crowd level (HC-SR04).
 * 2. Uploads JSON telemetry to Cloudflare Worker HTTPS POST /api/v1/telemetry (X-Device-Key auth).
 * 3. Polls GET /api/v1/devices/<DEVICE_ID>/state for live Macau opening status & remote locate command.
 * 4. Drives 0.96" OLED status display and RGB LED (green=open, amber=closing soon, red=closed, blue blink=locate).
 * 5. Advertises BLE beacon name `MG-NODE-<placeId>` for nearby WeChat Mini Program discovery.
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <ArduinoJson.h>
#include <DHT.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <esp32-hal-bt.h>
#include <esp_bt.h>
#include <esp_mac.h>

#include "secrets.h"

// Keep BLE controller memory (~28 KB) while letting initArduino() release unused
// Classic Bluetooth memory (~36 KB), and drive BLE advertising directly over VHCI
// without loading the heavy ~95 KB Bluedroid host stack so HTTPS TLS has ample heap.
extern "C" bool bleInUse(void) {
  return true;
}

// Pin definitions (safe non-strapping GPIOs on ESP32 DevKitC)
#define PIN_DHT        4
#define PIN_TRIG       5
#define PIN_ECHO       18
#define PIN_BUTTON     19
#define PIN_LED_R      25
#define PIN_LED_G      26
#define PIN_LED_B      27

#define DHT_TYPE       DHT22
#define SCREEN_WIDTH   128
#define SCREEN_HEIGHT  64
#define OLED_RESET     -1
#define OLED_I2C_ADDR  0x3C

const unsigned long TELEMETRY_INTERVAL_MS = 10000;
const unsigned long STATE_POLL_INTERVAL_MS = 4000;
const unsigned long LED_BLINK_INTERVAL_MS = 250;

DHT dht(PIN_DHT, DHT_TYPE);
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);

unsigned long lastTelemetryMs = 0;
unsigned long lastStatePollMs = 0;
unsigned long lastBlinkMs = 0;

bool blinkPhase = false;
bool ledShouldBlink = false;
int buttonIdleState = HIGH;
int lastButtonState = HIGH;
unsigned long lastButtonPressMs = 0;
String currentLedColor = "white";
String currentLedMode = "auto";
String currentMacauTime = "--:--";
String currentOpeningState = "unknown";
String currentPlaceNameEn = "MacauGuide Node";

float lastTempC = NAN;
float lastHumidityPct = NAN;
float lastDistanceCm = -1.0f;
String lastCrowdLevel = "unknown";

void setRgb(bool r, bool g, bool b) {
  // Assumes common-cathode RGB LED with 220-ohm current-limiting resistors.
  // For common-anode LEDs, invert HIGH/LOW below.
  digitalWrite(PIN_LED_R, r ? HIGH : LOW);
  digitalWrite(PIN_LED_G, g ? HIGH : LOW);
  digitalWrite(PIN_LED_B, b ? HIGH : LOW);
}

void applyLedColor(const String& color, bool isOn) {
  if (!isOn) {
    setRgb(false, false, false);
    return;
  }

  if (color == "green") {
    setRgb(false, true, false);
  } else if (color == "amber") {
    setRgb(true, true, false);
  } else if (color == "red") {
    setRgb(true, false, false);
  } else if (color == "blue") {
    setRgb(false, false, true);
  } else {
    setRgb(true, true, true);
  }
}

float measureDistanceCm() {
  const int samples = 3;
  float readings[samples];

  for (int i = 0; i < samples; i++) {
    digitalWrite(PIN_TRIG, LOW);
    delayMicroseconds(2);
    digitalWrite(PIN_TRIG, HIGH);
    delayMicroseconds(10);
    digitalWrite(PIN_TRIG, LOW);

    unsigned long duration = pulseIn(PIN_ECHO, HIGH, 30000);
    if (duration == 0) {
      readings[i] = 400.0f;
    } else {
      readings[i] = (duration * 0.0343f) / 2.0f;
    }
    delay(25);
  }

  // Median of 3 samples
  if (readings[0] > readings[1]) { float t = readings[0]; readings[0] = readings[1]; readings[1] = t; }
  if (readings[1] > readings[2]) { float t = readings[1]; readings[1] = readings[2]; readings[2] = t; }
  if (readings[0] > readings[1]) { float t = readings[0]; readings[0] = readings[1]; readings[1] = t; }
  return readings[1];
}

String classifyCrowdLevel(float distanceCm) {
  if (distanceCm < 0) {
    return "unknown";
  }
  if (distanceCm < 80.0f) {
    return "busy";
  }
  if (distanceCm < 180.0f) {
    return "moderate";
  }
  return "comfortable";
}

void renderOled() {
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  display.setCursor(0, 0);
  display.println("MacauGuide AI Node");

  display.setCursor(0, 12);
  display.println(currentPlaceNameEn.substring(0, 21));

  display.setCursor(0, 24);
  display.print("Time: ");
  display.print(currentMacauTime);
  display.print(" ");
  display.println(currentOpeningState == "open" ? "OPEN" : (currentOpeningState == "closing_soon" ? "SOON" : "CLOSED"));

  display.setCursor(0, 36);
  display.print("T:");
  if (!isnan(lastTempC)) {
    display.print(lastTempC, 1);
    display.print("C ");
  } else {
    display.print("-- ");
  }
  display.print("H:");
  if (!isnan(lastHumidityPct)) {
    display.print(lastHumidityPct, 0);
    display.println("%");
  } else {
    display.println("--");
  }

  display.setCursor(0, 48);
  if (currentLedMode == "locate") {
    display.println(">> LOCATING NODE <<");
  } else {
    display.print("Crowd: ");
    display.println(lastCrowdLevel);
  }

  display.display();
}

void ensureWifiConnected() {
  if (WiFi.status() == WL_CONNECTED) {
    return;
  }

  Serial.printf("[WiFi] Connecting to %s", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 30) {
    delay(500);
    Serial.print(".");
    attempts++;
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("[WiFi] Connected, IP: %s\n", WiFi.localIP().toString().c_str());
  } else {
    Serial.println("[WiFi] Connection failed, will retry next cycle.");
  }
}

void postTelemetry(bool buttonPressed) {
  lastTempC = dht.readTemperature();
  lastHumidityPct = dht.readHumidity();
  lastDistanceCm = measureDistanceCm();
  lastCrowdLevel = classifyCrowdLevel(lastDistanceCm);

  if (WiFi.status() != WL_CONNECTED) {
    return;
  }

  WiFiClientSecure client;
  // For prototype simplicity; for production pin Cloudflare root CA certificate via client.setCACert(...)
  client.setInsecure();

  HTTPClient http;
  String url = String(API_BASE_URL) + "/api/v1/telemetry";
  if (!http.begin(client, url)) {
    Serial.println("[HTTP] Failed to initialize telemetry request.");
    return;
  }

  http.setTimeout(8000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_API_KEY);

  JsonDocument doc;
  doc["deviceId"] = DEVICE_ID;
  if (!isnan(lastTempC)) {
    doc["temperatureC"] = round(lastTempC * 10.0f) / 10.0f;
  }
  if (!isnan(lastHumidityPct)) {
    doc["humidityPct"] = round(lastHumidityPct * 10.0f) / 10.0f;
  }
  doc["crowdLevel"] = lastCrowdLevel;
  doc["distanceCm"] = round(lastDistanceCm * 10.0f) / 10.0f;
  doc["buttonPressed"] = buttonPressed;
  doc["sourceMode"] = "hardware";

  String payload;
  serializeJson(doc, payload);

  int httpCode = http.POST(payload);
  Serial.printf("[Telemetry] POST %d | T=%.1fC H=%.1f%% Crowd=%s Heap=%u MaxBlk=%u\n",
                httpCode, lastTempC, lastHumidityPct, lastCrowdLevel.c_str(),
                ESP.getFreeHeap(), ESP.getMaxAllocHeap());
  http.end();
}

void pollDeviceState() {
  if (WiFi.status() != WL_CONNECTED) {
    return;
  }

  WiFiClientSecure client;
  client.setInsecure();

  HTTPClient http;
  String url = String(API_BASE_URL) + "/api/v1/devices/" + String(DEVICE_ID) + "/state";
  if (!http.begin(client, url)) {
    return;
  }
  http.setTimeout(8000);

  int httpCode = http.GET();
  if (httpCode == 200) {
    String body = http.getString();
    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, body);
    if (!err && doc["ok"] == true) {
      JsonObject data = doc["data"];
      currentMacauTime = data["macauTime"] | "--:--";
      currentOpeningState = data["openingState"] | "unknown";
      currentLedColor = data["ledColor"] | "white";
      currentLedMode = data["ledMode"] | "auto";
      ledShouldBlink = data["blink"] | false;
      String placeNameEn = data["placeNameEn"] | "";
      if (placeNameEn.length() > 0) {
        currentPlaceNameEn = placeNameEn;
      }

      if (!ledShouldBlink) {
        applyLedColor(currentLedColor, true);
      }
      renderOled();
    }
  } else {
    Serial.printf("[State] GET failed: %d\n", httpCode);
  }
  http.end();
}

// ---- Ultra-lightweight Direct-HCI BLE Beacon (0 KB Bluedroid/NimBLE host RAM) ----
static volatile bool gHciCmdDone = false;
static volatile uint16_t gHciExpectedOpcode = 0;
static volatile uint8_t gHciLastStatus = 0xFF;

static void onVhciSendAvailable(void) {}

static int onVhciRecv(uint8_t* data, uint16_t len) {
  // HCI Event (0x04), Command Complete (0x0E): [0x04, 0x0E, paramLen, numCmds, opLo, opHi, status]
  if (len >= 7 && data[0] == 0x04 && data[1] == 0x0E) {
    uint16_t opcode = (uint16_t)data[4] | ((uint16_t)data[5] << 8);
    if (opcode == gHciExpectedOpcode) {
      gHciLastStatus = data[6];
      gHciCmdDone = true;
    }
  }
  return 0;
}

static esp_vhci_host_callback_t gVhciCallbacks = {
  onVhciSendAvailable,
  onVhciRecv
};

static bool sendHciCommand(uint8_t* pkt, uint16_t len) {
  if (len < 4) {
    return false;
  }
  unsigned long waitStart = millis();
  while (!esp_vhci_host_check_send_available()) {
    if (millis() - waitStart > 500) {
      Serial.println("[BLE] VHCI send busy timeout.");
      return false;
    }
    delay(2);
  }
  gHciExpectedOpcode = (uint16_t)pkt[1] | ((uint16_t)pkt[2] << 8);
  gHciLastStatus = 0xFF;
  gHciCmdDone = false;
  esp_vhci_host_send_packet(pkt, len);

  unsigned long ackStart = millis();
  while (!gHciCmdDone) {
    if (millis() - ackStart > 500) {
      Serial.printf("[BLE] HCI cmd 0x%04X timeout.\n", gHciExpectedOpcode);
      return false;
    }
    delay(2);
  }
  if (gHciLastStatus != 0x00) {
    Serial.printf("[BLE] HCI cmd 0x%04X failed status=0x%02X\n", gHciExpectedOpcode, gHciLastStatus);
    return false;
  }
  return true;
}

void startBleBeacon() {
  if (!btStartMode(BT_MODE_BLE)) {
    Serial.println("[BLE] btStartMode(BT_MODE_BLE) failed.");
    return;
  }
  esp_ble_tx_power_set(ESP_BLE_PWR_TYPE_ADV, ESP_PWR_LVL_P6);
  if (esp_vhci_host_register_callback(&gVhciCallbacks) != ESP_OK) {
    Serial.println("[BLE] esp_vhci_host_register_callback failed.");
    return;
  }

  // 1. HCI_Reset (0x0C03)
  uint8_t cmdReset[] = { 0x01, 0x03, 0x0C, 0x00 };
  if (!sendHciCommand(cmdReset, sizeof(cmdReset))) {
    return;
  }

  // 2. HCI_LE_Set_Advertising_Parameters (0x2006)
  //    Interval 100ms-200ms (0x00A0-0x0140), ADV_SCAN_IND (0x02: scannable undirected,
  //    sends both primary ADV + SCAN_RSP and cannot be stopped by accidental connections),
  //    Public MAC, all 3 advertising channels (37/38/39).
  uint8_t cmdAdvParams[] = {
    0x01, 0x06, 0x20, 0x0F,
    0xA0, 0x00,                   // Advertising_Interval_Min = 100ms
    0x40, 0x01,                   // Advertising_Interval_Max = 200ms
    0x02,                         // ADV_SCAN_IND (scannable undirected)
    0x00,                         // Own_Address_Type = Public
    0x00,                         // Peer_Address_Type
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x07,                         // Channels 37, 38, 39
    0x00                          // Filter policy = allow all scan requests
  };
  if (!sendHciCommand(cmdAdvParams, sizeof(cmdAdvParams))) {
    return;
  }

  const char* beaconName = BLE_DEVICE_NAME;
  size_t fullNameLen = strlen(beaconName);

  // 3. HCI_LE_Set_Advertising_Data (0x2008): Flags + Local Name in primary ADV
  uint8_t cmdAdvData[4 + 1 + 31] = { 0 };
  cmdAdvData[0] = 0x01;
  cmdAdvData[1] = 0x08;
  cmdAdvData[2] = 0x20;
  cmdAdvData[3] = 0x20; // param_len = 32 (1 len byte + 31 data bytes)
  uint8_t advIdx = 0;
  // AD Flags: LE General Discoverable (0x02) | BR/EDR Not Supported (0x04) = 0x06
  cmdAdvData[5 + advIdx++] = 0x02;
  cmdAdvData[5 + advIdx++] = 0x01;
  cmdAdvData[5 + advIdx++] = 0x06;
  // AD Local Name: remaining budget = 31 - 3 - 2 = 26 bytes
  size_t advNameMax = 31 - advIdx - 2;
  size_t advNameLen = fullNameLen <= advNameMax ? fullNameLen : advNameMax;
  cmdAdvData[5 + advIdx++] = (uint8_t)(advNameLen + 1);
  cmdAdvData[5 + advIdx++] = (advNameLen == fullNameLen) ? 0x09 : 0x08;
  memcpy(&cmdAdvData[5 + advIdx], beaconName, advNameLen);
  advIdx += (uint8_t)advNameLen;
  cmdAdvData[4] = advIdx;
  if (!sendHciCommand(cmdAdvData, sizeof(cmdAdvData))) {
    return;
  }

  // 4. HCI_LE_Set_Scan_Response_Data (0x2009): Complete Local Name (up to 29 bytes)
  uint8_t cmdScanRsp[4 + 1 + 31] = { 0 };
  cmdScanRsp[0] = 0x01;
  cmdScanRsp[1] = 0x09;
  cmdScanRsp[2] = 0x20;
  cmdScanRsp[3] = 0x20;
  size_t rspNameMax = 29;
  size_t rspNameLen = fullNameLen <= rspNameMax ? fullNameLen : rspNameMax;
  cmdScanRsp[5] = (uint8_t)(rspNameLen + 1);
  cmdScanRsp[6] = (rspNameLen == fullNameLen) ? 0x09 : 0x08;
  memcpy(&cmdScanRsp[7], beaconName, rspNameLen);
  cmdScanRsp[4] = (uint8_t)(rspNameLen + 2);
  if (!sendHciCommand(cmdScanRsp, sizeof(cmdScanRsp))) {
    return;
  }

  // 5. HCI_LE_Set_Advertise_Enable (0x200A) = 1
  uint8_t cmdAdvEnable[] = { 0x01, 0x0A, 0x20, 0x01, 0x01 };
  if (!sendHciCommand(cmdAdvEnable, sizeof(cmdAdvEnable))) {
    return;
  }

  uint8_t btMac[6] = { 0 };
  esp_read_mac(btMac, ESP_MAC_BT);
  Serial.printf("[BLE] HCI beacon active as %s (mac=%02X:%02X:%02X:%02X:%02X:%02X, heap=%u, maxBlk=%u)\n",
                beaconName, btMac[0], btMac[1], btMac[2], btMac[3], btMac[4], btMac[5],
                ESP.getFreeHeap(), ESP.getMaxAllocHeap());
}

void ensureBleAdvertising() {
  // ADV_SCAN_IND is non-connectable and stays continuously active in the hardware controller.
}

void setup() {
  Serial.begin(115200);
  delay(200);

  pinMode(PIN_TRIG, OUTPUT);
  pinMode(PIN_ECHO, INPUT);
  pinMode(PIN_BUTTON, INPUT_PULLUP);
  delay(20);
  buttonIdleState = digitalRead(PIN_BUTTON);
  lastButtonState = buttonIdleState;
  Serial.printf("[Button] Idle state detected: %s\n", buttonIdleState == HIGH ? "HIGH (active-LOW)" : "LOW (active-HIGH)");
  pinMode(PIN_LED_R, OUTPUT);
  pinMode(PIN_LED_G, OUTPUT);
  pinMode(PIN_LED_B, OUTPUT);
  setRgb(false, false, true);

  dht.begin();
  Wire.begin(21, 22);
  if (display.begin(SSD1306_SWITCHCAPVCC, OLED_I2C_ADDR)) {
    renderOled();
  } else {
    Serial.println("[OLED] SSD1306 not detected; continuing headless.");
  }

  startBleBeacon();
  ensureWifiConnected();
  postTelemetry(false);
  pollDeviceState();
}

void loop() {
  unsigned long now = millis();

  if (ledShouldBlink && now - lastBlinkMs >= LED_BLINK_INTERVAL_MS) {
    lastBlinkMs = now;
    blinkPhase = !blinkPhase;
    applyLedColor(currentLedColor, blinkPhase);
  }

  int currentButtonState = digitalRead(PIN_BUTTON);
  bool buttonEdgePressed = (currentButtonState != buttonIdleState && lastButtonState == buttonIdleState && now - lastButtonPressMs > 400);
  lastButtonState = currentButtonState;
  if (buttonEdgePressed) {
    lastButtonPressMs = now;
    Serial.println("[Button] Physical refresh triggered!");
    ensureWifiConnected();
    postTelemetry(true);
    pollDeviceState();
    lastTelemetryMs = now;
    lastStatePollMs = now;
    return;
  }

  if (now - lastTelemetryMs >= TELEMETRY_INTERVAL_MS) {
    lastTelemetryMs = now;
    ensureBleAdvertising();
    ensureWifiConnected();
    postTelemetry(false);
  }

  if (now - lastStatePollMs >= STATE_POLL_INTERVAL_MS) {
    lastStatePollMs = now;
    ensureWifiConnected();
    pollDeviceState();
  }
}
