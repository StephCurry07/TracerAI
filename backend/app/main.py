from fastapi import FastAPI

from app.routers import explain, extract, solve


def create_app() -> FastAPI:
    application = FastAPI(
        title="TracerAI API",
        version="1.0.0",
        description="Deterministic evidence reconstruction and grounded explanations for the TracerAI demo.",
    )
    application.include_router(solve.router)
    application.include_router(extract.router)
    application.include_router(explain.router)
    return application


app = create_app()
