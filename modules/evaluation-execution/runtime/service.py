"""Reglas de la rendición (HU-17, 18, 19, 39 y 40). El reloj que manda es el de la base de datos."""
import hashlib
import random
import re
from datetime import timedelta
from uuid import UUID

from shared.errors import BadRequest, NotFound
from shared.events import emit_event

from runtime import repository
from runtime.tokens import create_session_token

GRACE = timedelta(seconds=5)  # margen para un guardado que venía en camino al llegar a cero
MAX_TEXT = 20_000
# Opciones que dependen de su posición: no se mueven al desordenar (HU-39).
DEPENDENT_OPTION = re.compile(r"(todas|ninguna|ambas|solo)\b.*\b(anteriores|opciones|alternativas)|\bay b\b|^(a|b|c|d) y (b|c|d)\b", re.I)


def option_order(options: list[dict], seed: str) -> list[int]:
    fixed = [o["position"] for o in options if DEPENDENT_OPTION.search(o["text"].strip())]
    free = [o["position"] for o in options if o["position"] not in fixed]
    random.Random(seed).shuffle(free)
    return free + fixed


def _by_token(cur, token: str) -> dict:
    access = repository.access_by_token(cur, hashlib.sha256((token or "").strip().encode()).hexdigest())
    if access is None:
        raise NotFound("El token no es válido. Revisa que esté completo o pide uno nuevo a quien te invitó.")
    return access


def _mask(email: str) -> str:
    local, _, domain = email.partition("@")
    return f"{local[:2]}***@{domain}"


def _close_if_due(cur, conn, s: dict) -> dict:
    """Cierra la sesión vencida (timer del servidor). Se confirma aparte: aunque luego se rechace la petición, queda cerrada."""
    if s["status"] != "in_progress" or s["now"] < s["deadline"] + GRACE:
        return s
    finish(cur, s, "timeout")
    conn.commit()
    return repository.get_session(cur, s["id"])


def finish(cur, s: dict, reason: str) -> None:
    repository.accumulate_time(cur, s["id"])
    repository.set_current(cur, s["id"], None)
    answered = sum(1 for a in repository.attempts(cur, s["id"]) if a["payload"] is not None)
    abandoned = reason != "submitted" and answered == 0
    finished_at = min(s["now"], s["deadline"])
    repository.close_session(cur, s["id"], "abandoned" if abandoned else "completed", reason, finished_at)
    if abandoned:
        emit_event(cur, "SessionAbandoned", s["id"], {"session_id": str(s["id"]), "abandoned_at": finished_at.isoformat(),
                                                      "last_item": s["current_position"]})
    else:
        emit_event(cur, "SessionCompleted", s["id"], {"session_id": str(s["id"]), "completed_at": finished_at.isoformat(),
                                                      "items_answered": answered})


def sweep(cur, execution_id: UUID) -> None:
    """Cierra las sesiones vencidas que nadie volvió a abrir."""
    for session_id in repository.expired_sessions(cur, execution_id):
        s = repository.get_session(cur, session_id, lock=True)
        if s["status"] == "in_progress":
            finish(cur, s, "timeout")


def access(cur, conn, token: str) -> dict:
    """Lo que se muestra antes de empezar, sin crear nada."""
    a = _by_token(cur, token)
    state = "ready"
    if a["session_id"]:
        s = _close_if_due(cur, conn, repository.get_session(cur, a["session_id"], lock=True))
        state = "in_progress" if s["status"] == "in_progress" else "finished"
    if state == "ready":
        state = "not_started" if a["now"] < a["starts_at"] else "closed" if a["now"] >= a["ends_at"] else "ready"
    if state == "in_progress" and a["now"] >= a["ends_at"]:
        state = "finished"
    remaining = int((a["ends_at"] - a["now"]).total_seconds() // 60)
    return {"state": state, "evaluation_name": a["evaluation_name"], "execution_name": a["execution_name"],
            "email": _mask(a["email"]), "starts_at": a["starts_at"], "ends_at": a["ends_at"],
            "duration_minutes": a["duration_minutes"], "available_minutes": max(0, min(a["duration_minutes"], remaining)),
            "items_count": a["items_count"], "max_focus_losses": a["max_focus_losses"]}


def start(cur, conn, token: str, name: str | None, accept: bool) -> dict:
    """Inicia la sesión (o la retoma si sigue abierta). Un solo intento por invitación."""
    a = _by_token(cur, token)
    repository.lock_invitee(cur, a["invitee_id"])
    existing = repository.session_by_invitee(cur, a["invitee_id"])
    if existing:
        s = _close_if_due(cur, conn, repository.get_session(cur, existing["id"], lock=True))
        if s["status"] != "in_progress":
            raise BadRequest("Ya entregaste esta evaluación")
        return {"access_token": create_session_token(s["id"]), "session": view(cur, s)}
    if a["now"] < a["starts_at"]:
        raise BadRequest("La evaluación todavía no comienza")
    if a["now"] >= a["ends_at"]:
        raise BadRequest("El plazo para rendir esta evaluación ya terminó")
    name = " ".join((name or "").split())
    if len(name) < 3 or len(name) > 120:
        raise BadRequest("Escribe tu nombre completo")
    if not accept:
        raise BadRequest("Debes aceptar las condiciones para comenzar")
    items = repository.design_items(cur, a["design_id"])
    if not items:
        raise BadRequest("La evaluación no tiene ítems")
    session_id = repository.insert_session(cur, a["execution_id"], a["invitee_id"], name, a["duration_minutes"])["id"]
    for position, item in enumerate(items, start=1):
        order = None
        if item["type"] == "single_choice":
            options = repository.option_texts(cur, item["item_version_id"])
            order = (option_order(options, f"{a['execution_id']}:{item['item_version_id']}") if a["shuffle_options"]
                     else [o["position"] for o in options])
        repository.insert_attempt(cur, session_id, item["item_version_id"], position, order)
    emit_event(cur, "SessionStarted", session_id, {"session_id": str(session_id), "evaluation_id": str(a["evaluation_id"]),
                                                   "candidate_id": str(a["invitee_id"]), "org_id": None})
    return {"access_token": create_session_token(session_id), "session": view(cur, repository.get_session(cur, session_id))}


def view(cur, s: dict) -> dict:
    remaining = max(0, int((s["deadline"] - s["now"]).total_seconds() * 1000)) if s["status"] == "in_progress" else 0
    return {"id": s["id"], "status": s["status"], "finish_reason": s["finish_reason"], "evaluation_name": s["evaluation_name"],
            "participant_name": s["participant_name"], "remaining_ms": remaining, "current_position": s["current_position"],
            "focus_losses": s["focus_losses"], "max_focus_losses": s["max_focus_losses"],
            "items": [{"position": a["position"], "type": a["type"], "answered": a["payload"] is not None}
                      for a in repository.attempts(cur, s["id"])]}


def _session(cur, conn, session_id: UUID, open_only=False) -> dict:
    s = repository.get_session(cur, session_id, lock=True)
    if s is None:
        raise NotFound("Sesión no encontrada")
    s = _close_if_due(cur, conn, s)
    if open_only and s["status"] != "in_progress":
        raise BadRequest("La evaluación ya fue entregada")
    return s


def get_session(cur, conn, session_id: UUID) -> dict:
    return view(cur, _session(cur, conn, session_id))


def _attempt(cur, session_id: UUID, position: int) -> dict:
    found = next((a for a in repository.attempts(cur, session_id) if a["position"] == position), None)
    if found is None:
        raise NotFound("Ítem no encontrado")
    return found


def get_item(cur, conn, session_id: UUID, position: int) -> dict:
    """Un ítem a la vez (HU-18), sin nada que revele la respuesta. Se puede volver a cualquiera (HU-18-2)."""
    s = _session(cur, conn, session_id, open_only=True)
    a = _attempt(cur, session_id, position)
    repository.accumulate_time(cur, session_id)
    repository.set_current(cur, session_id, position)
    item = repository.item_public(cur, a["item_version_id"], a["type"])
    if a["type"] == "single_choice":
        texts = {o["position"]: o["text"] for o in repository.option_texts(cur, a["item_version_id"])}
        item["options"] = [{"id": p, "text": texts[p]} for p in a["option_order"]]
    return {"position": position, "item": item, "response": a["payload"],
            "remaining_ms": max(0, int((s["deadline"] - s["now"]).total_seconds() * 1000))}


def _payload(item_type: str, raw: dict, option_ids: list[int] | None) -> dict | None:
    """Valida la respuesta según el tipo. `None` significa sin responder."""
    if item_type == "single_choice":
        value = raw.get("option_id")
        if value is None:
            return None
        if not isinstance(value, int) or isinstance(value, bool) or value not in (option_ids or []):
            raise BadRequest("Alternativa no válida")
        return {"option_id": value}
    if item_type == "true_false":
        value = raw.get("value")
        if value is None:
            return None
        if not isinstance(value, bool):
            raise BadRequest("Responde verdadero o falso")
        return {"value": value}
    key = "code" if item_type == "coding" else "text"
    value = raw.get(key)
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if not isinstance(value, str):
        raise BadRequest("Respuesta no válida")
    if len(value) > MAX_TEXT:
        raise BadRequest(f"La respuesta admite hasta {MAX_TEXT} caracteres")
    return {key: value.replace("\x00", "")}


def save_response(cur, conn, session_id: UUID, position: int, raw: dict) -> dict:
    """Guarda (o borra) la respuesta de un ítem (HU-19)."""
    s = _session(cur, conn, session_id, open_only=True)
    a = _attempt(cur, session_id, position)
    payload = _payload(a["type"], raw, a["option_order"])
    if payload != a["payload"]:
        if payload is None:
            repository.delete_response(cur, a["id"])
        else:
            repository.save_response(cur, a["id"], payload)
            emit_event(cur, "ResponseSubmitted", session_id, {"session_id": str(session_id), "attempt_id": str(a["id"]),
                                                              "item_version_id": str(a["item_version_id"])})
    return {"position": position, "answered": payload is not None,
            "remaining_ms": max(0, int((s["deadline"] - s["now"]).total_seconds() * 1000))}


def focus_lost(cur, conn, session_id: UUID, away_ms: int | None) -> dict:
    """Registra una salida de la pestaña o ventana (HU-40). Con un máximo definido, al alcanzarlo se entrega."""
    s = _session(cur, conn, session_id, open_only=True)
    repository.insert_focus(cur, session_id, s["current_position"], max(0, min(away_ms or 0, 24 * 3600 * 1000)))
    s = repository.get_session(cur, session_id)
    if s["max_focus_losses"] and s["focus_losses"] >= s["max_focus_losses"]:
        finish(cur, s, "focus")
        s = repository.get_session(cur, session_id)
    return view(cur, s)


def submit(cur, conn, session_id: UUID) -> dict:
    s = _session(cur, conn, session_id)
    if s["status"] == "in_progress":
        finish(cur, s, "submitted")
        s = repository.get_session(cur, session_id)
    return view(cur, s)
