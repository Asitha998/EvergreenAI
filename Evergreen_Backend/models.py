from sqlalchemy import Boolean, Column, ForeignKey, Integer, Float, String, DateTime, Text, JSON
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship
from database import Base

class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(100))
    email = Column(String(100), unique=True, index=True)
    hashed_password = Column(String(255))
    created_at = Column(DateTime(timezone=True), server_default=func.now())

class PlantSession(Base):
    __tablename__ = "plant_sessions"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"))
    plant_type = Column(String(50), default='Lettuce')
    start_date = Column(DateTime(timezone=True), server_default=func.now())
    expected_harvest = Column(DateTime(timezone=True))
    status = Column(String(20), default='growing')
    
    user = relationship("User")

class SensorReading(Base):
    __tablename__ = "sensor_readings"
    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("plant_sessions.id"))
    timestamp = Column(DateTime(timezone=True), server_default=func.now())
    temperature = Column(Float)
    humidity = Column(Float)
    water_level = Column(Integer)
    ec_value = Column(Float)
    ph_value = Column(Float)
    light_lux = Column(Float)

class ActuatorState(Base):
    __tablename__ = "actuator_state"
    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("plant_sessions.id"), nullable=True)
    pump_on = Column(Boolean, default=False)
    lights_on = Column(Boolean, default=True)
    light_hours = Column(Integer, default=16)
    updated_at = Column(DateTime(timezone=True), onupdate=func.now(), server_default=func.now())

class MLPrediction(Base):
    __tablename__ = "ml_predictions"
    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("plant_sessions.id"))
    timestamp = Column(DateTime(timezone=True), server_default=func.now())
    health_score = Column(Float)
    days_to_harvest = Column(Float)
    need_irrigation = Column(Boolean)
    optimal_light = Column(Float)
    growth_stage = Column(String(50))
    recommendations = Column(JSON)


class UserThresholds(Base):
    __tablename__ = "user_thresholds"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), unique=True, index=True)
    temp_min = Column(Float, default=22.0)
    temp_max = Column(Float, default=30.0)
    humidity_min = Column(Float, default=50.0)
    humidity_max = Column(Float, default=85.0)
    ph_min = Column(Float, default=5.5)
    ph_max = Column(Float, default=7.0)
    ec_min = Column(Float, default=1.0)
    ec_max = Column(Float, default=3.0)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now(), server_default=func.now())
