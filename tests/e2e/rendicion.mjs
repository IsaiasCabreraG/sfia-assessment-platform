// Prueba E2E del Sprint 3: el docente crea una ejecución con invitados; dos personas rinden en el Portal del Postulante
// (HU-17, 18, 19, 40) y el docente corrige, revisa la recomendación de la IA, ve el reporte y compara (HU-20, 22, 23, 24, 32, 34).
// Uso: node rendicion.mjs <url-docente> <sesiones.json> <url-postulante>    (CAPTURAS=<carpeta> para guardar pantallas)
import { readFileSync, mkdirSync } from "node:fs";
import { chromium } from "/mnt/c/Users/isaia/Repositorios/Tesis/poc/tests/e2e/node_modules/playwright/index.mjs";

const BUILDER = "http://localhost:9005", CATALOG = "http://localhost:9002", CONTENT = "http://localhost:9004";
const [portal, archivoSesiones, postulante] = process.argv.slice(2);
const sesion = JSON.parse(readFileSync(archivoSesiones, "utf-8")).rendicion_docente;
const fijos = JSON.parse(readFileSync(new URL("../../config/criterios-fijos.json", import.meta.url), "utf-8"));
const CAPTURAS = process.env.CAPTURAS;
if (CAPTURAS) mkdirSync(CAPTURAS, { recursive: true });
const pasos = [];
const paso = (n) => { pasos.push(n); console.log("✓", n); };
const exigir = (cond, msg) => { if (!cond) throw new Error(msg); };

async function llamar(metodo, url, cuerpo) {
  const r = await fetch(url, { method: metodo, headers: { Authorization: `Bearer ${sesion.access}`, "Content-Type": "application/json" }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const datos = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${metodo} ${url} → ${r.status} ${JSON.stringify(datos)}`);
  return datos;
}

const catalogo = await llamar("GET", `${CATALOG}/skills`);
const skill = (c) => catalogo.find((s) => s.code === c);
const [prog, test, dbds] = [skill("PROG"), skill("TEST"), skill("DBDS") ?? skill("DESN")];
const rubrica = (tipo) => [...fijos[tipo], ...[1, 2].map((n) => ({ name: `Criterio propio ${n}`, weight: 25, levels: [0, 1, 2, 3].map((s) => ({ score: s, descriptor: `Nivel ${s} del criterio propio ${n}` })) }))];
async function publicar(sk, tipo, contenido, minutos = 3) {
  const r = await llamar("POST", `${CONTENT}/items/publish`, { available_to_experts: false, groups: [{ skill_id: sk.id, level: 3, item_type: tipo, estimated_minutes: minutos, context: null, items: [{ evaluation_goal: "E2E", ...contenido }] }] });
  return r.items[0].id;
}
const ids = [
  await publicar(prog, "single_choice", { statement: "¿Qué estructura permite buscar por clave en tiempo constante en promedio?", options: ["Lista enlazada", "Tabla hash", "Pila", "Árbol sin balancear"].map((text, k) => ({ text, is_correct: k === 1 })) }),
  await publicar(test, "true_false", { statement: "Una prueba unitaria debe poder ejecutarse sin depender de una base de datos real.", correct_answer: true }),
  await publicar(prog, "open_question", { statement: "Explica cuándo conviene usar una caché y qué riesgos introduce.", reference_answer: "Cuando las lecturas dominan; riesgos de datos obsoletos e invalidación.", rubric: rubrica("open_question") }, 8),
  await publicar(dbds, "debugging", { statement: "La función falla con cualquier lista. Explica la causa y corrígela.", language: "python", code: "def ultimo(xs):\n    return xs[len(xs)]", symptom_input: "[1, 2]", symptom_expected: "2", symptom_observed: "IndexError", reference_answer: "Usar xs[-1].", findings: [{ line: 2, description: "Índice fuera de rango" }], rubric: rubrica("debugging") }, 6),
  await publicar(prog, "coding", { statement: "Implementa la suma de dos números.", language: "python", function_signature: "def suma(a, b) -> int", starter_code: "def suma(a, b):\n    pass", unit_tests: "assert suma(1, 2) == 3", time_limit_seconds: 5, memory_limit_mb: 128, reference_solution: "def suma(a, b):\n    return a + b" }, 5),
];
const nombreEv = `Backend junior ${Date.now().toString(36)}`;
const ev = await llamar("POST", `${BUILDER}/evaluations`, { name: nombreEv, skills: [prog, test, dbds].map((s) => ({ skill_id: s.id, min_level: 1, max_level: 7 })) });
const banco = (await llamar("GET", `${BUILDER}/available-items?evaluation_id=${ev.id}&limit=100`)).items;
await llamar("PUT", `${BUILDER}/evaluations/${ev.id}`, { item_version_ids: ids.map((id) => banco.find((b) => b.id === id).version_id) });

const browser = await chromium.launch();
const errores = [];
async function pagina(init) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, locale: "es-CL" });
  if (init) await ctx.addInitScript((s) => { localStorage.setItem("sfia_token_docente", s.access); localStorage.setItem("sfia_refresh_docente", s.refresh); }, init);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errores.push(String(e)));
  p.on("console", (m) => { if (m.type() === "error" && !m.text().includes("Failed to load resource")) errores.push(m.text()); });
  return p;
}
const foto = async (p, n) => { if (CAPTURAS) await p.screenshot({ path: `${CAPTURAS}/${n}.png`, fullPage: true }); };
let actual;

try {
  const doc = actual = await pagina(sesion);
  const boton = (n) => doc.getByRole("button", { name: n, exact: true });
  await doc.goto(`${portal}/docente/`);
  await boton("Constructor").click();
  // HU-35: marcar un ítem propio como discriminante y filtrar por la marca
  await publicar(prog, "true_false", { statement: "Ítem para marcar como discriminante.", correct_answer: true });
  await doc.locator(".fila-evaluacion", { hasText: nombreEv }).getByRole("button", { name: /^Editar/ }).first().click();
  await doc.getByLabel("Buscar ítems").fill("Ítem para marcar");
  const marcable = doc.locator(".fila-banco-contenedor", { hasText: "Ítem para marcar" });
  await marcable.getByRole("button", { name: "Marcar como discriminante" }).click();
  await doc.getByRole("button", { name: "Solo discriminantes" }).click();
  await doc.getByText("1 ítem", { exact: true }).waitFor();
  await foto(doc, "00-discriminantes");
  paso("[HU-35] marcar y filtrar preguntas discriminantes");
  await doc.reload();
  await boton("Constructor").click();
  await doc.locator(".fila-evaluacion", { hasText: nombreEv }).locator("button[title*='jecu'], button[aria-label*='jecu']").first().click();
  await doc.getByRole("heading", { name: "Nueva ejecución" }).waitFor();
  const local = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  await doc.getByLabel("Inicio", { exact: true }).fill(local(new Date(Date.now() - 3600000)));
  await doc.getByRole("button", { name: "Abrir calendario de cierre" }).click();
  const dia = doc.getByRole("dialog", { name: /calendario de cierre/i }).locator("button.dia").nth(14);
  exigir((await dia.boundingBox()).height >= 40, "las celdas del calendario deben ser grandes");
  await dia.click(); await doc.getByRole("button", { name: "Listo" }).click();
  const [bajada] = await Promise.all([doc.waitForEvent("download"), doc.getByRole("link", { name: "Descargar plantilla" }).click()]);
  exigir(bajada.suggestedFilename() === "plantilla-invitados.xlsx", "debe descargar la plantilla de invitados");
  for (const c of ["ana@correo.cl", "luis@correo.cl", "sofia@correo.cl"]) { await doc.getByLabel("Correo del invitado").fill(c); await doc.getByLabel("Correo del invitado").press("Enter"); }
  await doc.getByText("3 invitados").waitFor();
  await foto(doc, "01-nueva-ejecucion");
  await boton("Crear ejecución").click();
  await doc.locator(".tabla-resultados .enlace-token").nth(2).waitFor();
  const links = {};
  for (const fila of await doc.locator(".tabla-resultados tbody tr").all()) {
    const texto = await fila.innerText();
    links[texto.split("@")[0].trim().split(/\s/).pop()] = (await fila.locator(".enlace-token").innerText()).trim();
  }
  exigir(links.ana?.includes("token="), "no se encontró el link de Ana: " + JSON.stringify(Object.keys(links)));
  await foto(doc, "02-ejecucion-invitados");
  paso("[HU-16, HU-39] ejecución creada con invitados, links y alternativas desordenadas");

  // --- primera persona: con el link
  const ana = actual = await pagina();
  await ana.goto(links.ana);
  await ana.getByRole("heading", { name: nombreEv }).waitFor();
  await ana.getByLabel("Nombre completo").fill("Ana Pérez");
  await ana.getByLabel("Acepto las condiciones").check();
  await foto(ana, "03-postulante-entrada");
  await ana.getByRole("button", { name: "Comenzar" }).click();
  await ana.getByRole("radiogroup", { name: "Alternativas" }).waitFor();
  paso("[HU-17, HU-17-2] el link trae el token; con nombre y condiciones se comienza");
  exigir(await ana.getByRole("timer").isVisible(), "falta el timer");
  await ana.locator("label.opcion", { hasText: "Tabla hash" }).click();
  await ana.getByText("✓ Guardado").waitFor();
  await foto(ana, "04-postulante-alternativa");
  await ana.getByRole("button", { name: "Siguiente" }).click();
  await ana.getByRole("radiogroup", { name: "Verdadero o falso" }).waitFor();
  await ana.locator("label.opcion", { hasText: "Verdadero" }).click();
  await ana.getByRole("button", { name: "Siguiente" }).click();
  await ana.getByLabel("Tu respuesta").fill("Conviene cuando hay muchas lecturas. El riesgo es servir datos obsoletos.");
  await ana.getByText("✓ Guardado").waitFor();
  await ana.getByRole("button", { name: "Siguiente" }).click();
  await ana.getByText("Resultado observado").waitFor();
  await ana.getByLabel("Tu respuesta").fill("El índice len(xs) no existe; usar xs[-1].");
  await foto(ana, "05-postulante-depuracion"); // se navega sin esperar: el guardado pendiente no debe perderse
  await ana.getByRole("button", { name: "Pregunta 1, respondida" }).click();
  await ana.getByRole("radiogroup", { name: "Alternativas" }).waitFor();
  exigir(await ana.locator("label.opcion", { hasText: "Tabla hash" }).locator("input").isChecked(), "no se recuperó la respuesta");
  exigir(await ana.locator(".numeros button.respondida").count() === 4, "deben verse 4 respondidas en verde");
  paso("[HU-18-2, HU-19] se vuelve a ítems anteriores, con las respondidas en verde y lo guardado");
  await ana.evaluate(() => { window.dispatchEvent(new Event("blur")); });
  await ana.waitForTimeout(600);
  await ana.evaluate(() => { window.dispatchEvent(new Event("focus")); });
  await ana.getByText("Saliste de la evaluación").waitFor();
  await foto(ana, "06-postulante-salida");
  paso("[HU-40] la salida de la ventana se avisa y se registra");
  await ana.reload();
  await ana.getByRole("radiogroup", { name: "Alternativas" }).waitFor();
  exigir(await ana.locator(".numeros button.respondida").count() === 4, "al recargar se conservan las respuestas");
  await ana.getByRole("button", { name: /^Pregunta 5/ }).click();
  await ana.getByLabel("Tu código").fill("def suma(a, b):\n    return a + b");
  await ana.getByText("✓ Guardado").waitFor();
  await foto(ana, "07-postulante-codigo");
  await ana.getByRole("button", { name: "Revisar y entregar" }).click();
  await ana.getByRole("dialog", { name: "Entregar la evaluación" }).waitFor();
  await foto(ana, "08-postulante-confirmar");
  await ana.getByRole("dialog").getByRole("button", { name: "Entregar" }).click();
  await ana.getByRole("heading", { name: "Evaluación entregada" }).waitFor();
  await foto(ana, "09-postulante-entregada");
  const otra = await pagina();
  await otra.goto(links.ana);
  await otra.getByText("Ya entregaste esta evaluación").waitFor();
  paso("se entrega y no hay segundo intento con el mismo token");

  // --- segunda persona: escribe el token a mano y deja ítems sin responder
  const luis = actual = await pagina();
  await luis.goto(postulante);
  await luis.getByLabel("Token de acceso").fill(new URL(links.luis).searchParams.get("token"));
  await luis.getByRole("button", { name: "Continuar" }).click();
  await luis.getByLabel("Nombre completo").fill("Luis Soto");
  await luis.getByLabel("Acepto las condiciones").check();
  await luis.getByRole("button", { name: "Comenzar" }).click();
  await luis.locator("label.opcion", { hasText: "Pila" }).click();
  await luis.getByRole("button", { name: "Entregar" }).first().click();
  await luis.locator(".cuadritos-entrega li.sin-responder").first().waitFor();
  exigir(await luis.locator(".cuadritos-entrega li.sin-responder").count() === 4 && await luis.locator(".cuadritos-entrega li.respondida").count() === 1, "el resumen debe marcar 1 respondida y 4 sin responder");
  await luis.getByRole("dialog").getByRole("button", { name: "Entregar" }).click();
  await luis.getByRole("heading", { name: "Evaluación entregada" }).waitFor();
  paso("[HU-17-2] también se entra escribiendo el token a mano");

  // --- docente
  actual = doc;
  await doc.getByRole("tab", { name: "Ejecuciones" }).click();
  await doc.getByRole("button", { name: new RegExp(`^Ver ${nombreEv}`) }).click();
  await doc.locator(".tabla-resultados tbody tr", { hasText: "Ana Pérez" }).waitFor();
  await foto(doc, "10-resultados");
  const [descarga] = await Promise.all([doc.waitForEvent("download"), boton("Exportar CSV").click()]);
  exigir(readFileSync(await descarga.path(), "utf-8").includes("Ana Pérez"), "el CSV no trae a Ana");
  await doc.locator("tr", { hasText: "Ana Pérez" }).getByRole("button", { name: "Revisar" }).click();
  await doc.getByRole("heading", { name: "Revisión de Ana Pérez" }).waitFor();
  await doc.getByText("Recomendación de la IA").nth(1).waitFor();
  await foto(doc, "11-revision");
  paso("[HU-20, HU-22] cerradas corregidas solas y recomendación de la IA al abrir la revisión");
  await doc.getByRole("button", { name: /^Aceptar 2 recomendaciones/ }).click();
  await doc.getByRole("button", { name: /^Aceptar \d/ }).waitFor({ state: "detached" });
  const codigo = doc.locator("article.item-revision", { hasText: "Implementa la suma" });
  await codigo.getByLabel("Puntaje (0 a 100 %)").fill("100");
  await codigo.getByRole("button", { name: "Guardar puntaje" }).click();
  await doc.getByText("Corrección completa.").waitFor();
  const abierta = doc.locator("article.item-revision", { hasText: "cuándo conviene usar una caché" });
  await abierta.locator("summary").click();
  for (const grupo of await abierta.locator("fieldset").all()) await grupo.locator("input[type=radio]").nth(3).check();
  await abierta.getByRole("button", { name: /Guardar puntaje/ }).click();
  await abierta.getByText("Recomendación de la IA: 67 %").waitFor();
  await foto(doc, "12-revision-corregida");
  paso("[HU-23] se aceptan y cambian puntajes, conservando el de la IA");
  await boton("Ver reporte").click();
  await doc.getByRole("heading", { name: "Reporte de Ana Pérez" }).waitFor();
  await doc.getByText(/Percentil \d+ \(grupo de 2\)/).first().waitFor();
  exigir(await doc.locator("svg.radar").count() === 1, "falta el radar con 3 skills");
  await foto(doc, "13-reporte");
  paso("[HU-24] reporte con total, radar y brechas por skill, proceso y percentil");
  await boton("Volver").click();
  await boton("Comparar ejecuciones").click();
  await doc.getByRole("heading", { name: /^Comparar ejecuciones/ }).waitFor();
  await doc.locator(".tabla-resultados tbody tr").first().waitFor();
  await foto(doc, "14-comparacion");
  await boton("Volver").click();
  await doc.locator("tr", { hasText: "Luis Soto" }).getByRole("button", { name: "Repetir" }).click();
  await doc.getByRole("dialog").getByRole("button", { name: "Crear" }).click();
  await doc.getByRole("heading", { name: /repetición luis@correo\.cl/ }).waitFor();
  await foto(doc, "15-repeticion");
  paso("[HU-32, HU-34] comparación de ejecuciones y nueva ejecución para una persona");

  if (errores.length) throw new Error("errores en la consola: " + errores.join(" | "));
  console.log(`\nOK: ${pasos.length} comprobaciones`);
} catch (e) {
  console.error("\nFALLÓ después de:", pasos.at(-1) ?? "(nada)");
  console.error(e.message.slice(0, 1200));
  if (errores.length) console.error("consola:", errores.slice(0, 5).join(" | "));
  await actual?.screenshot({ path: "/tmp/e2e-fallo.png", fullPage: true });
  process.exitCode = 1;
} finally {
  await browser.close();
}
