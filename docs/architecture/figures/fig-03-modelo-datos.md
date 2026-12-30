# Figura 3 — Modelo de datos (Sprints 1 a 3)

**Archivos:** `fig-03-modelo-datos.html` (fuente) · `fig-03-modelo-datos.png` (render, 4800×5920 px)

**Fuente de contenido:** `../item-types-dictionary.md` (diccionario de tipos de ítem) y `../db.dbml` (modelo de datos de los Sprints 1 a 3)

## Propósito

Mostrar las tablas de la base de datos que necesitan los Sprints 1 a 3 (login, catálogo SFIA, banco de ítems, constructor de evaluaciones, ejecución y corrección), agrupadas en un schema por módulo, con sus columnas, claves y relaciones entre tablas.

## Elementos

### Schemas y tablas

| Schema | Módulo | Tablas |
|---|---|---|
| `identity` | Identidad y Acceso | `users`, `user_roles`, `refresh_tokens` |
| `catalog` | Catálogo SFIA | `skills`, `levels`, `role_profiles`, `role_profile_skills` |
| `content` | Generación de Contenido | `generation_requests`, `items`, `item_versions`, `item_scores`, las tablas de extensión por tipo (`item_choice_options`, `item_true_false`, `item_open_question`, `item_coding`, `item_system_design`, `item_debugging`, `item_findings`) y la rúbrica (`rubric_criteria`, `rubric_levels`) |
| `evaluation` | Constructor de Evaluaciones | `designs`, `design_skills`, `design_items`, `evaluations`, `templates`, `custom_roles`, `custom_role_skills`, `executions`, `execution_invitees`, `discriminating_items` |
| `execution` | Ejecución de Evaluaciones | `sessions`, `attempts`, `responses`, `focus_events` |
| `scoring` | Evaluación Automática | `results` |
| `events` | Compartido | `events` (event store) |

### Estructura del banco de ítems

| Capa | Tabla | Contenido |
|---|---|---|
| Identidad | `items` | Estado (activo/inactivo), skill, autor, disponibilidad para expertos y, si es una copia, el ítem original (`source_item_id`). Es común a todas sus versiones |
| Versión | `item_versions` | Tipo, número de versión, origen (`generated`, `regenerated`, `edited`), pedido de generación, nivel, tiempo, objetivo y enunciado |
| Extensión | tabla según el tipo | Datos propios del tipo. Cada versión tiene su fila en la tabla de su tipo |
| Rúbrica | `rubric_criteria`, `rubric_levels` | Criterios con peso y descriptores de 0 a 3. Solo en tipos abiertos (`open_question`, `system_design`, `debugging`) |
| Puntuación | `item_scores` | Puntuación de 1 a 5 estrellas enteras de un validador sobre una versión |
| Contexto | `generation_requests` | Pedido de generación o de regeneración, con su contexto |

## Relaciones (leyenda de flechas)

Las flechas van de la tabla que tiene la clave foránea a la tabla referenciada.

| Color | Significado |
|---|---|
| Azul | FK dentro del mismo schema (la de `items.source_item_id` hacia `items` se escribe en la fila) |
| Turquesa | FK de `content` o de `catalog` hacia `catalog` (`skill_id`, `level`) |
| Naranja | FK hacia `identity` (`requested_by`, `created_by`, `validator_id`, `user_id`) |
| Morado | FK dentro de `evaluation`. Las FK de `evaluation` hacia otros schemas se escriben en la fila (`→ catalog.skills`) y no como flechas |
| Verde | FK dentro de `execution`. Las de `execution` y `scoring` hacia otros schemas también se escriben en la fila |

El tronco que baja desde `item_versions` agrupa las FK `item_version_id` de las tablas de extensión, de `item_findings` y de `rubric_criteria`.

Dependencias entre schemas: `content` depende de `catalog` e `identity`; `evaluation` de `catalog`, `identity` y `content`; `execution` de `evaluation` y `content`; `scoring` de `execution` e `identity`; `catalog` e `identity` no dependen de nadie. `events` no tiene FK, porque su `aggregate_id` apunta a agregados de distintos módulos.

## Cómo regenerar el PNG

Desde Windows con Edge instalado:

```
msedge --headless --hide-scrollbars --force-device-scale-factor=2 --window-size=2400,2960 --screenshot=fig-03-modelo-datos.png file:///<ruta>/fig-03-modelo-datos.html
```

## Notas

- Las reglas que la base de datos no cubre (por ejemplo, que los pesos de la rúbrica sumen 100 o que una pregunta de alternativa única tenga una sola opción correcta) las valida la aplicación y no aparecen en la figura.
- En `evaluation`, `designs` guarda las reglas, las skills y los ítems de una prueba; tanto `evaluations` como `templates` tienen el suyo (1 a 1). Usar una plantilla o guardar una evaluación como plantilla copia el diseño.
- El diagrama muestra el modelo de los Sprints 1 y 2. No incluye las tablas de los módulos posteriores (Ejecución, Evaluación Automática y Analítica).
- En `evaluation`, `evaluations` solo tiene los estados `draft` y `discarded` y ya no tiene `share_token`, `published_at` ni duración: la duración, el orden aleatorio de alternativas y el máximo de salidas de la pestaña viven en `executions`. `discriminating_items` guarda la marca personal de ítems discriminantes de cada docente.
- `execution.sessions` tiene una sola fila por invitado (un solo intento). `attempts` fija los ítems de la sesión con su versión; `responses` guarda la respuesta de cada intento y `focus_events`, las salidas de la pestaña.
- `scoring.results` guarda por intento el puntaje automático (`auto_score`), la recomendación de la IA (`ai_*`) y la decisión del docente (`final_*`), de 0 a 1. Los totales no se guardan: se calculan al pedirlos.
