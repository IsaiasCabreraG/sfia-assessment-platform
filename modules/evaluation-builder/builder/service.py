"""Reglas de negocio del Constructor de Evaluaciones (Sprint 2)."""
import hashlib
import re
import secrets
from datetime import datetime, timezone
from uuid import UUID

from shared.errors import BadRequest, NotFound
from shared.events import emit_event
from shared.security import AuthUser

from builder import correo, repository

MAX_NAME = 100
MAX_SKILLS_PER_ROLE = 50


# ---------- Roles propios (HU-38) ----------


def _checked_role(cur, owner_id, name, skill_ids, role_id=None) -> tuple[str, list]:
    """Valida el nombre y las skills de un rol propio. Devuelve el nombre limpio y las skills sin repetir."""
    name = (name or "").strip()
    if not name or len(name) > MAX_NAME:
        raise BadRequest(f"El nombre es obligatorio y admite hasta {MAX_NAME} caracteres")
    ids = list(dict.fromkeys(skill_ids))
    if not 1 <= len(ids) <= MAX_SKILLS_PER_ROLE:
        raise BadRequest(f"Un rol debe tener entre 1 y {MAX_SKILLS_PER_ROLE} skills")
    if repository.count_existing_skills(cur, ids) != len(ids):
        raise BadRequest("Alguna de las skills no existe")
    if repository.role_name_taken(cur, owner_id, name, role_id):
        raise BadRequest("Ya tienes un rol con ese nombre")
    return name, ids


def _own_role(cur, user: AuthUser, role_id: UUID) -> dict:
    """Rol del usuario; uno ajeno responde igual que uno inexistente."""
    role = repository.get_role(cur, role_id)
    if role is None or role["owner_id"] != user.id:
        raise NotFound("Rol no encontrado")
    return role


def create_role(cur, user: AuthUser, name: str, skill_ids: list) -> dict:
    name, ids = _checked_role(cur, user.id, name, skill_ids)
    role = repository.insert_role(cur, user.id, name)
    repository.replace_role_skills(cur, role["id"], ids)
    return role_detail(cur, user, role["id"])


def list_roles(cur, user: AuthUser) -> list[dict]:
    return repository.list_roles(cur, user.id)


def role_detail(cur, user: AuthUser, role_id: UUID) -> dict:
    role = _own_role(cur, user, role_id)
    return {"id": role["id"], "name": role["name"], "created_at": role["created_at"],
            "skills": repository.get_role_skills(cur, role_id)}


def update_role(cur, user: AuthUser, role_id: UUID, name: str, skill_ids: list) -> dict:
    _own_role(cur, user, role_id)
    name, ids = _checked_role(cur, user.id, name, skill_ids, role_id)
    repository.rename_role(cur, role_id, name)
    repository.replace_role_skills(cur, role_id, ids)
    return role_detail(cur, user, role_id)


def delete_role(cur, user: AuthUser, role_id: UUID) -> dict:
    _own_role(cur, user, role_id)
    repository.delete_role(cur, role_id)
    return {"id": role_id}


# ---------- Evaluaciones: reglas, skills e ítems (HU-11) ----------

MAX_SKILLS_PER_DESIGN = 100
MAX_ITEMS_PER_DESIGN = 100
MAX_LEVEL = 7
ITEM_TYPES = {"single_choice", "true_false", "open_question", "coding", "system_design", "debugging"}


def _checked_name(name) -> str:
    name = (name or "").strip()
    if not name or len(name) > MAX_NAME:
        raise BadRequest(f"El nombre es obligatorio y admite hasta {MAX_NAME} caracteres")
    return name


def _checked_rules(cur, role_profile_id) -> None:
    """Lo único que fija la evaluación es el rol de base (informativo): la duración y las demás reglas son de la
    ejecución (HU-12-4)."""
    if role_profile_id is not None and repository.get_role_profile(cur, role_profile_id) is None:
        raise BadRequest("El rol SFIA no existe")


def _checked_skills(cur, skills: list) -> list:
    """Valida las skills de una evaluación y devuelve [(skill_id, nivel mínimo, nivel máximo)] sin repetir.

    Cada skill lleva su propio rango de niveles; lo que no se indique es el rango en que SFIA define la skill.
    """
    por_skill = {}
    for s in skills:
        por_skill.setdefault(s["skill_id"], s)
    if len(por_skill) > MAX_SKILLS_PER_DESIGN:
        raise BadRequest(f"Una evaluación admite hasta {MAX_SKILLS_PER_DESIGN} skills")
    sfia = repository.get_skill_levels(cur, list(por_skill)) if por_skill else {}
    if len(sfia) != len(por_skill):
        raise BadRequest("Alguna de las skills no existe")
    resultado = []
    for skill_id, s in por_skill.items():
        lo = s.get("min_level") if s.get("min_level") is not None else sfia[skill_id][0]
        hi = s.get("max_level") if s.get("max_level") is not None else sfia[skill_id][1]
        if not (1 <= lo <= MAX_LEVEL and 1 <= hi <= MAX_LEVEL) or lo > hi:
            raise BadRequest(f"Los niveles de la skill deben estar entre 1 y {MAX_LEVEL} y el mínimo no puede superar al máximo")
        resultado.append((skill_id, lo, hi))
    return resultado


def _checked_items(cur, user: AuthUser, version_ids: list, current_ids: set, ranges: dict) -> list:
    """Valida las versiones de ítems del diseño y devuelve [(item_version_id, skill_id)] en orden.

    La skill de cada ítem sale del banco, nunca del cliente. El nivel del ítem debe estar en el rango de SU skill
    (skill_id -> (mínimo, máximo)). Los ítems nuevos deben estar activos, ser visibles para el docente y estar en su
    versión vigente; los que ya estaban se conservan fijados a su versión.
    """
    if len(version_ids) > MAX_ITEMS_PER_DESIGN:
        raise BadRequest(f"Una evaluación admite hasta {MAX_ITEMS_PER_DESIGN} ítems")
    if len(set(version_ids)) != len(version_ids):
        raise BadRequest("Hay un ítem repetido")
    rows = {r["item_version_id"]: r for r in repository.get_item_versions(cur, version_ids)}
    if len(rows) != len(version_ids):
        raise BadRequest("Alguno de los ítems no existe")
    result = []
    for version_id in version_ids:
        r = rows[version_id]
        if version_id not in current_ids:
            visible = r["available_to_experts"] or r["created_by"] == user.id
            if not visible or r["status"] != "active" or not r["is_current"]:
                raise BadRequest(f"El ítem de {r['skill_code']} no está disponible (inactivo, privado de otro docente "
                                 "o con una versión más nueva)")
        if r["skill_id"] not in ranges:
            raise BadRequest(f"El ítem de {r['skill_code']} necesita que la skill esté en la evaluación")
        lo, hi = ranges[r["skill_id"]]
        if not lo <= r["level"] <= hi:
            raise BadRequest(f"El ítem de {r['skill_code']} es de nivel {r['level']}, fuera del rango {lo} a {hi} "
                             "de esa skill en la evaluación")
        result.append((version_id, r["skill_id"]))
    return result


def _save_design(cur, user: AuthUser, design_id, rules: dict, skills: list, version_ids: list, current_ids: set) -> None:
    """Valida y guarda un diseño completo (rol de base, skills con sus niveles e ítems). Lo usan las evaluaciones y las
    plantillas."""
    _checked_rules(cur, rules["role_profile_id"])
    skills = _checked_skills(cur, skills)
    items = _checked_items(cur, user, version_ids, current_ids, {s: (lo, hi) for s, lo, hi in skills})
    repository.update_design(cur, design_id, rules["role_profile_id"])
    repository.replace_design_content(cur, design_id, skills, items)


def _own_evaluation(cur, user: AuthUser, evaluation_id: UUID) -> dict:
    ev = repository.get_evaluation(cur, evaluation_id)
    if ev is None or ev["owner_id"] != user.id:
        raise NotFound("Evaluación no encontrada")
    return ev


def _role_customized(cur, role_profile_id, skills: list) -> bool:
    """«Rol personalizado»: hay un rol de base y las skills de la evaluación ya no son exactamente las del rol."""
    if role_profile_id is None:
        return False
    return {s["id"] for s in skills} != repository.profile_skill_ids(cur, role_profile_id)


def _executions_summary(ev: dict) -> dict:
    """HU-33: cuántas ejecuciones tiene la evaluación, cuántas siguen abiertas (programadas o en curso) y cuántas están
    en curso. Con alguna ejecución la evaluación se bloquea (HU-12-5)."""
    return {"total": ev["executions_total"], "open": ev["executions_open"], "active": ev["executions_active"]}


def evaluation_detail(cur, user: AuthUser, evaluation_id: UUID) -> dict:
    ev = _own_evaluation(cur, user, evaluation_id)
    skills = repository.get_design_skills(cur, ev["design_id"])
    return {
        "id": ev["id"], "name": ev["name"], "status": ev["status"], "created_at": ev["created_at"],
        "locked": ev["executions_total"] > 0, "executions": _executions_summary(ev),
        "role_profile": {"id": ev["role_profile_id"], "name": ev["role_profile_name"]} if ev["role_profile_id"] else None,
        "role_customized": _role_customized(cur, ev["role_profile_id"], skills),
        "recommended_minutes": ev["recommended_minutes"],
        "skills": skills,
        "items": repository.get_design_items(cur, ev["design_id"], user.id),
    }


def _emit_composed(cur, evaluation_id, detail: dict) -> None:
    emit_event(cur, "EvaluationComposed", evaluation_id,
               {"evaluation_id": str(evaluation_id), "name": detail["name"], "status": detail["status"],
                "skills": [str(s["id"]) for s in detail["skills"]],
                "items": [str(i["item_version_id"]) for i in detail["items"]]})


def create_evaluation(cur, user: AuthUser, body: dict) -> dict:
    """Paso 1 del constructor: crea un borrador con sus reglas y sus skills con sus niveles (los ítems se eligen
    después)."""
    name = _checked_name(body.get("name"))
    rules = {"role_profile_id": body.get("role_profile_id")}
    _checked_rules(cur, rules["role_profile_id"])
    design = repository.insert_design(cur, None)
    ev = repository.insert_evaluation(cur, user.id, name, design["id"])
    _save_design(cur, user, design["id"], rules, body.get("skills") or [], [], set())
    detail = evaluation_detail(cur, user, ev["id"])
    _emit_composed(cur, ev["id"], detail)
    return detail


def _current_skills(cur, design_id) -> list:
    """Las skills del diseño, con sus niveles, en el formato con que se reciben."""
    return [{"skill_id": s["id"], "min_level": s["min_level"], "max_level": s["max_level"]}
            for s in repository.get_design_skills(cur, design_id)]


def update_evaluation(cur, user: AuthUser, evaluation_id: UUID, changes: dict) -> dict:
    """Modifica una evaluación. Solo cambia lo que se envía: nombre, rol de base, skills o ítems (en orden). Con
    ejecuciones ya no se puede modificar (HU-12-5): se duplica para cambiarla."""
    ev = _own_evaluation(cur, user, evaluation_id)
    if ev["status"] == "discarded":
        raise BadRequest("La evaluación está descartada")
    if ev["executions_total"] > 0:
        raise BadRequest("La evaluación ya tiene ejecuciones y no se puede modificar: duplícala para cambiarla")
    name = _checked_name(changes["name"]) if "name" in changes else ev["name"]
    rules = {"role_profile_id": changes["role_profile_id"] if "role_profile_id" in changes else ev["role_profile_id"]}
    actuales = repository.get_design_items(cur, ev["design_id"], user.id)
    skills = changes["skills"] if "skills" in changes else _current_skills(cur, ev["design_id"])
    version_ids = changes["item_version_ids"] if "item_version_ids" in changes else [i["item_version_id"] for i in actuales]
    _save_design(cur, user, ev["design_id"], rules, skills, version_ids, {i["item_version_id"] for i in actuales})
    if name != ev["name"]:
        repository.rename_evaluation(cur, evaluation_id, name)
    detail = evaluation_detail(cur, user, evaluation_id)
    _emit_composed(cur, evaluation_id, detail)
    return detail


def list_evaluations(cur, user: AuthUser, status: str | None) -> list[dict]:
    """Mis evaluaciones. Sin filtro no se muestran las descartadas; se piden con status=discarded."""
    if status not in (None, "draft", "discarded"):
        raise BadRequest("status debe ser draft, discarded o vacío (todos menos las descartadas)")
    return [{**{k: v for k, v in r.items() if not k.startswith("executions_") and k not in ("owner_id", "design_id", "role_profile_name")},
             "locked": r["executions_total"] > 0, "executions": _executions_summary(r)}
            for r in repository.list_evaluations(cur, user.id, status)]


def discard_evaluation(cur, user: AuthUser, evaluation_id: UUID) -> dict:
    """Descarta una evaluación: deja de aparecer entre las disponibles (HU-12-3). Se impide mientras tenga ejecuciones
    abiertas, programadas o en curso (HU-33)."""
    ev = _own_evaluation(cur, user, evaluation_id)
    if ev["status"] == "discarded":
        raise BadRequest("La evaluación ya está descartada")
    if ev["executions_open"] > 0:
        raise BadRequest("La evaluación tiene ejecuciones abiertas: termínalas o elimínalas antes de descartarla")
    repository.set_evaluation_status(cur, evaluation_id, "discarded")
    detail = evaluation_detail(cur, user, evaluation_id)
    _emit_composed(cur, evaluation_id, detail)
    return detail


def duplicate_evaluation(cur, user: AuthUser, evaluation_id: UUID, name: str | None) -> dict:
    """Crea una evaluación nueva con una copia del diseño: es la forma de cambiar una que ya tiene ejecuciones."""
    ev = _own_evaluation(cur, user, evaluation_id)
    nombre = _checked_name(name) if name else f"{ev['name']} (copia)"[:MAX_NAME]
    design = repository.copy_design(cur, ev["design_id"])
    nuevo = repository.insert_evaluation(cur, user.id, nombre, design["id"])
    detail = evaluation_detail(cur, user, nuevo["id"])
    _emit_composed(cur, nuevo["id"], detail)
    return detail


def item_usage(cur, user: AuthUser, item_id: UUID) -> dict:
    """Dónde se usa un ítem (cualquiera de sus versiones). De todos los docentes solo se entregan cuentas; de quien
    consulta, además, sus evaluaciones y plantillas con su nombre, para que pueda quitar el ítem de ahí antes de
    eliminarlo (HU-09-3)."""
    item = repository.get_item_for_usage(cur, item_id)
    if item is None or not (item["available_to_experts"] or item["created_by"] == user.id):
        raise NotFound("Ítem no encontrado")
    return {"item_id": item_id, **repository.item_usage(cur, item_id), **repository.item_usage_of_owner(cur, item_id, user.id)}


def available_skill_counts(cur, user: AuthUser) -> list[dict]:
    """Ítems disponibles por skill (HU-11-6, HU-11-7): el constructor deshabilita las skills sin ítems."""
    return repository.available_skill_counts(cur, user.id)


def available_items(cur, user: AuthUser, *, skill_ids, min_level, max_level, item_type, q, evaluation_id,
                    only_rules: bool, limit: int, offset: int, order: str = "skill", exclude_added: bool = False, discriminating: bool = False) -> dict:
    """Ítems del banco que el docente puede agregar (activos, públicos o suyos, en su versión vigente).

    Los filtros son libres. Con `evaluation_id`, cada ítem indica si su skill está en la evaluación, si su nivel está
    en el rango de esa skill y si el ítem ya fue agregado. Con `only_rules` solo se ofrecen los ítems que cumplen las
    reglas; con `exclude_added`, no se ofrecen los que ya están en la evaluación (HU-11-8).
    """
    tipos = [item_type] if isinstance(item_type, str) else list(item_type or [])  # uno o varios tipos
    for t in tipos:
        if t not in ITEM_TYPES:
            raise BadRequest(f"Tipo de ítem inválido: {t}")
    if order not in repository.AVAILABLE_ORDERS:
        raise BadRequest(f"order debe ser uno de: {', '.join(repository.AVAILABLE_ORDERS)}")
    design_id, design_items = None, []
    if evaluation_id is not None:
        design_id = _own_evaluation(cur, user, evaluation_id)["design_id"]
        design_items = repository.design_item_ids(cur, design_id)
    elif only_rules or exclude_added:
        raise BadRequest("only_rules y exclude_added necesitan una evaluación (evaluation_id)")
    rows = repository.list_available_items(cur, {
        "user_id": user.id, "skill_ids": skill_ids or None, "min_level": min_level, "max_level": max_level,
        "item_types": tipos or None, "q": (q or "").strip() or None, "design_id": design_id,
        "only_rules": only_rules, "exclude_added": exclude_added, "design_items": design_items, "discriminating": discriminating, "order": order, "limit": min(max(limit, 1), 100), "offset": max(offset, 0)})
    total = rows[0]["total"] if rows else 0
    return {"total": total, "items": [{k: v for k, v in r.items() if k != "total"} for r in rows]}


# ---------- Plantillas (HU-12) ----------

VISIBILITIES = ("private", "public")


def _checked_visibility(visibility) -> str:
    if visibility not in VISIBILITIES:
        raise BadRequest("La visibilidad debe ser private o public")
    return visibility


def _blockers(items: list[dict], *, public: bool) -> list[dict]:
    """Ítems que impiden usar una plantilla: inactivos o, en una plantilla pública, no públicos.

    En una plantilla privada basta con que el ítem esté activo y lo pueda ver quien la usa: sus ítems o los públicos.
    """
    return [i for i in items if not i["item_active"] or not (i["item_public"] or (not public and i["is_mine"]))]


def _blocked_view(items: list[dict]) -> list[dict]:
    return [{"skill_code": i["skill_code"], "item_id": i["item_id"],
             "reason": "inactivo" if not i["item_active"] else "no público"} for i in items]


def _template_view(cur, user: AuthUser, t: dict) -> dict:
    """Datos de una plantilla con su disponibilidad, que se calcula cada vez (limitación: ver sprint-2.md)."""
    items = repository.get_design_items(cur, t["design_id"], t["owner_id"])  # quien la creó es el referente de «mío»
    public = t["visibility"] == "public"
    bloqueo = _blockers(items, public=public)
    mine = t["owner_id"] == user.id
    return {"id": t["id"], "name": t["name"], "visibility": t["visibility"], "mine": mine, "owner_name": t["owner_name"],
            "available": not bloqueo, "blocked_items": _blocked_view(bloqueo) if mine else None,
            "role_profile": {"id": t["role_profile_id"], "name": t["role_profile_name"]} if t["role_profile_id"] else None,
            "skills_count": t["skills_count"], "items_count": t["items_count"],
            "created_at": t["created_at"], "updated_at": t["updated_at"]}, items


def _readable_template(cur, user: AuthUser, template_id: UUID) -> dict:
    """Plantilla propia, o pública y disponible de otro docente; si no, responde como inexistente."""
    t = repository.get_template(cur, template_id)
    if t is None:
        raise NotFound("Plantilla no encontrada")
    if t["owner_id"] != user.id:
        vista, _ = _template_view(cur, user, t)
        if t["visibility"] != "public" or not vista["available"]:
            raise NotFound("Plantilla no encontrada")
    return t


def _own_template(cur, user: AuthUser, template_id: UUID) -> dict:
    t = repository.get_template(cur, template_id)
    if t is None or t["owner_id"] != user.id:
        raise NotFound("Plantilla no encontrada")
    return t


def _check_public(cur, user: AuthUser, design_id, make_items_public: bool) -> None:
    """Una plantilla pública solo puede tener ítems públicos. Los ítems propios privados se hacen públicos solo si se
    confirma; los de otros docentes no se pueden publicar, y los inactivos tampoco."""
    items = repository.get_design_items(cur, design_id, user.id)
    inactivos = [i for i in items if not i["item_active"]]
    ajenos = [i for i in items if not i["item_public"] and not i["is_mine"]]
    propios = [i for i in items if not i["item_public"] and i["is_mine"]]
    if inactivos:
        raise BadRequest("Hay ítems inactivos: " + ", ".join(sorted({i["skill_code"] for i in inactivos})))
    if ajenos:
        raise BadRequest("Hay ítems privados de otros docentes que no se pueden publicar: "
                         + ", ".join(sorted({i["skill_code"] for i in ajenos})))
    if propios and not make_items_public:
        raise BadRequest(f"{len(propios)} ítem(s) tuyos son privados: confirma hacerlos públicos o deja la plantilla privada")
    if propios:
        repository.publish_items(cur, [i["item_id"] for i in propios])


def _template_detail(cur, user: AuthUser, t: dict) -> dict:
    vista, items = _template_view(cur, user, t)
    vista["skills"] = repository.get_design_skills(cur, t["design_id"])
    vista["role_customized"] = _role_customized(cur, t["role_profile_id"], vista["skills"])
    vista["items"] = repository.get_design_items(cur, t["design_id"], user.id)
    return vista


def save_as_template(cur, user: AuthUser, evaluation_id: UUID, name: str, visibility: str, make_items_public: bool) -> dict:
    """Guarda una copia del diseño de la evaluación como plantilla; la evaluación sigue su camino (HU-12)."""
    ev = _own_evaluation(cur, user, evaluation_id)
    name, visibility = _checked_name(name), _checked_visibility(visibility)
    design = repository.copy_design(cur, ev["design_id"])
    if visibility == "public":
        _check_public(cur, user, design["id"], make_items_public)
    t = repository.insert_template(cur, user.id, name, visibility, design["id"])
    if visibility == "public":
        emit_event(cur, "TemplatePublished", t["id"], {"template_id": str(t["id"]), "name": name})
    return _template_detail(cur, user, repository.get_template(cur, t["id"]))


def list_templates(cur, user: AuthUser) -> list[dict]:
    """Mis plantillas y las públicas de otros que estén disponibles."""
    vistas = []
    for t in repository.list_templates(cur, user.id):
        vista, _ = _template_view(cur, user, t)
        if vista["mine"] or vista["available"]:
            vistas.append(vista)
    return vistas


def template_detail(cur, user: AuthUser, template_id: UUID) -> dict:
    return _template_detail(cur, user, _readable_template(cur, user, template_id))


def update_template(cur, user: AuthUser, template_id: UUID, changes: dict) -> dict:
    """Modifica una plantilla propia: nombre, visibilidad y diseño (como en una evaluación)."""
    t = _own_template(cur, user, template_id)
    name = _checked_name(changes["name"]) if "name" in changes else t["name"]
    visibility = _checked_visibility(changes["visibility"]) if "visibility" in changes else t["visibility"]
    rules = {"role_profile_id": changes["role_profile_id"] if "role_profile_id" in changes else t["role_profile_id"]}
    actuales = repository.get_design_items(cur, t["design_id"], user.id)
    skills = changes["skills"] if "skills" in changes else _current_skills(cur, t["design_id"])
    version_ids = changes["item_version_ids"] if "item_version_ids" in changes else [i["item_version_id"] for i in actuales]
    _save_design(cur, user, t["design_id"], rules, skills, version_ids, {i["item_version_id"] for i in actuales})
    if visibility == "public":
        _check_public(cur, user, t["design_id"], bool(changes.get("make_items_public")))
        if t["visibility"] != "public":
            emit_event(cur, "TemplatePublished", template_id, {"template_id": str(template_id), "name": name})
    repository.update_template(cur, template_id, name, visibility)
    return _template_detail(cur, user, repository.get_template(cur, template_id))


def use_template(cur, user: AuthUser, template_id: UUID, name: str | None) -> dict:
    """Crea un borrador copiando el diseño de una plantilla propia o pública. Todos sus ítems deben estar activos y
    disponibles para quien la usa; si no, no se puede usar y se indica cuáles."""
    t = _readable_template(cur, user, template_id)
    items = repository.get_design_items(cur, t["design_id"], user.id)
    bloqueo = [i for i in items if not i["item_active"] or not (i["item_public"] or i["is_mine"])]
    if bloqueo:
        raise BadRequest("La plantilla no se puede usar: hay ítems inactivos o no públicos ("
                         + ", ".join(sorted({i["skill_code"] for i in bloqueo})) + ")")
    nombre = _checked_name(name) if name else t["name"]
    design = repository.copy_design(cur, t["design_id"])
    ev = repository.insert_evaluation(cur, user.id, nombre, design["id"])
    detail = evaluation_detail(cur, user, ev["id"])
    _emit_composed(cur, ev["id"], detail)
    return detail


def delete_template(cur, user: AuthUser, template_id: UUID) -> dict:
    t = _own_template(cur, user, template_id)
    repository.delete_template(cur, template_id, t["design_id"])
    return {"id": template_id}


# ---------- Ejecuciones e invitados (HU-16, HU-32, HU-33) ----------

MAX_INVITEES = 500
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _aware(value: datetime) -> datetime:
    """Las fechas sin zona horaria se toman como UTC."""
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _new_token() -> tuple[str, str]:
    """Token de acceso de un invitado y su hash. Solo se guarda el hash: el token se muestra una vez."""
    token = secrets.token_urlsafe(32)
    return token, hashlib.sha256(token.encode()).hexdigest()


def _own_execution(cur, user: AuthUser, execution_id: UUID) -> dict:
    x = repository.get_execution(cur, execution_id)
    if x is None or x["owner_id"] != user.id:
        raise NotFound("Ejecución no encontrada")
    return x


def _execution_view(x: dict) -> dict:
    return {k: v for k, v in x.items() if k != "owner_id"}


def _checked_window(starts_at: datetime, ends_at: datetime) -> None:
    if ends_at <= starts_at:
        raise BadRequest("El cierre debe ser posterior al inicio")
    if ends_at <= datetime.now(timezone.utc):
        raise BadRequest("El cierre debe ser una fecha futura")


def execution_detail(cur, user: AuthUser, execution_id: UUID) -> dict:
    x = _own_execution(cur, user, execution_id)
    return {**_execution_view(x), "invitees": repository.list_invitees(cur, execution_id)}


def _checked_focus(value: int | None) -> int | None:
    if value is not None and value < 1:
        raise BadRequest("El máximo de salidas de la pestaña debe ser de al menos 1")
    return value


def create_execution(cur, user: AuthUser, evaluation_id: UUID, body: dict) -> dict:
    """Crea una ejecución de la evaluación (HU-32) con fecha de inicio y de cierre (HU-16-4) y su duración (HU-12-4).
    La evaluación necesita ítems, todos disponibles, y cada skill necesita al menos uno. La primera ejecución la bloquea
    (HU-12-5)."""
    ev = _own_evaluation(cur, user, evaluation_id)
    if ev["status"] == "discarded":
        raise BadRequest("La evaluación está descartada")
    items = repository.get_design_items(cur, ev["design_id"], user.id)
    if not items:
        raise BadRequest("La evaluación necesita al menos un ítem")
    sin_items = [s["code"] for s in repository.get_design_skills(cur, ev["design_id"]) if s["items_count"] == 0]
    if sin_items:
        raise BadRequest("Hay skills sin ítems: " + ", ".join(sin_items))
    bloqueo = [i for i in items if not i["item_active"] or not (i["item_public"] or i["is_mine"])]
    if bloqueo:
        raise BadRequest("Hay ítems inactivos o que ya no están disponibles: "
                         + ", ".join(sorted({i["skill_code"] for i in bloqueo})))
    name = _checked_name(body.get("name"))
    starts_at, ends_at = _aware(body["starts_at"]), _aware(body["ends_at"])
    _checked_window(starts_at, ends_at)
    duration = body.get("duration_minutes")
    if duration is None:
        duration = ev["recommended_minutes"]
    if duration < 1:
        raise BadRequest("La duración debe ser de al menos 1 minuto")
    shuffle, max_focus = bool(body.get("shuffle_options")), _checked_focus(body.get("max_focus_losses"))
    x = repository.insert_execution(cur, evaluation_id, name, starts_at, ends_at, duration, shuffle, max_focus)
    return {**_execution_view(x), "invitees": []}


def list_executions(cur, user: AuthUser, evaluation_id: UUID | None, state: str | None) -> list[dict]:
    if state not in (None, "scheduled", "active", "closed"):
        raise BadRequest("state debe ser scheduled, active o closed")
    if evaluation_id is not None:
        _own_evaluation(cur, user, evaluation_id)
    return [_execution_view(x) for x in repository.list_executions(cur, user.id, evaluation_id, state)]


def update_execution(cur, user: AuthUser, execution_id: UUID, changes: dict) -> dict:
    """Reprograma una ejecución (HU-16-4). Una cerrada no cambia; una en curso solo puede cambiar su nombre y su cierre."""
    x = _own_execution(cur, user, execution_id)
    if x["state"] == "closed":
        raise BadRequest("La ejecución ya terminó y no se puede cambiar")
    name = _checked_name(changes["name"]) if "name" in changes else x["name"]
    starts_at = _aware(changes["starts_at"]) if changes.get("starts_at") is not None else x["starts_at"]
    ends_at = _aware(changes["ends_at"]) if changes.get("ends_at") is not None else x["ends_at"]
    duration = changes["duration_minutes"] if changes.get("duration_minutes") is not None else x["duration_minutes"]
    shuffle = changes["shuffle_options"] if changes.get("shuffle_options") is not None else x["shuffle_options"]
    max_focus = _checked_focus(changes["max_focus_losses"]) if "max_focus_losses" in changes else x["max_focus_losses"]
    if x["state"] == "active":
        if (shuffle, max_focus) != (x["shuffle_options"], x["max_focus_losses"]):
            raise BadRequest("La ejecución ya comenzó: sus reglas no se pueden cambiar")
        if starts_at != x["starts_at"] or duration != x["duration_minutes"]:
            raise BadRequest("La ejecución ya comenzó: solo se puede cambiar su nombre y su cierre")
    _checked_window(starts_at, ends_at)
    if duration < 1:
        raise BadRequest("La duración debe ser de al menos 1 minuto")
    repository.update_execution(cur, execution_id, name, starts_at, ends_at, duration, shuffle, max_focus)
    return execution_detail(cur, user, execution_id)


def finish_execution(cur, user: AuthUser, execution_id: UUID) -> dict:
    """Cierra antes de tiempo una ejecución en curso: el cierre pasa a ser ahora."""
    x = _own_execution(cur, user, execution_id)
    if x["state"] != "active":
        raise BadRequest("Solo se puede terminar una ejecución en curso" if x["state"] == "closed"
                         else "La ejecución aún no comienza: reprográmala o elimínala")
    repository.finish_execution(cur, execution_id)
    return execution_detail(cur, user, execution_id)


def delete_execution(cur, user: AuthUser, execution_id: UUID) -> dict:
    """Elimina una ejecución que aún no comienza, con sus invitados."""
    x = _own_execution(cur, user, execution_id)
    if x["state"] != "scheduled":
        raise BadRequest("Solo se puede eliminar una ejecución que aún no comienza")
    repository.delete_execution(cur, execution_id)
    return {"id": execution_id}


def _invitar(email: str, token: str, x: dict) -> dict:
    """Arma el correo de invitación con el link del token y lo envía (o lo deja simulado si no hay SMTP)."""
    mensaje = correo.armar(email, token, x)
    return {**mensaje, **correo.enviar(email, mensaje)}


def add_invitees(cur, user: AuthUser, execution_id: UUID, emails: list[str]) -> dict:
    """Agrega invitados por correo (HU-16-2). Cada uno recibe un token único (HU-16-3), que se devuelve una sola vez."""
    x = _own_execution(cur, user, execution_id)
    if x["state"] == "closed":
        raise BadRequest("La ejecución ya terminó")
    limpios = list(dict.fromkeys(e.strip().lower() for e in emails if e and e.strip()))
    if not limpios:
        raise BadRequest("Indica al menos un correo")
    invalidos = [e for e in limpios if not EMAIL.match(e)]
    if invalidos:
        raise BadRequest("Correos inválidos: " + ", ".join(invalidos[:5]))
    existentes = repository.invitee_emails(cur, execution_id)
    nuevos = [e for e in limpios if e not in existentes]
    if len(existentes) + len(nuevos) > MAX_INVITEES:
        raise BadRequest(f"Una ejecución admite hasta {MAX_INVITEES} invitados")
    creados = []
    for email in nuevos:
        token, token_hash = _new_token()
        inv = repository.insert_invitee(cur, execution_id, email, token_hash)
        creados.append({**inv, "token": token, "invitation": _invitar(email, token, x)})
    return {"created": creados, "skipped": [e for e in limpios if e in existentes]}


def regenerate_invitee_token(cur, user: AuthUser, execution_id: UUID, invitee_id: UUID) -> dict:
    """Reemplaza el token de un invitado (el anterior deja de servir) y devuelve el nuevo, una sola vez."""
    x = _own_execution(cur, user, execution_id)
    if x["state"] == "closed":
        raise BadRequest("La ejecución ya terminó")
    inv = repository.get_invitee(cur, execution_id, invitee_id)
    if inv is None:
        raise NotFound("Invitado no encontrado")
    token, token_hash = _new_token()
    repository.set_invitee_token(cur, invitee_id, token_hash)
    return {**inv, "token": token, "invitation": _invitar(inv["email"], token, x)}


def remove_invitee(cur, user: AuthUser, execution_id: UUID, invitee_id: UUID) -> dict:
    x = _own_execution(cur, user, execution_id)
    if x["state"] != "scheduled":
        raise BadRequest("Solo se puede quitar a un invitado antes de que comience la ejecución")
    if repository.get_invitee(cur, execution_id, invitee_id) is None:
        raise NotFound("Invitado no encontrado")
    repository.delete_invitee(cur, invitee_id)
    return {"id": invitee_id}


def rerun_invitee(cur, user: AuthUser, execution_id: UUID, invitee_id: UUID, starts_at: datetime | None, ends_at: datetime) -> dict:
    """HU-34: nueva ejecución para una persona, con las mismas reglas que la original y su propio token."""
    x = _own_execution(cur, user, execution_id)
    inv = repository.get_invitee(cur, execution_id, invitee_id)
    if inv is None:
        raise NotFound("Invitado no encontrado")
    nueva = create_execution(cur, user, x["evaluation_id"], {
        "name": f"{x['name']} · repetición {inv['email']}"[:100], "starts_at": starts_at or datetime.now(timezone.utc),
        "ends_at": ends_at, "duration_minutes": x["duration_minutes"], "shuffle_options": x["shuffle_options"],
        "max_focus_losses": x["max_focus_losses"]})
    creado = add_invitees(cur, user, nueva["id"], [inv["email"]])["created"][0]
    return {"execution": execution_detail(cur, user, nueva["id"]), "invitee": creado}


def mark_discriminating(cur, user: AuthUser, item_id: UUID, value: bool) -> dict:
    """HU-35: marca personal del docente sobre un ítem que puede ver (activo y público, o propio)."""
    item = repository.get_item_for_usage(cur, item_id)
    if item is None or not (item["available_to_experts"] or item["created_by"] == user.id):
        raise NotFound("Ítem no encontrado")
    repository.set_discriminating(cur, user.id, item_id, value)
    return {"item_id": item_id, "discriminating": value}
