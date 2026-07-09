# 🌿 EverGreenAI: Smart Vertical Farming Platform

EverGreenAI is a fully integrated, production-ready IoT, Machine Learning, and Computer Vision platform designed for intelligent vertical farming. The platform automates crop monitoring, provides real-time telemetry analytics, runs automated crop-health diagnostics via OpenCV and Machine Learning, and manages microclimate actuators (irrigation pumps and grow lights) dynamically.

---

## 🏗️ Overall System Architecture

The platform consists of four major layers:

```
                  +-----------------------------------+
                  |      EverGreenAI Mobile Client    |
                  |     (React Native / Expo App)     |
                  +-----------------+-----------------+
                                    |
                         REST APIs  |  Live WebSockets
                        & JWT Auth  |  (/ws/live)
                                    v
                  +-----------------+-----------------+
                  |         FastAPI Backend           | <----> [ Scikit-Learn ML Models ]
                  |       (Python API Server)         | <----> [ OpenCV Vision Analyzer ]
                  +-----------------+-----------------+
                                    |
                       SQLite DB    |  MQTT Broker
                    (evergreen.db)  |  (broker.hivemq.com)
                                    v
        +---------------------------+---------------------------+
        |                                                       |
        v                                                       v
+-------+-------------------+                           +-------+-------------------+
|    Main Telemetry Node    |                           |     Plant Vision Node     |
|      (ESP32 DevKit)       |                           |      (ESP32-CAM)          |
+---------------+-----------+                           +---------------+-----------+
                |                                                       |
   Reads: DHT22, DS18B20, pH, EC, MQ135, BH1750, Float Switch           | OV2640 Lens Capture
   Controls: Water Pump, Grow Lights (Active LOW Relays)                | HTTP Multipart POST
```

1. **Mobile Frontend (React Native & Expo)**: Cross-platform application built with Expo SDK 54, styled in a premium soft light green & white modern theme. Connects via HTTP REST for authentication, configs, and controls, and keeps a WebSocket channel open for zero-latency sensor streams.
2. **Backend Server (FastAPI & Python)**: Manages authentication, dynamically serves crop history, routes control states, runs Random Forest classifiers for agricultural recommendation (auto-irrigation, daylight windows), and performs OpenCV HSV image segmentations.
3. **Main Telemetry Node (ESP32 / C++)**: Periodically polls air and solution sensors, enforces a hardware-level float switch dry-run safety interlock to save pumps, publishes JSON payloads to the MQTT broker, and acts on actuator commands.
4. **Plant Vision Node (ESP32-CAM)**: An always-on OV2640 camera node that listens to MQTT triggers, fires the on-board flash, captures SVGA snapshots, and uploads raw JPEGs to the backend vision handler.

---

## 🔌 Hardware Wiring & Pin Mapping

Ensure a **common ground** is shared across all microcontrollers, relays, and sensors. 
*Note: High-current devices (pumps, solenoid valves, grow lights, and the ESP32-CAM board during camera boot/flash) must be powered directly from an external 5V/12V adapter, NOT from the ESP32 board's pins.*

### 1. Main Telemetry Node (ESP32 DevKit V1)

| Sensor / Actuator | ESP32 GPIO | VCC Input | GND Pin | Wiring Details & Critical Requirements |
| :--- | :--- | :--- | :--- | :--- |
| **DHT22** (Air Temp/Hum) | **GPIO 4** | 3.3V | GND | Connect with 10kΩ pull-up resistor between VCC and Data. |
| **DS18B20** (Water Temp) | **GPIO 15** | 3.3V / 5V | GND | **CRITICAL:** Place a 4.7kΩ pull-up resistor between VCC and Data. |
| **pH Sensor** (MD0415 PO) | **GPIO 32** | 5V | GND | Connect MD0415 board PO to GPIO 32. Calibrate neutral pH 7.0 = 2.5V. |
| **TDS/EC Sensor** (Water EC) | **GPIO 35** | 3.3V / 5V | GND | Connect analog output directly to GPIO 35. |
| **MQ135 Gas Sensor** (Air) | **GPIO 33** | 5V | GND | Connect AO to GPIO 33. Must use 5V rail for heater element. |
| **Float Switch** (Water Level) | **GPIO 25** | None | GND | Wire switch between GPIO 25 and GND. Uses internal `INPUT_PULLUP`. |
| **BH1750 Light** (Ambient Lux)| **SDA: GPIO 21**<br>**SCL: GPIO 22** | 3.3V | GND | I2C communication interface. ADDR pin left unconnected (NC). |
| **Pump Relay** | **GPIO 26** | 5V | GND | Active-LOW relay module. Controls water circulation. |
| **Grow Lights Relay** | **GPIO 27** | 5V | GND | Active-LOW relay module. Controls LED grow light panels. |

### 2. Plant Vision Node (AI-Thinker ESP32-CAM)

| Pin | Connection | Direction | Purpose / Notes |
| :--- | :--- | :--- | :--- |
| **5V** | External 5V Power | Input | Connect to external regulator supporting **1.5A to 2A peak** current. |
| **GND** | Common Ground | Ground | Ground line linked to common system ground. |
| **GPIO 32** | Internal PWDN | Output | Pulled low automatically on initialization to cycle power to camera. |
| **GPIO 4** | Onboard Flash | Output | Built-in flash LED. Toggles ON for lens exposure adjustment, then OFF. |
| **GPIO 0** | Flashing Jumper | Input | Short to GND when booting to enter programming mode. Keep open for run mode. |

---

## ⚙️ Project Installation & Setup Guide

### Prerequisites
- Python 3.10+
- Node.js 18+ (LTS)
- Arduino IDE with ESP32 board package installed

---

### 1. Backend Server Setup

1. Open your terminal and navigate to the backend folder:
   ```bash
   cd Evergreen_Backend
   ```
2. Create and activate a Python virtual environment (optional but recommended):
   ```bash
   python -m venv venv
   # On Windows:
   .\venv\Scripts\activate
   # On macOS/Linux:
   source venv/bin/activate
   ```
3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
4. Verify database configurations in `config.py` or `.env`. By default, the server initializes a local SQLite database named `evergreen.db` inside the backend directory on boot.
5. Launch the FastAPI server:
   ```bash
   uvicorn main:app --host 0.0.0.0 --port 8001 --reload
   ```
   *The server is now running at `http://localhost:8001`. Database tables are automatically provisioned on startup.*

---

### 2. React Native App Setup

1. Open a new terminal and navigate to the root directory containing the mobile files:
   ```bash
   cd ..
   ```
2. Install npm packages:
   ```bash
   npm install
   ```
3. Configure the local connection endpoint:
   - Open `utils/api.ts`.
   - Update `const API_URL = 'http://192.168.1.7:8001';` replacing `192.168.1.7` with **your host computer's local IPv4 address** on your Wi-Fi network (find this by running `ipconfig` or `ifconfig` in terminal).
4. Run the Expo development bundler:
   ```bash
   npx expo start -c
   ```
5. Scan the QR code using the **Expo Go** application on your Android/iOS mobile device connected to the same Wi-Fi network.

---

### 3. ESP32 & ESP32-CAM Firmware Setup

1. Open **Arduino IDE**.
2. Install dependencies via **Tools -> Manage Libraries**:
   - `PubSubClient` (by Nick O'Leary)
   - `ArduinoJson` (v6)
   - `DHT sensor library` (by Adafruit)
   - `Adafruit Unified Sensor` (by Adafruit)
   - `OneWire`
   - `DallasTemperature`
   - `hp_BH1750`
3. Flash the **Telemetry Node**:
   - Open `Evergreen_Arduino/Evergreen_Arduino.ino`.
   - Go to **Tools -> Board**, select `ESP32 Dev Module` (or your specific board), and select your serial port.
   - Upload the code.
4. Flash the **Vision Node**:
   - Open `Evergreen_ESP32_CAM/Evergreen_ESP32_CAM.ino`.
   - Slide a jumper wire between **GPIO 0** and **GND** on the ESP32-CAM programmer board.
   - Press the reset button on the board, select the `AI Thinker ESP32-CAM` board profile, and upload the sketch.
   - Once successfully uploaded, **remove the GPIO 0 jumper** and hit reset to launch normal run mode.

---

## 📱 Usage Instructions

### 1. Dynamic Wi-Fi Provisioning
If the microcontrollers are not configured or lose connection to your home network, they spin up local access points:
- **Main Node Hotspot**: `EverGreenAI-Setup` (hosts portal at `http://192.168.4.1`)
- **Camera Node Hotspot**: `EverGreenAI-CAM-Setup` (hosts portal at `http://192.168.4.1`)

**Provisioning Steps**:
1. Open the mobile app and navigate to **Settings -> Configure Device Wi-Fi**.
2. Connect your phone's Wi-Fi to the `EverGreenAI-Setup` or `EverGreenAI-CAM-Setup` hotspot.
3. Enter your home/router Wi-Fi SSID and password in the app setup card and hit save.
4. The parameters are posted to the controller, saved securely in NVS Preferences, and the board reboots to connect to your home router automatically.

---

### 2. Auto-Discovery & Zero Configuration
The system resolves IP changes dynamically:
1. When the backend starts up, it automatically publishes an IP discovery beacon to the HiveMQ broker.
2. The ESP32-CAM subscribes to `"evergreen/farm/server_ip"` on boot, resolving the FastAPI server's local host IP and port dynamically without any hardcoded variables.

---

### 3. Monitoring & Diagnostics
1. **Signup/Login**: Create a secure account via the app authentication views. On signup, a dedicated plant session and customizable limits defaults are mapped to your account.
2. **Dashboard**: View live metrics. If sensor readings cross safety bounds, the cards highlight in warning/danger borders. 
3. **Actuator Controls**: Toggle manual relays or select Crop Profiles (🥬 Lettuce, 🌿 Basil, 🌱 Spinach) to lock parameters into Auto Mode. Auto Mode leverages:
   - *Lux Compensation*: Grow lights toggle ON if ambient Lux `< 250` and OFF if Lux `> 500`.
   - *ML Predictions*: In-memory Random Forest models grade health scores, estimate harvest periods, and trigger automatic irrigation.
4. **AI Image Diagnostics**:
   - Tap **`Capture & Run AI Diagnostics`** on the Vision Card.
   - The app sends a trigger REST request, prompting the ESP32-CAM via MQTT to take a photo.
   - The backend runs OpenCV image segmentation (HSV color space masks measuring Canopy area, Chlorosis spots, and Necrotic tissue) and outputs a fused crop health score.
   - Access photos, history logs, and zoom indices in the **Media Gallery** under Settings.
