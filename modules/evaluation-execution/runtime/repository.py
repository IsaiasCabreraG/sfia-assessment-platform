"""SQL de Ejecución. Lee `evaluation` y `content` en solo lectura; escribe solo en `execution`."""
from psycopg.types.json import Jsonb


def access_by_token(cur, token_hash: str) -> dict | None:
    cur.execute(
        """
        SELECT i.id AS invitee_id, i.email, x.id AS execution_id, x.name AS execution_name, x.starts_at, x.ends_at,
               x.duration_minutes, x.shuffle_options, x.max_focus_losses, e.id AS evaluation_id,
               e.name AS evaluation_name, e.design_id, now() AS now,
               (SELECT count(*) FROM evaluation.design_items d WHERE d.design_id = e.design_id)::int AS items_count,
               s.id AS session_id
        FROM evaluation.execution_invitees i
        JOIN evaluation.executions x ON x.id = i.execution_id
        JOIN evaluation.evaluations e ON e.id = x.evaluation_id
        LEFT JOIN execution.sessions s ON s.invitee_id = i.id
        WHERE i.token_hash = %s
        """, (token_hash,))
    return cur.fetchone()


def lock_invitee(cur, invitee_id) -> None:
    """Evita dos sesiones por doble clic o dos pestañas."""
    cur.execute("SELECT 1 FROM evaluation.execution_invitees WHERE id = %s FOR UPDATE", (invitee_id,))


def session_by_invitee(cur, invitee_id) -> dict | None:
    cur.execute("SELECT id FROM execution.sessions WHERE invitee_id = %s", (invitee_id,))
    return cur.fetchone()


def design_items(cur, design_id) -> list[dict]:
    cur.execute(
        """
        SELECT d.item_version_id, v.type
        FROM evaluation.design_items d JOIN content.item_versions v ON v.id = d.item_version_id
        WHERE d.design_id = %s ORDER BY d.position
        """, (design_id,))
    return cur.fetchall()


def option_texts(cur, version_id) -> list[dict]:
    cur.execute("SELECT position, text FROM content.item_choice_options WHERE item_version_id = %s ORDER BY position",
                (version_id,))
    return cur.fetchall()


def insert_session(cur, execution_id, invitee_id, name, expires_in_minutes) -> dict:
    cur.execute(
        "INSERT INTO execution.sessions (execution_id, invitee_id, participant_name, expires_at) "
        "VALUES (%s, %s, %s, now() + make_interval(mins => %s)) RETURNING id", (execution_id, invitee_id, name, expires_in_minutes))
    return cur.fetchone()


def insert_attempt(cur, session_id, version_id, position, option_order) -> None:
    cur.execute("INSERT INTO execution.attempts (session_id, item_version_id, position, option_order) VALUES (%s, %s, %s, %s)",
                (session_id, version_id, position, option_order))


_SESSION_SQL = """
SELECT s.id, s.status, s.finish_reason, s.participant_name, s.started_at, s.finished_at, s.current_position, s.current_since,
       LEAST(s.expires_at, x.ends_at) AS deadline, now() AS now, x.max_focus_losses, e.id AS evaluation_id,
       e.name AS evaluation_name, x.id AS execution_id,
       (SELECT count(*) FROM execution.focus_events f WHERE f.session_id = s.id)::int AS focus_losses
FROM execution.sessions s
JOIN evaluation.executions x ON x.id = s.execution_id
JOIN evaluation.evaluations e ON e.id = x.evaluation_id
"""


def get_session(cur, session_id, lock=False) -> dict | None:
    if lock:
        cur.execute("SELECT 1 FROM execution.sessions WHERE id = %s FOR UPDATE", (session_id,))
    cur.execute(_SESSION_SQL + " WHERE s.id = %s", (session_id,))
    return cur.fetchone()


def expired_sessions(cur, execution_id) -> list:
    cur.execute(
        "SELECT s.id FROM execution.sessions s JOIN evaluation.executions x ON x.id = s.execution_id "
        "WHERE s.execution_id = %s AND s.status = 'in_progress' AND LEAST(s.expires_at, x.ends_at) <= now()", (execution_id,))
    return [r["id"] for r in cur.fetchall()]


def attempts(cur, session_id) -> list[dict]:
    cur.execute(
        """
        SELECT a.id, a.position, a.item_version_id, a.option_order, v.type, r.payload
        FROM execution.attempts a
        JOIN content.item_versions v ON v.id = a.item_version_id
        LEFT JOIN execution.responses r ON r.attempt_id = a.id
        WHERE a.session_id = %s ORDER BY a.position
        """, (session_id,))
    return cur.fetchall()


def item_public(cur, version_id, item_type: str) -> dict:
    """Lo que puede ver quien rinde: nunca la respuesta correcta, la de referencia, los tests, la rúbrica ni el objetivo."""
    cur.execute("SELECT type, statement, estimated_minutes FROM content.item_versions WHERE id = %s", (version_id,))
    item = dict(cur.fetchone())
    sql = {
        "coding": "SELECT language, function_signature, starter_code, time_limit_seconds, memory_limit_mb "
                  "FROM content.item_coding WHERE item_version_id = %s",
        "system_design": "SELECT scenario, functional_requirements, non_functional_requirements, constraints "
                         "FROM content.item_system_design WHERE item_version_id = %s",
        "debugging": "SELECT language, code, symptom_input, symptom_expected, symptom_observed "
                     "FROM content.item_debugging WHERE item_version_id = %s",
    }.get(item_type)
    if sql:
        cur.execute(sql, (version_id,))
        item.update(cur.fetchone())
    return item


def accumulate_time(cur, session_id) -> None:
    """Suma al ítem que se estaba viendo el tiempo transcurrido (según el reloj del servidor, sin pasar del cierre)."""
    cur.execute(
        """
        UPDATE execution.attempts a SET time_spent_ms = a.time_spent_ms +
               GREATEST(0, (EXTRACT(EPOCH FROM (LEAST(now(), s.expires_at) - s.current_since)) * 1000)::bigint)
        FROM execution.sessions s
        WHERE s.id = %s AND a.session_id = s.id AND a.position = s.current_position AND s.current_since IS NOT NULL
        """, (session_id,))


def set_current(cur, session_id, position) -> None:
    cur.execute("UPDATE execution.sessions SET current_position = %s, current_since = CASE WHEN %s::int IS NULL THEN NULL ELSE now() END "
                "WHERE id = %s", (position, position, session_id))
    if position is not None:
        cur.execute("UPDATE execution.attempts SET first_viewed_at = COALESCE(first_viewed_at, now()) "
                    "WHERE session_id = %s AND position = %s", (session_id, position))


def save_response(cur, attempt_id, payload: dict) -> None:
    cur.execute(
        "UPDATE execution.attempts SET answered_at = now(), changes = changes + "
        "(EXISTS (SELECT 1 FROM execution.responses r WHERE r.attempt_id = %s AND r.payload <> %s))::int WHERE id = %s",
        (attempt_id, Jsonb(payload), attempt_id))
    cur.execute("INSERT INTO execution.responses (attempt_id, payload) VALUES (%s, %s) ON CONFLICT (attempt_id) "
                "DO UPDATE SET payload = EXCLUDED.payload, updated_at = now()", (attempt_id, Jsonb(payload)))


def delete_response(cur, attempt_id) -> None:
    cur.execute("DELETE FROM execution.responses WHERE attempt_id = %s", (attempt_id,))
    cur.execute("UPDATE execution.attempts SET answered_at = NULL, changes = changes + 1 WHERE id = %s", (attempt_id,))


def insert_focus(cur, session_id, position, away_ms) -> None:
    cur.execute("INSERT INTO execution.focus_events (session_id, position, away_ms) VALUES (%s, %s, %s)",
                (session_id, position, away_ms))


def close_session(cur, session_id, status, reason, finished_at) -> None:
    cur.execute("UPDATE execution.sessions SET status = %s, finish_reason = %s, finished_at = %s WHERE id = %s",
                (status, reason, finished_at, session_id))
