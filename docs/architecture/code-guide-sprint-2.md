# Sprint 2: guía del código

Esta guía explica qué hace cada archivo del Sprint 2 (constructor de evaluaciones y ejecuciones) y por dónde pasa cada acción de punta a punta. Complementa `code-guide.md`, que cubre el Sprint 1, y `code-guide-sprint-3.md`, que cubre la rendición, la corrección y los reportes. Las funciones se describen con la primera línea de su docstring.

## 1. Cómo está armado

El Constructor es un módulo FastAPI más (`modules/evaluation-builder/builder/`, puerto 8005) con las tres capas del Sprint 1: `routes.py` (HTTP, valida la entrada y exige el rol de docente/reclutador), `service.py` (reglas de negocio) y `repository.py` (SQL con psycopg, sin ORM, sobre el schema `evaluation`). Su interfaz es el Portal de Gestión (`web/management-portal/src/constructor/`), que solo habla con el Constructor para armar y ejecutar, y con Evaluación Automática y Analítica para resultados y reportes (Sprint 3).

Reglas de fondo: una evaluación se guarda sola mientras se arma y se **bloquea al crear su primera ejecución** (HU-12-5); las skills de la evaluación se **derivan de sus ítems**; la duración y las reglas viven en la **ejecución** (HU-12-4); cada invitado tiene un **token único** del que solo se guarda el hash.

## 2. Mapa de carpetas

| Carpeta | Contenido |
|---|---|
| `modules/evaluation-builder/builder/` | `routes.py`, `service.py`, `repository.py`, `correo.py` (correo de invitación), `main.py` |
| `web/management-portal/src/constructor/` | Pantallas del constructor, las ejecuciones, la revisión y los reportes |
| `web/management-portal/src/shared/` | Componentes y utilidades comunes de los portales |
| `db/migrations/` | `003` y `004` (diseños y niveles por skill), `005` (ejecuciones) y `006` (Sprint 3) |
| `tests/` | `test_builder_*.py`, `test_items_reglas.py` y `tests/e2e/constructor.mjs` |

## 3. Recorridos de punta a punta

### 3.1 Armar una evaluación (HU-11)
1. `ListaEvaluaciones.tsx` → «Nueva evaluación» abre `EditorEvaluacion.tsx`, que muestra `ArmarEvaluacion.tsx`.
2. Al escribir el nombre, `ArmarEvaluacion` crea la evaluación (`POST /evaluations`) y desde ahí guarda cada cambio con `PUT /evaluations/{id}` en una cola, para que no se pisen.
3. La lista de ítems pide `GET /available-items` (filtros de skills, tipos, texto y solo discriminantes; `exclude_added` oculta los agregados) y `GET /available-skills` para saber cuántos ítems tiene cada skill.
4. Al agregar ítems, `derivarSkills` calcula las skills y el rango de niveles a partir de ellos, y `PUT` envía `item_version_ids` y `skills`. `service.update_evaluation` valida que cada ítem esté disponible y dentro del rango.
5. «Ver el resumen» abre `ResumenSkills.tsx`, que solo muestra cifras y gráficos.

### 3.2 Crear una ejecución con invitados (HU-16, HU-32)
1. En `ListaEvaluaciones.tsx`, el botón «play» abre `FormularioEjecucion` (en `Ejecuciones.tsx`): nombre, inicio y cierre (`SelectorFecha.tsx`), duración, máximo de salidas e invitados (`ListaCorreos.tsx`, de a uno o desde `.xlsx`, `.csv` o `.txt`; `correos.ts` lee el archivo).
2. `POST /evaluations/{id}/executions` crea la ejecución y la evaluación queda bloqueada; `POST /executions/{id}/invitees` crea los invitados.
3. `service.add_invitees` genera un token por invitado (`_new_token`), guarda solo su hash, arma el correo (`correo.armar`) y lo envía (`correo.enviar`) o lo deja simulado. Devuelve token y correo una sola vez.
4. `DetalleEjecucion` (en `Ejecuciones.tsx`) muestra el panel «Invitaciones» con la vista previa del correo y el link de cada invitado.

### 3.3 Guardar como plantilla, usar una plantilla y roles propios (HU-12, HU-38)
`DialogoPlantilla.tsx` → `POST /evaluations/{id}/template` copia el diseño. `ListaPlantillas.tsx` → `POST /templates/{id}/use` crea un borrador. `ListaRoles.tsx` guarda conjuntos de skills con `/custom-roles`.

## 4. Referencia del backend, archivo por archivo

#### `modules/evaluation-builder/builder/routes.py` (337 líneas)

Endpoints HTTP del Constructor de Evaluaciones (Sprint 2).

| Función | Qué hace |
|---|---|
| `create_role` | HU-38: guarda las skills elegidas como un rol propio (solo privado). |
| `create_evaluation` | HU-11: crea una evaluación (borrador) con su nombre, su rol de base y sus skills con sus niveles. |
| `update_evaluation` | HU-11: modifica nombre, skills o ítems (solo lo que se envía). Con ejecuciones ya no se puede (HU-12-5). |
| `discard_evaluation` | HU-12-3: descarta la evaluación; deja de aparecer entre las disponibles. No con ejecuciones abiertas (HU-33). |
| `duplicate_evaluation` | Crea una evaluación nueva copiando el diseño (para cambiar una que ya tiene ejecuciones). |
| `item_usage` | Dónde se usa un ítem: cuentas de todos y, de quien consulta, sus evaluaciones y plantillas (HU-09-3). |
| `available_items` | HU-11: ítems del banco que se pueden agregar, con filtros libres. `exclude_added` oculta los ya agregados. |
| `available_skills` | HU-11-6 y HU-11-7: cuántos ítems disponibles tiene cada skill (las que no aparecen no tienen). |
| `save_as_template` | HU-12: guarda una copia del diseño de la evaluación como plantilla, privada o pública. |
| `update_template` | HU-12 y HU-12-2: cambia el nombre, la visibilidad o el diseño de una plantilla propia. |
| `use_template` | HU-11 (paso 1): crea un borrador a partir de una plantilla propia o pública. |
| `create_execution` | HU-32 y HU-16-4: crea una ejecución con fecha de inicio y de cierre. La primera bloquea la evaluación. |
| `list_evaluation_executions` | HU-33: las ejecuciones de una evaluación, con su estado. |
| `list_executions` | HU-32 y HU-33: mis ejecuciones, con su estado (scheduled, active o closed); se filtran por evaluación o estado. |
| `update_execution` | HU-16-4: reprograma la ejecución (inicio, cierre, duración) o la renombra. |
| `finish_execution` | Termina antes de tiempo una ejecución en curso. |
| `delete_execution` | Elimina una ejecución que aún no comienza. |
| `add_invitees` | HU-16-2 y HU-16-3: invita por correo; devuelve el token de cada invitado nuevo, una sola vez. |
| `regenerate_token` | Genera un token nuevo para el invitado (el anterior deja de servir) y lo devuelve una sola vez. |
| `rerun_invitee` | HU-34: nueva ejecución solo para esa persona. |
| `mark_discriminating` | HU-35: marcar una pregunta como discriminante (marca personal). |

Otras funciones (sin descripción propia): `list_roles`, `get_role`, `update_role`, `delete_role`, `list_evaluations`, `get_evaluation`, `list_templates`, `get_template`, `delete_template`, `get_execution`, `remove_invitee`.

#### `modules/evaluation-builder/builder/service.py` (669 líneas)

Reglas de negocio del Constructor de Evaluaciones (Sprint 2).

| Función | Qué hace |
|---|---|
| `_checked_role` | Valida el nombre y las skills de un rol propio. Devuelve el nombre limpio y las skills sin repetir. |
| `_own_role` | Rol del usuario; uno ajeno responde igual que uno inexistente. |
| `_checked_rules` | Lo único que fija la evaluación es el rol de base (informativo): la duración y las demás reglas son de la |
| `_checked_skills` | Valida las skills de una evaluación y devuelve [(skill_id, nivel mínimo, nivel máximo)] sin repetir. |
| `_checked_items` | Valida las versiones de ítems del diseño y devuelve [(item_version_id, skill_id)] en orden. |
| `_save_design` | Valida y guarda un diseño completo (rol de base, skills con sus niveles e ítems). Lo usan las evaluaciones y las |
| `_role_customized` | «Rol personalizado»: hay un rol de base y las skills de la evaluación ya no son exactamente las del rol. |
| `_executions_summary` | HU-33: cuántas ejecuciones tiene la evaluación, cuántas siguen abiertas (programadas o en curso) y cuántas están |
| `create_evaluation` | Paso 1 del constructor: crea un borrador con sus reglas y sus skills con sus niveles (los ítems se eligen |
| `_current_skills` | Las skills del diseño, con sus niveles, en el formato con que se reciben. |
| `update_evaluation` | Modifica una evaluación. Solo cambia lo que se envía: nombre, rol de base, skills o ítems (en orden). Con |
| `list_evaluations` | Mis evaluaciones. Sin filtro no se muestran las descartadas; se piden con status=discarded. |
| `discard_evaluation` | Descarta una evaluación: deja de aparecer entre las disponibles (HU-12-3). Se impide mientras tenga ejecuciones |
| `duplicate_evaluation` | Crea una evaluación nueva con una copia del diseño: es la forma de cambiar una que ya tiene ejecuciones. |
| `item_usage` | Dónde se usa un ítem (cualquiera de sus versiones). De todos los docentes solo se entregan cuentas; de quien |
| `available_skill_counts` | Ítems disponibles por skill (HU-11-6, HU-11-7): el constructor deshabilita las skills sin ítems. |
| `available_items` | Ítems del banco que el docente puede agregar (activos, públicos o suyos, en su versión vigente). |
| `_blockers` | Ítems que impiden usar una plantilla: inactivos o, en una plantilla pública, no públicos. |
| `_template_view` | Datos de una plantilla con su disponibilidad, que se calcula cada vez (limitación: ver sprint-2.md). |
| `_readable_template` | Plantilla propia, o pública y disponible de otro docente; si no, responde como inexistente. |
| `_check_public` | Una plantilla pública solo puede tener ítems públicos. Los ítems propios privados se hacen públicos solo si se |
| `save_as_template` | Guarda una copia del diseño de la evaluación como plantilla; la evaluación sigue su camino (HU-12). |
| `list_templates` | Mis plantillas y las públicas de otros que estén disponibles. |
| `update_template` | Modifica una plantilla propia: nombre, visibilidad y diseño (como en una evaluación). |
| `use_template` | Crea un borrador copiando el diseño de una plantilla propia o pública. Todos sus ítems deben estar activos y |
| `_aware` | Las fechas sin zona horaria se toman como UTC. |
| `_new_token` | Token de acceso de un invitado y su hash. Solo se guarda el hash: el token se muestra una vez. |
| `create_execution` | Crea una ejecución de la evaluación (HU-32) con fecha de inicio y de cierre (HU-16-4) y su duración (HU-12-4). |
| `update_execution` | Reprograma una ejecución (HU-16-4). Una cerrada no cambia; una en curso solo puede cambiar su nombre y su cierre. |
| `finish_execution` | Cierra antes de tiempo una ejecución en curso: el cierre pasa a ser ahora. |
| `delete_execution` | Elimina una ejecución que aún no comienza, con sus invitados. |
| `_invitar` | Arma el correo de invitación con el link del token y lo envía (o lo deja simulado si no hay SMTP). |
| `add_invitees` | Agrega invitados por correo (HU-16-2). Cada uno recibe un token único (HU-16-3), que se devuelve una sola vez. |
| `regenerate_invitee_token` | Reemplaza el token de un invitado (el anterior deja de servir) y devuelve el nuevo, una sola vez. |
| `rerun_invitee` | HU-34: nueva ejecución para una persona, con las mismas reglas que la original y su propio token. |
| `mark_discriminating` | HU-35: marca personal del docente sobre un ítem que puede ver (activo y público, o propio). |

Otras funciones (sin descripción propia): `create_role`, `list_roles`, `role_detail`, `update_role`, `delete_role`, `_checked_name`, `_own_evaluation`, `evaluation_detail`, `_emit_composed`, `_checked_visibility`, `_blocked_view`, `_own_template`, `_template_detail`, `template_detail`, `delete_template`, `_own_execution`, `_execution_view`, `_checked_window`, `execution_detail`, `_checked_focus`, `list_executions`, `remove_invitee`.

#### `modules/evaluation-builder/builder/repository.py` (458 líneas)

Capa de datos del Constructor: consultas SQL sobre el schema `evaluation` (y lecturas de `catalog`).

| Función | Qué hace |
|---|---|
| `profile_skill_ids` | Skills que SFIA asigna al rol (core y related). |
| `get_skill_levels` | skill_id -> (nivel mínimo, nivel máximo) en que SFIA define la skill. Las que no existen no aparecen. |
| `replace_design_content` | Reemplaza las skills ((skill_id, nivel mínimo, nivel máximo)) y los ítems ((item_version_id, skill_id), en |
| `get_design_items` | Ítems del diseño en orden, con el estado del ítem del banco (activo, público, mío). |
| `get_item_versions` | Lo necesario para validar versiones de ítems del banco antes de agregarlas a un diseño. |
| `item_usage` | En cuántas evaluaciones (no descartadas) y plantillas públicas está alguna versión del ítem. |
| `item_usage_of_owner` | Las evaluaciones (no descartadas) y plantillas DEL USUARIO que usan alguna versión del ítem, para quitarlo de ahí. |
| `available_skill_counts` | Cuántos ítems activos (públicos o del usuario) tiene cada skill: sirve para deshabilitar las que no tienen. |
| `design_item_ids` | Ítems del banco (no versiones) que ya están en el diseño. |
| `copy_design` | Copia un diseño (reglas, skills e ítems) en uno nuevo e independiente. |
| `list_templates` | Las plantillas del usuario y las públicas de otros (la disponibilidad se calcula en el servicio). |
| `publish_items` | Deja disponibles para expertos (públicos) estos ítems del banco. |

Otras funciones (sin descripción propia): `count_existing_skills`, `role_name_taken`, `insert_role`, `replace_role_skills`, `rename_role`, `list_roles`, `get_role`, `get_role_skills`, `delete_role`, `get_role_profile`, `insert_design`, `update_design`, `insert_evaluation`, `rename_evaluation`, `get_evaluation`, `list_evaluations`, `set_evaluation_status`, `get_design_skills`, `list_available_items`, `get_item_for_usage`, `insert_template`, `update_template`, `get_template`, `delete_template`, `insert_execution`, `get_execution`, `list_executions`, `update_execution`, `finish_execution`, `delete_execution`, `list_invitees`, `invitee_emails`, `insert_invitee`, `get_invitee`, `set_invitee_token`, `delete_invitee`, `set_discriminating`.

#### `modules/evaluation-builder/builder/correo.py` (82 líneas)

Correo de invitación a una ejecución: mensaje con estilo y envío por SMTP.

| Función | Qué hace |
|---|---|
| `armar` | Asunto, HTML y texto plano de la invitación. El link lleva el token personal del invitado. |
| `enviar` | Envía el mensaje por SMTP. Devuelve {sent, error}: sin SMTP configurado `sent` es falso y no hay error (simulado). |

Otras funciones (sin descripción propia): `link_de`, `_fecha`.

## 5. Referencia del frontend, archivo por archivo

### 5.1 `constructor/`

| Archivo | Qué hace |
|---|---|
| `constructor/AccionesEvaluacion.tsx` | Acciones sobre una evaluación guardada: duplicar (la forma de «cambiar» una con ejecuciones), guardarla como plantilla y descartarla. Las usa la vista de una evaluación con ejecuciones. |
| `constructor/ArmarEvaluacion.tsx` | Paso «Armado» del constructor (HU-11): el nombre (arriba, con lápiz para editarlo) y los ítems en una sola pantalla sin desplazamiento de página: solo se desplazan las dos listas. Ya no se eligen skills para la evaluación: las skills de la evaluación son las de los ítems que se agregan, con el rango de niveles de esos ítems; el filtro de skills de la lista de ítems reemplaza a la antigua selección. El constructor guarda solo (HU-11-15): la evaluación se crea en cuanto tiene nombre y cada cambio posterior se guarda al instante. La duración y las demás reglas son de cada ejecución (HU-12-4). |
| `constructor/ConstructorApp.tsx` | Constructor de evaluaciones (HU-11, HU-12 y HU-38) y ejecuciones (HU-16, HU-32 y HU-33): mis evaluaciones y su editor, las ejecuciones con sus invitados, las plantillas y mis roles propios. |
| `constructor/DialogoPlantilla.tsx` | Guardar una evaluación como plantilla, o editar una plantilla (nombre y visibilidad). Una plantilla pública solo puede tener ítems públicos: se confirma hacer públicos los ítems propios que hoy son privados; los privados de otros docentes y los inactivos lo impiden. |
| `constructor/EditorEvaluacion.tsx` | Editor de una evaluación en dos pasos: 1 Armado (nombre, skills e ítems en una sola pantalla, con guardado automático) y 2 Resumen (solo para revisar, sin acciones). Una evaluación con ejecuciones o descartada ya no se modifica: se abre en solo lectura. |
| `constructor/Ejecuciones.tsx` | Ejecuciones de una evaluación (HU-16, HU-32 y HU-33): cada una tiene su fecha de inicio y de cierre, su duración y sus invitados por correo, con un token único cada uno. El link con el token se muestra una sola vez (solo se guarda su hash). Desde el detalle se revisan las respuestas y se abren los reportes (Sprint 3). |
| `constructor/EvaluacionSoloLectura.tsx` | Una evaluación con ejecuciones (ya no se modifica, HU-12-5) o descartada: solo se puede ver. Desde aquí se crea una ejecución, se duplica (para cambiarla), se guarda como plantilla o se descarta. Las ejecuciones se gestionan en su pestaña. |
| `constructor/FichaItem.tsx` | Ficha de un ítem del banco, con las mismas acciones que en el banco (editar, regenerar y, en los ítems privados propios, desactivar o eliminar): de la versión vigente o de una versión concreta, que es la que una evaluación tiene fijada. Si se abre desde la evaluación y se edita, la evaluación pasa a la versión nueva (HU-11-10): `alGuardado` lo avisa. |
| `constructor/ListaEvaluaciones.tsx` | Mis evaluaciones: activas y descartadas. De cada una se puede crear una ejecución («play»), continuar editándola, ver su resumen, duplicarla, guardarla como plantilla o descartarla (HU-11-14, HU-11-16). Con ejecuciones la evaluación se bloquea (HU-12-5) y se muestra cuántas tiene y cuántas están en curso (HU-33). |
| `constructor/ListaPlantillas.tsx` | Plantillas (HU-12): las mías y las públicas de otros docentes, con el mismo diseño que la lista de evaluaciones (HU-12-6). Una plantilla pública con un ítem desactivado o no público queda «no disponible» (decisión momentánea, ver sprint-2.md). De una plantilla se crea una evaluación, y las propias se pueden renombrar, cambiar de visibilidad o borrar. |
| `constructor/ListaRoles.tsx` | Mis roles (HU-38): conjuntos de skills guardados para reutilizarlos al armar una evaluación. Un rol solo define qué skills se incluyen (no sus niveles) y es privado: lo ve, edita y borra su dueño. Se edita en una ventana (HU-38-2). |
| `constructor/ResumenSkills.tsx` | Resumen de una evaluación: cifras, gráficos (tipo de ítem, nivel, forma de corrección y respuestas correctas en A–D) y las skills con sus niveles. Sirve para ver de un vistazo si la prueba está equilibrada. No tiene acciones (HU-11-14). |

### 5.2 `shared/` (componentes nuevos del Sprint 2 y 3)

| Archivo | Qué hace |
|---|---|
| `shared/EtiquetasItem.tsx` | Tipo (ícono y color), skill (con el color de su categoría) y nivel de responsabilidad (número y color) de un ítem, para las pantallas donde solo se tiene el código de la skill (revisión de respuestas). |
| `shared/FiltroSkills.tsx` | Filtro por varias skills: las elegidas se acumulan como burbujas que se pueden quitar. Se añaden de una en una o desde un rol SFIA (`perfiles` y `cargarPerfil` activan ese botón). |
| `shared/FiltroTipo.tsx` | Filtro por tipo de ítem: un botón con el icono de cada tipo. Se pueden marcar varios; sin ninguno marcado se ven todos. |
| `shared/ListaCorreos.tsx` | Agregar correos de a uno, como elementos de una lista, o importarlos desde una planilla de Excel (.xlsx) o un CSV. Con `lista` (y `alCambiar`) la lista se arma aquí; sin ella, cada correo se entrega de inmediato a `alAgregar`. |
| `shared/SelectorFecha.tsx` | Campo de fecha y hora con un calendario grande. El campo de texto sigue siendo un `datetime-local` (se puede escribir), y el botón abre un calendario de celdas amplias con la hora al pie. |
| `shared/correos.ts` | Lectura de correos desde texto, CSV o una planilla de Excel (.xlsx), sin librerías: un .xlsx es un zip con XML y el navegador ya sabe descomprimir (DecompressionStream). |
| `shared/Paginacion.tsx` | Paginación de listas: se pinta arriba y abajo de la lista. |
| `shared/IconoTipo.tsx` | Icono de un tipo de ítem (HU-37): su forma y su color identifican el tipo sin leer su nombre. |
| `shared/FilaItem.tsx` | Fila estándar de un ítem (banco, constructor y evaluación): tipo con su icono, skill con el color de su grupo, nivel en cuadrito, tiempo y, a la derecha, la puntuación. Pulsarla abre el detalle del ítem (con el teclado, el botón es su primera línea). |
| `shared/Modal.tsx` | Cascarón común de los diálogos: fondo, Esc para cerrar, foco atrapado dentro y devuelto al botón que lo abrió. Pila de diálogos abiertos: solo el de arriba responde a Esc y a Tab (así se pueden abrir selectores dentro de otra ventana). |
| `shared/Contador.tsx` | Campo numérico con «−» a la izquierda y «+» a la derecha. También se escribe con el teclado (y con ↑ ↓), pero sin las flechitas del navegador. `valor` vacío (null) se admite cuando el campo es opcional. |

Los íconos son archivos `.svg` en `web/management-portal/public/icons/` y se pintan con el componente `Icono` (máscara CSS), así toman el color del texto. La plantilla de Excel de invitados es `public/plantilla-invitados.xlsx`.

## 6. Base de datos

Schema `evaluation` (ver `db.dbml` y la Figura 3): `designs`, `design_skills`, `design_items`, `evaluations` (estados `draft` y `discarded`), `templates`, `custom_roles`, `custom_role_skills`, `executions`, `execution_invitees` y `discriminating_items`. Migraciones del Sprint 2: `003_evaluacion_disenos.sql`, `004_niveles_por_skill.sql` y `005_ejecuciones_paso1.sql` (aditiva) y `paso2.sql` (limpieza: sin `published`, `share_token`, `published_at` ni `designs.duration_minutes`).

## 7. Pruebas

| Archivo | Qué cubre |
|---|---|
| `tests/test_builder_evaluaciones.py` | Crear, editar, duplicar y descartar evaluaciones; reglas de skills e ítems |
| `tests/test_builder_plantillas.py` | Plantillas públicas y privadas, disponibilidad |
| `tests/test_builder_roles.py` | Roles propios |
| `tests/test_builder_estados.py` | Bloqueo con ejecuciones y descarte |
| `tests/test_builder_ejecuciones.py` | Ejecuciones, invitados, tokens y el correo de invitación |
| `tests/test_items_reglas.py` | HU-09-2 y HU-09-3 (ítems públicos y privados) |
| `tests/e2e/constructor.mjs` | Recorrido del constructor en un navegador real (Playwright) |

## 8. Cómo ejecutar todo

`bash tools/run_all.sh` levanta los módulos y los portales; `bash tools/run_all.sh --detener` los apaga. Pruebas: `bash tools/run_python.sh -m pytest -q` y `bash tests/e2e/run_e2e.sh`. El E2E levanta su propia copia en puertos alternativos con una IA simulada.

## 9. Reglas de negocio y límites conocidos

- Una evaluación con ejecuciones no se edita: se **duplica** para cambiarla.
- Un ítem público no se desactiva ni se vuelve privado; uno privado se elimina solo si ninguna evaluación con ejecuciones lo usa.
- Una plantilla pública solo puede tener ítems públicos; si uno deja de estarlo o se desactiva, la plantilla no está disponible hasta que se resuelva. La disponibilidad se calcula en cada consulta.
- El token de un invitado se muestra una sola vez; se puede generar uno nuevo y el anterior deja de servir.
- El correo de invitación es simulado salvo que se configure SMTP (`.env`); si el envío falla el invitado se crea igual.
