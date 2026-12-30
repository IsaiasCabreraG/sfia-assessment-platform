"use client";

// Ejecuciones de una evaluación (HU-16, HU-32 y HU-33): cada una tiene su fecha de inicio y de cierre, su duración y sus
// invitados por correo, con un token único cada uno. El link con el token se muestra una sola vez (solo se guarda su hash).
// Desde el detalle se revisan las respuestas y se abren los reportes (Sprint 3).
import { SelectorFecha } from "../shared/SelectorFecha";
import { useCallback, useEffect, useState } from "react";
import { api, consulta } from "../shared/api";
import { BUILDER_URL, POSTULANTE_URL } from "../shared/config";
import { Contador } from "../shared/Contador";
import { Icono } from "../shared/Estrellas";
import { ErrorCarga } from "../shared/EstadoCarga";
import { useConfirmar } from "../shared/useConfirmar";
import { useVigencia } from "../shared/useVigencia";
import { Ventana } from "../shared/Ventana";
import type { EvaluationDetail, ExecutionDetail, ExecutionState, ExecutionSummary, InviteeWithToken } from "../shared/types";
import { ListaCorreos } from "../shared/ListaCorreos";
import { InvitadosYResultados } from "./Resultados";
import type { FilaInvitado } from "./tiposResultados";

const ESTADO: Record<ExecutionState, string> = { scheduled: "Programada", active: "En curso", closed: "Terminada" };
const CLASE_ESTADO: Record<ExecutionState, string> = { scheduled: "etiqueta", active: "etiqueta ok-et", closed: "etiqueta aviso-et" };
const fecha = (iso: string) => new Date(iso).toLocaleString("es-CL", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

/** Valor de un `<input type="datetime-local">` (hora local) a partir de una fecha. */
const aCampo = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const aIso = (campo: string) => new Date(campo).toISOString();

/** Link de acceso de un invitado: el portal del postulante con su token. */
export function linkDe(token: string): string {
  const url = new URL(POSTULANTE_URL);
  url.searchParams.set("token", token);
  return url.toString();
}


function Estado({ estado }: { estado: ExecutionState }) { return <span className={`${CLASE_ESTADO[estado]} etiqueta-grande`}>{ESTADO[estado]}</span>; }

// ---------------------------------------------------------------- lista

const FILTROS: [ExecutionState | "", string][] = [["", "Todas"], ["scheduled", "Programadas"], ["active", "En curso"], ["closed", "Terminadas"]];

export function ListaEjecuciones({ alAbrir, alDatos, deEvaluacion = null, alQuitarFiltro }: { alAbrir: (id: string) => void; alDatos: (id: string) => void; deEvaluacion?: { id: string; nombre: string } | null; alQuitarFiltro?: () => void }) {
  const [estado, setEstado] = useState<ExecutionState | "">("");
  const [lista, setLista] = useState<ExecutionSummary[] | null>(null);
  const [error, setError] = useState("");
  const nueva = useVigencia();
  const cargar = useCallback(() => {
    const vigente = nueva();
    api<ExecutionSummary[]>("docente", `${BUILDER_URL}/executions${consulta({ state: estado, evaluation_id: deEvaluacion?.id })}`)
      .then((r) => { if (vigente()) { setLista(r); setError(""); } })
      .catch((e) => { if (vigente()) setError(e.message); });
  }, [estado, deEvaluacion, nueva]);
  useEffect(() => { setLista(null); cargar(); }, [cargar]);

  return (
    <section>
      <h2 className="mb-5">Ejecuciones</h2>
      <p className="suave">Una ejecución es una tanda de una evaluación, con sus fechas y sus invitados. Se crea con el botón ▶ de la lista de evaluaciones.</p>
      {deEvaluacion && (
        <p className="aviso-filtro">Ejecuciones de <strong>{deEvaluacion.nombre}</strong>
          <button type="button" className="icono-btn" aria-label="Ver todas las ejecuciones" title="Ver todas" onClick={alQuitarFiltro}><Icono nombre="cerrar" /></button></p>
      )}
      <div className="acciones">
        {FILTROS.map(([e, texto]) => <button key={e} className={estado === e ? "activa" : ""} aria-pressed={estado === e} onClick={() => setEstado(e)}>{texto}</button>)}
      </div>
      {lista === null ? (error ? <ErrorCarga mensaje={error} alReintentar={() => { setError(""); cargar(); }} /> : <p className="suave">Cargando…</p>) : lista.length === 0 ? (
        <p className="suave">No hay ejecuciones{estado ? ` ${ESTADO[estado].toLowerCase()}s` : ""}.</p>
      ) : (
        <ul className="lista-eval">
          <li className="fila-evaluacion fila-ejecucion cabecera-eval" aria-hidden="true">
            <span>Ejecución</span><span>Estado</span><span>Inicio</span><span>Cierre</span><span>Invitados</span><span />
          </li>
          {lista.map((x) => (
            <li key={x.id} className="fila-evaluacion fila-ejecucion">
              <span className="fila-evaluacion-nombre"><strong>{x.name}</strong><span className="suave bloque">{x.evaluation_name}</span></span>
              <span><Estado estado={x.state} /></span>
              <span>{fecha(x.starts_at)}</span>
              <span>{fecha(x.ends_at)}</span>
              <span>{x.invitees_count}</span>
              <div className="acciones">
                <button className="icono-btn accion-datos" aria-label={`Ver los datos de ${x.name}`} title="Datos: entregadas, por revisar y tiempos" onClick={() => alDatos(x.id)}><Icono nombre="datos" /></button>
                <button className="icono-btn accion-ver" aria-label={`Ver ${x.name}`} title="Ver" onClick={() => alAbrir(x.id)}><Icono nombre="ojo" /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- crear

interface CrearProps { evaluationId: string; alCreada: (x: ExecutionDetail, links: InviteeWithToken[]) => void; alCancelar: () => void }

export function FormularioEjecucion({ evaluationId, alCreada, alCancelar }: CrearProps) {
  const [evaluacion, setEvaluacion] = useState<EvaluationDetail | null>(null);
  const [nombre, setNombre] = useState("");
  const [inicio, setInicio] = useState(() => { const d = new Date(Date.now() + 3600000); d.setMinutes(0, 0, 0); return aCampo(d); });
  const [cierre, setCierre] = useState(() => { const d = new Date(Date.now() + 7 * 86400000); d.setMinutes(0, 0, 0); return aCampo(d); });
  const [duracion, setDuracion] = useState<number | null>(null);
  const [invitados, setInvitados] = useState<string[]>([]);
  const [desordenar, setDesordenar] = useState(false);
  const [maxSalidas, setMaxSalidas] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api<EvaluationDetail>("docente", `${BUILDER_URL}/evaluations/${evaluationId}`).then((d) => {
      setEvaluacion(d); setDuracion(d.recommended_minutes); setNombre(`${d.name} · ${new Date().toLocaleDateString("es-CL")}`);
    }).catch((e) => setError(e.message));
  }, [evaluationId]);

  const menor = evaluacion !== null && duracion !== null && duracion < evaluacion.recommended_minutes;
  const correos = invitados;
  const crear = async () => {
    setOcupado(true); setError("");
    try {
      const x = await api<ExecutionDetail>("docente", `${BUILDER_URL}/evaluations/${evaluationId}/executions`, {
        method: "POST", body: { name: nombre, starts_at: aIso(inicio), ends_at: aIso(cierre), duration_minutes: duracion,
        shuffle_options: desordenar, max_focus_losses: maxSalidas } });
      let links: InviteeWithToken[] = [];
      if (correos.length > 0) {
        const r = await api<{ created: InviteeWithToken[] }>("docente", `${BUILDER_URL}/executions/${x.id}/invitees`, { method: "POST", body: { emails: correos } });
        links = r.created;
      }
      alCreada(x, links);
    } catch (e) { setError((e as Error).message); setOcupado(false); }
  };

  return (
    <section className="nueva-ejecucion">
      <div className="acciones entre">
        <h2 className="m-0">Nueva ejecución</h2>
        <button onClick={alCancelar}><Icono nombre="volver" /> Cancelar</button>
      </div>
      {evaluacion && <p className="suave">De la evaluación <strong>{evaluacion.name}</strong> ({evaluacion.items.length} ítems). Al crear la primera ejecución, la evaluación ya no se podrá modificar.</p>}
      <div className="panel formulario ancho-total">
        <label>Nombre de la ejecución
          <input value={nombre} maxLength={100} onChange={(e) => setNombre(e.target.value)} />
        </label>
        <div className="acciones">
          <SelectorFecha etiqueta="Inicio" valor={inicio} alCambiar={setInicio} />
          <SelectorFecha etiqueta="Cierre" valor={cierre} alCambiar={setCierre} />
        </div>
        <span className="formulario-campo">Duración (min)
          <Contador etiqueta="Duración" valor={duracion} alCambiar={setDuracion}
                    placeholder={evaluacion ? `${evaluacion.recommended_minutes} (recomendada)` : ""} />
        </span>
        {menor && <p className="aviso m-0">⚠ La duración es menor que la suma de los ítems ({evaluacion!.recommended_minutes} min). Se puede dejar así.</p>}
        <ReglasDeRendicion desordenar={desordenar} alDesordenar={setDesordenar} maxSalidas={maxSalidas} alMaxSalidas={setMaxSalidas} />
        <div className="formulario-campo">
          <span><strong>Invitados</strong> <span className="suave">(opcional; también se pueden agregar después)</span></span>
          <ListaCorreos lista={invitados} alCambiar={setInvitados} />
        </div>
        {error && <p className="error m-0">{error}</p>}
        <div className="acciones fin">
          <button onClick={alCancelar}>Cancelar</button>
          <button className="primario" disabled={ocupado || !nombre.trim() || !inicio || !cierre || !duracion} onClick={crear}>{ocupado ? "Creando…" : "Crear ejecución"}</button>
        </div>
      </div>
    </section>
  );
}

function ReglasDeRendicion({ desordenar, alDesordenar, maxSalidas, alMaxSalidas, deshabilitado = false }: {
  desordenar: boolean; alDesordenar: (v: boolean) => void; maxSalidas: number | null; alMaxSalidas: (v: number | null) => void; deshabilitado?: boolean;
}) {
  return (
    <>
      <span className="formulario-campo">Máximo de salidas de la pestaña
        <Contador etiqueta="Máximo de salidas de la pestaña" valor={maxSalidas} alCambiar={alMaxSalidas} deshabilitado={deshabilitado} placeholder="sin máximo" />
        <span className="suave">Las salidas siempre se registran. Con un máximo, al llegar a él la evaluación se entrega sola.</span>
      </span>
    </>
  );
}

// ---------------------------------------------------------------- detalle

function copiar(texto: string) { navigator.clipboard?.writeText(texto).catch(() => {}); }

interface DetalleProps {
  id: string; linksIniciales: InviteeWithToken[]; alVolver: () => void;
  alRevisar: (sessionId: string) => void; alReporte: (sessionId: string) => void; alComparar: (evaluationId: string) => void;
  alAbrir: (id: string, links: InviteeWithToken[]) => void; alDatos: () => void;
}

export function DetalleEjecucion({ id, linksIniciales, alVolver, alRevisar, alReporte, alComparar, alAbrir, alDatos }: DetalleProps) {
  const [repetir, setRepetir] = useState<FilaInvitado | null>(null);
  const [confirmar, dialogoConfirmar] = useConfirmar();
  const [x, setX] = useState<ExecutionDetail | null>(null);
  const [links, setLinks] = useState<Record<string, InviteeWithToken>>(Object.fromEntries(linksIniciales.map((l) => [l.id, l])));
  const [reprogramar, setReprogramar] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");

  const cargar = useCallback(() => {
    api<ExecutionDetail>("docente", `${BUILDER_URL}/executions/${id}`).then(setX).catch((e) => setError(e.message));
  }, [id]);
  useEffect(cargar, [cargar]);

  const guardarLinks = (lista: InviteeWithToken[]) => setLinks((prev) => ({ ...prev, ...Object.fromEntries(lista.map((l) => [l.id, l])) }));
  /** Cada invitado nuevo recibe su token en el acto: el link aparece de inmediato en «Links de acceso». */
  const invitar = async (correos: string[]): Promise<string | void> => {
    setError(""); setAviso("");
    try {
      const r = await api<{ created: InviteeWithToken[]; skipped: string[] }>("docente", `${BUILDER_URL}/executions/${id}/invitees`, { method: "POST", body: { emails: correos } });
      guardarLinks(r.created);
      setAviso(`${r.created.length} invitado${r.created.length === 1 ? "" : "s"} con token e invitación enviada (simulada)${r.skipped.length ? ` (ya estaban: ${r.skipped.join(", ")})` : ""}.`);
      cargar();
    } catch (e) { return (e as Error).message; }
  };
  const nuevoToken = async (inviteeId: string) => {
    try { guardarLinks([await api<InviteeWithToken>("docente", `${BUILDER_URL}/executions/${id}/invitees/${inviteeId}/token`, { method: "POST", body: {} })]); setAviso("Token nuevo generado: el anterior dejó de servir."); }
    catch (e) { setError((e as Error).message); }
  };
  const quitar = async (inviteeId: string, correo: string) => {
    if (!await confirmar(`¿Quitar a ${correo}?`)) return;
    try { await api("docente", `${BUILDER_URL}/executions/${id}/invitees/${inviteeId}`, { method: "DELETE" }); cargar(); }
    catch (e) { setError((e as Error).message); }
  };
  const terminar = async () => {
    if (!await confirmar("¿Terminar la ejecución ahora? Nadie más podrá rendirla.")) return;
    try { await api("docente", `${BUILDER_URL}/executions/${id}/finish`, { method: "POST", body: {} }); cargar(); }
    catch (e) { setError((e as Error).message); }
  };
  const eliminar = async () => {
    if (!await confirmar("¿Eliminar la ejecución y sus invitados?")) return;
    try { await api("docente", `${BUILDER_URL}/executions/${id}`, { method: "DELETE" }); alVolver(); }
    catch (e) { setError((e as Error).message); }
  };

  if (!x) return error ? <ErrorCarga mensaje={error} alReintentar={() => { setError(""); cargar(); }} /> : <p className="suave">Cargando…</p>;
  const conLink = x.invitees.filter((i) => links[i.id]);
  return (
    <section>
      {dialogoConfirmar}
      <div className="acciones entre">
        <h2 className="m-0">{x.name} <Estado estado={x.state} /></h2>
        <button onClick={alVolver}><Icono nombre="volver" /> Ejecuciones</button>
      </div>
      <div className="panel mt-6">
        <p className="m-0"><strong>{x.evaluation_name}</strong> · {x.duration_minutes} min</p>
        <p className="mt-3 mb-0">Inicio: <strong>{fecha(x.starts_at)}</strong> · Cierre: <strong>{fecha(x.ends_at)}</strong></p>
        <div className="acciones mt-4">
          <button onClick={alDatos}><Icono nombre="datos" /> Datos de la ejecución</button>
          {x.state !== "closed" && <button onClick={() => setReprogramar(true)}><Icono nombre="editar" /> Reprogramar</button>}
          {x.state === "active" && <button className="peligro" onClick={terminar}>Terminar ahora</button>}
          {x.state === "scheduled" && <button className="peligro" onClick={eliminar}>Eliminar</button>}
        </div>
      </div>

      {conLink.length > 0 && (
        <div className="panel aviso mt-6">
          <strong>Invitaciones</strong>
          <p className="suave m-0">Cada invitado tiene su token único, que va en el link del correo. El link se muestra una sola vez, porque la plataforma guarda solo un resumen del token; después puedes generar uno nuevo por invitado.</p>
          <ul className="correos-enviados">
            {conLink.map((i) => {
              const inv = links[i.id].invitation;
              return (
                <li key={i.id}>
                  <details>
                    <summary>
                      <strong>{i.email}</strong>{" "}
                      {inv?.sent ? <span className="etiqueta ok-et">correo enviado</span>
                        : inv?.error ? <span className="etiqueta aviso-et" title={inv.error}>no se pudo enviar</span>
                        : <span className="etiqueta" title="Sin servicio de correo configurado (SMTP_HOST): el mensaje se arma pero no sale">envío simulado</span>}
                    </summary>
                    {inv?.error && <p className="error m-0">{inv.error}</p>}
                    {inv ? <iframe className="correo-simulado" title={`Correo para ${i.email}`} sandbox="allow-same-origin" srcDoc={inv.html} /> : <pre className="correo-simulado">{linkDe(links[i.id].token)}</pre>}
                  </details>
                </li>
              );
            })}
          </ul>
          <div className="acciones mt-4">
            <button onClick={() => { copiar(conLink.map((i) => `${i.email}\t${linkDe(links[i.id].token)}`).join("\n")); setAviso("Links copiados."); }}><Icono nombre="enlace" /> Copiar todos los links</button>
          </div>
        </div>
      )}

      <div className="panel mt-6">
        <InvitadosYResultados executionId={x.id} estado={x.state} version={x.invitees.length}
          links={Object.fromEntries(Object.values(links).map((l) => [l.id, linkDe(l.token)]))}
          alRevisar={alRevisar} alReporte={alReporte} alComparar={alComparar} alRepetir={setRepetir}
          acciones={(f) => (
            <>
              {links[f.invitee_id] && <button className="icono-btn" aria-label={`Copiar el link de ${f.email}`} title="Copiar el link" onClick={() => { copiar(linkDe(links[f.invitee_id].token)); setAviso("Link copiado."); }}><Icono nombre="enlace" /></button>}
              {x.state !== "closed" && (f.status === "not_started" || f.status === "in_progress") && <button onClick={() => nuevoToken(f.invitee_id)} title="Genera un token nuevo; el anterior deja de servir">Token nuevo</button>}
              {x.state === "scheduled" && <button className="icono-btn peligro" aria-label={`Quitar a ${f.email}`} title="Quitar" onClick={() => quitar(f.invitee_id, f.email)}><Icono nombre="descartar" /></button>}
            </>
          )} />
        {x.state !== "closed" && (
          <div className="formulario ancho-total mt-4">
            <span><strong>Agregar invitados</strong></span>
            <ListaCorreos alAgregar={invitar} existentes={x.invitees.map((i) => i.email)} />
          </div>
        )}
      </div>
      {aviso && <p className="ok">{aviso}</p>}
      {error && <p className="error">{error}</p>}
      {repetir && <Repetir executionId={x.id} f={repetir} alCerrar={() => setRepetir(null)} alCreada={(nueva, link) => alAbrir(nueva, [link])} />}
      {reprogramar && <Reprogramar x={x} alCerrar={() => setReprogramar(false)} alGuardar={() => { setReprogramar(false); cargar(); }} />}
    </section>
  );
}

function Reprogramar({ x, alCerrar, alGuardar }: { x: ExecutionDetail; alCerrar: () => void; alGuardar: () => void }) {
  const enCurso = x.state === "active"; // una ejecución en curso conserva su inicio y su duración
  const [nombre, setNombre] = useState(x.name);
  const [inicio, setInicio] = useState(aCampo(new Date(x.starts_at)));
  const [cierre, setCierre] = useState(aCampo(new Date(x.ends_at)));
  const [duracion, setDuracion] = useState<number | null>(x.duration_minutes);
  const [desordenar, setDesordenar] = useState(x.shuffle_options);
  const [maxSalidas, setMaxSalidas] = useState<number | null>(x.max_focus_losses);
  const [error, setError] = useState("");
  const guardar = async () => {
    try {
      await api("docente", `${BUILDER_URL}/executions/${x.id}`, { method: "PATCH", body: {
        name: nombre, ends_at: aIso(cierre), ...(enCurso ? {} : { starts_at: aIso(inicio), duration_minutes: duracion, shuffle_options: desordenar, max_focus_losses: maxSalidas }) } });
      alGuardar();
    } catch (e) { setError((e as Error).message); }
  };
  return (
    <Ventana titulo="Reprogramar la ejecución" alCerrar={alCerrar}>
      <div className="formulario ancho-total">
        <label>Nombre<input value={nombre} maxLength={100} onChange={(e) => setNombre(e.target.value)} /></label>
        <SelectorFecha etiqueta="Inicio" valor={inicio} deshabilitado={enCurso} alCambiar={setInicio} />
        <SelectorFecha etiqueta="Cierre" valor={cierre} alCambiar={setCierre} />
        <span className="formulario-campo">Duración (min)<Contador etiqueta="Duración" valor={duracion} deshabilitado={enCurso} alCambiar={setDuracion} /></span>
        <ReglasDeRendicion desordenar={desordenar} alDesordenar={setDesordenar} maxSalidas={maxSalidas} alMaxSalidas={setMaxSalidas} deshabilitado={enCurso} />
        {enCurso && <p className="suave m-0">La ejecución ya comenzó: solo se puede cambiar su nombre y su cierre.</p>}
        {error && <p className="error m-0">{error}</p>}
        <div className="acciones fin">
          <button onClick={alCerrar}>Cancelar</button>
          <button className="primario" disabled={!nombre.trim() || !cierre || !duracion} onClick={guardar}>Guardar</button>
        </div>
      </div>
    </Ventana>
  );
}


/** HU-34: nueva ejecución solo para una persona (por ejemplo, si tuvo un problema), con las mismas reglas. */
function Repetir({ executionId, f, alCerrar, alCreada }: { executionId: string; f: FilaInvitado; alCerrar: () => void; alCreada: (id: string, link: InviteeWithToken) => void }) {
  const [cierre, setCierre] = useState(() => aCampo(new Date(Date.now() + 2 * 86400000)));
  const [error, setError] = useState("");
  const crear = async () => {
    try {
      const r = await api<{ execution: ExecutionDetail; invitee: InviteeWithToken }>("docente", `${BUILDER_URL}/executions/${executionId}/invitees/${f.invitee_id}/rerun`,
        { method: "POST", body: { ends_at: aIso(cierre) } });
      alCreada(r.execution.id, r.invitee);
    } catch (e) { setError((e as Error).message); }
  };
  return (
    <Ventana titulo={`Nueva ejecución para ${f.email}`} alCerrar={alCerrar}>
      <div className="formulario ancho-total">
        <p className="suave m-0">Parte ahora, con la misma duración y reglas. Los resultados anteriores se conservan.</p>
        <SelectorFecha etiqueta="Cierre" valor={cierre} alCambiar={setCierre} />
        {error && <p className="error m-0">{error}</p>}
        <div className="acciones fin"><button onClick={alCerrar}>Cancelar</button><button className="primario" disabled={!cierre} onClick={crear}>Crear</button></div>
      </div>
    </Ventana>
  );
}
