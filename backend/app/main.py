import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .database import Base, engine
from .routers import auth, alarms, tasks, statistics, schedule


Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="Smart Alarm API",
    description="Backend API for Smart Alarm application",
    version="1.0.0"
)

# Локальный фронтенд может открываться с любого порта (Live Server, file://).
# В продакшене список источников задаётся через CORS_ORIGINS.
cors_origins = os.getenv("CORS_ORIGINS", "*")
allowed_origins = [
    origin.strip()
    for origin in cors_origins.split(",")
    if origin.strip()
]
allow_all_origins = "*" in allowed_origins

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if allow_all_origins else allowed_origins,
    allow_origin_regex=(
        None
        if allow_all_origins
        else r"https?://(localhost|127\.0\.0\.1)(:\d+)?"
    ),
    allow_credentials=not allow_all_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(alarms.router)
app.include_router(tasks.router)
app.include_router(statistics.router)
app.include_router(schedule.router)


@app.get("/")
def root():
    return {
        "message": "Smart Alarm API",
        "status": "running"
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy"
    }
