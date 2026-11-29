import sys
import asyncio

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.multimodal_routes import router as multimodal_router
from app.api.routes.video_routes import router as video_router
from app.config.settings import settings


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="Multimodal processing service for OMRAGUL"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(multimodal_router)
app.include_router(video_router)



@app.get("/health")
async def health_check():

    return {
        "status": "UP",
        "service": "multimodal-service"
    }