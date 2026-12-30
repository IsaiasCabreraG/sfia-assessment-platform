"""SQL de corrección. Lee `evaluation`, `execution` y `content`; escribe solo en `scoring`."""
from psycopg.types.json import Jsonb


def execution_of_owner(cur, execution_id, owner_id) -> dict | None:
    cur.execute(
        """
        SELECT x.id, x.name, x.starts_at, x.ends_at, x.duration_minutes, x.max_focus_losses, x.shuffle_options,
               e.id AS evaluation_id, e.name AS evaluation_name,
               CASE WHEN now() < x.starts_at THEN 'scheduled' WHEN now() < x.ends_at THEN 'active' ELSE 'closed' END AS state
        FROM evaluation.executions x JOIN evaluation.evaluations e ON e.id = x.evaluation_id
        WHERE x.id = %s AND e.owner_id = %s
        """, (execution_id, owner_id))
    return cur.fetchone()


def invitees_with_session(cur, execution_id) -> list[dict]:
    cur.execute(
        """
        SELECT i.id AS invitee_id, i.email, s.id AS session_id, s.participant_name, s.status, s.finish_reason,
               s.started_at, s.finished_at,
               (SELECT count(*) FROM execution.focus_events f WHERE f.session_id = s.id)::int AS focus_losses
        FROM evaluation.execution_invitees i
        LEFT JOIN execution.sessions s ON s.invitee_id = i.id
        WHERE i.execution_id = %s ORDER BY i.email
        """, (execution_id,))
    return cur.fetchall()


def session_of_owner(cur, session_id, owner_id) -> dict | None:
    cur.execute(
        """
        SELECT s.id, s.execution_id, i.email, s.participant_name, s.status, s.finish_reason, s.started_at, s.finished_at
        FROM execution.sessions s
        JOIN evaluation.execution_invitees i ON i.id = s.invitee_id
        JOIN evaluation.executions x ON x.id = s.execution_id
        JOIN evaluation.evaluations e ON e.id = x.evaluation_id
        WHERE s.id = %s AND e.owner_id = %s
        """, (session_id, owner_id))
    return cur.fetchone()


def answers(cur, session_ids: list) -> list[dict]:
    """Un renglón por intento de esas sesiones, con lo necesario para puntuar y reportar."""
    cur.execute(
        """
        SELECT a.id AS attempt_id, a.session_id, a.position, a.item_version_id, a.option_order, a.time_spent_ms, a.changes,
               v.type, v.statement, v.level, v.estimated_minutes, v.evaluation_goal,
               sk.id AS skill_id, sk.code AS skill_code, sk.name AS skill_name,
               p.payload, r.auto_score, r.ai_score, r.ai_details, r.ai_model, r.final_score, r.final_details, r.comment,
               r.reviewed_at
        FROM execution.attempts a
        JOIN content.item_versions v ON v.id = a.item_version_id
        JOIN content.items i ON i.id = v.item_id
        JOIN catalog.skills sk ON sk.id = i.skill_id
        LEFT JOIN execution.responses p ON p.attempt_id = a.id
        LEFT JOIN scoring.results r ON r.attempt_id = a.id
        WHERE a.session_id = ANY(%s) ORDER BY a.session_id, a.position
        """, (session_ids,))
    return cur.fetchall()


def options(cur, version_id) -> list[dict]:
    cur.execute("SELECT position, text, is_correct FROM content.item_choice_options WHERE item_version_id = %s "
                "ORDER BY position", (version_id,))
    return cur.fetchall()


def correct_value(cur, version_id, item_type):
    if item_type == "single_choice":
        cur.execute("SELECT position AS v FROM content.item_choice_options WHERE item_version_id = %s AND is_correct", (version_id,))
    else:
        cur.execute("SELECT correct_answer AS v FROM content.item_true_false WHERE item_version_id = %s", (version_id,))
    return cur.fetchone()["v"]


_DETAIL = {
    "open_question": "SELECT reference_answer FROM content.item_open_question",
    "coding": "SELECT language, function_signature, unit_tests, reference_solution AS reference_answer FROM content.item_coding",
    "system_design": "SELECT scenario, functional_requirements, non_functional_requirements, constraints, reference_answer "
                     "FROM content.item_system_design",
    "debugging": "SELECT language, code, symptom_expected, symptom_observed, reference_answer FROM content.item_debugging",
}


def type_detail(cur, version_id, item_type) -> dict:
    if item_type not in _DETAIL:
        return {}
    cur.execute(_DETAIL[item_type] + " WHERE item_version_id = %s", (version_id,))
    return cur.fetchone() or {}


def rubric(cur, version_id) -> list[dict]:
    cur.execute(
        "SELECT c.id, c.name, c.weight, l.score, l.descriptor FROM content.rubric_criteria c "
        "JOIN content.rubric_levels l ON l.criterion_id = c.id WHERE c.item_version_id = %s ORDER BY c.position, l.score",
        (version_id,))
    out: dict = {}
    for r in cur.fetchall():
        c = out.setdefault(r["id"], {"name": r["name"], "weight": r["weight"], "levels": []})
        c["levels"].append({"score": r["score"], "descriptor": r["descriptor"]})
    return list(out.values())


def focus_events(cur, session_id) -> list[dict]:
    cur.execute("SELECT position, away_ms, created_at FROM execution.focus_events WHERE session_id = %s ORDER BY id", (session_id,))
    return cur.fetchall()


def set_auto(cur, attempt_id, score) -> None:
    cur.execute("INSERT INTO scoring.results (attempt_id, auto_score) VALUES (%s, %s) ON CONFLICT (attempt_id) "
                "DO UPDATE SET auto_score = EXCLUDED.auto_score", (attempt_id, score))


def set_ai(cur, attempt_id, score, details, model) -> None:
    cur.execute("INSERT INTO scoring.results (attempt_id, ai_score, ai_details, ai_model, ai_at) VALUES (%s, %s, %s, %s, now()) "
                "ON CONFLICT (attempt_id) DO UPDATE SET ai_score = EXCLUDED.ai_score, ai_details = EXCLUDED.ai_details, "
                "ai_model = EXCLUDED.ai_model, ai_at = now()", (attempt_id, score, Jsonb(details), model))


def set_final(cur, attempt_id, score, details, comment, reviewer_id) -> None:
    cur.execute("INSERT INTO scoring.results (attempt_id, final_score, final_details, comment, reviewer_id, reviewed_at) "
                "VALUES (%s, %s, %s, %s, %s, now()) ON CONFLICT (attempt_id) DO UPDATE SET final_score = EXCLUDED.final_score, "
                "final_details = EXCLUDED.final_details, comment = EXCLUDED.comment, reviewer_id = EXCLUDED.reviewer_id, "
                "reviewed_at = now()", (attempt_id, score, Jsonb(details) if details else None, comment, reviewer_id))


def clear_final(cur, attempt_id) -> None:
    cur.execute("UPDATE scoring.results SET final_score = NULL, final_details = NULL, comment = NULL, reviewer_id = NULL, "
                "reviewed_at = NULL WHERE attempt_id = %s", (attempt_id,))
