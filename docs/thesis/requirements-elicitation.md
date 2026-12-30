# Documento de Elicitación de Requisitos

| Campo     | Valor                                                                                           |
| --------- | ----------------------------------------------------------------------------------------------- |
| Proyecto  | Plataforma de evaluación técnica y práctica para ingeniería de software basada en el marco SFIA |
| Versión   | 0.1                                                                                             |
| Fecha     | 18/10/2026                                                                                      |
| Autor(es) | Isaías Cabrera                                                                                  |
| Estado    | Borrador                                                                                        |

## Historial de cambios

| Versión | Fecha      | Autor          | Descripción     |
| ------- | ---------- | -------------- | --------------- |
| 0.1     | 18/10/2026 | Isaias Cabrera | Versión inicial |

---

## 1. Introducción

### 1.1 Propósito

<!-- Para qué sirve este documento y a quién va dirigido. -->

### 1.2 Alcance

Plataforma web de evaluación técnica y práctica de habilidades en ingeniería de software basada en SFIA, con generación de contenidos asistida por IA validada por expertos, constructor visual de evaluaciones, ejecución de evaluaciones y corrección automática diferenciada por tipo de ejercicio.

**Dentro del alcance (según `objectives.md`):** login con Google, banco de ítems con validación experta, constructor visual, runtime de sesiones, corrección automática y revisión manual de casos fallidos.

**Fuera del alcance (según `objectives.md` y `modules.md`):** analítica avanzada, multi-tenancy, gestión de roles, integración de repos/PRs de GitHub para ejercicios tipo proyecto, SSO empresarial y ATS (fase 2).

**Fuera del alcance:** tutor socrático (decisión del autor).

### 1.3 Definiciones, acrónimos y abreviaturas

| Término        | Definición                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------ |
| SFIA           | Skills Framework for the Information Age: taxonomía de skills con niveles de responsabilidad 1-7 |
| OIDC           | OpenID Connect, protocolo usado para el login con Google                                         |
| LLM-as-judge   | Uso de un modelo de lenguaje para calificar respuestas abiertas con una rúbrica estructurada     |
| Ítem           | Pregunta, ejercicio técnico o simulación evaluable                                               |
| Rúbrica        | Criterios, pesos y umbrales para calificar un ítem                                               |
| Modo unificado | Toda sesión es práctica hasta que el evaluador la marca como oficial                             |
| `share_token`  | Token del link compartible que se genera al publicar una evaluación                              |

### 1.4 Referencias

- `docs/thesis/summary.md` (resumen del proyecto)
- `docs/thesis/objectives.md` (objetivo general y OE1-OE5)
- `docs/thesis/competitors.md` (análisis de competidores)
- `docs/architecture/vision.md` (acuerdos de visión)
- `docs/architecture/modules.md` (módulos lógicos)
- Behroozi et al. (2020), ansiedad de desempeño en entrevistas técnicas (citada en `summary.md`)

## 2. Contexto del problema

### 2.1 Situación actual

Las entrevistas técnicas tradicionales generan ansiedad de desempeño que distorsiona la medición real de competencias (Behroozi et al., 2020). No existe estandarización basada en taxonomías reconocidas por la industria (`summary.md`).

### 2.2 Problema u oportunidad

Gap entre la formación académica y las demandas laborales, que dificulta el filtrado de talento y la educación orientada a la industria (`summary.md`).

### 2.3 Objetivos del sistema

**General:** desarrollar una plataforma web de evaluación técnica y práctica de habilidades en ingeniería de software basada en SFIA, que integre generación de contenidos asistida por IA con validación de expertos y corrección automática diferenciada según el tipo de ejercicio (`objectives.md`).

**Específicos:** OE1 caracterizar el dominio y levantar requerimientos; OE2 diseñar la arquitectura y el proceso de desarrollo; OE3 construir el módulo de generación y composición de evaluaciones; OE4 construir el módulo de ejecución y corrección; OE5 validar la plataforma.

### 2.4 Justificación

Impactos declarados en `summary.md`: menor costo y tiempo en selección, mayor equidad al reducir el sesgo de ansiedad, alineación formación-industria, avances en LLM-as-judge con rúbricas y en integración de SFIA en software educativo.

## 3. Stakeholders

| ID    | Stakeholder / Rol                | Responsabilidad                                                                      |
| ----- | -------------------------------- | ------------------------------------------------------------------------------------ |
| ST-01 | Reclutador                       | Crea y comparte evaluaciones para seleccionar un candidato para un puesto de trabajo |
| ST-02 | Docente                          | Crea y comparte evaluaciones para evaluar conocimientos de sus alumnos               |
| ST-03 | Estudiante                       | Rinde evaluaciones con fines de aprendizaje                                          |
| ST-04 | Postulante                       | Rinde evaluaciones en un proceso de selección                                        |
| ST-05 | Experto validador                | Aprueba o rechaza los ítems generados por IA                                         |
| ST-06 | Académicos del proyecto Fondecyt | Participan en la elicitación (OE1)                                                   |
| ST-07 | Patrocinante                     | Valida la especificación de requerimientos y el documento de arquitectura            |

## 4. Plan de elicitación

| ID    | Técnica                                             | Fecha | Objetivo                                                                                   |
| ----- | --------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------ |
| EL-01 | Revisión de literatura                              |       | Evaluación de competencias en ingeniería de software, SFIA, impacto de la IA en las skills |
| EL-02 | Análisis de documentos (comparativo de plataformas) |       | Estado del arte de plataformas de evaluación técnica y certificadores SFIA                 |
| EL-03 | Entrevistas / reuniones de elicitación              |       |                                                                                            |
| EL-04 | Prototipo / mock-up                                 |       |                                                                                            |

## 5. Resultados de la elicitación

### 5.1 Sesión EL-03

- **Fecha:**
- **Participantes:**
- **Hallazgos / necesidades:**

<!-- Repetir por cada sesión. -->

## 6. Requisitos identificados

> Los requisitos de abajo salen de los revision de literatura, elicitacion de requisitos y la idea inicial del proyecto.

### 6.1 Requisitos funcionales

| ID    | Actor              | Módulo         | Descripción                                                                                                                                                       |
| ----- |:------------------ | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RF-01 | Usuario            | Autenticación  | El usuario puede iniciar sesión con su cuenta de Google (OIDC).                                                                                                   |
| RF-02 | Sistema            | Catálogo SFIA  | El sistema ofrece el catálogo SFIA: skills, niveles 1-7 y perfiles de rol predefinidos.                                                                           |
| RF-03 | Sistema            | Banco de ítems | El sistema mapea cada ítem a skills y niveles SFIA.                                                                                                               |
| RF-04 | Sistema            | Banco de ítems | El sistema genera con IA borradores de preguntas, ejercicios y rúbricas.                                                                                          |
| RF-05 | Validador          | Banco de ítems | El validador puede aprobar o rechazar los ítems generados por IA.                                                                                                 |
|       | Reclutador/Docente | Banco de items | El reclutador/docente puede crear items de una skill en especifico, especificando su el timpo estimado, cantidad de item y nivel de reponsabilidad por cada skill |
|       | Recluatdor/docente |                |                                                                                                                                                                   |
|       | Validador          | Banco de items | El validador puede filtrar los items pendientes, segun skill, roll y Pendiente, aprobadas, rechazadas.                                                            |
|       | Validador          | Banco de items | El validador puede ver atributos del items, tanto como a que skill apunta, su rubrica, el tiempo estimado, respuesta correcta y anunciado                         |
| RF-06 | Sistema            | Banco de ítems | El sistema versiona los ítems y maneja los estados draft, validado y deprecado.                                                                                   |
| RF-07 | Sistema            | Banco de ítems | El sistema soporta los tipos preguntas cerradas, coding challenges, system design y debugging / code review.                                                      |
| RF-08 | Evaluador          | Constructor    | El evaluador puede armar una evaluación con plantillas de perfiles SFIA y un editor visual drag-and-drop .                                                        |
| RF-09 | Evaluador          | Constructor    | El evaluador puede guardar una evaluación como plantilla o publicarla.                                                                                            |
|       | reclutador/docente |                | El evaluador puede modificar un item manualmente segun estime conveniente                                                                                         |
|       | reclutador/docente |                | el reclutador / docente puede regenerar un item con nuevo contexto                                                                                                |
|       | Sistema            |                | El sistema guarda los items modificados por un reclutador/docente en su banco de items personal                                                                   |
| RF-10 | Sistema            | Constructor    | El sistema genera un link compartible con `share_token` al publicar una evaluación.                                                                               |
| RF-11 | Evaluado           | Runtime        | El evaluado puede iniciar una sesión de evaluación desde un link compartido.                                                                                      |
| RF-12 | Sistema            | Runtime        | El sistema entrega los ítems de uno en uno con timer en tiempo real durante la sesión.                                                                            |
| RF-13 | Sistema            | Runtime        | El sistema persiste los intentos y las respuestas.                                                                                                                |
| RF-15 | Sistema            | Corrección     | El sistema corrige las preguntas cerradas por comparación exacta.                                                                                                 |
| RF-16 | Sistema            | Corrección     | El sistema corrige los coding challenges con tests unitarios en contenedor aislado.                                                                               |
| RF-17 | Sistema            | Corrección     | El sistema da una recomendacion de correcion las respuestas abiertas (system design, debugging) con LLM-as-judge y rúbricas estructuradas.                        |
| RF-18 | Evaluador          | Corrección     | El evaluador puede revisar manualmente los ítems.                                                                                                                 |
| RF-19 | Sistema            | Reportes       | El sistema genera reportes con puntaje final, desglose por skill SFIA (radar, gaps), proceso (tiempo, intentos, patrones) y benchmarking (percentiles).           |

### 6.2 Requisitos no funcionales

| ID     | Categoría      | Descripción                                                                                |
| ------ | -------------- | ------------------------------------------------------------------------------------------ |
| RNF-01 | Rendimiento    | Timer en tiempo real durante la sesión                                                     |
| RNF-02 | Rendimiento    | La corrección de coding y respuestas abiertas es asíncrona                                 |
| RNF-03 | Seguridad      | La ejecución de código de los postulantes ocurre en contenedor aislado                     |
| RNF-04 | Seguridad      | Autenticación con Google (OIDC) y sesión con JWT                                           |
| RNF-05 | Usabilidad     | Se mide con un piloto con estudiantes (20-60 por semestre) o focus groups                  |
| RNF-06 | Confiabilidad  | Acuerdo entre corrección automática y evaluadores humanos en al menos 3 tipos de ejercicio |
| RNF-07 | Disponibilidad |                                                                                            |

### 6.3 Restricciones y reglas de negocio

| ID    | Descripción                                                                                  | Fuente                   |
| ----- | -------------------------------------------------------------------------------------------- | ------------------------ |
| RN-01 | Los contenidos los genera la IA y los valida un experto (modelo híbrido)                     | `vision.md`              |
| RN-02 | SFIA es la taxonomía base: skills con niveles de responsabilidad 1-7                         | `vision.md`              |
| RN-03 | Reclutador y Docente son usuarios equivalentes: la evaluación no cambia por tipo de usuario  | decisión de arquitectura |
| RN-04 | La evaluación lleva un único campo "Contexto" (empresa, cargo o curso)                       | decisión de arquitectura |
| RN-05 | El evaluador decide qué sesión cuenta como oficial                                           | `vision.md`              |
| RN-06 | La corrección automática tiene límites: no cubre todo tipo de ejercicio                      | `modules.md` §5          |
| RN-07 | GitHub se usa solo como repositorio y CI/CD del desarrollo, no como integración del producto | `objectives.md`          |

### 6.4 Supuestos y dependencias

| ID     | Tipo        | Descripción                                                                                   |
| ------ | ----------- | --------------------------------------------------------------------------------------------- |
| SUP-01 | Dependencia | Proveedor de LLM (genérico, por definir) para generación de contenido y evaluación automática |
| SUP-02 | Dependencia | Google (OIDC) para el login                                                                   |
| SUP-03 | Dependencia | Taxonomía oficial SFIA (carga inicial, import periódico)                                      |
| SUP-04 | Supuesto    | Disponibilidad de expertos para validar ítems                                                 |
| SUP-05 | Supuesto    | Disponibilidad de estudiantes para el piloto (20-60 por semestre)                             |

## 7. Priorización

<!-- Método usado (p. ej. MoSCoW) y resultado. Aún no definido: `vision.md` solo fija el MVP "por definir". -->

| ID requisito | Prioridad | Justificación |
| ------------ | --------- | ------------- |
|              |           |               |

## 8. Conflictos, ambigüedades y pendientes

| ID    | Descripción                                                                                                                | Requisitos afectados | Resolución propuesta | Estado  |
| ----- | -------------------------------------------------------------------------------------------------------------------------- | -------------------- | -------------------- | ------- |
| CP-02 | Multi-tenancy sin decidir                                                                                                  |                      |                      | Abierto |
| CP-03 | Categorización de métodos de evaluación por tipo de ejercicio, pendiente                                                   | RF-15, RF-16, RF-17  |                      | Abierto |
| CP-04 | Definición del MVP                                                                                                         |                      |                      | Abierto |
| CP-05 | Organización de la BD y del acceso de cada módulo, sin decidir                                                             |                      |                      | Abierto |
| CP-06 | Quién puede abrir un link compartido, sin decidir                                                                          | RF-10, RF-11         |                      | Abierto |
| CP-07 | Roles teacher / student / candidate: es una suposición, sin confirmar. Además, `objectives.md` difiere la gestión de roles |                      |                      | Abierto |
| CP-08 | `modules.md` define memberships y roles, pero `objectives.md` deja fuera la gestión de roles y la multi-tenancy            |                      |                      | Abierto |

## 9. Validación y trazabilidad

### 9.1 Validación con stakeholders

<!-- Cómo y cuándo se confirmaron los requisitos. -->

### 9.2 Matriz de trazabilidad

| Requisito | Fuente (sesión / stakeholder) | Validado por | Fecha |
| --------- | ----------------------------- | ------------ | ----- |
| RF-01     |                               |              |       |

## Anexos

- A. Guiones de entrevista / cuestionarios
- B. Actas y transcripciones
- C. Bocetos y mock-ups
