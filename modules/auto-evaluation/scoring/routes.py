"""API de corrección (solo docente/reclutador, sobre sus propias evaluaciones)."""
from uuid import UUID

from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel

from shared.db import get_conn
from shared.security import AuthUser, require_roles

from scoring import service

router = APIRouter()
docente = require_roles("teacher_recruiter")


class ScoreBody(BaseModel):
    score: float | None = None
    criteria: list[int] | None = None
    comment: str | None = None


@router.get("/executions/{execution_id}/results")
def results(execution_id: UUID, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.execution_results(cur, user, execution_id)


@router.get("/sessions/{session_id}/review")
def review(session_id: UUID, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.review(cur, user, session_id)


@router.post("/sessions/{session_id}/recommend")
def recommend(session_id: UUID, authorization: str = Header(...), user: AuthUser = Depends(docente),
              conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.recommend(cur, conn, user, session_id, authorization)


@router.put("/sessions/{session_id}/items/{position}/score")
def set_score(session_id: UUID, position: int, body: ScoreBody, user: AuthUser = Depends(docente),
              conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.set_score(cur, user, session_id, position, body.score, body.criteria, body.comment)


@router.delete("/sessions/{session_id}/items/{position}/score")
def clear_score(session_id: UUID, position: int, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.clear_score(cur, user, session_id, position)


@router.post("/sessions/{session_id}/accept")
def accept(session_id: UUID, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.accept_all(cur, user, session_id)
