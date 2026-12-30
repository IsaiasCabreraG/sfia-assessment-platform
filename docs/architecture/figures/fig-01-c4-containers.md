# Figura 1 — Diagrama de contenedores (C4 nivel 2)

**Archivos:** `fig-01-c4-containers.html` (fuente) · `fig-01-c4-containers.png` (render, 3860×2220 px)

**Fuente de contenido:** `../modules.md`

## Propósito

Mostrar los contenedores desplegables de la plataforma de evaluación técnica basada en SFIA, cómo se relacionan con los actores y sistemas externos, y cómo se comunican entre sí: por API hacia el usuario y por eventos a través de la base de datos.

## Elementos

### Personas
| Actor | Rol |
|---|---|
| Experto validador | Revisa y puntúa los ítems generados |
| Reclutador / Empresa | Crea y comparte evaluaciones, revisa resultados, compara candidatos |
| Docente / Investigador | Crea y comparte evaluaciones, analiza alineación currículo-industria |
| Estudiante | Practica y rinde evaluaciones para aprender y medir su avance |
| Postulante | Rinde evaluaciones técnicas en procesos de selección |

Reclutador y Docente usan el Portal de Gestión y el Portal de Contenido; el Experto validador, solo el Portal de Contenido; Estudiante y Postulante, el Portal del Postulante. Todos acceden por HTTPS.

### Sistemas externos
| Sistema | Integración |
|---|---|
| SFIA Reference | Importación y sincronización periódica de la taxonomía, hacia Catálogo SFIA |
| Google (OIDC) | Login de usuarios (Identidad y Acceso) vía OAuth2 / OpenID Connect |
| Proveedor de LLM | API de un modelo de lenguaje (proveedor genérico, por definir). La usan Generación de Contenido (borradores de ítems y rúbricas) y Evaluación Automática (LLM-as-judge) |
| Servicio de correo | Servidor SMTP por el que el Constructor envía la invitación con el link de cada invitado. Es opcional: sin él, el envío es simulado |

### Contenedores
| Contenedor | Tecnología | Responsabilidad |
|---|---|---|
| Portal de Contenido | SPA (Next.js, React) | Generar, editar y validar ítems con IA. Solo llama a Generación de Contenido (y a Identidad para el login). Sin persistencia propia |
| Portal de Gestión | SPA (Next.js, React) | Constructor visual, ejecuciones con invitados, revisión de respuestas y reportes. Llama al Constructor, a Evaluación Automática y a Analítica (y a Identidad para el login). Sin persistencia propia |
| Portal del Postulante | SPA (Next.js, React) | Entrar con el link, rendir la evaluación y entregarla. Solo llama a Ejecución. Sin persistencia propia |
| Constructor de Evaluaciones | REST API | Evaluaciones, plantillas, roles propios y ejecuciones con invitados: cada invitado recibe su token y un correo con su link. Consulta Catálogo y Generación |
| Catálogo SFIA | REST API | Skills, niveles 1-7 y perfiles de rol |
| Generación de Contenido | REST API + Workers IA (Python) | Banco de preguntas y ejercicios técnicos con generación asistida por IA; versionado y puntuación por experto. Consulta Catálogo SFIA |
| Identidad y Acceso | OAuth2 / OIDC | Login con Google (OIDC), organizaciones, roles, tokens JWT, base de multi-tenancy |
| Analítica y Reportes | REST API | Reporte por persona (brechas, percentiles) y datos por ejecución, calculados al pedirlos |
| Evaluación Automática | REST API (Python) | Corrige las cerradas por comparación exacta; en las abiertas la IA (LLM-as-judge) recomienda y el docente decide. La corrección de coding con tests unitarios quedó fuera del alcance |
| Ejecución de Evaluaciones | REST API | Entrada con token, un ítem a la vez, timer del servidor, autoguardado y registro de salidas de la pestaña |

### Base de datos
PostgreSQL en una única instancia, con un schema por módulo (`identity`, `catalog`, `content`, `evaluation`, `execution`, `scoring` y `events`; el detalle está en la Figura 3). Analítica no tiene schema propio. Ejecución, Evaluación Automática y Analítica leen otros schemas en solo lectura. Qué rol de BD accede a cuáles está por decidirse.

## Relaciones (leyenda de flechas)

| Estilo | Significado |
|---|---|
| Azul, doble punta | Acceso SQL de cada contenedor a la base de datos |
| Naranja | Eventos a través de la BD. Escriben Generación, Constructor, Ejecución, Evaluación Automática (`EvaluationScored`) e Identidad. Analítica ya no los consume: calcula sus reportes desde las sesiones |
| Negro | Actor → portal y portal → contenedor. Portal de Contenido → Generación; Portal de Gestión → Constructor, Evaluación Automática y Analítica; Portal del Postulante → Ejecución; los tres portales → Identidad (login) |
| Turquesa | REST entre contenedores: Constructor → Catálogo y Generación; Generación → Catálogo |
| Morado discontinuo | Integración con sistemas externos: SFIA Reference → Catálogo, Google → Identidad, Proveedor de LLM → Generación y Evaluación Automática, Constructor → Servicio de correo (SMTP) |

El Portal del Postulante solo habla con Ejecución y no ve su puntaje. Los resultados y la revisión llegan al docente a través del Portal de Gestión, que consulta a Evaluación Automática y a Analítica.

## Cómo regenerar el PNG

Desde Windows con Edge instalado:

```
msedge --headless --hide-scrollbars --force-device-scale-factor=2 --window-size=1930,1110 --screenshot=fig-01-c4-containers.png file:///<ruta>/fig-01-c4-containers.html
```

## Pendiente de decisión (afecta a esta figura)

- Tecnologías definitivas por contenedor (hoy los backends son FastAPI y los portales Next.js).
- Proveedor de LLM concreto (hoy genérico).
- Organización final de los frontends (hoy tres portales: Contenido, Gestión y Postulante; el de Contenido y el de Gestión comparten código).
- Proveedor de correo y dominio del remitente (hoy el envío es simulado si no hay SMTP).
- Acceso de cada módulo a los schemas de la BD (hoy por decidirse).
- Si el MVP se implementa como monolito modular en vez de servicios separados; en ese caso esta figura pasaría a representar módulos y no despliegues.
