"""API del postulante. Se entra con el token de la invitación; después, con el JWT de la sesión."""
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from shared.db import get_conn

from runtime import service
from runtime.tokens import session_auth

router = APIRouter()


class TokenBody(BaseModel):
    token: str


class StartBody(TokenBody):
    name: str | None = None
    accept: bool = False


class ResponseBody(BaseModel):
    payload: dict


class FocusBody(BaseModel):
    away_ms: int | None = None


@router.post("/access")
def access(body: TokenBody, conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.access(cur, conn, body.token)


@router.post("/sessions", status_code=201)
def start(body: StartBody, conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.start(cur, conn, body.token, body.name, body.accept)


@router.get("/sessions/{session_id}")
def get_session(session_id: UUID = Depends(session_auth), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.get_session(cur, conn, session_id)


@router.get("/sessions/{session_id}/items/{position}")
def get_item(position: int, session_id: UUID = Depends(session_auth), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.get_item(cur, conn, session_id, position)


@router.put("/sessions/{session_id}/items/{position}/response")
def save_response(position: int, body: ResponseBody, session_id: UUID = Depends(session_auth),
                  conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.save_response(cur, conn, session_id, position, body.payload)


@router.post("/sessions/{session_id}/focus")
def focus(body: FocusBody, session_id: UUID = Depends(session_auth), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.focus_lost(cur, conn, session_id, body.away_ms)


@router.post("/sessions/{session_id}/finish")
def finish(session_id: UUID = Depends(session_auth), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.submit(cur, conn, session_id)
