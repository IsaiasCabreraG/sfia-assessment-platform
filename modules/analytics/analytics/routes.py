"""API de reportes (solo docente/reclutador, sobre sus propias evaluaciones)."""
from uuid import UUID

from fastapi import APIRouter, Depends

from shared.db import get_conn
from shared.security import AuthUser, require_roles

from analytics import service

router = APIRouter()
docente = require_roles("teacher_recruiter")


@router.get("/analytics/session/{session_id}")
def session_report(session_id: UUID, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.session_report(cur, user, session_id)


@router.get("/analytics/evaluation/{evaluation_id}")
def evaluation_comparison(evaluation_id: UUID, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.evaluation_comparison(cur, user, evaluation_id)


@router.get("/analytics/execution/{execution_id}")
def execution_stats(execution_id: UUID, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    """Cuántos comenzaron, entregaron y faltan por revisar, y el tiempo medio por pregunta de una ejecución."""
    with conn.cursor() as cur:
        return service.execution_stats(cur, user, execution_id)
