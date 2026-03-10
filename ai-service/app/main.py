from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routers import ess_router, strategy_parser_router

app = FastAPI(
    title="Second Brain AI Service",
    description="NLP and ML microservice for The Second Brain trading co-pilot",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(ess_router.router, tags=["ESS"])
app.include_router(strategy_parser_router.router, tags=["Strategy Parser"])


@app.get("/health")
async def health():
    return {"status": "ok", "service": "ai-service"}
