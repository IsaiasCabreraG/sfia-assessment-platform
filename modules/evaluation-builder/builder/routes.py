"""Endpoints HTTP del Constructor de Evaluaciones (Sprint 2)."""
from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

from shared.db import get_conn
from shared.security import AuthUser, require_roles

from builder import service

# Solo el docente/reclutador arma evaluaciones.
docente = require_roles("teacher_recruiter")
router = APIRouter(dependencies=[Depends(docente)])


class RoleBody(BaseModel):
    name: str
    skill_ids: list[UUID]


@router.post("/custom-roles", status_code=201)
def create_role(body: RoleBody, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    """HU-38: guarda las skills elegidas como un rol propio (solo privado)."""
    with conn.cursor() as cur:
        return service.create_role(cur, user, body.name, body.skill_ids)


@router.get("/custom-roles")
def list_roles(user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.list_roles(cur, user)


@router.get("/custom-roles/{role_id}")
def get_role(role_id: UUID, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.role_detail(cur, user, role_id)


@router.put("/custom-roles/{role_id}")
def update_role(role_id: UUID, body: RoleBody, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.update_role(cur, user, role_id, body.name, body.skill_ids)


@router.delete("/custom-roles/{role_id}")
def delete_role(role_id: UUID, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.delete_role(cur, user, role_id)


# ---------- Evaluaciones (HU-11) ----------


class SkillLevels(BaseModel):
    """Una skill de la evaluación con sus niveles; si no se indican, son los que SFIA define para la skill."""
    skill_id: UUID
    min_level: int | None = None
    max_level: int | None = None


class EvaluationCreate(BaseModel):
    name: str
    role_profile_id: UUID | None = None  # rol de base (informativo)
    skills: list[SkillLevels] = []


class EvaluationUpdate(BaseModel):
    """Todos los campos son opcionales: lo que no se envía no cambia."""
    name: str | None = None
    role_profile_id: UUID | None = None
    skills: list[SkillLevels] | None = None
    item_version_ids: list[UUID] | None = None


@router.post("/evaluations", status_code=201)
def create_evaluation(body: EvaluationCreate, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    """HU-11: crea una evaluación (borrador) con su nombre, su rol de base y sus skills con sus niveles."""
    with conn.cursor() as cur:
        return service.create_evaluation(cur, user, body.model_dump())


@router.get("/evaluations")
def list_evaluations(status: str | None = None, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.list_evaluations(cur, user, status or None)


@router.get("/evaluations/{evaluation_id}")
def get_evaluation(evaluation_id: UUID, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.evaluation_detail(cur, user, evaluation_id)


@router.put("/evaluations/{evaluation_id}")
def update_evaluation(evaluation_id: UUID, body: EvaluationUpdate, user: AuthUser = Depends(docente),
                      conn=Depends(get_conn, scope="function")):
    """HU-11: modifica nombre, skills o ítems (solo lo que se envía). Con ejecuciones ya no se puede (HU-12-5)."""
    with conn.cursor() as cur:
        return service.update_evaluation(cur, user, evaluation_id, body.model_dump(exclude_unset=True))


class EvaluationDuplicate(BaseModel):
    name: str | None = None


@router.post("/evaluations/{evaluation_id}/discard")
def discard_evaluation(evaluation_id: UUID, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    """HU-12-3: descarta la evaluación; deja de aparecer entre las disponibles. No con ejecuciones abiertas (HU-33)."""
    with conn.cursor() as cur:
        return service.discard_evaluation(cur, user, evaluation_id)


@router.post("/evaluations/{evaluation_id}/duplicate", status_code=201)
def duplicate_evaluation(evaluation_id: UUID, body: EvaluationDuplicate, user: AuthUser = Depends(docente),
                         conn=Depends(get_conn, scope="function")):
    """Crea una evaluación nueva copiando el diseño (para cambiar una que ya tiene ejecuciones)."""
    with conn.cursor() as cur:
        return service.duplicate_evaluation(cur, user, evaluation_id, body.name)


@router.get("/items/{item_id}/usage")
def item_usage(item_id: UUID, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    """Dónde se usa un ítem: cuentas de todos y, de quien consulta, sus evaluaciones y plantillas (HU-09-3)."""
    with conn.cursor() as cur:
        return service.item_usage(cur, user, item_id)


@router.get("/available-items")
def available_items(skill_ids: list[UUID] = Query(default=[]), min_level: int | None = None,
                    max_level: int | None = None, item_type: list[str] = Query(default=[]), q: str | None = None,
                    evaluation_id: UUID | None = None, only_rules: bool = False, limit: int = 20, offset: int = 0,
                    order: str = "skill", exclude_added: bool = False, discriminating: bool = False, user: AuthUser = Depends(docente),
                    conn=Depends(get_conn, scope="function")):
    """HU-11: ítems del banco que se pueden agregar, con filtros libres. `exclude_added` oculta los ya agregados."""
    with conn.cursor() as cur:
        return service.available_items(
            cur, user, skill_ids=skill_ids, min_level=min_level, max_level=max_level, item_type=item_type, q=q,
            evaluation_id=evaluation_id, only_rules=only_rules, limit=limit, offset=offset, order=order,
            exclude_added=exclude_added, discriminating=discriminating)


@router.get("/available-skills")
def available_skills(user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    """HU-11-6 y HU-11-7: cuántos ítems disponibles tiene cada skill (las que no aparecen no tienen)."""
    with conn.cursor() as cur:
        return service.available_skill_counts(cur, user)


# ---------- Plantillas (HU-12) ----------


class TemplateFromEvaluation(BaseModel):
    name: str
    visibility: str = "private"
    make_items_public: bool = False  # confirmación: hacer públicos mis ítems privados para publicar la plantilla


class TemplateUpdate(BaseModel):
    """Todos los campos son opcionales: lo que no se envía no cambia."""
    name: str | None = None
    visibility: str | None = None
    make_items_public: bool = False
    role_profile_id: UUID | None = None
    skills: list[SkillLevels] | None = None
    item_version_ids: list[UUID] | None = None


class TemplateUse(BaseModel):
    name: str | None = None


@router.post("/evaluations/{evaluation_id}/template", status_code=201)
def save_as_template(evaluation_id: UUID, body: TemplateFromEvaluation, user: AuthUser = Depends(docente),
                     conn=Depends(get_conn, scope="function")):
    """HU-12: guarda una copia del diseño de la evaluación como plantilla, privada o pública."""
    with conn.cursor() as cur:
        return service.save_as_template(cur, user, evaluation_id, body.name, body.visibility, body.make_items_public)


@router.get("/templates")
def list_templates(user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.list_templates(cur, user)


@router.get("/templates/{template_id}")
def get_template(template_id: UUID, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.template_detail(cur, user, template_id)


@router.put("/templates/{template_id}")
def update_template(template_id: UUID, body: TemplateUpdate, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    """HU-12 y HU-12-2: cambia el nombre, la visibilidad o el diseño de una plantilla propia."""
    with conn.cursor() as cur:
        return service.update_template(cur, user, template_id, body.model_dump(exclude_unset=True))


@router.post("/templates/{template_id}/use", status_code=201)
def use_template(template_id: UUID, body: TemplateUse, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    """HU-11 (paso 1): crea un borrador a partir de una plantilla propia o pública."""
    with conn.cursor() as cur:
        return service.use_template(cur, user, template_id, body.name)


@router.delete("/templates/{template_id}")
def delete_template(template_id: UUID, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.delete_template(cur, user, template_id)


# ---------- Ejecuciones e invitados (HU-16, HU-32, HU-33) ----------


class ExecutionCreate(BaseModel):
    name: str
    starts_at: datetime
    ends_at: datetime
    duration_minutes: int | None = None  # por defecto, la suma de los minutos de los ítems
    shuffle_options: bool = False  # orden aleatorio de las alternativas (HU-39)
    max_focus_losses: int | None = None  # salidas de la pestaña que entregan la prueba; sin valor solo se registran (HU-40)


class ExecutionUpdate(BaseModel):
    """Todos los campos son opcionales: lo que no se envía no cambia."""
    name: str | None = None
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    duration_minutes: int | None = None
    shuffle_options: bool | None = None
    max_focus_losses: int | None = None


class RerunBody(BaseModel):
    ends_at: datetime
    starts_at: datetime | None = None


class MarkBody(BaseModel):
    value: bool


class InviteesBody(BaseModel):
    emails: list[str]


@router.post("/evaluations/{evaluation_id}/executions", status_code=201)
def create_execution(evaluation_id: UUID, body: ExecutionCreate, user: AuthUser = Depends(docente),
                     conn=Depends(get_conn, scope="function")):
    """HU-32 y HU-16-4: crea una ejecución con fecha de inicio y de cierre. La primera bloquea la evaluación."""
    with conn.cursor() as cur:
        return service.create_execution(cur, user, evaluation_id, body.model_dump())


@router.get("/evaluations/{evaluation_id}/executions")
def list_evaluation_executions(evaluation_id: UUID, state: str | None = None, user: AuthUser = Depends(docente),
                               conn=Depends(get_conn, scope="function")):
    """HU-33: las ejecuciones de una evaluación, con su estado."""
    with conn.cursor() as cur:
        return service.list_executions(cur, user, evaluation_id, state)


@router.get("/executions")
def list_executions(evaluation_id: UUID | None = None, state: str | None = None, user: AuthUser = Depends(docente),
                    conn=Depends(get_conn, scope="function")):
    """HU-32 y HU-33: mis ejecuciones, con su estado (scheduled, active o closed); se filtran por evaluación o estado."""
    with conn.cursor() as cur:
        return service.list_executions(cur, user, evaluation_id, state)


@router.get("/executions/{execution_id}")
def get_execution(execution_id: UUID, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.execution_detail(cur, user, execution_id)


@router.patch("/executions/{execution_id}")
def update_execution(execution_id: UUID, body: ExecutionUpdate, user: AuthUser = Depends(docente),
                     conn=Depends(get_conn, scope="function")):
    """HU-16-4: reprograma la ejecución (inicio, cierre, duración) o la renombra."""
    with conn.cursor() as cur:
        return service.update_execution(cur, user, execution_id, body.model_dump(exclude_unset=True))


@router.post("/executions/{execution_id}/finish")
def finish_execution(execution_id: UUID, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    """Termina antes de tiempo una ejecución en curso."""
    with conn.cursor() as cur:
        return service.finish_execution(cur, user, execution_id)


@router.delete("/executions/{execution_id}")
def delete_execution(execution_id: UUID, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    """Elimina una ejecución que aún no comienza."""
    with conn.cursor() as cur:
        return service.delete_execution(cur, user, execution_id)


@router.post("/executions/{execution_id}/invitees", status_code=201)
def add_invitees(execution_id: UUID, body: InviteesBody, user: AuthUser = Depends(docente),
                 conn=Depends(get_conn, scope="function")):
    """HU-16-2 y HU-16-3: invita por correo; devuelve el token de cada invitado nuevo, una sola vez."""
    with conn.cursor() as cur:
        return service.add_invitees(cur, user, execution_id, body.emails)


@router.post("/executions/{execution_id}/invitees/{invitee_id}/token")
def regenerate_token(execution_id: UUID, invitee_id: UUID, user: AuthUser = Depends(docente),
                     conn=Depends(get_conn, scope="function")):
    """Genera un token nuevo para el invitado (el anterior deja de servir) y lo devuelve una sola vez."""
    with conn.cursor() as cur:
        return service.regenerate_invitee_token(cur, user, execution_id, invitee_id)


@router.delete("/executions/{execution_id}/invitees/{invitee_id}")
def remove_invitee(execution_id: UUID, invitee_id: UUID, user: AuthUser = Depends(docente),
                   conn=Depends(get_conn, scope="function")):
    with conn.cursor() as cur:
        return service.remove_invitee(cur, user, execution_id, invitee_id)


@router.post("/executions/{execution_id}/invitees/{invitee_id}/rerun", status_code=201)
def rerun_invitee(execution_id: UUID, invitee_id: UUID, body: RerunBody, user: AuthUser = Depends(docente),
                  conn=Depends(get_conn, scope="function")):
    """HU-34: nueva ejecución solo para esa persona."""
    with conn.cursor() as cur:
        return service.rerun_invitee(cur, user, execution_id, invitee_id, body.starts_at, body.ends_at)


@router.put("/items/{item_id}/discriminating")
def mark_discriminating(item_id: UUID, body: MarkBody, user: AuthUser = Depends(docente), conn=Depends(get_conn, scope="function")):
    """HU-35: marcar una pregunta como discriminante (marca personal)."""
    with conn.cursor() as cur:
        return service.mark_discriminating(cur, user, item_id, body.value)
