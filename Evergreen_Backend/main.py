from fastapi import FastAPI, Depends, HTTPException, status, WebSocket, WebSocketDisconnect, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from datetime import timedelta
import json
import asyncio

import models
import schemas
import auth
from database import engine, Base, get_db
import mqtt_client

# Create DB Tables
Base.metadata.create_all(bind=engine)

app = FastAPI(title="EverGreenAI Smart Farming API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check():
    return {"status": "ok"}


def get_or_create_thresholds(db: Session, user_id: int):
    thresholds = db.query(models.UserThresholds).filter(models.UserThresholds.user_id == user_id).first()
    if thresholds:
        return thresholds
    thresholds = models.UserThresholds(user_id=user_id)
    db.add(thresholds)
    db.commit()
    db.refresh(thresholds)
    return thresholds

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    import traceback
    print(f"GLOBAL ERROR CAUGHT FOR {request.url}:")
    traceback.print_exc()
    return JSONResponse(
        status_code=500,
        content={"detail": f"Server Error: {str(exc)}"},
    )

# --- Lifespan / Startup ---
@app.on_event("startup")
async def startup_event():
    print("Starting MQTT Client...")
    mqtt_client.start_mqtt()

@app.on_event("shutdown")
async def shutdown_event():
    print("Stopping MQTT Client...")
    mqtt_client.stop_mqtt()

# --- Auth Routes ---
@app.post("/auth/signup", response_model=schemas.UserResponse)
def signup(user: schemas.UserCreate, db: Session = Depends(get_db)):
    try:
        db_user = db.query(models.User).filter(models.User.email == user.email).first()
        if db_user:
            raise HTTPException(status_code=400, detail="Email already registered")
        
        hashed_password = auth.get_password_hash(user.password)
        new_user = models.User(full_name=user.full_name, email=user.email, hashed_password=hashed_password)
        db.add(new_user)
        db.flush()
        
        # Auto-create a plant session and actuator state for new user
        new_session = models.PlantSession(user_id=new_user.id)
        db.add(new_session)
        db.flush()
        
        new_state = models.ActuatorState(session_id=new_session.id)
        db.add(new_state)
        db.add(models.UserThresholds(user_id=new_user.id))

        # Commit once so signup acts like a single transaction.
        db.commit()
        db.refresh(new_user)
        
        return new_user
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/auth/login", response_model=schemas.Token)
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.email == form_data.username).first()
    if not user or not auth.verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    access_token_expires = timedelta(minutes=auth.ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = auth.create_access_token(
        data={"sub": user.email}, expires_delta=access_token_expires
    )
    return {"access_token": access_token, "token_type": "bearer"}


# --- Dashboard API ---
@app.get("/api/sessions/current")
def get_current_session(current_user: models.User = Depends(auth.get_current_user), db: Session = Depends(get_db)):
    session = db.query(models.PlantSession).filter(models.PlantSession.user_id == current_user.id, models.PlantSession.status == 'growing').order_by(models.PlantSession.id.desc()).first()
    if not session:
        raise HTTPException(status_code=404, detail="No active session found")
    
    latest_reading = db.query(models.SensorReading).filter(models.SensorReading.session_id == session.id).order_by(models.SensorReading.id.desc()).first()
    actuator_state = db.query(models.ActuatorState).filter(models.ActuatorState.session_id == session.id).order_by(models.ActuatorState.id.desc()).first()
    latest_prediction = db.query(models.MLPrediction).filter(models.MLPrediction.session_id == session.id).order_by(models.MLPrediction.id.desc()).first()
    
    return {
        "session": session,
        "latest_reading": latest_reading,
        "actuator_state": actuator_state,
        "latest_prediction": latest_prediction
    }

@app.get("/api/history")
def get_history(limit: int = 50, current_user: models.User = Depends(auth.get_current_user), db: Session = Depends(get_db)):
    session = db.query(models.PlantSession).filter(models.PlantSession.user_id == current_user.id, models.PlantSession.status == 'growing').order_by(models.PlantSession.id.desc()).first()
    if not session:
        return []
    readings = db.query(models.SensorReading).filter(models.SensorReading.session_id == session.id).order_by(models.SensorReading.id.desc()).limit(limit).all()
    return readings

@app.post("/api/control")
def manual_control(control: schemas.ActuatorUpdate, current_user: models.User = Depends(auth.get_current_user), db: Session = Depends(get_db)):
    session = db.query(models.PlantSession).filter(models.PlantSession.user_id == current_user.id, models.PlantSession.status == 'growing').order_by(models.PlantSession.id.desc()).first()
    if not session:
        raise HTTPException(status_code=404, detail="No active session found")
        
    state = db.query(models.ActuatorState).filter(models.ActuatorState.session_id == session.id).order_by(models.ActuatorState.id.desc()).first()
    if not state:
        state = models.ActuatorState(session_id=session.id)
        db.add(state)
        
    if control.pump_on is not None: state.pump_on = control.pump_on
    if control.lights_on is not None: state.lights_on = control.lights_on
    if control.light_hours is not None: state.light_hours = control.light_hours
    
    db.commit()
    db.refresh(state)
    
    # Publish to MQTT
    mqtt_client.publish_command(state.pump_on, state.lights_on, state.light_hours)
    
    return {"status": "success", "state": state}


@app.get("/api/settings/thresholds", response_model=schemas.ThresholdsResponse)
def get_thresholds(current_user: models.User = Depends(auth.get_current_user), db: Session = Depends(get_db)):
    return get_or_create_thresholds(db, current_user.id)


@app.put("/api/settings/thresholds", response_model=schemas.ThresholdsResponse)
def update_thresholds(
    payload: schemas.ThresholdsUpdate,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(get_db)
):
    thresholds = get_or_create_thresholds(db, current_user.id)

    if payload.temp_min >= payload.temp_max:
        raise HTTPException(status_code=400, detail="temp_min must be less than temp_max")
    if payload.humidity_min >= payload.humidity_max:
        raise HTTPException(status_code=400, detail="humidity_min must be less than humidity_max")
    if payload.ph_min >= payload.ph_max:
        raise HTTPException(status_code=400, detail="ph_min must be less than ph_max")
    if payload.ec_min >= payload.ec_max:
        raise HTTPException(status_code=400, detail="ec_min must be less than ec_max")

    thresholds.temp_min = payload.temp_min
    thresholds.temp_max = payload.temp_max
    thresholds.humidity_min = payload.humidity_min
    thresholds.humidity_max = payload.humidity_max
    thresholds.ph_min = payload.ph_min
    thresholds.ph_max = payload.ph_max
    thresholds.ec_min = payload.ec_min
    thresholds.ec_max = payload.ec_max

    db.commit()
    db.refresh(thresholds)
    return thresholds

# --- WebSockets ---
class ConnectionManager:
    def __init__(self):
        self.active_connections: list[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        self.active_connections.remove(websocket)

    async def broadcast(self, message: str):
        for connection in self.active_connections:
            try:
                await connection.send_text(message)
            except:
                pass

manager = ConnectionManager()

@app.websocket("/ws/live")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            # We don't expect client messages, just keep connection open
            data = await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)
