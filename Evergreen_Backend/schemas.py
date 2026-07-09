from pydantic import BaseModel, EmailStr
from typing import Optional, List
from datetime import datetime

# --- User Schemas ---
class UserCreate(BaseModel):
    full_name: str
    email: EmailStr
    password: str

class UserResponse(BaseModel):
    id: int
    full_name: str
    email: EmailStr
    created_at: datetime
    
    class Config:
        from_attributes = True

class Token(BaseModel):
    access_token: str
    token_type: str

# --- Sensor Schemas ---
class SensorData(BaseModel):
    temperature: float
    humidity: float
    water_level: int
    ec_value: float
    ph_value: float
    light_lux: float

class SensorResponse(SensorData):
    id: int
    session_id: int
    timestamp: datetime
    
    class Config:
        from_attributes = True

# --- Actuator Schemas ---
class ActuatorUpdate(BaseModel):
    pump_on: Optional[bool] = None
    lights_on: Optional[bool] = None
    light_hours: Optional[int] = None

class ActuatorResponse(BaseModel):
    id: int
    pump_on: bool
    lights_on: bool
    light_hours: int
    updated_at: datetime
    
    class Config:
        from_attributes = True

# --- ML Prediction Schemas ---
class PredictionResponse(BaseModel):
    health_score: float
    days_to_harvest: float
    need_irrigation: bool
    optimal_light: float
    growth_stage: str
    recommendations: List[str]
    
    class Config:
        from_attributes = True


class ThresholdsBase(BaseModel):
    temp_min: float
    temp_max: float
    humidity_min: float
    humidity_max: float
    ph_min: float
    ph_max: float
    ec_min: float
    ec_max: float


class ThresholdsUpdate(ThresholdsBase):
    pass


class ThresholdsResponse(ThresholdsBase):
    id: int
    user_id: int
    updated_at: datetime

    class Config:
        from_attributes = True
