"""JWT de la sesión del postulante. Se firma con una clave derivada: no sirve como token de usuario ni al revés."""
import time
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from shared.config import env

_bearer = HTTPBearer(auto_error=False)


def _key() -> str:
    return env("JWT_SECRET") + ":candidate-session"


def create_session_token(session_id: UUID) -> str:
    # Vigencia holgada: quien manda es la hora de cierre de la sesión, que se revisa en cada petición.
    return jwt.encode({"sub": str(session_id), "exp": int(time.time()) + 12 * 3600}, _key(), algorithm="HS256")


def session_auth(session_id: UUID, creds: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> UUID:
    if creds is None:
        raise HTTPException(status_code=401, detail="Falta el token")
    try:
        claims = jwt.decode(creds.credentials, _key(), algorithms=["HS256"], leeway=10)
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Sesión inválida o vencida: vuelve a entrar con tu token")
    if claims.get("sub") != str(session_id):
        raise HTTPException(status_code=403, detail="Este acceso no corresponde a la sesión")
    return session_id
