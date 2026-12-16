from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.responses import JSONResponse

from app.core.config import get_settings

from app.core.database import (
    open_database,
    close_database,
    database_ready,
)

from app.routers.analytics import (
    router as analytics_router,
)

from app.routers.knowledge import (
    router as knowledge_router,
)

from app.routers.assistant import (
    router as assistant_router,
)

from app.routers.agents import router as agents_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    await open_database()

    try:
        yield
    finally:
        await close_database()


settings = get_settings()


app = FastAPI(
    title="FinCore Analytics and AI Service",
    description=(
        "Simulated financial calculations, "
        "risk analytics, knowledge retrieval "
        "and supervised AI decision support."
    ),
    version="1.0.0",
    lifespan=lifespan,
)


app.include_router(analytics_router)
app.include_router(knowledge_router)
app.include_router(assistant_router)
app.include_router(agents_router)


@app.get("/health", tags=["Health"])
async def health():
    return {
        "service": "fincore-analytics",
        "status": "healthy",
        "simulation": settings.simulation_mode,
        "ai_provider": settings.ai_provider,
    }


@app.get("/ready", tags=["Health"])
async def ready():
    connected = await database_ready()

    return JSONResponse(
        status_code=200 if connected else 503,
        content={
            "service": "fincore-analytics",
            "status": (
                "ready" if connected else "not_ready"
            ),
            "database": (
                "connected"
                if connected
                else "unavailable"
            ),
        },
    )