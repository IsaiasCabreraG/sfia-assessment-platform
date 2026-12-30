"""Reportes (HU-24) y comparación de ejecuciones (HU-32), calculados al pedirlos a partir de las sesiones corregidas."""
from uuid import UUID

from shared.errors import BadRequest, NotFound
from shared.security import AuthUser

from scoring import repository
from scoring import service as scoring

GAP_THRESHOLD = 60  # bajo este porcentaje una skill se marca como brecha


def _finished(cur, execution_id) -> dict:
    """{sesión: respuestas} de las sesiones completadas, con las cerradas ya corregidas."""
    ids = [r["session_id"] for r in repository.invitees_with_session(cur, execution_id) if r["status"] == "completed"]
    answers = scoring._by_session(cur, ids)
    for a in answers.values():
        scoring.grade_closed(cur, a)
    return answers


def _percentile(score: float, others: list[float]) -> dict | None:
    """Porcentaje del grupo (la persona incluida) con un puntaje menor, contando los empates a la mitad."""
    if len(others) < 2:
        return None
    below = sum(1 for o in others if o < score) + 0.5 * sum(1 for o in others if o == score)
    return {"percentile": round(100 * below / len(others)), "group_size": len(others)}


def _evaluation_executions(cur, evaluation_id, owner_id) -> list[dict]:
    cur.execute("SELECT x.id, x.name, x.starts_at, x.ends_at FROM evaluation.executions x JOIN evaluation.evaluations e "
                "ON e.id = x.evaluation_id WHERE e.id = %s AND e.owner_id = %s ORDER BY x.starts_at", (evaluation_id, owner_id))
    return cur.fetchall()


def session_report(cur, user: AuthUser, session_id: UUID) -> dict:
    """Puntaje final, desglose por skill con brechas, proceso y percentiles de una persona (HU-24)."""
    s = repository.session_of_owner(cur, session_id, user.id)
    if s is None:
        raise NotFound("Sesión no encontrada")
    if s["status"] == "in_progress":
        raise BadRequest("La persona todavía está rindiendo")
    answers = scoring._by_session(cur, [session_id])[session_id]
    scoring.grade_closed(cur, answers)
    total = scoring.summary(answers)
    skills: dict = {}
    for a in answers:
        skills.setdefault(a["skill_code"], {"code": a["skill_code"], "name": a["skill_name"], "answers": []})["answers"].append(a)
    by_skill = []
    for sk in skills.values():
        r = scoring.summary(sk["answers"])
        levels = sorted({a["level"] for a in sk["answers"]})
        by_skill.append({"code": sk["code"], "name": sk["name"], "score": r["score"], "items": r["items"], "pending": r["pending"],
                         "levels": levels, "gap": r["pending"] == 0 and r["score"] < GAP_THRESHOLD})
    execution = repository.execution_of_owner(cur, s["execution_id"], user.id)
    mine = _finished(cur, s["execution_id"])
    group = [scoring.summary(a)["score"] for a in mine.values()]
    all_group = [scoring.summary(a)["score"] for x in _evaluation_executions(cur, execution["evaluation_id"], user.id)
                 for a in _finished(cur, x["id"]).values()]
    ranked = s["status"] == "completed" and total["pending"] == 0
    events = repository.focus_events(cur, session_id)
    return {
        "session": s, "execution_name": execution["name"], "evaluation_name": execution["evaluation_name"],
        "total": total, "skills": sorted(by_skill, key=lambda k: k["code"]), "gap_threshold": GAP_THRESHOLD,
        "process": {
            "total_ms": int((s["finished_at"] - s["started_at"]).total_seconds() * 1000),
            "focus_losses": len(events), "away_ms": sum(e["away_ms"] or 0 for e in events),
            "changes": sum(a["changes"] for a in answers),
            "items": [{"position": a["position"], "type": a["type"], "skill_code": a["skill_code"], "time_spent_ms": a["time_spent_ms"],
                       "estimated_minutes": a["estimated_minutes"], "changes": a["changes"], "score": scoring.score_of(a)}
                      for a in answers],
        },
        "benchmark": {"execution": _percentile(total["score"], group) if ranked else None,
                      "evaluation": _percentile(total["score"], all_group) if ranked else None},
    }


def evaluation_comparison(cur, user: AuthUser, evaluation_id: UUID) -> dict:
    """Las ejecuciones de una evaluación, lado a lado (HU-32)."""
    cur.execute("SELECT id, name FROM evaluation.evaluations WHERE id = %s AND owner_id = %s", (evaluation_id, user.id))
    evaluation = cur.fetchone()
    if evaluation is None:
        raise NotFound("Evaluación no encontrada")
    out = []
    for x in _evaluation_executions(cur, evaluation_id, user.id):
        rows = repository.invitees_with_session(cur, x["id"])
        summaries = [scoring.summary(a) for a in _finished(cur, x["id"]).values()]
        scores = [s["score"] for s in summaries]
        out.append({**x, "invited": len(rows), "started": sum(1 for r in rows if r["session_id"]),
                    "completed": len(scores), "pending": sum(1 for s in summaries if s["pending"]),
                    "average": round(sum(scores) / len(scores), 1) if scores else None,
                    "min": min(scores) if scores else None, "max": max(scores) if scores else None})
    return {"evaluation": evaluation, "executions": out}


def execution_stats(cur, user: AuthUser, execution_id: UUID) -> dict:
    """Datos de una ejecución: cuántos la comenzaron y entregaron, cuántos faltan por revisar y cómo les fue por pregunta."""
    execution = repository.execution_of_owner(cur, execution_id, user.id)
    if execution is None:
        raise NotFound("Ejecución no encontrada")
    scoring.sweep(cur, execution_id)
    rows = repository.invitees_with_session(cur, execution_id)
    finished = _finished(cur, execution_id)
    summaries = [scoring.summary(a) for a in finished.values()]
    scores = [s["score"] for s in summaries]
    durations = [int((r["finished_at"] - r["started_at"]).total_seconds() * 1000) for r in rows
                 if r["status"] == "completed" and r["finished_at"] and r["started_at"]]
    per_item: dict = {}
    for answers in finished.values():
        for a in answers:
            p = per_item.setdefault(a["position"], {"position": a["position"], "type": a["type"], "skill_code": a["skill_code"],
                                                    "level": a["level"], "estimated_minutes": a["estimated_minutes"], "times": [], "scores": []})
            if a["payload"] is not None:
                p["times"].append(a["time_spent_ms"])
            s = scoring.score_of(a)
            if s is not None:
                p["scores"].append(s)
    items = [{"position": p["position"], "type": p["type"], "skill_code": p["skill_code"], "level": p["level"],
              "estimated_minutes": p["estimated_minutes"], "answered": len(p["times"]),
              "average_time_ms": round(sum(p["times"]) / len(p["times"])) if p["times"] else None,
              "average_score": round(100 * sum(p["scores"]) / len(p["scores"])) if p["scores"] else None}
             for p in sorted(per_item.values(), key=lambda q: q["position"])]
    return {
        "execution": {k: execution[k] for k in ("id", "name", "evaluation_id", "evaluation_name", "state", "starts_at", "ends_at", "duration_minutes")},
        "invited": len(rows), "started": sum(1 for r in rows if r["session_id"]),
        "in_progress": sum(1 for r in rows if r["status"] == "in_progress"), "completed": len(scores),
        "to_review": sum(1 for s in summaries if s["pending"]), "items_to_review": sum(s["pending"] for s in summaries),
        "average": round(sum(scores) / len(scores), 1) if scores else None,
        "min": min(scores) if scores else None, "max": max(scores) if scores else None,
        "average_total_ms": round(sum(durations) / len(durations)) if durations else None,
        "items": items,
    }
