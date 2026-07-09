/*
  AgriTech Smart ESP32-CAM Edge Image Acquisition Sketch (Always-On Mode)
  
  This sketch runs on an auxiliary ESP32-CAM (AI-Thinker OV2640) node.
  Features:
    1. Dynamic Wi-Fi Provisioning: Loads credentials from NVS. If unconfigured or 
       connection fails, spins up setup portal 'AgriTech-CAM-Setup'.
    2. Dynamic Server IP Discovery: Subscribes to 'agritech/farm/server_ip' and resolves
       the FastAPI server dynamically.
    3. Always-On MQTT command listening: Subscribes to 'agritech/camera/commands'.
       When a "capture" command is received, it snaps a photo and uploads it instantly!
    4. Auto-Capture Timer: Periodically snaps and uploads a photo every 10 minutes.
*/

#include "esp_camera.h"
#include <WiFi.h>
#include <HTTPClient.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include <WebServer.h>

// ==========================================
// 🛠️ MQTT SETTINGS & TOPICS
// ==========================================
const char* MQTT_BROKER   = "broker.hivemq.com";
const int   MQTT_PORT     = 1883;
const char* TOPIC_SERVER_IP = "evergreen/farm/server_ip";
const char* TOPIC_CAMERA_COMMANDS = "evergreen/camera/commands";

// Auto-capture interval (10 minutes = 10 * 60 * 1000 milliseconds)
const unsigned long AUTO_CAPTURE_INTERVAL = 10 * 60 * 1000; 
unsigned long lastCaptureTime = 0;
bool triggerImmediateCapture = false;

// ==========================================
// 📷 CAMERA BOARD PIN MAPPINGS (AI-Thinker)
// ==========================================
#define PWDN_GPIO_NUM     32
#define RESET_GPIO_NUM    -1
#define XCLK_GPIO_NUM      0
#define SIOD_GPIO_NUM     26
#define SIOC_GPIO_NUM     27

#define Y9_GPIO_NUM       35
#define Y8_GPIO_NUM       34
#define Y7_GPIO_NUM       39
#define Y6_GPIO_NUM       36
#define Y5_GPIO_NUM       21
#define Y4_GPIO_NUM       19
#define Y3_GPIO_NUM       18
#define Y2_GPIO_NUM        5
#define VSYNC_GPIO_NUM    25
#define HREF_GPIO_NUM     23
#define PCLK_GPIO_NUM     22

// Built-in Flash LED on AI-Thinker board
#define FLASH_GPIO_NUM     4 

// ==========================================
// ── Globals ───────────────────────────────
// ==========================================
WiFiClient espClient;
PubSubClient mqttClient(espClient);
Preferences preferences;
WebServer server(80);

String nvsSsid = "";
String nvsPassword = "";
bool isSetupMode = false;

// Dynamically discovered server connection details (with robust fallback to 192.168.1.8)
String discoveredServerIp = "192.168.1.8";
int discoveredServerPort = 8001;

// Forward Declarations
void connectToWifi();
bool attemptConnection();
void startSetupMode();
void handleWifiSetup();
void connectMqtt();
void mqttCallback(char* topic, byte* payload, unsigned int length);
void takeAndUploadSnapshot();
void uploadImage(camera_fb_t * fb);

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n--- EverGreenAI ESP32-CAM Booting (Always-On Capture Mode) ---");

  // Configure flash LED pin
  pinMode(FLASH_GPIO_NUM, OUTPUT);
  digitalWrite(FLASH_GPIO_NUM, LOW); // Flash OFF

  // Configure camera parameters
  camera_config_t config;
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer = LEDC_TIMER_0;
  config.pin_d0 = Y2_GPIO_NUM;
  config.pin_d1 = Y3_GPIO_NUM;
  config.pin_d2 = Y4_GPIO_NUM;
  config.pin_d3 = Y5_GPIO_NUM;
  config.pin_d4 = Y6_GPIO_NUM;
  config.pin_d5 = Y7_GPIO_NUM;
  config.pin_d6 = Y8_GPIO_NUM;
  config.pin_d7 = Y9_GPIO_NUM;
  config.pin_xclk = XCLK_GPIO_NUM;
  config.pin_pclk = PCLK_GPIO_NUM;
  config.pin_vsync = VSYNC_GPIO_NUM;
  config.pin_href = HREF_GPIO_NUM;
  config.pin_sccb_sda = SIOD_GPIO_NUM;
  config.pin_sccb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn = PWDN_GPIO_NUM;
  config.pin_reset = RESET_GPIO_NUM;
  config.xclk_freq_hz = 20000000;
  config.pixel_format = PIXFORMAT_JPEG;

  if (psramFound()) {
    config.frame_size = FRAMESIZE_SVGA; // 800x600 resolution
    config.jpeg_quality = 12;            // Optimal JPEG quality
    config.fb_count = 1;                 // Force single buffer to prevent lag/DMA frame queuing
  } else {
    config.frame_size = FRAMESIZE_VGA;  // Fallback
    config.jpeg_quality = 12;
    config.fb_count = 1;
  }

  // Force manual PWDN power cycle to reset camera hardware state
  Serial.println("🔄 Performing hardware power cycle on camera sensor (GPIO 32)...");
  pinMode(PWDN_GPIO_NUM, OUTPUT);
  digitalWrite(PWDN_GPIO_NUM, HIGH); // Power DOWN active (high)
  delay(500);
  digitalWrite(PWDN_GPIO_NUM, LOW);  // Power UP active (low)
  delay(1000);                       // Wait for camera power stabilizer

  // Initialize camera CSI drivers
  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) {
    Serial.printf("❌ Camera initialization failed with error 0x%x\n", err);
    Serial.println("⚠️ Troubleshooting steps:\n"
                   "  1. Check the physical camera ribbon cable. Open the black latch, reseat the flat cable perfectly straight and deep, then lock it.\n"
                   "  2. Verify your power source. ESP32-CAM requires stable 5V/2A. Laptop USB ports can brownout during camera boot.\n"
                   "  3. Press the RST button on the back of the ESP32-CAM to try again.\n"
                   "Halting automatic reboots to prevent board overheating...");
    // Halt execution to prevent rapid boot looping
    while (true) {
      delay(1000);
    }
  }
  Serial.println("✅ Camera sensor initialized successfully.");

  // Tune camera sensor for optimal indoor low-light vertical farm capture
  sensor_t * s = esp_camera_sensor_get();
  if (s) {
    s->set_brightness(s, 1);             // Boost brightness slightly (-2 to 2)
    s->set_contrast(s, 0);               // Normal contrast
    s->set_gainceiling(s, GAINCEILING_16X); // Max automatic gain ceiling (up to 16x) for low light
    s->set_ae_level(s, 2);               // Max auto-exposure target level (+2) for maximum shutter time
    
    // Optional Manual Shutter/Exposure Configuration (Default: Auto)
    // s->set_exposure_ctrl(s, 0);       // 0 = Disable Automatic Shutter
    // s->set_aec_value(s, 800);          // Shutter length value (0 to 1200)
    // s->set_gain_ctrl(s, 0);           // 0 = Disable Automatic Gain
    // s->set_agc_value(s, 15);          // Shutter gain value (0 to 30)
    
    Serial.println("⚙️ Low-light gain and exposure target boosted.");
  }

  // Initialize NVS Preferences
  preferences.begin("evergreen", false);
  nvsSsid = preferences.getString("ssid", "");
  nvsPassword = preferences.getString("password", "");

  // Establish Wi-Fi connection
  connectToWifi();

  if (isSetupMode) {
    // Halt setup phase if captive portal is active
    return;
  }

  // Synchronize MQTT and start discovery search
  connectMqtt();
  unsigned long startDiscovery = millis();
  while (discoveredServerIp == "" && (millis() - startDiscovery < 5000)) {
    mqttClient.loop();
    delay(10);
  }

  // Set timer to trigger immediate boot capture once server IP is obtained
  lastCaptureTime = 0;
}

void loop() {
  if (isSetupMode) {
    server.handleClient();
    delay(10);
    return;
  }

  // Maintain Wi-Fi and MQTT links
  if (WiFi.status() != WL_CONNECTED) {
    attemptConnection();
  }

  if (WiFi.status() == WL_CONNECTED) {
    connectMqtt();
    mqttClient.loop();
  }

  // Handle auto-capture scheduling and manual overrides
  unsigned long currentMillis = millis();
  if (triggerImmediateCapture || (lastCaptureTime == 0) || (currentMillis - lastCaptureTime >= AUTO_CAPTURE_INTERVAL)) {
    // Clear flags and update timers
    triggerImmediateCapture = false;
    lastCaptureTime = currentMillis;

    // Initiate binary stream if destination host is resolved
    if (discoveredServerIp != "") {
      takeAndUploadSnapshot();
    } else {
      Serial.println("⚠️ Skipping capture/upload: Server IP is not yet discovered.");
    }
  }

  delay(100);
}

// ==========================================
// ── Network Connectivity & Provisioning ───
// ==========================================
void connectToWifi() {
  if (nvsSsid.length() == 0) {
    Serial.println("⚠️ No Wi-Fi credentials configured in Preferences.");
    startSetupMode();
    return;
  }

  if (!attemptConnection()) {
    Serial.println("⚠️ Connection to configured Wi-Fi failed.");
    startSetupMode();
  }
}

bool attemptConnection() {
  WiFi.mode(WIFI_STA);
  Serial.printf("📡 Connecting to Wi-Fi SSID: %s ", nvsSsid.c_str());
  WiFi.begin(nvsSsid.c_str(), nvsPassword.c_str());

  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 30) {
    delay(500);
    Serial.print(".");
    attempts++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n✅ Wi-Fi connected successfully!");
    Serial.print("ℹ️ Local IP Address: ");
    Serial.println(WiFi.localIP());
    return true;
  } else {
    Serial.println("\n❌ Wi-Fi Connection timeout.");
    return false;
  }
}

void startSetupMode() {
  isSetupMode = true;
  Serial.println("\n🌐 Launching Wi-Fi Setup Access Point 'EverGreenAI-CAM-Setup'...");

  WiFi.mode(WIFI_AP);
  WiFi.softAP("EverGreenAI-CAM-Setup");

  IPAddress apIp = WiFi.softAPIP();
  Serial.print("🔗 Connect to hotspot and POST parameters to: http://");
  Serial.println(apIp);

  // Start local server to receive credentials
  server.on("/setup", HTTP_POST, handleWifiSetup);
  server.enableCORS(true);
  server.begin();
  
  Serial.println("🔌 Setup portal running on port 80. Waiting for configuration payload...");
}

void handleWifiSetup() {
  if (!server.hasArg("plain")) {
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
    server.send(400, "application/json", "{\"status\":\"error\",\"message\":\"SSID or password parameters missing\"}");
    return;
  }

  String newSsid = doc["ssid"].as<String>();
  String newPassword = doc["password"].as<String>();

  Serial.println("\n📥 Received Wi-Fi parameters via Captive Setup Portal!");
  Serial.println("SSID: " + newSsid);

  // Persist to NVS Preferences
  preferences.putString("ssid", newSsid);
  preferences.putString("password", newPassword);

  server.send(200, "application/json", "{\"status\":\"success\",\"message\":\"Wi-Fi credentials saved. ESP32-CAM is rebooting...\"}");
  
  delay(2000);
  ESP.restart();
}

// ==========================================
// ── Server IP & Command MQTT Client ──────
// ==========================================
void connectMqtt() {
  if (!mqttClient.connected()) {
    Serial.printf("🔌 Connecting to MQTT Broker: %s\n", MQTT_BROKER);
    mqttClient.setServer(MQTT_BROKER, MQTT_PORT);
    mqttClient.setCallback(mqttCallback);

    String clientId = "ESP32-CAM-";
    clientId += String(random(0xffff), HEX);

    int attempts = 0;
    while (!mqttClient.connected() && attempts < 5) {
      Serial.print("⚡ Attempting MQTT link... ");
      if (mqttClient.connect(clientId.c_str())) {
        Serial.println("connected!");
        mqttClient.subscribe(TOPIC_SERVER_IP);
        mqttClient.subscribe(TOPIC_CAMERA_COMMANDS);
        Serial.println("📥 Subscribed to discovery and camera command topics.");
      } else {
        Serial.printf("failed, state=%d. Retrying in 2 seconds...\n", mqttClient.state());
        delay(2000);
        attempts++;
      }
    }
  }
}

void mqttCallback(char* topic, byte* payload, unsigned int length) {
  Serial.print("📥 Received MQTT message on topic [");
  Serial.print(topic);
  Serial.println("]");

  // Parse JSON payload
  StaticJsonDocument<256> doc;
  DeserializationError error = deserializeJson(doc, payload, length);

  if (error) {
    Serial.println("❌ Failed to parse JSON payload");
    return;
  }

  if (strcmp(topic, TOPIC_SERVER_IP) == 0) {
    if (doc.containsKey("ip") && doc.containsKey("port")) {
      discoveredServerIp = doc["ip"].as<String>();
      discoveredServerPort = doc["port"].as<int>();
      Serial.printf("🎯 Discovery Successful! FastAPI backend resolved at: %s:%d\n", discoveredServerIp.c_str(), discoveredServerPort);
    }
  } 
  else if (strcmp(topic, TOPIC_CAMERA_COMMANDS) == 0) {
    if (doc.containsKey("command")) {
      String cmd = doc["command"].as<String>();
      if (cmd == "capture") {
        Serial.println("📸 Manual capture command received over MQTT! Triggering snapshot...");
        triggerImmediateCapture = true;
      }
    }
  }
}

// ==========================================
// ── Camera Snapshot & HTTP Upload ─────────
// ==========================================
void takeAndUploadSnapshot() {
  Serial.println("🔦 Turning Flashlight ON...");
  digitalWrite(FLASH_GPIO_NUM, HIGH);
  delay(1000); // Allow sensor to auto-adjust exposure under flash light

  // Flush stale frames from the DMA queue / internal sensor buffer
  Serial.println("🔄 Flushing stale sensor buffers...");
  camera_fb_t * dummy_fb = esp_camera_fb_get();
  if (dummy_fb) {
    esp_camera_fb_return(dummy_fb);
    delay(200); // Give the DMA queue a brief moment to settle
  }

  Serial.println("📸 Taking plant canopy snapshot...");
  camera_fb_t * fb = esp_camera_fb_get();
  
  // Turn Flashlight OFF immediately to save power and prevent overheating
  digitalWrite(FLASH_GPIO_NUM, LOW);
  Serial.println("🔦 Turning Flashlight OFF...");
  
  if (!fb) {
    Serial.println("❌ Snapshot capture failed");
    return;
  }
  Serial.printf("✅ Image captured. Size: %zu bytes\n", fb->len);

  // Upload image to resolved backend URL
  uploadImage(fb);

  // Release camera buffer frame
  esp_camera_fb_return(fb);
}

void uploadImage(camera_fb_t * fb) {
  if (WiFi.status() != WL_CONNECTED || discoveredServerIp == "") return;

  String uploadUrl = "http://" + discoveredServerIp + ":" + String(discoveredServerPort) + "/api/vision/upload";
  Serial.printf("📤 Initializing HTTP multi-part upload to: %s\n", uploadUrl.c_str());

  HTTPClient http;
  http.begin(uploadUrl);

  String boundary = "EverGreenAICameraBoundary";
  http.addHeader("Content-Type", "multipart/form-data; boundary=" + boundary);

  String head = "--" + boundary + "\r\n";
  head += "Content-Disposition: form-data; name=\"file\"; filename=\"plant_snapshot.jpg\"\r\n";
  head += "Content-Type: image/jpeg\r\n\r\n";

  String tail = "\r\n--" + boundary + "--\r\n";

  size_t totalLen = head.length() + fb->len + tail.length();
  
  uint8_t *buffer = (uint8_t *)malloc(totalLen);
  if (!buffer) {
    Serial.println("❌ Memory allocation failed for multipart request buffer");
    http.end();
    return;
  }

  memcpy(buffer, head.c_str(), head.length());
  memcpy(buffer + head.length(), fb->buf, fb->len);
  memcpy(buffer + head.length() + fb->len, tail.c_str(), tail.length());

  Serial.println("⚡ Streaming binary buffer over HTTP...");
  int httpResponseCode = http.POST(buffer, totalLen);
  
  free(buffer);

  if (httpResponseCode > 0) {
    String response = http.getString();
    Serial.printf("✅ Image successfully processed! Server Response (%d): %s\n", httpResponseCode, response.c_str());
  } else {
    Serial.printf("❌ Upload failed. HTTP error string: %s\n", http.errorToString(httpResponseCode).c_str());
  }

  http.end();
}
