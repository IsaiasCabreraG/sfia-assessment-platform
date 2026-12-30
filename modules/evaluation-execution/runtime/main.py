"""Módulo Ejecución de Evaluaciones: `uvicorn runtime.main:app --port 8006`."""
from shared.app_factory import create_app

from runtime.routes import router

app = create_app("execution", "Ejecución de Evaluaciones")
app.include_router(router)
