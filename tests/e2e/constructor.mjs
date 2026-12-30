// Prueba E2E del Constructor y de las ejecuciones en el Portal Docente cuando termina el Sprint 2 (HU-09-3, HU-11, HU-12, HU-16,
// HU-32, HU-33, HU-38): armado en una sola pantalla con guardado automático, ítems que salen de los disponibles, «agregar todos»,
// resumen sin acciones, edición de un ítem dentro de la evaluación, ejecuciones con invitados y token, bloqueo de la evaluación,
// plantillas, mis roles en un modal y eliminar un ítem privado.
// Uso: node constructor.mjs <url-del-portal> <archivo-de-sesiones.json>
import { readFileSync } from "node:fs";
import { chromium } from "/mnt/c/Users/isaia/Repositorios/Tesis/poc/tests/e2e/node_modules/playwright/index.mjs";

const BUILDER = "http://localhost:9005", CATALOG = "http://localhost:9002", CONTENT = "http://localhost:9004"; // puertos de run_e2e.sh
const [portal, archivoSesiones] = process.argv.slice(2);
const sesion = JSON.parse(readFileSync(archivoSesiones, "utf-8")).constructor_docente;
const pasos = [];
const paso = (nombre) => { pasos.push(nombre); console.log("✓", nombre); };
const esperar = async (cond, ms = 15000) => { const t0 = Date.now(); while (!(await cond())) { if (Date.now() - t0 > ms) throw new Error("timeout"); await new Promise((r) => setTimeout(r, 200)); } };

async function llamar(metodo, url, cuerpo) {
  const r = await fetch(url, { method: metodo, headers: { Authorization: `Bearer ${sesion.access}`, "Content-Type": "application/json" }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const datos = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${metodo} ${url} → ${r.status} ${JSON.stringify(datos)}`);
  return datos;
}
async function confirmar(page, aceptar = true) {
  const d = page.getByRole("dialog", { name: "Confirmar" });
  await d.waitFor();
  const mensaje = await d.locator("p").innerText();
  await d.getByRole("button", { name: aceptar ? "Aceptar" : "Cancelar" }).click();
  await d.waitFor({ state: "detached" });
  return mensaje;
}

const sufijo = Date.now().toString(36);
const nombreEv = `Armado E2E ${sufijo}`, nombreRol = `Rol E2E ${sufijo}`;
const catalogo = await llamar("GET", `${CATALOG}/skills`);
const prog = catalogo.find((s) => s.code === "PROG");
const sinItems = catalogo.find((s) => s.code === "ITOP") ?? catalogo.at(-1);

async function publicar(enunciado, disponible = true, nivel = 3) {
  const r = await llamar("POST", `${CONTENT}/items/publish`, { available_to_experts: disponible, groups: [{ skill_id: prog.id, level: nivel, item_type: "single_choice",
    estimated_minutes: 5, context: null, items: [{ statement: enunciado, evaluation_goal: "E2E", options: [{ text: "A", is_correct: false }, { text: "B", is_correct: true }, { text: "C", is_correct: false }, { text: "D", is_correct: false }] }] }] });
  return r.items[0];
}
const enun = (n) => `Ítem ${n} ${sufijo}`;
const publicos = [];
for (const n of [1, 2, 3]) publicos.push(await publicar(enun(n)));
const privado = await publicar(enun("privado"), false);

const browser = await chromium.launch();
const ctx = await browser.newContext();
await ctx.addInitScript((s) => { localStorage.setItem("sfia_token_docente", s.access); localStorage.setItem("sfia_refresh_docente", s.refresh); }, sesion);
const page = await ctx.newPage();
const errores = [];
page.on("pageerror", (e) => errores.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errores.push(m.text()); });
const boton = (n) => page.getByRole("button", { name: n, exact: true });
const filaDisponible = (texto) => page.locator(".fila-banco-contenedor", { hasText: texto });
const filaEnEvaluacion = (texto) => page.locator(".fila-eval-contenedor", { hasText: texto });

try {
  await page.goto(`${portal}/docente/`);
  await boton("Constructor").click();
  await page.getByRole("heading", { name: "Mis evaluaciones" }).waitFor();
  for (const p of ["Evaluaciones", "Ejecuciones", "Plantillas", "Mis roles"]) await page.getByRole("tab", { name: p }).waitFor();
  await page.getByText("No hay evaluaciones activas.").waitFor();
  paso("[constructor] pestañas Evaluaciones, Ejecuciones, Plantillas y Mis roles; la lista parte vacía");

  // HU-11-5 y HU-11-15: un solo paso (Armado) y guardado automático, sin botón de guardar
  await boton("+ Nueva evaluación").click();
  for (const t of ["Armado", "Resumen"]) await page.locator(".paso-item", { hasText: t }).waitFor();
  if (await page.locator(".paso-item", { hasText: /Reglas|Publicación/ }).count()) throw new Error("ya no hay pasos de Reglas ni de Publicación");
  if (await boton("Guardar").count()) throw new Error("el constructor guarda solo: no debe haber botón «Guardar»");
  await page.getByLabel("Nombre de la evaluación").fill(nombreEv);
  await page.getByLabel("Nombre de la evaluación").press("Enter");
  await esperar(async () => (await llamar("GET", `${BUILDER}/evaluations`)).some((e) => e.name === nombreEv));
  paso("[HU-11-15] al escribir el nombre la evaluación se crea y se guarda sola, sin botón de guardar");

  // Las skills de la evaluación son las de sus ítems: no se eligen aparte; el filtro de la lista ofrece solo skills con ítems
  if (await page.getByText("Skills de la evaluación").count()) throw new Error("ya no se eligen skills para la evaluación");
  await boton("Añadir una skill").first().click();
  await page.getByLabel("Buscar skill").fill(sinItems.code);
  if (await page.locator("button.skill-opcion", { has: page.locator(".codigo", { hasText: new RegExp(`^${sinItems.code}$`) }) }).count()) throw new Error("el filtro no debe ofrecer skills sin ítems");
  await page.getByLabel("Buscar skill").fill("PROG");
  const opcionProg = page.locator("button.skill-opcion", { has: page.locator(".codigo", { hasText: /^PROG$/ }) }).first();
  if (!/\d+ ítems?/.test(await opcionProg.innerText())) throw new Error("cada skill debe indicar cuántos ítems tiene");
  await opcionProg.click();
  paso("[HU-11-6, HU-11-7] el filtro de skills solo ofrece las que tienen ítems y muestra cuántos");

  // HU-11-8, HU-11-9, HU-11-11: ítems agregados salen de los disponibles; agregar todos; asa de puntos
  await page.getByLabel("Buscar ítems").fill(enun(1)); // la lista solo muestra una página: se busca el ítem
  await filaDisponible(enun(1)).first().waitFor();
  await filaDisponible(enun(1)).first().getByRole("button", { name: "Agregar" }).click();
  await filaEnEvaluacion(enun(1)).waitFor();
  await esperar(async () => (await llamar("GET", `${BUILDER}/evaluations`)).find((e) => e.name === nombreEv)?.skills_count === 1);
  paso("las skills de la evaluación salen de sus ítems: agregar un ítem de PROG deja la evaluación con 1 skill");
  await esperar(async () => (await filaDisponible(enun(1)).count()) === 0).catch(() => { throw new Error("un ítem agregado debe desaparecer de los disponibles"); });
  paso("[HU-11-8] al agregar un ítem desaparece de la lista de disponibles y pasa a la evaluación");
  await page.getByLabel("Buscar ítems").fill("");
  await page.getByRole("button", { name: /^Agregar todos \(\d+\)/ }).and(page.locator(":not([disabled])")).waitFor();
  await page.getByRole("button", { name: /^Agregar todos/ }).click();
  await esperar(async () => (await page.locator(".fila-eval-contenedor").count()) >= 4);
  const ev = (await llamar("GET", `${BUILDER}/evaluations`)).find((e) => e.name === nombreEv);
  const detalle = await llamar("GET", `${BUILDER}/evaluations/${ev.id}`);
  const versiones = detalle.items.map((i) => i.item_version_id);
  if (new Set(versiones).size !== versiones.length) throw new Error("«agregar todos» no debe duplicar");
  if (!(await page.locator(".fila-eval-contenedor .asa .icono").count())) throw new Error("el asa de arrastre debe ser un ícono de puntos");
  if ((await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)) > 2) throw new Error("la página de armado no debe desplazarse: solo las listas");
  await page.getByRole("button", { name: "Editar el nombre" }).click();
  await page.getByLabel("Nombre de la evaluación").fill(`${nombreEv} v2`);
  await page.getByLabel("Nombre de la evaluación").press("Enter");
  await esperar(async () => (await llamar("GET", `${BUILDER}/evaluations`)).some((e) => e.name === `${nombreEv} v2`));
  await page.getByRole("button", { name: "Editar el nombre" }).click();
  await page.getByLabel("Nombre de la evaluación").fill(nombreEv);
  await page.getByLabel("Nombre de la evaluación").press("Enter");
  await esperar(async () => (await llamar("GET", `${BUILDER}/evaluations`)).some((e) => e.name === nombreEv));
  paso("la página no se desplaza y el nombre se edita desde el lápiz del título");
  paso("[HU-11-9, HU-11-11] «Agregar todos» suma lo que cumple los filtros sin duplicar y el asa es un ícono de puntos");

  // HU-11-10: editar un ítem que ya está en la evaluación → la evaluación pasa a la versión nueva
  await filaEnEvaluacion(enun(2)).first().click();
  await boton("Editar").click();
  await page.getByLabel("Enunciado").fill(`${enun(2)} editado`);
  await boton("Guardar como versión nueva").click();
  await page.getByText("Se guardó la versión 2.").waitFor();
  await page.getByRole("dialog", { name: "Ficha del ítem" }).getByRole("button", { name: "Cerrar" }).click();
  const tras = await llamar("GET", `${BUILDER}/evaluations/${ev.id}`);
  const editado = tras.items.find((i) => i.statement.includes("editado"));
  if (!editado || editado.version !== 2) throw new Error("la evaluación debe quedar con la versión 2 del ítem editado");
  paso("[HU-11-10] editar un ítem agregado deja la evaluación con la versión nueva");

  // HU-11-13, HU-11-12, HU-11-14: resumen sin acciones, con barras y las correctas en A–D
  await boton("Ver el resumen").click();
  await page.getByText("Respuesta correcta (alternativa única)").waitFor();
  if (await page.locator("figure.grafico polyline").count()) throw new Error("el gráfico por nivel debe ser de barras, no de líneas");
  if (!(await page.locator("figure.grafico rect").count())) throw new Error("falta el gráfico de barras");
  for (const accion of ["Guardar como plantilla…", "Duplicar", "Descartar", "Publicar"]) if (await boton(accion).count()) throw new Error(`el resumen no debe tener «${accion}»`);
  await boton("Volver al armado").click();
  paso("[HU-11-12, HU-11-13, HU-11-14] el Resumen muestra barras y las correctas en A–D, y no tiene botones de acción");

  // HU-12-4, HU-12-5, HU-16, HU-32, HU-33: ejecución con invitados; la evaluación se bloquea
  await page.getByRole("tab", { name: "Evaluaciones" }).waitFor({ state: "detached" }).catch(() => {});
  await boton("Mis evaluaciones").click();
  // Duplicar no abre la copia: la agrega a la lista y la resalta un instante
  await page.locator(".fila-evaluacion", { hasText: nombreEv }).first().getByRole("button", { name: "Duplicar" }).click();
  await page.locator(".fila-evaluacion.recien-creada", { hasText: `${nombreEv} (copia)` }).waitFor();
  if (await page.getByRole("button", { name: "Ver el resumen" }).count()) throw new Error("duplicar no debe abrir la copia");
  paso("duplicar deja la copia en la lista, resaltada, sin abrirla");
  await page.locator(".fila-evaluacion", { hasText: nombreEv, hasNotText: "(copia)" }).first().getByRole("button", { name: "Crear una ejecución" }).click();
  await page.getByRole("heading", { name: "Nueva ejecución" }).waitFor();
  for (const c of ["ana@e2e.cl", "luis@e2e.cl"]) { await page.getByLabel("Correo del invitado").fill(c); await page.getByLabel("Correo del invitado").press("Enter"); }
  await page.getByText("2 invitados").waitFor();
  await page.getByLabel("Archivo con correos").setInputFiles(new URL("./correos.xlsx", import.meta.url).pathname);
  await page.getByText("4 invitados").waitFor(); // el .xlsx trae luis (ya estaba), marta y pedro
  await page.getByText("1 ya estaba").waitFor();
  await page.getByRole("button", { name: "Quitar a pedro@e2e.cl" }).click();
  await page.getByText("3 invitados").waitFor();
  paso("[invitados] se agregan de a uno, se importan desde un .xlsx sin repetir y se pueden quitar de la lista");
  await boton("Crear ejecución").click();
  await page.getByText("Cada invitado tiene su token único", { exact: false }).waitFor();
  if (await page.locator(".correos-enviados li").count() !== 3) throw new Error("cada invitado debe tener su invitación (simulada)");
  const links = await page.locator(".enlace-token").allInnerTexts();
  if (links.length !== 3 || !links.every((l) => /\?token=/.test(l))) throw new Error("cada invitado debe tener su link con token: " + JSON.stringify(links));
  paso("[HU-16, HU-32] crear una ejecución con invitados genera el token de cada uno y simula su invitación por correo");
  await page.getByLabel("Correo del invitado").fill("rosa@e2e.cl");
  await page.getByLabel("Correo del invitado").press("Enter");
  await esperar(async () => (await page.locator(".enlace-token").count()) === 4);
  paso("[invitados] un invitado nuevo recibe su token en el acto: su link aparece de inmediato");
  await boton("Datos de la ejecución").click();
  await page.getByText("faltan por revisar").waitFor();
  await page.getByText("Todavía nadie entrega esta ejecución.").waitFor();
  await boton("Ejecución").click();
  paso("[HU-32] el botón «Datos de la ejecución» muestra entregadas, por revisar y el detalle por pregunta");
  const bloqueada = await llamar("GET", `${BUILDER}/evaluations/${ev.id}`);
  if (!bloqueada.locked || bloqueada.executions.total !== 1) throw new Error("la evaluación debe quedar bloqueada con 1 ejecución");
  await boton("Ejecuciones").click();
  await page.getByText("Programada", { exact: true }).waitFor();
  await page.getByRole("tab", { name: "Evaluaciones" }).click();
  await page.getByText("1", { exact: true }).first().waitFor();
  const desbordes = await page.locator(".fila-evaluacion:not(.cabecera-eval) .acciones").evaluateAll((l) => l.filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().left < e.previousElementSibling.getBoundingClientRect().right).length);
  if (desbordes) throw new Error("los botones de la fila no deben pisar la fecha ni las demás columnas");
  await page.locator("button[aria-label=\"Ver sus ejecuciones\"]:not([disabled])").first().click();
  await page.getByRole("tab", { name: "Ejecuciones", selected: true }).waitFor();
  await page.getByText(/Ejecuciones de/).waitFor();
  await esperar(async () => (await page.locator(".fila-ejecucion:not(.cabecera-eval)").count()) === 1);
  paso("[HU-33] desde «Mis evaluaciones» un botón lleva a las ejecuciones de esa evaluación");
  await page.getByRole("tab", { name: "Evaluaciones" }).click();
  await page.getByRole("button", { name: "Ver", exact: true }).first().click();
  await page.getByText(/ya no se puede modificar/).waitFor();
  paso("[HU-12-5, HU-33] con una ejecución la evaluación se bloquea y se abre en solo lectura");
  await boton("Mis evaluaciones").click();

  // HU-09-3: eliminar un ítem privado; si está en una evaluación, el modal permite quitarlo ahí mismo
  const aEliminar = await publicar(enun("a eliminar"), false);  // uno privado que no esté en la evaluación bloqueada
  const ev2 = await llamar("POST", `${BUILDER}/evaluations`, { name: `Con privado ${sufijo}`, skills: [{ skill_id: prog.id, min_level: 1, max_level: 7 }] });
  await llamar("PUT", `${BUILDER}/evaluations/${ev2.id}`, { item_version_ids: [aEliminar.version_id] });
  await boton("Constructor").click();
  await page.getByRole("tab", { name: "Evaluaciones" }).click();
  await page.getByRole("tab", { name: "Ejecuciones" }).click().catch(() => {});
  await page.getByRole("button", { name: "Banco de ítems" }).click();
  await page.locator("section.lista .fila-item", { hasText: enun("a eliminar") }).first().click();
  await boton("Eliminar").click();
  const modal = page.getByRole("dialog", { name: "Eliminar ítem" });
  await modal.getByText(`Con privado ${sufijo}`).waitFor();
  if (!(await modal.getByRole("button", { name: "Eliminar ítem" }).isDisabled())) throw new Error("no se puede eliminar mientras esté en una evaluación");
  await modal.getByRole("button", { name: "Quitar de aquí" }).click();
  await esperar(async () => !(await modal.getByRole("button", { name: "Eliminar ítem" }).isDisabled()));
  await modal.getByRole("button", { name: "Eliminar ítem" }).click();
  await esperar(async () => (await fetch(`${CONTENT}/items/${aEliminar.id}`, { headers: { Authorization: `Bearer ${sesion.access}` } })).status === 404);
  paso("[HU-09-3] el modal lista las evaluaciones, deja quitar el ítem ahí mismo y después lo elimina");

  // HU-09-2: un ítem público no ofrece desactivar ni eliminar
  await page.locator("section.lista .fila-item", { hasText: enun(3) }).first().click();
  await boton("Editar").waitFor();
  for (const accion of ["Desactivar", "Eliminar"]) if (await boton(accion).count()) throw new Error(`un ítem público no ofrece «${accion}»`);
  paso("[HU-09-2] un ítem público no ofrece desactivar ni eliminar");

  // HU-38-2: mis roles se edita en un modal, con íconos
  await boton("Constructor").click();
  await page.getByRole("tab", { name: "Mis roles" }).click();
  await boton("+ Nuevo rol").click();
  const dialogoRol = page.getByRole("dialog", { name: "Nuevo rol" });
  await dialogoRol.getByLabel("Nombre").fill(nombreRol);
  await dialogoRol.getByRole("button", { name: "Añadir una skill" }).first().click();
  await page.getByLabel("Buscar skill").fill("PROG");
  await page.locator("button.skill-opcion", { has: page.locator(".codigo", { hasText: /^PROG$/ }) }).first().click();
  await dialogoRol.getByRole("button", { name: "Guardar rol" }).click();
  await page.getByText(nombreRol).waitFor();
  await page.getByRole("button", { name: `Editar ${nombreRol}` }).click();
  await page.getByRole("dialog", { name: "Editar rol" }).waitFor();
  paso("[HU-38-2] «Mis roles» se edita en un modal y cada rol tiene íconos de editar y borrar");

  if (errores.length) throw new Error("errores en la consola: " + errores.join(" | "));
  console.log(`\nOK: ${pasos.length} comprobaciones`);
} catch (e) {
  console.error("\nFALLÓ después de:", pasos.at(-1) ?? "(nada)");
  console.error(e.message);
  await page.screenshot({ path: "/tmp/e2e-fallo.png", fullPage: true });
  console.error("captura en /tmp/e2e-fallo.png");
  process.exitCode = 1;
} finally {
  await browser.close();
}
