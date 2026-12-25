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
#include <esp_arduino_version.h>
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 4
#include <BLE.h>
#define MG_USE_NEW_BLE 1
#else
#include <BLEDevice.h>
#include <BLEAdvertising.h>
#define MG_USE_LEGACY_BLE 1
#endif

#include "secrets.h"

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
  Serial.printf("[Telemetry] POST %d | T=%.1fC H=%.1f%% Crowd=%s Heap=%u\n",
                httpCode, lastTempC, lastHumidityPct, lastCrowdLevel.c_str(), ESP.getFreeHeap());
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

void startBleBeacon() {
#if defined(MG_USE_LEGACY_BLE)
  BLEDevice::init(BLE_DEVICE_NAME);
  BLEAdvertising* advertising = BLEDevice::getAdvertising();
  advertising->setScanResponse(true);
  advertising->setMinPreferred(0x06);
  BLEDevice::startAdvertising();
  Serial.printf("[BLE] Advertising beacon as %s (legacy)\n", BLE_DEVICE_NAME);
#elif defined(MG_USE_NEW_BLE)
  BTStatus initStatus = BLE.begin(BLE_DEVICE_NAME);
  if (!initStatus) {
    Serial.printf("[BLE] BLE.begin failed: %s\n", initStatus.toString());
    return;
  }

  BLEAdvertising adv = BLE.getAdvertising();
  // Put Complete Local Name in BOTH primary ADV and Scan Response so iOS/Android
  // scanners receive MG-NODE-<placeId> on the very first advertisement packet.
  BLEAdvertisementData advData;
  advData.setFlags(BLEAdvFlag::GeneralDisc | BLEAdvFlag::BrEdrNotSupported);
  advData.setName(BLE_DEVICE_NAME, true);

  BLEAdvertisementData scanRespData;
  scanRespData.setName(BLE_DEVICE_NAME, true);

  adv.setName(BLE_DEVICE_NAME);
  adv.setScanResponse(true);
  adv.setInterval(100, 200);
  adv.setAdvertisementData(advData);
  adv.setScanResponseData(scanRespData);

  BTStatus advStatus = adv.start();
  if (advStatus) {
    Serial.printf("[BLE] Advertising beacon as %s (stack=%s, addr=%s, heap=%u)\n",
                  BLE_DEVICE_NAME, BLE.getStackName(), BLE.getAddress().toString().c_str(), ESP.getFreeHeap());
  } else {
    Serial.printf("[BLE] Failed to start BLE advertising: %s\n", advStatus.toString());
  }
#else
  Serial.println("[BLE] No BLE library available in this core; skipping beacon.");
#endif
}

void ensureBleAdvertising() {
#if defined(MG_USE_NEW_BLE)
  if (BLE.isInitialized()) {
    BLEAdvertising adv = BLE.getAdvertising();
    if (!adv.isAdvertising()) {
      BTStatus st = adv.start();
      Serial.printf("[BLE] Restarted advertising: %s\n", st.toString());
    }
  }
#endif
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
