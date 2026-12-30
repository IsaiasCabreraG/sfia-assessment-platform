# Sprint 3: ejecución, corrección y reportes

| Campo | Valor |
|---|---|
| Proyecto | Plataforma de evaluación técnica y práctica para ingeniería de software basada en el marco SFIA |
| Estado | **Terminado** (prototipo del 15/12/2026, integrado al proyecto el 30/12/2026) |
| Objetivo | Que una persona invitada rinda la evaluación y que el docente/reclutador la corrija, la revise y obtenga reportes. Módulos: Ejecución de Evaluaciones, Evaluación Automática, Analítica y Reportes, Portal del Postulante y, en el Portal de Gestión, la revisión y los resultados. |
| Fuentes | `thesis/user-stories.md` v0.6, reunión del 27/11/2026 y las decisiones del autor al implementar |

Este documento reúne lo que se construyó en el Sprint 3, las decisiones que se tomaron sin que estuvieran en los documentos y lo que quedó fuera. El detalle de cada historia está en `user-stories.md`; los módulos, en `architecture/modules.md`.

## 1. Alcance

| HU | Título | Qué hay |
|---|---|---|
| HU-17, 17-2 | Iniciar una sesión desde un link | Entrada con el link (trae el token) o escribiendo el token a mano; nombre completo y condiciones; un solo intento por invitado |
| HU-18, 18-2 | Rendir de uno en uno con timer | Un ítem a la vez; timer del servidor; navegación libre con un índice que marca en verde las respondidas; cierre automático al vencer |
| HU-19 | Conservar intentos y respuestas | Cada respuesta se guarda sola; se retoma al recargar con el mismo token; se registran el tiempo y los cambios de cada ítem |
| HU-20 | Corrección de cerradas | Alternativa única y verdadero/falso por comparación exacta |
| HU-22, 22-2 | Recomendación para abiertas | La IA puntúa cada criterio de la rúbrica al abrir la revisión; el docente ve los invitados de su ejecución |
| HU-23 | Revisión manual | Aceptar o cambiar cualquier puntaje con comentario; se guardan el de la IA y el final; se puede quitar la revisión |
| HU-24 | Reportes | Total, radar y brechas por skill, proceso, percentiles, impresión a PDF y CSV de resultados |
| HU-32, 33 | Ejecuciones | Comparación de ejecuciones, datos de cada ejecución y lista filtrable por evaluación |
| HU-34 | Nueva ejecución para una persona | «Repetir»: misma regla, token propio, y los resultados anteriores se conservan |
| HU-35 | Preguntas discriminantes | Marca personal con un marcador y filtro «Solo discriminantes» al armar |
| HU-39 | Orden de las alternativas | Soportado por la ejecución (`shuffle_options`); el control se quitó del portal el 30/12/2026 y por defecto no se desordena |
| HU-40 | Cambio de pestaña o foco | Se registra cada salida; un máximo opcional entrega la prueba al alcanzarlo |

## 2. Fuera del alcance

- **HU-21** (corregir coding ejecutando el código): requiere un contenedor aislado y `coding` salió del alcance de la tesis. El código se guarda y se puntúa a mano.
- **HU-06-3, HU-36 y la redefinición de los tipos de ítem**: sesión aparte.
- **Envío real de correos**: el correo de invitación se arma y se simula; sale por SMTP solo si se configura (ver §5).

## 3. Decisiones tomadas sin estar en los documentos

Quedaron como provisorias hasta confirmarlas:

1. Peso igual por ítem; sin responder cuenta 0. El total es provisional mientras haya ítems sin corregir.
2. El postulante no ve su puntaje.
3. Al cerrar el navegador se retoma con el mismo token y el timer sigue corriendo.
4. El tiempo es global por ejecución (no por ítem) y se puede volver a cualquier ítem.
5. Una sesión sin respuestas al vencer queda `abandoned`; con respuestas, `completed`.
6. Coding: se muestra y se guarda el código; la corrección es manual.
7. La recomendación de la IA no puntúa hasta que el docente la acepta.
8. Sin WebSocket: el cliente cuenta hacia atrás con la hora del servidor y se resincroniza.
9. Cambio de foco: siempre se registra; el máximo de salidas es opcional.
10. El orden aleatorio de alternativas, si se usa, es igual para todos los invitados de una ejecución.

**Decisiones del autor al ajustar el constructor y los portales (21 al 30/12/2026):**

- Las **skills de una evaluación se derivan de los ítems** agregados (rango de niveles = el de esos ítems); ya no se eligen aparte.
- **Armado** en una sola pantalla sin desplazamiento: nombre editable arriba, filtros plegables, tipos con ícono (se pueden marcar varios), «Solo discriminantes» con ícono de marcador, y paginación sin barra de desplazamiento.
- **Duplicar** deja la copia en la lista, resaltada un instante, sin abrirla.
- **Invitados** como lista (uno por uno o importados desde un `.xlsx`, `.csv` o `.txt`), con una **plantilla de Excel descargable**.
- **Calendario grande** para el inicio y el cierre de una ejecución.
- **Cada invitado recibe su token al crearse**, con un correo de invitación con estilo y el link; el envío es simulado salvo que haya SMTP.
- **Datos de la ejecución** (botón en la lista y en el detalle): cuántos comenzaron, entregaron y faltan por revisar, puntaje medio, y por pregunta el tiempo medio usado y el puntaje medio.
- **Ver sus ejecuciones** desde «Mis evaluaciones».
- **Revisión**: tipo, skill y nivel con ícono y color, índice de preguntas fijo a la izquierda, tarjetas para puntuar y estados con color propio.
- **Entrega**: el diálogo muestra un cuadrito por pregunta, verde si está respondida y ámbar si no.

## 4. Pruebas

| Tipo | Resultado al 30/12/2026 |
|---|---|
| Backend (pytest, base real) | 259 pasan |
| E2E de rendición, incluida la creación de la ejecución | 11 comprobaciones |
| E2E de generación de ítems | 35 |
| E2E de sesión (refresh token) | 7 |
| E2E de versionado | 8 |
| E2E del constructor | 19 |

## 5. Base de datos y despliegue

- Migraciones: `005_ejecuciones_paso1.sql` (aditiva) y, al correr ya el código nuevo, `005_ejecuciones_paso2.sql` (limpieza: sin `published`, `share_token`, `published_at` ni `designs.duration_minutes`) y `006_runtime_correccion.sql` (esquemas `execution` y `scoring`, opciones de ejecución y marcas). Se aplicaron a la base compartida el 30/12/2026, con un respaldo previo.
- Servicios nuevos: runtime (8006), scoring (8007), analytics (8008) y el Portal del Postulante (5174). Ver `desplegar/despliegue.md`.
- Variables de correo (opcionales): `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`, `POSTULANTE_URL`.

## 6. Limitaciones y puntos de mejora

- **Correo:** hoy el envío es simulado salvo que se configure un servidor SMTP. Un remitente «no-reply» real exige un dominio propio verificado (SPF y DKIM) en el servicio elegido. No hay reintentos ni registro de entregas, y el link solo se muestra una vez porque la plataforma guarda solo el resumen del token.
- **Timer sin WebSocket:** una ventana abierta con el reloj del equipo adelantado se resincroniza con la hora del servidor en cada guardado.
- **Datos por pregunta:** el tiempo medio solo cuenta a quienes respondieron esa pregunta y entregaron.
- **Analítica calcula al pedir:** con muchas sesiones cada reporte repite el cálculo; no hay vistas materializadas.
- **Corrección de abiertas:** depende del proveedor de LLM configurado (Groq); las respuestas de los postulantes se envían a ese proveedor.
- **Pendiente de decisión:** si el botón «Duplicar» de la vista solo lectura también debe dejar la copia en la lista, y si el control de orden aleatorio de alternativas vuelve al portal.
