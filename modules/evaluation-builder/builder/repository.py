"""Capa de datos del Constructor: consultas SQL sobre el schema `evaluation` (y lecturas de `catalog`)."""

# ---------- Roles propios (HU-38) ----------


def count_existing_skills(cur, skill_ids) -> int:
    cur.execute("SELECT count(*) AS n FROM catalog.skills WHERE id = ANY(%s)", (skill_ids,))
    return cur.fetchone()["n"]


def role_name_taken(cur, owner_id, name, exclude_id=None) -> bool:
    cur.execute(
        "SELECT 1 FROM evaluation.custom_roles WHERE owner_id = %s AND lower(name) = lower(%s) "
        "AND (%s::uuid IS NULL OR id <> %s)", (owner_id, name, exclude_id, exclude_id))
    return cur.fetchone() is not None


def insert_role(cur, owner_id, name) -> dict:
    cur.execute("INSERT INTO evaluation.custom_roles (owner_id, name) VALUES (%s, %s) RETURNING *", (owner_id, name))
    return cur.fetchone()


def replace_role_skills(cur, role_id, skill_ids) -> None:
    cur.execute("DELETE FROM evaluation.custom_role_skills WHERE custom_role_id = %s", (role_id,))
    cur.executemany("INSERT INTO evaluation.custom_role_skills (custom_role_id, skill_id) VALUES (%s, %s)",
                    [(role_id, s) for s in skill_ids])


def rename_role(cur, role_id, name) -> None:
    cur.execute("UPDATE evaluation.custom_roles SET name = %s WHERE id = %s", (name, role_id))


def list_roles(cur, owner_id) -> list[dict]:
    cur.execute(
        """
        SELECT r.id, r.name, r.created_at, count(s.skill_id)::int AS skills_count
        FROM evaluation.custom_roles r
        LEFT JOIN evaluation.custom_role_skills s ON s.custom_role_id = r.id
        WHERE r.owner_id = %s
        GROUP BY r.id
        ORDER BY lower(r.name)
        """, (owner_id,))
    return cur.fetchall()


def get_role(cur, role_id) -> dict | None:
    cur.execute("SELECT id, owner_id, name, created_at FROM evaluation.custom_roles WHERE id = %s", (role_id,))
    return cur.fetchone()


def get_role_skills(cur, role_id) -> list[dict]:
    cur.execute(
        """
        SELECT s.id, s.code, s.name, s.category, s.min_level, s.max_level
        FROM evaluation.custom_role_skills r JOIN catalog.skills s ON s.id = r.skill_id
        WHERE r.custom_role_id = %s ORDER BY s.code
        """, (role_id,))
    return cur.fetchall()


def delete_role(cur, role_id) -> None:
    cur.execute("DELETE FROM evaluation.custom_role_skills WHERE custom_role_id = %s", (role_id,))
    cur.execute("DELETE FROM evaluation.custom_roles WHERE id = %s", (role_id,))


# ---------- Diseños y evaluaciones (HU-11) ----------


def get_role_profile(cur, profile_id) -> dict | None:
    cur.execute("SELECT id, name FROM catalog.role_profiles WHERE id = %s", (profile_id,))
    return cur.fetchone()


def profile_skill_ids(cur, profile_id) -> set:
    """Skills que SFIA asigna al rol (core y related)."""
    cur.execute("SELECT skill_id FROM catalog.role_profile_skills WHERE profile_id = %s", (profile_id,))
    return {r["skill_id"] for r in cur.fetchall()}


def get_skill_levels(cur, skill_ids) -> dict:
    """skill_id -> (nivel mínimo, nivel máximo) en que SFIA define la skill. Las que no existen no aparecen."""
    cur.execute("SELECT id, min_level, max_level FROM catalog.skills WHERE id = ANY(%s)", (skill_ids,))
    return {r["id"]: (r["min_level"], r["max_level"]) for r in cur.fetchall()}


def insert_design(cur, role_profile_id) -> dict:
    cur.execute("INSERT INTO evaluation.designs (role_profile_id) VALUES (%s) RETURNING *", (role_profile_id,))
    return cur.fetchone()


def update_design(cur, design_id, role_profile_id) -> None:
    cur.execute("UPDATE evaluation.designs SET role_profile_id = %s WHERE id = %s", (role_profile_id, design_id))


def replace_design_content(cur, design_id, skills: list, items: list) -> None:
    """Reemplaza las skills ((skill_id, nivel mínimo, nivel máximo)) y los ítems ((item_version_id, skill_id), en
    orden) del diseño."""
    cur.execute("DELETE FROM evaluation.design_items WHERE design_id = %s", (design_id,))
    cur.execute("DELETE FROM evaluation.design_skills WHERE design_id = %s", (design_id,))
    cur.executemany("INSERT INTO evaluation.design_skills (design_id, skill_id, min_level, max_level) "
                    "VALUES (%s, %s, %s, %s)", [(design_id, s, lo, hi) for s, lo, hi in skills])
    cur.executemany(
        "INSERT INTO evaluation.design_items (design_id, item_version_id, skill_id, position) VALUES (%s, %s, %s, %s)",
        [(design_id, version_id, skill_id, pos) for pos, (version_id, skill_id) in enumerate(items, start=1)])


def insert_evaluation(cur, owner_id, name, design_id) -> dict:
    cur.execute("INSERT INTO evaluation.evaluations (owner_id, name, design_id) VALUES (%s, %s, %s) RETURNING *",
                (owner_id, name, design_id))
    return cur.fetchone()


def rename_evaluation(cur, evaluation_id, name) -> None:
    cur.execute("UPDATE evaluation.evaluations SET name = %s WHERE id = %s", (name, evaluation_id))


_EVALUATION_SQL = """
SELECT e.id, e.owner_id, e.name, CASE WHEN e.status = 'discarded' THEN 'discarded' ELSE 'draft' END AS status,
       e.created_at, e.design_id, d.role_profile_id, rp.name AS role_profile_name,
       COALESCE((SELECT sum(v.estimated_minutes) FROM evaluation.design_items di
                 JOIN content.item_versions v ON v.id = di.item_version_id
                 WHERE di.design_id = d.id), 0)::int AS recommended_minutes,
       (SELECT count(*) FROM evaluation.design_items WHERE design_id = d.id)::int AS items_count,
       (SELECT count(*) FROM evaluation.design_skills WHERE design_id = d.id)::int AS skills_count,
       (SELECT count(*) FROM evaluation.executions x WHERE x.evaluation_id = e.id)::int AS executions_total,
       (SELECT count(*) FROM evaluation.executions x WHERE x.evaluation_id = e.id AND x.ends_at > now())::int AS executions_open,
       (SELECT count(*) FROM evaluation.executions x
        WHERE x.evaluation_id = e.id AND x.starts_at <= now() AND x.ends_at > now())::int AS executions_active
FROM evaluation.evaluations e
JOIN evaluation.designs d ON d.id = e.design_id
LEFT JOIN catalog.role_profiles rp ON rp.id = d.role_profile_id
"""


def get_evaluation(cur, evaluation_id) -> dict | None:
    cur.execute(_EVALUATION_SQL + " WHERE e.id = %s", (evaluation_id,))
    return cur.fetchone()


def list_evaluations(cur, owner_id, status) -> list[dict]:
    cur.execute(_EVALUATION_SQL + " WHERE e.owner_id = %s AND "
                "(((%s::text IS NULL OR %s = 'draft') AND e.status <> 'discarded') OR (%s = 'discarded' AND e.status = 'discarded')) "
                "ORDER BY e.created_at DESC", (owner_id, status, status, status))
    return cur.fetchall()


def set_evaluation_status(cur, evaluation_id, status) -> None:
    cur.execute("UPDATE evaluation.evaluations SET status = %s WHERE id = %s", (status, evaluation_id))


def get_design_skills(cur, design_id) -> list[dict]:
    cur.execute(
        """
        SELECT s.id, s.code, s.name, s.category, ds.min_level, ds.max_level,
               s.min_level AS sfia_min_level, s.max_level AS sfia_max_level,
               (SELECT count(*) FROM evaluation.design_items di
                WHERE di.design_id = ds.design_id AND di.skill_id = ds.skill_id)::int AS items_count
        FROM evaluation.design_skills ds JOIN catalog.skills s ON s.id = ds.skill_id
        WHERE ds.design_id = %s ORDER BY s.code
        """, (design_id,))
    return cur.fetchall()


def get_design_items(cur, design_id, user_id) -> list[dict]:
    """Ítems del diseño en orden, con el estado del ítem del banco (activo, público, mío)."""
    cur.execute(
        """
        SELECT di.position, i.id AS item_id, v.id AS item_version_id, v.version, di.skill_id, s.code AS skill_code,
               v.type, v.level, v.estimated_minutes, v.statement,
               i.status = 'active' AS item_active, i.available_to_experts AS item_public,
               i.created_by = %s AS is_mine,
               (SELECT round(avg(c.score), 1) FROM content.item_scores c WHERE c.item_version_id = v.id) AS average_score,
               (SELECT count(*)::int FROM content.item_scores c WHERE c.item_version_id = v.id) AS scores_count,
               (SELECT o.position FROM content.item_choice_options o
                WHERE o.item_version_id = v.id AND o.is_correct LIMIT 1) AS correct_position,
               (SELECT t.correct_answer FROM content.item_true_false t WHERE t.item_version_id = v.id) AS correct_answer
        FROM evaluation.design_items di
        JOIN content.item_versions v ON v.id = di.item_version_id
        JOIN content.items i ON i.id = v.item_id
        JOIN catalog.skills s ON s.id = di.skill_id
        WHERE di.design_id = %s ORDER BY di.position
        """, (user_id, design_id))
    return cur.fetchall()


def get_item_versions(cur, version_ids) -> list[dict]:
    """Lo necesario para validar versiones de ítems del banco antes de agregarlas a un diseño."""
    cur.execute(
        """
        SELECT v.id AS item_version_id, v.item_id, v.level, i.skill_id, s.code AS skill_code, i.status, i.created_by,
               i.available_to_experts,
               v.version = (SELECT max(version) FROM content.item_versions WHERE item_id = v.item_id) AS is_current
        FROM content.item_versions v
        JOIN content.items i ON i.id = v.item_id
        JOIN catalog.skills s ON s.id = i.skill_id
        WHERE v.id = ANY(%s)
        """, (version_ids,))
    return cur.fetchall()


_AVAILABLE_SQL = """
SELECT i.id, v.id AS version_id, s.id AS skill_id, s.code AS skill_code, s.name AS skill_name, s.category,
       v.type, v.level, v.estimated_minutes, v.statement, i.available_to_experts, (i.created_by = %(user_id)s) AS is_mine,
       sc.average AS average_score, sc.n AS scores_count,
       ds.skill_id IS NOT NULL AS skill_in_evaluation,
       CASE WHEN ds.skill_id IS NULL THEN NULL ELSE v.level BETWEEN ds.min_level AND ds.max_level END AS level_in_range,
       COALESCE(i.id = ANY(%(design_items)s::uuid[]), false) AS already_added,
       count(*) OVER () AS total,
       EXISTS (SELECT 1 FROM evaluation.discriminating_items m WHERE m.owner_id = %(user_id)s AND m.item_id = i.id) AS discriminating
FROM content.items i
JOIN catalog.skills s ON s.id = i.skill_id
JOIN LATERAL (SELECT * FROM content.item_versions WHERE item_id = i.id ORDER BY version DESC LIMIT 1) v ON true
JOIN LATERAL (SELECT round(avg(score), 1) AS average, count(*)::int AS n
              FROM content.item_scores WHERE item_version_id = v.id) sc ON true
LEFT JOIN evaluation.design_skills ds ON ds.design_id = %(design_id)s AND ds.skill_id = i.skill_id
WHERE i.status = 'active'
  AND (i.available_to_experts OR i.created_by = %(user_id)s)
  AND (NOT %(only_rules)s OR (ds.skill_id IS NOT NULL AND v.level BETWEEN ds.min_level AND ds.max_level))
  AND (NOT %(discriminating)s OR EXISTS (SELECT 1 FROM evaluation.discriminating_items m
                                          WHERE m.owner_id = %(user_id)s AND m.item_id = i.id))
  AND (NOT %(exclude_added)s OR NOT COALESCE(i.id = ANY(%(design_items)s::uuid[]), false))
  AND (%(skill_ids)s::uuid[] IS NULL OR i.skill_id = ANY(%(skill_ids)s::uuid[]))
  AND (%(min_level)s::int IS NULL OR v.level >= %(min_level)s)
  AND (%(max_level)s::int IS NULL OR v.level <= %(max_level)s)
  AND (%(item_types)s::text[] IS NULL OR v.type = ANY(%(item_types)s))
  AND (%(q)s::text IS NULL OR v.statement ILIKE '%%' || %(q)s || '%%')
ORDER BY {order}, i.id
LIMIT %(limit)s OFFSET %(offset)s
"""

# Ordenamientos de «ítems disponibles» (el valor de `order` elige un fragmento; nunca se interpola texto del usuario).
AVAILABLE_ORDERS = {
    "skill": "s.code, v.level, i.created_at DESC",
    "recent": "i.created_at DESC",
    "score": "sc.average DESC NULLS LAST, s.code",
    "level_asc": "v.level, s.code",
    "level_desc": "v.level DESC, s.code",
    "time": "v.estimated_minutes, s.code",
}


def list_available_items(cur, filters: dict) -> list[dict]:
    cur.execute(_AVAILABLE_SQL.format(order=AVAILABLE_ORDERS[filters["order"]]), filters)
    return cur.fetchall()


def get_item_for_usage(cur, item_id) -> dict | None:
    cur.execute("SELECT id, created_by, available_to_experts FROM content.items WHERE id = %s", (item_id,))
    return cur.fetchone()


def item_usage(cur, item_id) -> dict:
    """En cuántas evaluaciones (no descartadas) y plantillas públicas está alguna versión del ítem."""
    cur.execute(
        """
        SELECT count(DISTINCT e.id) FILTER (WHERE e.status <> 'discarded')::int AS evaluations,
               count(DISTINCT t.id) FILTER (WHERE t.visibility = 'public')::int AS public_templates
        FROM content.item_versions v
        JOIN evaluation.design_items di ON di.item_version_id = v.id
        LEFT JOIN evaluation.evaluations e ON e.design_id = di.design_id
        LEFT JOIN evaluation.templates t ON t.design_id = di.design_id
        WHERE v.item_id = %s
        """, (item_id,))
    return cur.fetchone()


def item_usage_of_owner(cur, item_id, owner_id) -> dict:
    """Las evaluaciones (no descartadas) y plantillas DEL USUARIO que usan alguna versión del ítem, para quitarlo de ahí."""
    cur.execute(
        """
        SELECT DISTINCT e.id, e.name,
               EXISTS (SELECT 1 FROM evaluation.executions x WHERE x.evaluation_id = e.id) AS has_executions
        FROM content.item_versions v
        JOIN evaluation.design_items di ON di.item_version_id = v.id
        JOIN evaluation.evaluations e ON e.design_id = di.design_id
        WHERE v.item_id = %s AND e.owner_id = %s AND e.status <> 'discarded'
        ORDER BY e.name
        """, (item_id, owner_id))
    evaluations = cur.fetchall()
    cur.execute(
        """
        SELECT DISTINCT t.id, t.name, t.visibility
        FROM content.item_versions v
        JOIN evaluation.design_items di ON di.item_version_id = v.id
        JOIN evaluation.templates t ON t.design_id = di.design_id
        WHERE v.item_id = %s AND t.owner_id = %s ORDER BY t.name
        """, (item_id, owner_id))
    return {"mine_evaluations": evaluations, "mine_templates": cur.fetchall()}


def available_skill_counts(cur, user_id) -> list[dict]:
    """Cuántos ítems activos (públicos o del usuario) tiene cada skill: sirve para deshabilitar las que no tienen."""
    cur.execute(
        """
        SELECT i.skill_id, count(*)::int AS items_count
        FROM content.items i
        WHERE i.status = 'active' AND (i.available_to_experts OR i.created_by = %s)
        GROUP BY i.skill_id
        """, (user_id,))
    return cur.fetchall()


def design_item_ids(cur, design_id) -> list:
    """Ítems del banco (no versiones) que ya están en el diseño."""
    cur.execute("SELECT v.item_id FROM evaluation.design_items di JOIN content.item_versions v "
                "ON v.id = di.item_version_id WHERE di.design_id = %s", (design_id,))
    return [r["item_id"] for r in cur.fetchall()]


# ---------- Plantillas (HU-12) ----------


def copy_design(cur, design_id) -> dict:
    """Copia un diseño (reglas, skills e ítems) en uno nuevo e independiente."""
    cur.execute(
        "INSERT INTO evaluation.designs (role_profile_id) "
        "SELECT role_profile_id FROM evaluation.designs WHERE id = %s "
        "RETURNING *", (design_id,))
    nuevo = cur.fetchone()
    cur.execute("INSERT INTO evaluation.design_skills (design_id, skill_id, min_level, max_level) "
                "SELECT %s, skill_id, min_level, max_level FROM evaluation.design_skills WHERE design_id = %s",
                (nuevo["id"], design_id))
    cur.execute("INSERT INTO evaluation.design_items (design_id, item_version_id, skill_id, position) "
                "SELECT %s, item_version_id, skill_id, position FROM evaluation.design_items WHERE design_id = %s",
                (nuevo["id"], design_id))
    return nuevo


def insert_template(cur, owner_id, name, visibility, design_id) -> dict:
    cur.execute("INSERT INTO evaluation.templates (owner_id, name, visibility, design_id) VALUES (%s, %s, %s, %s) "
                "RETURNING *", (owner_id, name, visibility, design_id))
    return cur.fetchone()


def update_template(cur, template_id, name, visibility) -> None:
    cur.execute("UPDATE evaluation.templates SET name = %s, visibility = %s, updated_at = now() WHERE id = %s",
                (name, visibility, template_id))


_TEMPLATE_SQL = """
SELECT t.id, t.owner_id, u.name AS owner_name, t.name, t.visibility, t.created_at, t.updated_at, t.design_id,
       d.role_profile_id, rp.name AS role_profile_name,
       (SELECT count(*) FROM evaluation.design_items WHERE design_id = d.id)::int AS items_count,
       (SELECT count(*) FROM evaluation.design_skills WHERE design_id = d.id)::int AS skills_count
FROM evaluation.templates t
JOIN evaluation.designs d ON d.id = t.design_id
JOIN identity.users u ON u.id = t.owner_id
LEFT JOIN catalog.role_profiles rp ON rp.id = d.role_profile_id
"""


def get_template(cur, template_id) -> dict | None:
    cur.execute(_TEMPLATE_SQL + " WHERE t.id = %s", (template_id,))
    return cur.fetchone()


def list_templates(cur, user_id) -> list[dict]:
    """Las plantillas del usuario y las públicas de otros (la disponibilidad se calcula en el servicio)."""
    cur.execute(_TEMPLATE_SQL + " WHERE t.owner_id = %s OR t.visibility = 'public' "
                "ORDER BY t.updated_at DESC", (user_id,))
    return cur.fetchall()


def delete_template(cur, template_id, design_id) -> None:
    cur.execute("DELETE FROM evaluation.templates WHERE id = %s", (template_id,))
    cur.execute("DELETE FROM evaluation.design_items WHERE design_id = %s", (design_id,))
    cur.execute("DELETE FROM evaluation.design_skills WHERE design_id = %s", (design_id,))
    cur.execute("DELETE FROM evaluation.designs WHERE id = %s", (design_id,))


def publish_items(cur, item_ids) -> None:
    """Deja disponibles para expertos (públicos) estos ítems del banco."""
    cur.execute("UPDATE content.items SET available_to_experts = true WHERE id = ANY(%s)", (item_ids,))


# ---------- Ejecuciones e invitados (HU-16, HU-32, HU-33) ----------

_EXECUTION_SQL = """
SELECT x.id, x.evaluation_id, e.name AS evaluation_name, e.owner_id, x.name, x.starts_at, x.ends_at, x.duration_minutes,
       x.shuffle_options, x.max_focus_losses, x.created_at,
       CASE WHEN now() < x.starts_at THEN 'scheduled' WHEN now() < x.ends_at THEN 'active' ELSE 'closed' END AS state,
       (SELECT count(*) FROM evaluation.execution_invitees WHERE execution_id = x.id)::int AS invitees_count
FROM evaluation.executions x JOIN evaluation.evaluations e ON e.id = x.evaluation_id
"""


def insert_execution(cur, evaluation_id, name, starts_at, ends_at, duration_minutes, shuffle_options=False,
                     max_focus_losses=None) -> dict:
    cur.execute("INSERT INTO evaluation.executions (evaluation_id, name, starts_at, ends_at, duration_minutes, shuffle_options, "
                "max_focus_losses) VALUES (%s, %s, %s, %s, %s, %s, %s) RETURNING id",
                (evaluation_id, name, starts_at, ends_at, duration_minutes, shuffle_options, max_focus_losses))
    return get_execution(cur, cur.fetchone()["id"])


def get_execution(cur, execution_id) -> dict | None:
    cur.execute(_EXECUTION_SQL + " WHERE x.id = %s", (execution_id,))
    return cur.fetchone()


def list_executions(cur, owner_id, evaluation_id=None, state=None) -> list[dict]:
    cur.execute("SELECT * FROM (" + _EXECUTION_SQL + " WHERE e.owner_id = %s AND (%s::uuid IS NULL OR x.evaluation_id = %s)) q "
                "WHERE (%s::text IS NULL OR q.state = %s) ORDER BY q.starts_at DESC",
                (owner_id, evaluation_id, evaluation_id, state, state))
    return cur.fetchall()


def update_execution(cur, execution_id, name, starts_at, ends_at, duration_minutes, shuffle_options, max_focus_losses) -> None:
    cur.execute("UPDATE evaluation.executions SET name = %s, starts_at = %s, ends_at = %s, duration_minutes = %s, "
                "shuffle_options = %s, max_focus_losses = %s WHERE id = %s",
                (name, starts_at, ends_at, duration_minutes, shuffle_options, max_focus_losses, execution_id))


def finish_execution(cur, execution_id) -> None:
    cur.execute("UPDATE evaluation.executions SET ends_at = now() WHERE id = %s", (execution_id,))


def delete_execution(cur, execution_id) -> None:
    cur.execute("DELETE FROM evaluation.execution_invitees WHERE execution_id = %s", (execution_id,))
    cur.execute("DELETE FROM evaluation.executions WHERE id = %s", (execution_id,))


def list_invitees(cur, execution_id) -> list[dict]:
    cur.execute("SELECT id, email, created_at FROM evaluation.execution_invitees WHERE execution_id = %s "
                "ORDER BY created_at, email", (execution_id,))
    return cur.fetchall()


def invitee_emails(cur, execution_id) -> set:
    cur.execute("SELECT lower(email) AS email FROM evaluation.execution_invitees WHERE execution_id = %s", (execution_id,))
    return {r["email"] for r in cur.fetchall()}


def insert_invitee(cur, execution_id, email, token_hash) -> dict:
    cur.execute("INSERT INTO evaluation.execution_invitees (execution_id, email, token_hash) VALUES (%s, %s, %s) "
                "RETURNING id, email, created_at", (execution_id, email, token_hash))
    return cur.fetchone()


def get_invitee(cur, execution_id, invitee_id) -> dict | None:
    cur.execute("SELECT id, email, created_at FROM evaluation.execution_invitees WHERE execution_id = %s AND id = %s",
                (execution_id, invitee_id))
    return cur.fetchone()


def set_invitee_token(cur, invitee_id, token_hash) -> None:
    cur.execute("UPDATE evaluation.execution_invitees SET token_hash = %s WHERE id = %s", (token_hash, invitee_id))


def delete_invitee(cur, invitee_id) -> None:
    cur.execute("DELETE FROM evaluation.execution_invitees WHERE id = %s", (invitee_id,))


def set_discriminating(cur, owner_id, item_id, value: bool) -> None:
    if value:
        cur.execute("INSERT INTO evaluation.discriminating_items (owner_id, item_id) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                    (owner_id, item_id))
    else:
        cur.execute("DELETE FROM evaluation.discriminating_items WHERE owner_id = %s AND item_id = %s", (owner_id, item_id))
