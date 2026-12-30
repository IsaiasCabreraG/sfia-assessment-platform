# Arquitectura - Módulos Lógicos

Plataforma de evaluación técnica y práctica para ingeniería de software basada en SFIA.

---

## 1. Catálogo SFIA

**Responsabilidad**: Fuente de verdad de la taxonomía SFIA (skills, niveles 1-7 y perfiles de rol).

**Owns (datos)**:
- `skills` — código, nombre, descripción, categoría, subcategoría, nivel mínimo y máximo en que SFIA la define
- `levels` — nivel 1-7, descripción genérica de responsabilidad
- `role_profiles` — perfil (ej: "Software developer") con su familia y sus skills (marcando las primarias)

**API (REST)**:
```
GET    /skills                    # Lista skills con filtros (categoría, nivel)
GET    /skills/{id}               # Detalle skill + niveles
GET    /role-profiles             # Perfiles predefinidos
GET    /role-profiles/{id}        # Skills de un perfil
POST   /skills                    # Admin: crear skill
PUT    /skills/{id}               # Admin: actualizar
POST   /role-profiles             # Admin: crear perfil
```

**Eventos que emite** (tabla `events`):
| Evento | Payload clave |
|---|---|
| `SkillCreated` | `skill_id, code, name, category` |
| `SkillUpdated` | `skill_id, changes` |
| `ProfileCreated` | `profile_id, name, skills[]` |
| `ProfileUpdated` | `profile_id, changes` |

**Consumidores**: Generación de Contenido, Constructor de Evaluaciones (backend)

---

## 2. Generación de Contenido

**Responsabilidad**: Crear, versionar y validar items de evaluación (preguntas, ejercicios, rúbricas). Sub-módulos internos por tipo. Su interfaz vive en el **Portal de Contenido** (SPA), que solo llama a Generación de Contenido; este consulta a Catálogo SFIA.

**Owns (datos)**:
- `generation_requests` — pedido de generación o de regeneración: skill, nivel, tipo, cantidad, tiempo estimado, contexto, estado
- `items` — id, estado (active/inactive), skill_id (una skill por ítem), disponibilidad para expertos (uso privado o visible para validadores) y, si es una copia de otro ítem, el original (`source_item_id`)
- `item_versions` — item_id, versión, tipo, origen (generated/regenerated/edited), pedido de generación, nivel, tiempo estimado, objetivo de evaluación, enunciado
- Una tabla por tipo, con una fila por versión: `item_choice_options` (alternativa única), `item_true_false`, `item_open_question`, `item_coding`, `item_system_design`, `item_debugging` e `item_findings`
- `rubric_criteria`, `rubric_levels` — rúbrica de cada versión, solo en los tipos abiertos (pregunta de desarrollo, system design, debugging)
- `item_scores` — item_version_id, validator_id, puntuación (1 a 5 estrellas enteras)
- `assets` — archivos adjuntos (S3/bucket)

**APIs internas (REST)**:
```
# Generación
POST   /drafts                      # Generar borradores (no se guardan): skill, nivel, tipo, cantidad, tiempo y contexto; también regenera un borrador con comentario
POST   /items/publish               # Publicar los borradores revisados: versión 1, activos y sin puntuar; elige si quedan disponibles para expertos
POST   /items/{id}/regenerate       # Vista previa de la regeneración con un nuevo contexto (mismo tipo, skill, nivel y tiempo); no guarda nada

# Banco de ítems
GET    /items?status=active&skill_ids=&role_profile_id=&item_type=&min_level=&max_level=&scored=&min_score=&max_score=&mine=&order=&limit=&offset=   # Filtrar (activos por defecto). `skill_ids` admite varias skills (se repite el parámetro); `min_level` y `max_level` filtran por rango de nivel; `order`: recent (por defecto), oldest, score, level_asc, level_desc, time o skill; `mine=true` solo los del docente
GET    /items/{id}/versions         # Historial de versiones: origen, fecha y puntuación
GET    /items/{id}?version=N        # Versión vigente (o la N): atributos, datos del tipo, rúbrica, promedio y cantidad de puntuaciones
PUT    /items/{id}                  # Guarda una edición o una regeneración confirmada: versión nueva si el ítem es propio, copia propia si es ajeno
PATCH  /items/{id}/status           # Activar o desactivar (solo el autor)
PUT    /items/{id}/score            # Experto validador puntúa de 1 a 5 estrellas (rol `validator`)
GET    /items/{id}/tests            # Tests unitarios (coding) para auto-eval
```

**Eventos que emite**:
| Evento | Payload clave |
|---|---|
| `ItemVersionCreated` | `item_id, version, type, origin, skill_id, level` |
| `ItemScored` | `item_id, version, validator_id, score, timestamp` |
| `ItemDeactivated` | `item_id, reason, replaced_by` |

**Consumidores**: Constructor de Evaluaciones (backend; busca items), Ejecución (entrega items)

---

## 3. Constructor de Evaluaciones

**Responsabilidad**: Componer evaluaciones — elegir ítems del banco (las skills de la evaluación son las de sus ítems), ordenarlos y crear ejecuciones con invitados. Backend REST (puerto 8005). Su interfaz vive en el **Portal de Gestión** (SPA), que solo llama al Constructor y, para resultados, a Evaluación Automática y Analítica; el Constructor consulta a Catálogo SFIA y Generación de Contenido.

**Owns (datos)**:
- `designs` — rol de base (informativo) de una prueba. Cada evaluación y cada plantilla tiene el suyo (1 a 1); usar una plantilla o guardar una evaluación como plantilla copia el diseño
- `design_skills` — skills de la prueba, cada una con su rango de niveles. Se derivan de los ítems agregados (rango = niveles de esos ítems) y no se eligen aparte
- `design_items` — ítems (por `item_version_id`), con su skill y su posición. Una FK compuesta exige que la skill del ítem esté en el diseño
- `evaluations` — nombre, dueño, estado (`draft` o `discarded`) y su diseño. La duración recomendada es la suma de los tiempos estimados de los ítems
- `templates` — plantillas: nombre, dueño, visibilidad (pública o privada) y su diseño. Una plantilla nunca se ejecuta y sigue existiendo aunque la evaluación de la que salió termine
- `custom_roles`, `custom_role_skills` — roles propios con sus skills (HU-38)
- `executions` — nombre, fechas de inicio y cierre, duración, orden aleatorio de alternativas (`shuffle_options`, HU-39) y máximo de salidas de la pestaña (`max_focus_losses`, HU-40)
- `execution_invitees` — invitados por correo, con el hash de su token único
- `discriminating_items` — marca personal de ítems discriminantes por docente (HU-35)

**Flujo**:
1. El portal pide al Constructor los ítems disponibles (que toma de Generación de Contenido) y las skills con cuántos ítems tiene cada una (HU-11-6, HU-11-7)
2. Agrega ítems con filtros (skills y roles, tipos, nivel, texto, solo discriminantes) y los ordena arrastrando; la evaluación se guarda sola (HU-11-15)
3. Guarda la evaluación como **plantilla** o crea una **ejecución**: fechas, duración, reglas e invitados. La evaluación se bloquea al crear su primera ejecución (HU-12-5)
4. Cada invitado recibe su token único y un correo con su link (HU-16-3, HU-16-5). Sin servidor SMTP configurado el envío es simulado: el mensaje se arma y el portal lo muestra
5. Los resultados se piden a Evaluación Automática y los reportes a Analítica

**Decisiones implementadas (Sprint 2 y 3)**:
- La **duración y las reglas** viven en la ejecución; «publicada» dejó de ser un estado y se eliminaron `evaluations.share_token`, `published_at` y `designs.duration_minutes` (HU-12-4, HU-12-5).
- Un **ítem público no se desactiva ni se vuelve privado** (HU-09-2); un **ítem privado se elimina** si ninguna evaluación con ejecuciones lo usa, y `GET /items/{id}/usage` lista dónde está (HU-09-3).
- Si se edita un ítem ya agregado, la evaluación toma la versión nueva; si se edita desde los disponibles, la evaluación no cambia (HU-11-10).
- **Duplicar** deja la copia en la lista, sin abrirla. **Repetir** (HU-34) crea una ejecución nueva para una sola persona, con las mismas reglas.

**API (REST)**:
```
# Evaluaciones (borrador → descartada)
POST   /evaluations                  # Crear (borrador)
GET    /evaluations?status=          # Mis evaluaciones, con cuántas ejecuciones tienen y si están bloqueadas
GET    /evaluations/{id}             # Detalle: skills con sus niveles, ítems (con puntaje promedio) y duración recomendada
PUT    /evaluations/{id}             # Editar por partes (nombre, rol de base, skills e ítems); solo borradores sin ejecuciones
POST   /evaluations/{id}/discard     # Descartar
POST   /evaluations/{id}/duplicate   # Duplicar en un borrador nuevo

# Ítems del banco para armar la evaluación
GET    /available-items?evaluation_id=&skill_ids=&min_level=&max_level=&item_type=&q=&order=&exclude_added=&discriminating=&only_rules=&limit=&offset=   # `item_type` se puede repetir; `exclude_added` oculta los ya agregados
GET    /available-skills             # Cuántos ítems disponibles tiene cada skill
GET    /items/{id}/usage             # En qué evaluaciones y plantillas está el ítem
PUT    /items/{id}/discriminating    # Marcar o desmarcar (marca personal)

# Plantillas
POST   /evaluations/{id}/template    # Guardar una evaluación como plantilla (copia su diseño)
GET    /templates                    # Plantillas disponibles (propias y públicas)
GET    /templates/{id}
PUT    /templates/{id}
DELETE /templates/{id}
POST   /templates/{id}/use           # Crear un borrador a partir de la plantilla

# Roles propios
POST   /custom-roles
GET    /custom-roles
GET    /custom-roles/{id}
PUT    /custom-roles/{id}
DELETE /custom-roles/{id}

# Ejecuciones e invitados
POST   /evaluations/{id}/executions            # Crear (bloquea la evaluación)
GET    /evaluations/{id}/executions            # Las de una evaluación
GET    /executions?evaluation_id=&state=       # Mis ejecuciones (scheduled, active o closed)
GET    /executions/{id}                        # Detalle con invitados
PATCH  /executions/{id}                        # Reprogramar: en curso solo cambian el nombre y el cierre
POST   /executions/{id}/finish                 # Terminar ahora
DELETE /executions/{id}                        # Eliminar (solo si no ha comenzado)
POST   /executions/{id}/invitees               # Invitar: cada correo recibe token y correo con su link (token y link se devuelven una sola vez)
POST   /executions/{id}/invitees/{inv}/token   # Token nuevo (el anterior deja de servir) y correo con el link
DELETE /executions/{id}/invitees/{inv}         # Quitar (solo antes de comenzar)
POST   /executions/{id}/invitees/{inv}/rerun   # Nueva ejecución para una persona (HU-34)
```

**Correo de invitación**: HTML con estilo y texto plano, remitente `MAIL_FROM` (no-reply). Variables `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` y `POSTULANTE_URL` en `.env`; sin `SMTP_HOST` el envío es simulado. Si el envío falla, el invitado se crea igual y el portal lo avisa.

**Eventos que emite**:
| Evento | Payload clave |
|---|---|
| `EvaluationComposed` | `evaluation_id, name, status, skills[], items[]` |
| `TemplatePublished` | `template_id, name` |

**Consumidores**: Ejecución de Evaluaciones y Evaluación Automática (leen `evaluation.executions`, `execution_invitees` y `design_items` por SQL, solo lectura)

---

## 4. Ejecución de Evaluaciones

**Responsabilidad**: Runtime de la evaluación para el postulante (puerto 8006): entrada con el token de la invitación, un ítem a la vez, tiempo controlado por el servidor, autoguardado de respuestas y registro de salidas de la pestaña. Su interfaz es el **Portal del Postulante** (puerto 5174).

**Owns (datos)** (schema `execution`):
- `sessions` — una por invitado (un solo intento; otro intento es otra ejecución): nombre, estado (`in_progress`, `completed`, `abandoned`), motivo de cierre (`submitted`, `timeout`, `focus`), `started_at`, `expires_at`, `finished_at`
- `attempts` — los ítems de la sesión, fijados con su versión al iniciarla: posición, orden en que se mostraron las alternativas, tiempo usado y cambios
- `responses` — respuesta de cada intento (`payload`)
- `focus_events` — salidas de la pestaña, con su duración

**Lee (solo lectura)**: `evaluation.executions`, `execution_invitees` y `design_items`, y las versiones de ítem de `content`.

**Reglas**: el tiempo corre en el servidor desde que se inicia la sesión y la sesión se cierra sola al vencer (con respuestas queda `completed`; sin ninguna, `abandoned`). Al cerrar el navegador se retoma con el mismo token. Se puede volver a cualquier ítem. Las alternativas se pueden mostrar en otro orden por ejecución (HU-39). Las salidas de la pestaña se registran siempre y, con un máximo, la prueba se entrega sola al alcanzarlo (HU-40). El postulante no ve su puntaje.

**API (REST)**:
```
POST   /access                                    # Token de la invitación → datos de la ejecución y condiciones
POST   /sessions                                  # Iniciar con {token, name, accept} → sesión y JWT de la sesión
GET    /sessions/{id}                             # Estado: tiempo restante y qué ítems tienen respuesta
GET    /sessions/{id}/items/{position}            # Un ítem (sin la respuesta correcta)
PUT    /sessions/{id}/items/{position}/response   # Guardar la respuesta (autoguardado)
POST   /sessions/{id}/focus                       # Registrar una salida de la pestaña
POST   /sessions/{id}/finish                      # Entregar
```
Sin WebSocket: el cliente cuenta hacia atrás con la hora del servidor y se resincroniza.

**Eventos que emite**:
| Evento | Payload clave |
|---|---|
| `SessionStarted` | `session_id, evaluation_id, started_at` |
| `ResponseSubmitted` | `session_id, attempt_id, item_version_id` |
| `SessionCompleted` | `session_id, completed_at` |
| `SessionAbandoned` | `session_id, abandoned_at` |

**Consumidores**: Evaluación Automática (corrige) y Analítica (reportes), que leen las sesiones por SQL.

---

## 5. Evaluación Automática

**Responsabilidad**: Corregir y revisar (puerto 8007). Las preguntas cerradas se corrigen solas; en las abiertas la IA recomienda y el docente decide.

**Owns (datos)** (schema `scoring`):
- `results` — un registro por intento, con puntajes de 0 a 1: `auto_score` (comparación exacta), `ai_score`, `ai_details` y `ai_model` (recomendación de la IA por criterio), `final_score` y `final_details` (decisión del docente), comentario, revisor y fecha. Los totales no se guardan: se calculan al pedirlos

**Estrategias por tipo**:
| Tipo | Método |
|---|---|
| Alternativa única y verdadero/falso | Comparación exacta — al abrir los resultados o la revisión |
| Pregunta de desarrollo / System design / Debugging | La IA (LLM-as-judge) puntúa cada criterio de la rúbrica y **recomienda**; no cuenta hasta que el docente la acepta o la cambia. Se guardan el puntaje de la IA y el final |
| Coding challenges | Se muestra y se guarda el código; la corrección es manual. La ejecución de código en contenedor (HU-21) quedó fuera del alcance |

**Reglas**: cada ítem pesa igual; sin responder cuenta 0. Mientras haya ítems sin corregir, el total es provisional y cuenta solo lo ya puntuado.

**API (REST)**:
```
GET    /executions/{id}/results                    # Invitados con su estado y puntaje
GET    /sessions/{id}/review                       # La sesión completa: enunciado, correcta o referencia, respuesta, rúbrica y puntajes
POST   /sessions/{id}/recommend                    # Pide la recomendación de la IA para las respuestas abiertas sin analizar
PUT    /sessions/{id}/items/{pos}/score            # Puntaje del docente (por criterios o directo) con comentario
DELETE /sessions/{id}/items/{pos}/score            # Quitar la revisión del docente
POST   /sessions/{id}/accept                       # Aceptar de una vez las recomendaciones de la IA
```

**Eventos que emite**:
| Evento | Payload clave |
|---|---|
| `EvaluationScored` | `session_id, overall_score` |

**Consumidores**: Analítica (reportes) y el Portal de Gestión (resultados y revisión).

---

## 6. Analítica y Reportes

**Responsabilidad**: Reportes y comparaciones (puerto 8008), calculados al pedirlos a partir de las sesiones corregidas. No tiene tablas propias, vistas materializadas ni consume eventos: queda como mejora si el volumen lo exige.

**API (REST)**:
```
GET    /analytics/session/{id}       # Reporte de una persona: total, desglose por skill con brechas (< 60 %), proceso (tiempos, cambios, salidas) y percentiles en su ejecución y en la evaluación
GET    /analytics/execution/{id}     # Datos de una ejecución: invitados, comenzaron, entregaron, faltan por revisar, puntaje medio, mínimo y máximo, y por pregunta el tiempo medio usado y el puntaje medio
GET    /analytics/evaluation/{id}    # Las ejecuciones de una evaluación, lado a lado (HU-32)
```
Solo el docente dueño ve sus reportes. El reporte de una persona se imprime a PDF desde el portal, y los resultados de una ejecución se exportan a CSV.

**No emite eventos** (sink final).

---

## 7. Identidad y Acceso

**Responsabilidad**: AuthN/AuthZ, organizaciones/workspaces, roles, membresías, tokens JWT. Base para multi-tenancy.

**Owns (datos)**:
- `users` — id, email, name, avatar, google_id, created_at
- `orgs` — id, name, slug, plan, settings, created_at
- `memberships` — user_id, org_id, role (admin/recruiter/teacher/student/candidate/validator/viewer), joined_at
- `refresh_tokens` — tokens de refresco: opacos, se guardan con hash, duran 7 días y sirven una sola vez (cada renovación entrega uno nuevo). Los access tokens son JWT de 1 hora con claims: org_id, roles, exp
- `user_roles` — user_id, role. En el Sprint 1 reemplaza a `orgs` y `memberships` mientras la multi-tenancy esté pendiente

**API (REST + OAuth2/OIDC)**:
```
Auth:
POST   /auth/google                      # Inicio OIDC Google → redirect
GET    /auth/callback                    # Callback Google → JWT
POST   /auth/refresh                     # Refresh token
POST   /auth/logout

Orgs:
GET    /orgs                             # Mis organizaciones
POST   /orgs                             # Crear org
GET    /orgs/{id}/members                # Listar miembros
POST   /orgs/{id}/invitations            # Invitar usuario
PUT    /orgs/{id}/members/{user_id}      # Cambiar rol
DELETE /orgs/{id}/members/{user_id}      # Expulsar
```

**Eventos que emite**:
| Evento | Payload clave |
|---|---|
| `UserRegistered` | `user_id, email, google_id` |
| `OrgCreated` | `org_id, name, owner_id` |
| `MembershipChanged` | `user_id, org_id, old_role, new_role` |
| `RoleAssigned` | `user_id, org_id, role` |

**Consumidores**: Todos (validan JWT localmente; suscriben a eventos para cache de permisos)

---

## Base de Datos Compartida (PostgreSQL)

PostgreSQL (instancia única) con **un schema por módulo**. Están definidos `identity` (Identidad y Acceso), `catalog` (Catálogo SFIA), `content` (Generación de Contenido), `events` (event store), `evaluation` (Constructor de Evaluaciones), `execution` (Ejecución de Evaluaciones) y `scoring` (Evaluación Automática). Analítica no tiene schema propio: lee los demás.

Las FK entre schemas son físicas: `content` depende de `catalog` (`skill_id`, `level`) y de `identity` (`created_by`, `requested_by`, `validator_id`); `evaluation` depende de `catalog` (`skill_id`, `role_profile_id`, `level`), de `identity` (`owner_id`) y de `content` (`item_version_id`); `execution` depende de `evaluation` (`execution_id`, `invitee_id`) y de `content` (`item_version_id`); `scoring` depende de `execution` (`attempt_id`) y de `identity` (`reviewer_id`); `catalog` e `identity` no dependen de nadie. El detalle está en `db.dbml`, `item-types-dictionary.md` y la Figura 3.

**Pendiente de decisión:** qué rol de BD accede a cada schema y de qué forma. Hoy todos los módulos usan el mismo usuario de BD: Ejecución, Evaluación Automática y Analítica leen `evaluation` por SQL, y solo el Constructor lo escribe.

**Patrón de eventos:**
- Productores: `INSERT INTO events.events (type, aggregate_id, payload) VALUES ...`
- Consumidor Analítica: `SELECT * FROM events.events WHERE id > last_processed ORDER BY id` (polling) o CDC (Debezium)

---

## Sistemas Externos

| Sistema | Integración |
|---|---|
| **Google (OIDC)** | Login de usuarios (OAuth2/OpenID Connect) |
| **SFIA Reference** | Carga inicial taxonomía oficial (import periódico) |
| **Proveedor de LLM** | API de modelo de lenguaje. En el Sprint 1 es Groq, a través del módulo `llm` (la CLI `claude -p` queda como alternativa). La usan Generación de Contenido (borradores de ítems y rúbricas) y Evaluación Automática (LLM-as-judge) |

GitHub no es un sistema externo del producto: se usa solo como repositorio y CI/CD del desarrollo de la tesis (ver `docs/thesis/objectives.md`). La integración de repos/PRs para ejercicios tipo proyecto queda fuera de la primera versión.

---

## Resumen de Comunicación

Ver `figures/fig-01-c4-containers.png`.

- Portal de Contenido → Generación de Contenido (REST). Portal de Gestión → Constructor (REST). Portal del Postulante → Ejecución (REST; sin WebSocket: el timer lo lleva el servidor).
- Los tres portales → Identidad → Google (login OIDC).
- Portal de Gestión → también Evaluación Automática (resultados y revisión) y Analítica (reportes) (REST). Constructor → Catálogo SFIA y Generación de Contenido (REST), y servidor SMTP para el correo de invitación. Generación de Contenido → Catálogo SFIA (REST).
- Ejecución, Evaluación Automática y Analítica → `evaluation` (SQL, solo lectura).
- Generación de Contenido y Evaluación Automática → Proveedor de LLM (API).
- Evaluación Automática y Analítica leen las sesiones de `execution` por SQL; los módulos registran sus eventos en `events`.

---

## Próximos Pasos

1. **Diagrama C4 Nivel 3 (Componentes)** — desglosar cada contenedor en componentes internos
2. **Definir payloads exactos de eventos** (JSON Schema)
3. **Estrategia de migración/esquema** por módulo
4. **Tech stack por módulo** (polyglot: Node/Go para APIs, Python para Workers IA, React/Vue para los portales (SPA))
5. **Definir multi-tenancy** (row-level security en PostgreSQL por `org_id`)
6. **MVP scope** para tesis