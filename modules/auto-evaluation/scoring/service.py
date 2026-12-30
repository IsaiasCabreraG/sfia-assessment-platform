"""Corrección (HU-20, 22, 23): las cerradas por comparación exacta; las abiertas con recomendación de la IA que el docente
acepta o cambia. El coding se puntúa a mano (HU-21 queda fuera). Todos los ítems pesan igual y sin responder vale 0."""
from uuid import UUID

from shared.errors import BadRequest, NotFound
from shared.events import emit_event
from shared.security import AuthUser

from runtime.service import sweep  # cierra las sesiones vencidas antes de mostrar resultados

from scoring import judge, repository

CLOSED = ("single_choice", "true_false")
JUDGED = ("open_question", "system_design", "debugging")


def score_of(a: dict) -> float | None:
    """Puntaje que cuenta (0 a 1), o None si falta que alguien lo decida."""
    if a["final_score"] is not None:
        return float(a["final_score"])
    if a["payload"] is None:
        return 0.0
    if a["type"] in CLOSED and a["auto_score"] is not None:
        return float(a["auto_score"])
    return None


def summary(answers: list[dict]) -> dict:
    """Total en porcentaje. Con ítems sin corregir es provisional: cuenta solo lo ya puntuado sobre el total."""
    scores = [score_of(a) for a in answers]
    pending = sum(1 for s in scores if s is None)
    done = sum(s for s in scores if s is not None)
    return {"score": round(100 * done / len(scores), 1) if scores else 0.0, "pending": pending,
            "answered": sum(1 for a in answers if a["payload"] is not None), "items": len(scores)}


def grade_closed(cur, answers: list[dict]) -> bool:
    """Corrige las cerradas respondidas que aún no tengan puntaje (HU-20)."""
    changed = False
    for a in answers:
        if a["type"] in CLOSED and a["payload"] is not None and a["auto_score"] is None:
            correct = repository.correct_value(cur, a["item_version_id"], a["type"])
            given = a["payload"]["option_id"] if a["type"] == "single_choice" else a["payload"]["value"]
            a["auto_score"] = 1 if given == correct else 0
            repository.set_auto(cur, a["attempt_id"], a["auto_score"])
            changed = True
    return changed


def _by_session(cur, session_ids: list) -> dict:
    out: dict = {sid: [] for sid in session_ids}
    for a in repository.answers(cur, session_ids):
        out[a["session_id"]].append(a)
    return out


def execution_results(cur, user: AuthUser, execution_id: UUID) -> dict:
    """Invitados de la ejecución con su estado y puntaje (HU-22-2, HU-32)."""
    x = repository.execution_of_owner(cur, execution_id, user.id)
    if x is None:
        raise NotFound("Ejecución no encontrada")
    sweep(cur, execution_id)
    rows = repository.invitees_with_session(cur, execution_id)
    answers = _by_session(cur, [r["session_id"] for r in rows if r["session_id"]])
    out = []
    for r in rows:
        status = r["status"] or "not_started"
        data = None
        if r["session_id"]:
            if status != "in_progress":
                grade_closed(cur, answers[r["session_id"]])
            data = summary(answers[r["session_id"]])
            if status == "in_progress":
                data = {**data, "score": None, "pending": None}
        out.append({**r, "status": status, "result": data})
    return {"execution": x, "invitees": out}


def _own_session(cur, user: AuthUser, session_id: UUID) -> dict:
    s = repository.session_of_owner(cur, session_id, user.id)
    if s is None:
        raise NotFound("Sesión no encontrada")
    sweep(cur, s["execution_id"])
    return repository.session_of_owner(cur, session_id, user.id)


def review(cur, user: AuthUser, session_id: UUID) -> dict:
    """La sesión completa para revisar: enunciado, correcta o referencia, respuesta, rúbrica y puntajes."""
    s = _own_session(cur, user, session_id)
    if s["status"] == "in_progress":
        raise BadRequest("La persona todavía está rindiendo")
    answers = _by_session(cur, [session_id])[session_id]
    grade_closed(cur, answers)
    items = []
    for a in answers:
        item = {k: a[k] for k in ("position", "type", "statement", "level", "skill_code", "skill_name", "evaluation_goal",
                                  "time_spent_ms", "changes", "estimated_minutes", "comment", "ai_details", "ai_model",
                                  "final_details", "reviewed_at")}
        item["response"] = a["payload"]
        for key in ("auto_score", "ai_score", "final_score"):
            item[key] = None if a[key] is None else float(a[key])
        item["score"] = score_of(a)
        if a["type"] == "single_choice":
            options = {o["position"]: o for o in repository.options(cur, a["item_version_id"])}
            item["options"] = [{"id": p, "text": options[p]["text"], "is_correct": options[p]["is_correct"]} for p in a["option_order"]]
        elif a["type"] == "true_false":
            item["correct_answer"] = repository.correct_value(cur, a["item_version_id"], a["type"])
        else:
            item.update(repository.type_detail(cur, a["item_version_id"], a["type"]))
            item["rubric"] = repository.rubric(cur, a["item_version_id"])
        items.append(item)
    return {"session": s, "items": items, "summary": summary(answers), "focus_events": repository.focus_events(cur, session_id)}


def recommend(cur, conn, user: AuthUser, session_id: UUID, authorization: str) -> dict:
    """Genera la recomendación de la IA de las abiertas que no la tengan (bajo demanda, HU-22). Cada una se confirma por
    separado, así un fallo del proveedor no pierde las anteriores."""
    s = _own_session(cur, user, session_id)
    if s["status"] == "in_progress":
        raise BadRequest("La persona todavía está rindiendo")
    conn.commit()
    failed, done = [], 0
    for a in _by_session(cur, [session_id])[session_id]:
        if a["type"] not in JUDGED or a["payload"] is None or a["ai_score"] is not None:
            continue
        detail = repository.type_detail(cur, a["item_version_id"], a["type"])
        rubric = repository.rubric(cur, a["item_version_id"])
        if not rubric:
            failed.append({"position": a["position"], "error": "El ítem no tiene rúbrica"})
            continue
        context = "".join(f"{label}: {detail[key]}\n" for key, label in (
            ("scenario", "Escenario"), ("code", "Código"), ("symptom_expected", "Resultado esperado"),
            ("symptom_observed", "Resultado observado")) if detail.get(key))
        prompt = judge.build_prompt(a["statement"], detail.get("reference_answer", ""), rubric, a["payload"]["text"], context)
        conn.commit()  # no mantener la transacción abierta mientras responde la IA
        try:
            details, model = judge.judge(prompt, rubric, authorization)
        except Exception as e:  # el error se informa por ítem
            failed.append({"position": a["position"], "error": getattr(e, "mensaje", str(e))})
            continue
        repository.set_ai(cur, a["attempt_id"], round(judge.weighted(details["criteria"]), 4), details, model)
        conn.commit()
        done += 1
    return {"recommended": done, "failed": failed}


def _attempt(cur, user: AuthUser, session_id: UUID, position: int) -> dict:
    s = _own_session(cur, user, session_id)
    if s["status"] == "in_progress":
        raise BadRequest("La persona todavía está rindiendo")
    found = next((a for a in _by_session(cur, [session_id])[session_id] if a["position"] == position), None)
    if found is None:
        raise NotFound("Ítem no encontrado")
    return found


def set_score(cur, user: AuthUser, session_id: UUID, position: int, score: float | None, criteria: list[int] | None,
              comment: str | None) -> dict:
    """Decisión del docente sobre un ítem (HU-23): un puntaje directo o el nivel de cada criterio de la rúbrica."""
    a = _attempt(cur, user, session_id, position)
    details = None
    if criteria is not None:
        rubric = repository.rubric(cur, a["item_version_id"])
        if len(criteria) != len(rubric) or any(c not in (0, 1, 2, 3) for c in criteria):
            raise BadRequest("Indica un nivel de 0 a 3 por cada criterio de la rúbrica")
        details = {"criteria": [{"name": r["name"], "weight": r["weight"], "score": c} for r, c in zip(rubric, criteria)]}
        score = judge.weighted(details["criteria"])
    if score is None or not 0 <= score <= 1:
        raise BadRequest("El puntaje debe estar entre 0 y 1")
    repository.set_final(cur, a["attempt_id"], round(score, 4), details, (comment or "").strip()[:1000] or None, user.id)
    _emit_scored(cur, session_id)
    return review(cur, user, session_id)


def clear_score(cur, user: AuthUser, session_id: UUID, position: int) -> dict:
    a = _attempt(cur, user, session_id, position)
    repository.clear_final(cur, a["attempt_id"])
    return review(cur, user, session_id)


def accept_all(cur, user: AuthUser, session_id: UUID) -> dict:
    """Acepta las recomendaciones de la IA que el docente aún no decidió."""
    s = _own_session(cur, user, session_id)
    if s["status"] == "in_progress":
        raise BadRequest("La persona todavía está rindiendo")
    for a in _by_session(cur, [session_id])[session_id]:
        if a["final_score"] is None and a["ai_score"] is not None:
            repository.set_final(cur, a["attempt_id"], a["ai_score"], a["ai_details"], None, user.id)
    _emit_scored(cur, session_id)
    return review(cur, user, session_id)


def _emit_scored(cur, session_id: UUID) -> None:
    """`EvaluationScored` cuando ya no queda ningún ítem por corregir."""
    answers = _by_session(cur, [session_id])[session_id]
    result = summary(answers)
    if result["pending"] == 0:
        emit_event(cur, "EvaluationScored", session_id, {"session_id": str(session_id), "overall_score": result["score"]})
