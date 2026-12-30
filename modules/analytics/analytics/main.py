"""Módulo Analítica y Reportes: `uvicorn analytics.main:app --port 8008`."""
from shared.app_factory import create_app

from analytics.routes import router

app = create_app("analytics", "Analítica y Reportes")
app.include_router(router)
