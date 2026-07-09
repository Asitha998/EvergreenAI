import json
import paho.mqtt.client as mqtt
from database import SessionLocal
import models
import ml_model
from datetime import datetime

MQTT_BROKER = "broker.hivemq.com"
MQTT_PORT = 1883
TOPIC_TELEMETRY = "evergreen/farm/telemetry"
TOPIC_COMMANDS = "evergreen/farm/commands"

# We will store active websocket connections here to broadcast live data
active_websockets = []

def on_connect(client, userdata, flags, rc):
    print(f"Connected to MQTT Broker with result code {rc}")
    client.subscribe(TOPIC_TELEMETRY)

def on_message(client, userdata, msg):
    db = SessionLocal()
    try:
        payload = json.loads(msg.payload.decode())
        print(f"Received MQTT Message on {msg.topic}: {payload}")

        # Resolve target session safely.
        # Priority:
        # 1) explicit session_id from payload
        # 2) exactly one active growing session in DB
        # If multiple active sessions exist and no session_id is provided, skip ingestion to avoid cross-user data writes.
        session = None
        payload_session_id = payload.get("session_id")

        if payload_session_id is not None:
            session = (
                db.query(models.PlantSession)
                .filter(models.PlantSession.id == int(payload_session_id), models.PlantSession.status == 'growing')
                .first()
            )
            if session is None:
                print(f"Ignored telemetry: session_id={payload_session_id} not found or not active")
                return
        else:
            active_sessions = (
                db.query(models.PlantSession)
                .filter(models.PlantSession.status == 'growing')
                .order_by(models.PlantSession.id.desc())
                .all()
            )
            if len(active_sessions) == 1:
                session = active_sessions[0]
            elif len(active_sessions) == 0:
                print("Ignored telemetry: no active growing session")
                return
            else:
                print(
                    "Ignored telemetry: multiple active growing sessions found. "
                    "Include session_id in telemetry payload to route data safely."
                )
                return

        if session:
            session_id = session.id
            # Days planted
            days_planted = (datetime.utcnow() - session.start_date.replace(tzinfo=None)).days
            
            # Insert Reading
            reading = models.SensorReading(
                session_id=session_id,
                temperature=payload.get("temp", 0),
                humidity=payload.get("humidity", 0),
                water_level=payload.get("water_level", 0),
                ec_value=payload.get("ec", 0),
                ph_value=payload.get("ph", 0),
                light_lux=payload.get("lux", 0)
            )
            db.add(reading)
            db.commit()
            
            # Get current actuator state to pass light_hours to ML
            state = db.query(models.ActuatorState).filter(models.ActuatorState.session_id == session_id).order_by(models.ActuatorState.id.desc()).first()
            light_hours = state.light_hours if state else 16
            
            # Run ML
            pred_data = ml_model.predict(
                reading.temperature, 
                reading.humidity, 
                reading.water_level, 
                reading.ec_value, 
                reading.ph_value, 
                light_hours, 
                days_planted
            )
            
            prediction = models.MLPrediction(
                session_id=session_id,
                health_score=pred_data["health_score"],
                days_to_harvest=pred_data["days_to_harvest"],
                need_irrigation=pred_data["need_irrigation"],
                optimal_light=pred_data["optimal_light"],
                growth_stage=pred_data["growth_stage"],
                recommendations=pred_data["recommendations"]
            )
            db.add(prediction)
            db.commit()

            # Auto-Irrigation logic
            if pred_data["need_irrigation"]:
                print("ML triggered auto-irrigation!")
                # Send MQTT command
                command = {"pump": 1, "lights": state.lights_on if state else 1}
                client.publish(TOPIC_COMMANDS, json.dumps(command))
                
                # Update DB state
                if state:
                    state.pump_on = True
                    db.commit()

            # Broadcast to websockets
            import asyncio
            live_data = {
                "sensors": {
                    "temperature": reading.temperature,
                    "humidity": reading.humidity,
                    "water_level": reading.water_level,
                    "ec_value": reading.ec_value,
                    "ph_value": reading.ph_value,
                    "light_lux": reading.light_lux
                },
                "prediction": pred_data
            }
            
            # Since we are in a synchronous MQTT callback, we need a way to push to FastAPI websockets.
            # A common approach is a memory queue or direct push if event loop allows.
            # We'll handle this in main.py via a background task or direct injection.
    except Exception as e:
        print(f"Error processing MQTT message: {e}")
    finally:
        db.close()

mqtt_client = mqtt.Client()
mqtt_client.on_connect = on_connect
mqtt_client.on_message = on_message

def start_mqtt():
    mqtt_client.connect(MQTT_BROKER, MQTT_PORT, 60)
    mqtt_client.loop_start()

def stop_mqtt():
    mqtt_client.loop_stop()
    mqtt_client.disconnect()

def publish_command(pump: bool, lights: bool, light_hours: int = 16):
    payload = {
        "pump": int(pump),
        "lights": int(lights),
        "light_hours": light_hours
    }
    mqtt_client.publish(TOPIC_COMMANDS, json.dumps(payload))
    print(f"Published command to {TOPIC_COMMANDS}: {payload}")
