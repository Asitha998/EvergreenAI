import os
import pickle

import numpy as np
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

MODEL_PATH = os.path.join(os.path.dirname(__file__), "farm_model.pkl")


def generate_training_data(n=2000):
    np.random.seed(42)
    temp = np.random.uniform(22, 35, n)
    humidity = np.random.uniform(50, 95, n)
    water_level = np.random.randint(0, 2, n)
    ec_value = np.random.uniform(0.5, 3.5, n)
    ph_value = np.random.uniform(4.5, 8.5, n)
    light_hours = np.random.uniform(8, 20, n)
    days_planted = np.random.uniform(0, 60, n)

    x_data = np.column_stack([temp, humidity, water_level, ec_value, ph_value, light_hours, days_planted])

    health = 100 * np.ones(n)
    health -= np.clip((temp - 28) * 4, 0, 40)
    health -= np.clip((22 - temp) * 3, 0, 30)
    health -= np.clip((humidity - 80) * 1.5, 0, 20)
    health -= np.where(water_level == 0, 25, 0)
    health -= np.abs(ec_value - 2.0) * 10
    health -= np.abs(ph_value - 6.2) * 8
    health -= np.clip((light_hours - 16) * 2, 0, 15)
    health -= np.clip((12 - light_hours) * 2, 0, 20)
    health += np.random.normal(0, 3, n)
    health_score = np.clip(health, 0, 100)

    base_harvest = 35 + np.random.uniform(-5, 5, n)
    harvest_adj = base_harvest - (health_score / 100) * 10 + days_planted * 0.3
    days_to_harvest = np.clip(harvest_adj - days_planted, 1, 60)

    irrig_score = (water_level == 0).astype(int)
    irrig_score += (temp > 30).astype(int)
    irrig_score += (humidity < 60).astype(int)
    need_irrigation = (irrig_score >= 1).astype(int)

    optimal_light = np.where(temp > 30, 14, 16)
    optimal_light = np.where(ph_value < 5.5, optimal_light - 1, optimal_light)
    opt_light = optimal_light + np.random.randint(-1, 2, n)
    opt_light = np.clip(opt_light, 10, 18).astype(float)

    return x_data, health_score, days_to_harvest, need_irrigation, opt_light


def train_models():
    print("Training ML models...")
    x_data, health, harvest, irrigation, light_rec = generate_training_data()

    models = {}

    pipe_health = Pipeline([("scaler", StandardScaler()), ("model", RandomForestRegressor(n_estimators=80, random_state=42))])
    pipe_health.fit(x_data, health)
    models["health"] = pipe_health

    pipe_harvest = Pipeline([("scaler", StandardScaler()), ("model", RandomForestRegressor(n_estimators=80, random_state=42))])
    pipe_harvest.fit(x_data, harvest)
    models["harvest"] = pipe_harvest

    pipe_irrig = Pipeline([("scaler", StandardScaler()), ("model", RandomForestClassifier(n_estimators=80, random_state=42))])
    pipe_irrig.fit(x_data, irrigation)
    models["irrigation"] = pipe_irrig

    pipe_light = Pipeline([("scaler", StandardScaler()), ("model", RandomForestRegressor(n_estimators=80, random_state=42))])
    pipe_light.fit(x_data, light_rec)
    models["light"] = pipe_light

    with open(MODEL_PATH, "wb") as file:
        pickle.dump(models, file)

    return models


def load_models():
    if not os.path.exists(MODEL_PATH):
        return train_models()
    with open(MODEL_PATH, "rb") as file:
        return pickle.load(file)


_MODELS = None


def get_models():
    global _MODELS
    if _MODELS is None:
        _MODELS = load_models()
    return _MODELS


def predict(temp, humidity, water_level, ec_value, ph_value, light_hours, days_planted):
    models = get_models()
    x_data = np.array([[temp, humidity, water_level, ec_value, ph_value, light_hours, days_planted]])

    health = float(np.clip(models["health"].predict(x_data)[0], 0, 100))
    days_harvest = float(np.clip(models["harvest"].predict(x_data)[0], 0, 60))
    need_irrig = int(models["irrigation"].predict(x_data)[0])
    opt_light = float(np.clip(models["light"].predict(x_data)[0], 10, 18))

    recs = []
    if temp > 30:
        recs.append("Temperature high - increase ventilation")
    if temp < 24:
        recs.append("Temperature low - check heating")
    if humidity > 85:
        recs.append("Humidity high - improve air circulation")
    if water_level == 0:
        recs.append("Water tank low - refill immediately")
    if ec_value < 1.0:
        recs.append("EC low - add nutrients")
    if ec_value > 3.0:
        recs.append("EC high - dilute nutrient solution")
    if ph_value < 5.5:
        recs.append("pH too acidic - add pH Up")
    if ph_value > 7.0:
        recs.append("pH too alkaline - add pH Down")
    if need_irrig:
        recs.append("Irrigation recommended now")
    if not recs:
        recs.append("All parameters optimal - plants thriving")

    if days_planted < 7:
        stage = "Germination"
    elif days_planted < 20:
        stage = "Seedling"
    elif days_planted < 40:
        stage = "Vegetative"
    else:
        stage = "Harvest Ready" if days_harvest < 5 else "Maturing"

    return {
        "health_score": round(health, 1),
        "days_to_harvest": round(days_harvest, 1),
        "need_irrigation": bool(need_irrig),
        "optimal_light": round(opt_light, 1),
        "recommendations": recs,
        "growth_stage": stage,
    }
