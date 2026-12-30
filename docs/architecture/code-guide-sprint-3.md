# Sprint 3: guía del código

Esta guía explica qué hace cada archivo del Sprint 3 (rendición, corrección y reportes) y por dónde pasa cada acción. Complementa `code-guide.md` (Sprint 1) y `code-guide-sprint-2.md` (constructor y ejecuciones). Las funciones se describen con la primera línea de su docstring.

## 1. Cómo está armado

Tres módulos FastAPI nuevos, cada uno con `routes.py`, `service.py` y `repository.py`, y un portal nuevo:

| Módulo | Puerto | Schema que escribe | Qué hace |
|---|---|---|---|
| `evaluation-execution/runtime` | 8006 | `execution` | La rendición del postulante |
| `auto-evaluation/scoring` | 8007 | `scoring` | Corrección y revisión |
| `analytics/analytics` | 8008 | ninguno | Reportes y datos de una ejecución |
| `web/candidate-portal` (Next.js) | 5174 | — | Portal del Postulante |

El postulante no usa el login de Google: entra con el token de su invitación y, después, con un JWT de sesión firmado con una clave derivada (`runtime/tokens.py`), que no sirve como token de usuario ni al revés. **El reloj que manda es el de la base de datos.** Los módulos de corrección y analítica leen las sesiones por SQL y solo el docente dueño de la ejecución puede ver sus resultados.

## 2. Mapa de carpetas

| Carpeta | Contenido |
|---|---|
| `modules/evaluation-execution/runtime/` | `routes.py`, `service.py`, `repository.py`, `tokens.py`, `main.py` |
| `modules/auto-evaluation/scoring/` | `routes.py`, `service.py`, `repository.py`, `judge.py` (LLM-as-judge), `main.py` |
| `modules/analytics/analytics/` | `routes.py`, `service.py`, `main.py` |
| `web/candidate-portal/src/` | `app/` (páginas), `shared/Rendicion.tsx` (todo el flujo del postulante), `shared/api.ts` |
| `web/management-portal/src/constructor/` | `Resultados.tsx`, `Revision.tsx`, `Reporte.tsx`, `EstadisticasEjecucion.tsx`, `tiposResultados.ts` |
| `db/migrations/006_runtime_correccion.sql` | Esquemas `execution` y `scoring`, opciones de la ejecución y marcas discriminantes |

## 3. Recorridos de punta a punta

### 3.1 Entrar y rendir (HU-17, HU-18, HU-19)
1. El postulante abre el link con su token (`candidate-portal`, `Rendicion.tsx`). `POST /access` (`runtime.service.access`) valida el hash del token y devuelve la ejecución y su estado.
2. Con su nombre y las condiciones, `POST /sessions` crea una sola sesión por invitado, fija los ítems con su versión en `attempts` y entrega un JWT de sesión.
3. Cada ítem se pide con `GET /sessions/{id}/items/{pos}` (sin la respuesta correcta) y cada cambio se guarda con `PUT .../response` (autoguardado, con el tiempo y los cambios del ítem).
4. El portal cuenta hacia atrás con la hora del servidor; al vencer, `service` cierra la sesión sola (`completed` con respuestas, `abandoned` sin ellas). `POST /sessions/{id}/finish` entrega.
5. Si el postulante sale de la pestaña, el portal llama `POST /sessions/{id}/focus`; con un máximo configurado, la prueba se entrega sola al alcanzarlo (HU-40).

### 3.2 Corregir y revisar (HU-20, HU-22, HU-23)
1. `Resultados.tsx` pide `GET /executions/{id}/results` (scoring): cada invitado con su estado y puntaje. Las cerradas se corrigen ahí por comparación exacta.
2. Al abrir una persona, `Revision.tsx` pide `GET /sessions/{id}/review` y, si hay abiertas sin analizar, `POST /sessions/{id}/recommend`: `judge.py` puntúa cada criterio de la rúbrica de 0 a 3 con el LLM.
3. El docente acepta todas (`POST .../accept`) o puntúa una (`PUT .../items/{pos}/score`, por criterios o directo, con comentario). Se guardan `ai_*` y `final_*`. `DELETE` quita su revisión.

### 3.3 Reportes y datos (HU-24, HU-32)
`Reporte.tsx` pide `GET /analytics/session/{id}` (total, brechas, proceso y percentiles) y la comparación `GET /analytics/evaluation/{id}`. `EstadisticasEjecucion.tsx` pide `GET /analytics/execution/{id}`: comenzaron, entregaron, faltan por revisar y, por pregunta, tiempo medio y puntaje medio.

## 4. Referencia del backend, archivo por archivo

#### `modules/evaluation-execution/runtime/service.py` (227 líneas)

Reglas de la rendición (HU-17, 18, 19, 39 y 40). El reloj que manda es el de la base de datos.

| Función | Qué hace |
|---|---|
| `_close_if_due` | Cierra la sesión vencida (timer del servidor). Se confirma aparte: aunque luego se rechace la petición, queda cerrada. |
| `sweep` | Cierra las sesiones vencidas que nadie volvió a abrir. |
| `access` | Lo que se muestra antes de empezar, sin crear nada. |
| `start` | Inicia la sesión (o la retoma si sigue abierta). Un solo intento por invitación. |
| `get_item` | Un ítem a la vez (HU-18), sin nada que revele la respuesta. Se puede volver a cualquiera (HU-18-2). |
| `_payload` | Valida la respuesta según el tipo. `None` significa sin responder. |
| `save_response` | Guarda (o borra) la respuesta de un ítem (HU-19). |
| `focus_lost` | Registra una salida de la pestaña o ventana (HU-40). Con un máximo definido, al alcanzarlo se entrega. |

Otras funciones (sin descripción propia): `option_order`, `_by_token`, `_mask`, `finish`, `view`, `_session`, `get_session`, `_attempt`, `submit`.

#### `modules/evaluation-execution/runtime/repository.py` (155 líneas)

SQL de Ejecución. Lee `evaluation` y `content` en solo lectura; escribe solo en `execution`.

| Función | Qué hace |
|---|---|
| `lock_invitee` | Evita dos sesiones por doble clic o dos pestañas. |
| `item_public` | Lo que puede ver quien rinde: nunca la respuesta correcta, la de referencia, los tests, la rúbrica ni el objetivo. |
| `accumulate_time` | Suma al ítem que se estaba viendo el tiempo transcurrido (según el reloj del servidor, sin pasar del cierre). |

Otras funciones (sin descripción propia): `access_by_token`, `session_by_invitee`, `design_items`, `option_texts`, `insert_session`, `insert_attempt`, `get_session`, `expired_sessions`, `attempts`, `set_current`, `save_response`, `delete_response`, `insert_focus`, `close_session`.

#### `modules/evaluation-execution/runtime/tokens.py` (32 líneas)

JWT de la sesión del postulante. Se firma con una clave derivada: no sirve como token de usuario ni al revés.

Otras funciones (sin descripción propia): `_key`, `create_session_token`, `session_auth`.

#### `modules/auto-evaluation/scoring/service.py` (198 líneas)

Corrección (HU-20, 22, 23): las cerradas por comparación exacta; las abiertas con recomendación de la IA que el docente

| Función | Qué hace |
|---|---|
| `score_of` | Puntaje que cuenta (0 a 1), o None si falta que alguien lo decida. |
| `summary` | Total en porcentaje. Con ítems sin corregir es provisional: cuenta solo lo ya puntuado sobre el total. |
| `grade_closed` | Corrige las cerradas respondidas que aún no tengan puntaje (HU-20). |
| `execution_results` | Invitados de la ejecución con su estado y puntaje (HU-22-2, HU-32). |
| `review` | La sesión completa para revisar: enunciado, correcta o referencia, respuesta, rúbrica y puntajes. |
| `recommend` | Genera la recomendación de la IA de las abiertas que no la tengan (bajo demanda, HU-22). Cada una se confirma por |
| `set_score` | Decisión del docente sobre un ítem (HU-23): un puntaje directo o el nivel de cada criterio de la rúbrica. |
| `accept_all` | Acepta las recomendaciones de la IA que el docente aún no decidió. |
| `_emit_scored` | `EvaluationScored` cuando ya no queda ningún ítem por corregir. |

Otras funciones (sin descripción propia): `_by_session`, `_own_session`, `_attempt`, `clear_score`.

#### `modules/auto-evaluation/scoring/repository.py` (130 líneas)

SQL de corrección. Lee `evaluation`, `execution` y `content`; escribe solo en `scoring`.

| Función | Qué hace |
|---|---|
| `answers` | Un renglón por intento de esas sesiones, con lo necesario para puntuar y reportar. |

Otras funciones (sin descripción propia): `execution_of_owner`, `invitees_with_session`, `session_of_owner`, `options`, `correct_value`, `type_detail`, `rubric`, `focus_events`, `set_auto`, `set_ai`, `set_final`, `clear_final`.

#### `modules/auto-evaluation/scoring/judge.py` (74 líneas)

LLM-as-judge de las respuestas abiertas (HU-22): puntúa cada criterio de la rúbrica del ítem de 0 a 3.

| Función | Qué hace |
|---|---|
| `ask_llm` | Llama al módulo llm con el JWT del docente. Devuelve (texto, modelo). |
| `judge` | Pide la recomendación, con un reintento si la respuesta no cumple el formato. |

Otras funciones (sin descripción propia): `build_prompt`, `parse`, `weighted`.

#### `modules/analytics/analytics/service.py` (132 líneas)

Reportes (HU-24) y comparación de ejecuciones (HU-32), calculados al pedirlos a partir de las sesiones corregidas.

| Función | Qué hace |
|---|---|
| `_finished` | {sesión: respuestas} de las sesiones completadas, con las cerradas ya corregidas. |
| `_percentile` | Porcentaje del grupo (la persona incluida) con un puntaje menor, contando los empates a la mitad. |
| `session_report` | Puntaje final, desglose por skill con brechas, proceso y percentiles de una persona (HU-24). |
| `evaluation_comparison` | Las ejecuciones de una evaluación, lado a lado (HU-32). |
| `execution_stats` | Datos de una ejecución: cuántos la comenzaron y entregaron, cuántos faltan por revisar y cómo les fue por pregunta. |

Otras funciones (sin descripción propia): `_evaluation_executions`.

## 5. Referencia del frontend, archivo por archivo

### 5.1 Portal del Postulante (`web/candidate-portal/src/`)

| Archivo | Qué hace |
|---|---|
| `app/page.tsx` | Todo depende del navegador (token de la URL, almacenamiento de la pestaña, foco): no se prerenderiza. |
| `shared/Rendicion.tsx` | Portal del Postulante: entrada con token (HU-17), un ítem a la vez con timer del servidor (HU-18), guardado de cada respuesta (HU-19) y registro de salidas de la pestaña (HU-40). No muestra respuestas correctas ni puntajes. |

### 5.2 Portal de Gestión (`constructor/`)

| Archivo | Qué hace |
|---|---|
| `constructor/Resultados.tsx` | Invitados de una ejecución con su estado y puntaje (HU-22-2), y las acciones sobre cada uno: revisar, reporte y repetir (HU-34). |
| `constructor/Revision.tsx` | Revisión de una persona (HU-20, HU-22 y HU-23): las cerradas ya vienen corregidas; en las abiertas se pide la recomendación de la IA al abrir y el docente la acepta o la cambia. Se guardan la de la IA y la final. |
| `constructor/Reporte.tsx` | Reporte de una persona (HU-24): puntaje, desglose por skill con brechas, proceso (tiempo, cambios, salidas) y percentiles. Y la comparación de las ejecuciones de una evaluación (HU-32). |
| `constructor/EstadisticasEjecucion.tsx` | Datos de una ejecución: cuántos la comenzaron y entregaron, cuántos faltan por revisar y, por pregunta, el tiempo medio que se usó (frente al estimado) y el puntaje medio. |
| `constructor/tiposResultados.ts` | Tipos y formatos de la corrección y los reportes (Sprint 3). |

Otras funciones (sin descripción propia): `app/layout.tsx`, `shared/api.ts`.

## 6. Base de datos

`006_runtime_correccion.sql`: columnas `shuffle_options` y `max_focus_losses` en `evaluation.executions`; `evaluation.discriminating_items`; schema `execution` (`sessions`, `attempts`, `responses`, `focus_events`) y schema `scoring` (`results`, con `auto_score`, `ai_*` y `final_*` de 0 a 1). Ver `db.dbml` y la Figura 3.

## 7. Pruebas

| Archivo | Qué cubre |
|---|---|
| `tests/test_sprint3.py` | Entrar, rendir y entregar sin ver las respuestas; el timer del servidor; orden de alternativas y salidas; corrección, recomendación y revisión; reportes y datos de la ejecución; repetir y discriminantes |
| `tests/e2e/rendicion.mjs` | La ejecución creada desde el portal, el postulante rindiendo en otra ventana, la revisión, el reporte y la comparación |

## 8. Cómo ejecutar todo

`bash tools/run_all.sh` levanta los diez servicios (y la BD local si se usa `bash tools/bd_local.sh iniciar`); el Portal del Postulante queda en `http://localhost:5174/` y el link de cada invitado lo entrega su ejecución. `bash tests/e2e/run_e2e.sh` corre los E2E con una IA simulada.

## 9. Reglas de negocio y límites conocidos

- Cada ítem pesa igual y sin responder cuenta 0. El total es provisional mientras haya ítems sin corregir.
- La recomendación de la IA no puntúa hasta que el docente la acepta o la cambia; las respuestas abiertas del postulante se envían al proveedor de LLM configurado.
- HU-21 (ejecutar código) está fuera del alcance: el código se guarda y se puntúa a mano.
- El timer no usa WebSocket: el cliente se resincroniza con la hora del servidor.
- La analítica se calcula al pedirla, sin vistas materializadas.
