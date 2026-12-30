"""Módulo Evaluación Automática: `uvicorn scoring.main:app --port 8007`."""
from shared.app_factory import create_app

from scoring.routes import router

app = create_app("scoring", "Evaluación Automática")
app.include_router(router)
