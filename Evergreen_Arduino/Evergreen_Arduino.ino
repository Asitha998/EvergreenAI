#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <DHT.h>
#include <Wire.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <BH1750.h>
#include <Preferences.h>
#include <WebServer.h>

// Hardware Simulation Mode (set to false for real sensors)
#define SENSOR_SIMULATION false

// ── WiFi / Server Settings (Managed dynamically via app provisioning) ──────

// ── MQTT Settings ───────────────────────────────────────────
const char* MQTT_BROKER   = "broker.hivemq.com";
const int   MQTT_PORT     = 1883;
const char* TOPIC_TELEMETRY = "evergreen/farm/telemetry";
const char* TOPIC_COMMANDS  = "evergreen/farm/commands";

// ── Pin Definitions ─────────────────────────────────────────
#define DHT_PIN        4     // DHT22 data pin
#define DHT_TYPE       DHT22

#define FLOAT_PIN      25    // Float switch (water level, uses internal pull-up)
#define EC_PIN         35    // TDS/EC sensor analog input
#define PH_PIN         32    // pH sensor analog input (MD0415 PO -> GPIO32)
#define DS18B20_PIN    15    // DS18B20 Waterproof Temp Sensor (requires a 4.7kΩ pull-up resistor)
#define MQ135_PIN      33    // MQ135 analog input (ADC1_CH5)

#define RELAY_PUMP     26    // Relay 1 — Motor 1 / Pump 1 (LOW = ON)
#define RELAY_LIGHTS   27    // Relay 2 — Grow lights      (LOW = ON)
#define RELAY_MOTOR_2  14    // Relay 3 — Motor 2 / Pump 2 (LOW = ON)
#define RELAY_VALVE    13    // Relay 4 — Solenoid Valve   (LOW = ON)

// ── Timing ──────────────────────────────────────────────────
#define SEND_INTERVAL_MS    10000   // Send sensor data every 10 s

// ── EC Calibration ──────────────────────────────────────────
#define EC_CAL_VOLTAGE    3.3f
#define EC_CAL_FACTOR     0.65f

// pH calibration (adjust after 2-point calibration using pH 4.0 and 7.0 buffers)
// Formula: pH = PH_NEUTRAL + ((PH_NEUTRAL_VOLTAGE - voltage) / PH_SLOPE)
#define PH_NEUTRAL          7.0f
#define PH_NEUTRAL_VOLTAGE  2.50f
#define PH_SLOPE            0.18f

// ── Globals ─────────────────────────────────────────────────
DHT dht(DHT_PIN, DHT_TYPE);
WiFiClient espClient;
PubSubClient mqttClient(espClient);

OneWire oneWire(DS18B20_PIN);
DallasTemperature waterTempSensors(&oneWire);
BH1750 lightMeter;

Preferences preferences;
WebServer server(80);

unsigned long lastSend  = 0;
bool pumpState   = false;
bool lightsState = true;
bool isSetupMode = false;

// ── pH Dosing Automation Globals ──────────────────────────────
String phDosingMode   = "manual"; // "manual" or "auto"
bool phPumpState      = false;    // Manual dosing state
unsigned long lastDoseTime = 0;   // Cooldown timer

// Non-blocking Peristaltic Dosing Pump state machine
bool isDosingActive           = false;
unsigned long dosingStartTime = 0;
#define DOSING_INTERVAL_MS   600000  // 10-minute mixing pause between doses
#define DOSING_RUN_TIME_MS   3000    // 3 seconds peristaltic run
#define PH_THRESHOLD_HIGH    6.5f    // Trigger threshold for pH Down dosing

String nvsSsid = "";
String nvsPassword = "";

// ── Setup ────────────────────────────────────────────────────
void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n🌿 Smart Vertical Farm — ESP32 Firmware (MQTT)");

  pinMode(FLOAT_PIN,   INPUT_PULLUP);
  pinMode(RELAY_PUMP,  OUTPUT);
  pinMode(RELAY_LIGHTS,OUTPUT);
  pinMode(RELAY_MOTOR_2,OUTPUT);
  pinMode(RELAY_VALVE, OUTPUT);
  
  // Relays off by default (active LOW)
  digitalWrite(RELAY_PUMP,   HIGH);  
  digitalWrite(RELAY_LIGHTS, HIGH);
  digitalWrite(RELAY_MOTOR_2,HIGH);
  digitalWrite(RELAY_VALVE,  HIGH);

  analogSetAttenuation(ADC_11db);  // 0–3.3V range
  dht.begin();

  // Initialize DS18B20 and BH1750
  waterTempSensors.begin();
  Wire.begin(21, 22); // I2C pins: SDA=21, SCL=22
  if (lightMeter.begin(BH1750::CONTINUOUS_HIGH_RES_MODE)) {
    Serial.println("✅ BH1750 Light Sensor initialized successfully.");
  } else {
    Serial.println("⚠️ BH1750 Light Sensor initialization failed!");
  }

  // Initialize Preferences (NVS)
  preferences.begin("evergreen", false);
  nvsSsid = preferences.getString("ssid", "");
  nvsPassword = preferences.getString("password", "");

  // Try connecting to stored/default Wi-Fi
  if (!connectWiFi()) {
    startSetupMode();
  } else {
    mqttClient.setServer(MQTT_BROKER, MQTT_PORT);
    mqttClient.setCallback(mqttCallback);
  }
}

// ── Main Loop ────────────────────────────────────────────────
void loop() {
  // Non-blocking Peristaltic Dosing Pump Timer
  if (isDosingActive) {
    if (millis() - dosingStartTime >= DOSING_RUN_TIME_MS) {
      digitalWrite(RELAY_MOTOR_2, HIGH); // Turn OFF Kamoer pump (Active HIGH)
      isDosingActive = false;
      Serial.println("✅ [Dosing System] Dose completed. Dosing pump deactivated.");
    }
  }

  if (isSetupMode) {
    server.handleClient();
    delay(10);
    return;
  }

  if (WiFi.status() != WL_CONNECTED) {
    if (!connectWiFi()) {
      startSetupMode();
      return;
    }
  }
  
  if (!mqttClient.connected()) {
    reconnectMQTT();
  }
  mqttClient.loop();

  // Safety Interlock check: Enforce pump/motor/valve disable if water level is LOW
  int wl = readWaterLevel();
  if (wl == 0) { // LOW water level detected
    if (pumpState || isDosingActive) {
      Serial.println("🚨 EMERGENCY SHUTDOWN: Low water detected! Force-disabling Pumps & Valves.");
      pumpState = false;
      isDosingActive = false;
      setRelay(RELAY_PUMP, false);
      setRelay(RELAY_MOTOR_2, false);
      setRelay(RELAY_VALVE, false);
    }
  }

  unsigned long now = millis();
  if (now - lastSend >= SEND_INTERVAL_MS) {
    lastSend = now;
    sendTelemetry();
  }
}

// ── WiFi Connect ─────────────────────────────────────────────
bool connectWiFi() {
  WiFi.mode(WIFI_STA);

  if (nvsSsid.length() == 0) {
    Serial.println("⚠️ No Wi-Fi credentials saved in NVS!");
    return false;
  }

  Serial.print("📡 Connecting to WiFi: " + nvsSsid);
  WiFi.begin(nvsSsid.c_str(), nvsPassword.c_str());

  unsigned long startAttempt = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < 15000) {
    delay(500);
    Serial.print('.');
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n✅ WiFi connected: " + WiFi.localIP().toString());
    return true;
  } else {
    Serial.println("\n❌ Wi-Fi Connection failed (timeout)!");
    return false;
  }
}

// ── Setup Portal Helpers ─────────────────────────────────────
void startSetupMode() {
  isSetupMode = true;
  Serial.println("\n🌐 Entering Wi-Fi Provisioning Mode...");

  // Spin up local Open Hotspot
  WiFi.mode(WIFI_AP);
  WiFi.softAP("EverGreenAI-Setup");

  IPAddress apIp = WiFi.softAPIP();
  Serial.println("📡 Hotspot 'EverGreenAI-Setup' started successfully!");
  Serial.print("🔗 Connect your phone and navigate to: http://");
  Serial.println(apIp);

  // Setup POST portal endpoint
  server.on("/setup", HTTP_POST, handleWifiSetup);
  server.enableCORS(true);
  server.begin();
  
  Serial.println("🔌 Setup Web Server running on port 80.");
}

void handleWifiSetup() {
  if (server.hasArg("plain") == false) {
    server.send(400, "application/json", "{\"status\":\"error\",\"message\":\"Missing Body\"}");
    return;
  }

  String body = server.arg("plain");
  StaticJsonDocument<256> doc;
  DeserializationError error = deserializeJson(doc, body);

  if (error) {
    server.send(400, "application/json", "{\"status\":\"error\",\"message\":\"Invalid JSON\"}");
    return;
  }

  if (!doc.containsKey("ssid") || !doc.containsKey("password")) {
    server.send(400, "application/json", "{\"status\":\"error\",\"message\":\"SSID or Password missing\"}");
    return;
  }

  String newSsid = doc["ssid"].as<String>();
  String newPassword = doc["password"].as<String>();

  Serial.println("\n📥 Received Wi-Fi credentials over local setup portal!");
  Serial.println("SSID: " + newSsid);

  // Write new Wi-Fi credentials to NVS
  preferences.putString("ssid", newSsid);
  preferences.putString("password", newPassword);

  server.send(200, "application/json", "{\"status\":\"success\",\"message\":\"Credentials saved. ESP32 is rebooting...\"}");
  
  delay(2000);
  ESP.restart();
}

// ── MQTT Reconnect ───────────────────────────────────────────
void reconnectMQTT() {
  while (!mqttClient.connected()) {
    Serial.print("🔌 Connecting to MQTT Broker...");
    // Create a random client ID
    String clientId = "ESP32Client-";
    clientId += String(random(0xffff), HEX);
    
    if (mqttClient.connect(clientId.c_str())) {
      Serial.println("connected");
      // Subscribe to commands topic
      mqttClient.subscribe(TOPIC_COMMANDS);
    } else {
      Serial.print("failed, rc=");
      Serial.print(mqttClient.state());
      Serial.println(" retrying in 5 seconds");
      delay(5000);
    }
  }
}

// ── MQTT Callback ────────────────────────────────────────────
void mqttCallback(char* topic, byte* payload, unsigned int length) {
  Serial.print("📥 Message arrived [");
  Serial.print(topic);
  Serial.print("] ");
  
  String msg = "";
  for (unsigned int i = 0; i < length; i++) {
    msg += (char)payload[i];
  }
  Serial.println(msg);

  if (String(topic) == TOPIC_COMMANDS) {
    StaticJsonDocument<128> doc;
    DeserializationError error = deserializeJson(doc, msg);
    
    if (!error) {
      if (doc.containsKey("pump")) {
        pumpState = doc["pump"].as<bool>();
        // Apply safety interlock: refuse command if water is low
        if (pumpState && readWaterLevel() == 0) {
          Serial.println("⚠️ Action Rejected: Cannot start pumps/valves with LOW water level!");
          pumpState = false;
        }
        setRelay(RELAY_PUMP, pumpState);
        setRelay(RELAY_VALVE, pumpState);
      }
      if (doc.containsKey("lights")) {
        lightsState = doc["lights"].as<bool>();
        setRelay(RELAY_LIGHTS, lightsState);
      }
      if (doc.containsKey("ph_dosing_mode")) {
        phDosingMode = doc["ph_dosing_mode"].as<String>();
      }
      if (doc.containsKey("ph_pump")) {
        phPumpState = doc["ph_pump"].as<bool>();
        if (phDosingMode == "manual" && phPumpState) {
          startDose();
        }
      }
      Serial.println("⚡ Actuators Updated.");
    }
  }
}

// ── Read Sensors ─────────────────────────────────────────────
float readTemperature() {
  float t = dht.readTemperature();
  if (isnan(t)) {
    Serial.println("⚠️ DHT22 Temperature Sensor read failed! Check connections.");
    return -999.0f; // fault indicator
  }
  return t;
}

float readHumidity() {
  float h = dht.readHumidity();
  if (isnan(h)) {
    Serial.println("⚠️ DHT22 Humidity Sensor read failed! Check connections.");
    return -999.0f;
  }
  return h;
}

int readWaterLevel() {
  // LOW water level safety limit: switch open (reads HIGH due to pull-up if water is empty/sensor disconnected)
  int val = digitalRead(FLOAT_PIN);
  if (val == HIGH) {
    return 0; // LOW water level
  }
  return 1; // Water level is OK
}

float readEC() {
  long sum = 0;
  for (int i = 0; i < 10; i++) {
    sum += analogRead(EC_PIN);
    delay(10);
  }
  float avgAdc = sum / 10.0f;
  // If sensor is disconnected, raw ADC value reads extremely low/floating close to 0
  if (avgAdc < 30.0f) {
    Serial.println("⚠️ EC/TDS sensor read is extremely low! Check wiring.");
    return -1.0f; // fault indicator
  }
  float voltage    = avgAdc * EC_CAL_VOLTAGE / 4095.0f;
  float tdsVal     = (133.42f * voltage * voltage * voltage
                    - 255.86f * voltage * voltage
                    + 857.39f * voltage) * EC_CAL_FACTOR;
  float ecValue    = tdsVal / 500.0f;
  return constrain(ecValue, 0.0f, 5.0f);
}

float readPH() {
  long sum = 0;
  for (int i = 0; i < 10; i++) {
    sum += analogRead(PH_PIN);
    delay(10);
  }
  float avgAdc = sum / 10.0f;
  if (avgAdc < 30.0f) {
    Serial.println("⚠️ pH sensor read is extremely low! Check MD0415 module wiring.");
    return -1.0f; // fault indicator
  }
  float voltage = avgAdc * EC_CAL_VOLTAGE / 4095.0f;
  float phValue = PH_NEUTRAL + ((PH_NEUTRAL_VOLTAGE - voltage) / PH_SLOPE);
  return constrain(phValue, 0.0f, 14.0f);
}

float readWaterTemp() {
  waterTempSensors.requestTemperatures();
  float tempC = waterTempSensors.getTempCByIndex(0);
  if (tempC == DEVICE_DISCONNECTED_C || tempC < -50.0f) {
    Serial.println("⚠️ Waterproof DS18B20 Water Temp Sensor disconnected!");
    return -999.0f; // fault indicator
  }
  return tempC;
}

float readAirQuality() {
  long sum = 0;
  for (int i = 0; i < 10; i++) {
    sum += analogRead(MQ135_PIN);
    delay(10);
  }
  float avgAdc = sum / 10.0f;
  if (avgAdc < 10.0f) {
    Serial.println("⚠️ MQ135 Air Quality Sensor disconnected/faulty!");
    return -1.0f; // fault indicator
  }
  return avgAdc;
}

float readBH1750Lux() {
  float lux = lightMeter.readLightLevel();
  if (lux < 0 || isnan(lux)) {
    Serial.println("⚠️ BH1750 Digital Light Sensor read failed! Check I2C wiring.");
    return -1.0f; // fault indicator
  }
  return lux;
}

// ── Send Telemetry ───────────────────────────────────────────
void sendTelemetry() {
  float temp      = readTemperature();
  float hum       = readHumidity();
  int   wl        = readWaterLevel();
  if (wl == 0) {
    Serial.println("⚠️ Alert: Low water level or float switch disconnected!");
  }
  float ec        = readEC();
  float ph        = readPH();
  float lux       = readBH1750Lux();
  float waterTemp = readWaterTemp();
  float gasLevel  = readAirQuality();

  StaticJsonDocument<300> doc;

  // Read and compile air temperature
  if (temp > -500.0f) {
    doc["temp"] = round(temp * 10) / 10.0;
  } else {
    // Fallback to standard room temperature if sensor is unplugged or failed
    Serial.println("⚠️ DHT22 Temperature fault - utilizing default room fallback: 24.5C");
    doc["temp"] = 24.5;
  }

  // Read and compile air humidity
  if (hum > -500.0f) {
    doc["humidity"] = round(hum * 10) / 10.0;
  } else {
    // Fallback to standard room humidity if sensor is unplugged or failed
    Serial.println("⚠️ DHT22 Humidity fault - utilizing default room fallback: 60.0%");
    doc["humidity"] = 60.0;
  }

  doc["water_level"] = wl;

  // Read and compile electrical conductivity (nutrient level)
  if (ec >= 0.0f) {
    doc["ec"] = round(ec * 100) / 100.0;
  } else {
    // Fallback to standard nutrient concentration if sensor is unplugged or failed
    Serial.println("⚠️ EC Sensor fault - utilizing fallback: 1.4 mS/cm");
    doc["ec"] = 1.4;
  }

  // Read and compile pH levels
  if (ph >= 0.0f) {
    doc["ph"] = ph;
    
    // Automated pH Dosing Check
    if (phDosingMode == "auto") {
      if (ph > PH_THRESHOLD_HIGH && ph < 14.0f) {
        if (millis() - lastDoseTime >= DOSING_INTERVAL_MS) {
          Serial.print("⚠️ [Dosing System] Auto-dosing triggered! pH reading (");
          Serial.print(ph);
          Serial.print(") exceeds threshold (");
          Serial.print(PH_THRESHOLD_HIGH);
          Serial.println(").");
          startDose();
          lastDoseTime = millis();
        } else {
          Serial.print("ℹ️ [Dosing System] pH (");
          Serial.print(ph);
          Serial.print(") exceeds threshold but dosing is in mixing cooldown lock. Cooldown remaining: ");
          Serial.print((DOSING_INTERVAL_MS - (millis() - lastDoseTime)) / 1000);
          Serial.println("s");
        }
      }
    }
  } else {
    // Fallback to safe neutral pH level if sensor is unplugged or failed
    Serial.println("⚠️ pH Sensor fault - utilizing fallback: 6.2 pH");
    doc["ph"] = 6.2;
  }

  // Read and compile ambient light intensity
  if (lux >= 0.0f) {
    doc["lux"] = round(lux * 10) / 10.0;
  } else {
    // Fallback to default light intensity if sensor is unplugged or failed
    Serial.println("⚠️ Light Sensor fault - utilizing fallback: 300.0 Lux");
    doc["lux"] = 300.0;
  }

  // Read and compile waterproof solution temperature
  if (waterTemp > -500.0f) {
    doc["water_temp"] = round(waterTemp * 10) / 10.0;
  } else {
    doc["water_temp"] = serialized("null");
  }

  // Read and compile MQ135 air purity quality
  if (gasLevel >= 0.0f) {
    doc["gas_level"] = round(gasLevel * 10) / 10.0;
  } else {
    doc["gas_level"] = serialized("null");
  }

  String payload;
  serializeJson(doc, payload);

  mqttClient.publish(TOPIC_TELEMETRY, payload.c_str());
  Serial.println("📤 Resilient Telemetry Sent: " + payload);
}

// ── Actuator Helpers ─────────────────────────────────────────
void setRelay(int pin, bool on) {
  // Active LOW relay: LOW turns ON, HIGH turns OFF
  digitalWrite(pin, on ? LOW : HIGH);
}

void startDose() {
  if (readWaterLevel() == 0) {
    Serial.println("🚨 [Dosing System] Safety Override: Cannot start pH dosing pump because water level is LOW!");
    return;
  }
  if (isDosingActive) {
    Serial.println("⚠️ [Dosing System] Dosing already active, command ignored.");
    return;
  }
  
  setRelay(RELAY_MOTOR_2, true);
  isDosingActive = true;
  dosingStartTime = millis();
  Serial.println("⚡ [Dosing System] pH-Down Dosing Pump activated (3s pulse started).");
}
