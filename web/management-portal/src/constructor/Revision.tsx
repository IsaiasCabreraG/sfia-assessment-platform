"use client";

// Revisión de una persona (HU-20, HU-22 y HU-23): las cerradas ya vienen corregidas; en las abiertas se pide la recomendación
// de la IA al abrir y el docente la acepta o la cambia. Se guardan la de la IA y la final.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../shared/api";
import { SCORING_URL } from "../shared/config";
import { ErrorCarga } from "../shared/EstadoCarga";
import { EtiquetasItem } from "../shared/EtiquetasItem";
import { duracion, puntos, type ItemRevision, type Revision as Datos } from "./tiposResultados";
import { Icono } from "../shared/Estrellas";
import { IconoTipo } from "../shared/IconoTipo";
import { NOMBRE_TIPO } from "../shared/tipos";

const CON_RUBRICA = ["open_question", "system_design", "debugging"];
const ESTADO_TEXTO = { revisada: "revisada", automatica: "corregida automáticamente", pendiente: "por corregir", vacia: "sin responder" };
const estadoDe = (i: ItemRevision): keyof typeof ESTADO_TEXTO => i.final_score !== null ? "revisada" : i.score !== null ? (i.response === null ? "vacia" : "automatica") : "pendiente";
const porAnalizar = (r: Datos) => r.items.some((i) => CON_RUBRICA.includes(i.type) && i.response !== null && i.ai_score === null);

export function Revision({ sessionId, alVolver, alReporte }: { sessionId: string; alVolver: () => void; alReporte: () => void }) {
  const [r, setR] = useState<Datos | null>(null);
  const [error, setError] = useState("");
  const [analizando, setAnalizando] = useState(false);
  const [activa, setActiva] = useState(1);
  const [fallas, setFallas] = useState<{ position: number; error: string }[]>([]);
  const pedido = useRef(false);
  const base = `${SCORING_URL}/sessions/${sessionId}`;
  // Los pedidos que devuelven la revisión salen de a uno: así una respuesta lenta no pisa a una más nueva.
  const cola = useRef<Promise<unknown>>(Promise.resolve());
  const enCola = useCallback(<T,>(f: () => Promise<T>): Promise<T> => {
    const p = cola.current.then(f, f);
    cola.current = p.catch(() => {});
    return p;
  }, []);
  const cargar = useCallback(() => enCola(() => api<Datos>("docente", `${base}/review`).then((d) => { setR(d); setError(""); return d; })), [base, enCola]);

  const recomendar = useCallback(async () => {
    setAnalizando(true); setFallas([]);
    try {
      const x = await api<{ failed: { position: number; error: string }[] }>("docente", `${base}/recommend`, { method: "POST", body: {} });
      setFallas(x.failed); await cargar();
    } catch (e) { setError((e as Error).message); }
    setAnalizando(false);
  }, [base, cargar]);

  useEffect(() => {
    cargar().then((d) => { if (!pedido.current && porAnalizar(d)) { pedido.current = true; recomendar(); } }).catch((e) => setError(e.message));
  }, [cargar, recomendar]);

  const enviar = async (url: string, method: string, body?: unknown) => {
    try { await enCola(() => api<Datos>("docente", url, { method, body }).then(setR)); setError(""); return true; }
    catch (e) { setError((e as Error).message); return false; }
  };

  const cantidad = r?.items.length ?? 0;
  useEffect(() => { // marca en el índice la pregunta que se está leyendo
    const anclas = Array.from(document.querySelectorAll<HTMLElement>(".pregunta-ancla"));
    if (anclas.length === 0) return;
    const obs = new IntersectionObserver((entradas) => {
      const visible = entradas.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (visible) setActiva(Number((visible.target as HTMLElement).dataset.posicion));
    }, { rootMargin: "0px 0px -60% 0px" });
    anclas.forEach((a) => obs.observe(a));
    return () => obs.disconnect();
  }, [cantidad]);

  if (!r) return error ? <ErrorCarga mensaje={error} alReintentar={() => { setError(""); cargar().catch((e) => setError(e.message)); }} /> : <p className="suave">Cargando…</p>;
  const sinDecidir = r.items.filter((i) => i.final_score === null && i.ai_score !== null).length;
  const salidas = r.focus_events.length;
  return (
    <section>
      <div className="acciones entre">
        <h2 className="m-0">Revisión de {r.session.participant_name}</h2>
        <span className="acciones m-0"><button onClick={alReporte}>Ver reporte</button><button onClick={alVolver}><Icono nombre="volver" /> Ejecución</button></span>
      </div>
      <p className="suave">{r.session.email} · {r.summary.answered} de {r.summary.items} respondidas
        {salidas > 0 && ` · ${salidas} salida${salidas === 1 ? "" : "s"} de la pestaña (${duracion(r.focus_events.reduce((n, e) => n + (e.away_ms ?? 0), 0))} fuera)`}</p>
      <div className="panel puntaje-total">
        <span className="puntaje-grande">{r.summary.score} %</span>
        <span>{r.summary.pending ? <>Provisional: quedan <strong>{r.summary.pending}</strong> por corregir.</> : "Corrección completa."}</span>
        {sinDecidir > 0 && <button className="primario" onClick={() => enviar(`${base}/accept`, "POST", {})}>Aceptar {sinDecidir} {sinDecidir === 1 ? "recomendación" : "recomendaciones"} de la IA</button>}
      </div>
      {analizando && <p className="aviso" role="status">La IA está analizando las respuestas abiertas. Puedes revisar mientras tanto.</p>}
      {fallas.length > 0 && (
        <p className="aviso">No se obtuvo recomendación para {fallas.map((f) => `la pregunta ${f.position} (${f.error})`).join("; ")}.
          {" "}<button onClick={recomendar}>Reintentar</button></p>
      )}
      {error && <p className="error">{error}</p>}
      <div className="revision-con-indice">
        <nav className="indice-preguntas" aria-label="Índice de preguntas">
          {r.items.map((i) => (
            <button key={i.position} type="button" className={`${estadoDe(i)}${activa === i.position ? " activa" : ""}`} aria-current={activa === i.position ? "true" : undefined}
                    title={`${i.position}. ${NOMBRE_TIPO[i.type]} · ${i.skill_code} · ${ESTADO_TEXTO[estadoDe(i)]}`}
                    onClick={() => document.getElementById(`pregunta-${i.position}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}>
              <span className="indice-num">{i.position}</span><IconoTipo tipo={i.type} decorativo />
            </button>
          ))}
        </nav>
        <div className="preguntas-revision">
          {r.items.map((i) => (
            <div key={`${i.position}-${i.final_score}-${i.ai_score}`} id={`pregunta-${i.position}`} data-posicion={i.position} className="pregunta-ancla">
              <ItemDeRevision i={i}
                              alGuardar={(body) => enviar(`${base}/items/${i.position}/score`, "PUT", body)}
                              alQuitar={() => enviar(`${base}/items/${i.position}/score`, "DELETE")} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

interface ItemProps { i: ItemRevision; alGuardar: (body: unknown) => Promise<boolean>; alQuitar: () => void }

function ItemDeRevision({ i, alGuardar, alQuitar }: ItemProps) {
  const rubrica = i.rubric ?? [];
  const inicial = (i.final_details ?? i.ai_details)?.criteria.map((c) => c.score) ?? rubrica.map(() => -1);
  const [niveles, setNiveles] = useState<number[]>(inicial);
  const [directo, setDirecto] = useState(i.final_score === null ? "" : String(Math.round(i.final_score * 100)));
  const [comentario, setComentario] = useState(i.comment ?? "");
  const conRubrica = rubrica.length > 0;
  const total = rubrica.reduce((n, c) => n + c.weight, 0);
  const calculado = conRubrica && niveles.every((n) => n >= 0) ? rubrica.reduce((n, c, k) => n + (c.weight * niveles[k]) / 3, 0) / total : null;
  const numero = Number(directo);
  const listo = conRubrica ? calculado !== null : directo !== "" && numero >= 0 && numero <= 100;
  const clave = estadoDe(i);
  const estado = { revisada: "Revisada", automatica: "Automática", pendiente: "Por corregir", vacia: "Sin responder" }[clave];
  const texto = i.response?.text ?? i.response?.code;

  return (
    <article className="panel item-revision">
      <header className="acciones entre">
        <strong className="titulo-pregunta">{i.position}. <EtiquetasItem tipo={i.type} skillCode={i.skill_code} skillName={i.skill_name} nivel={i.level} /></strong>
        <span className="acciones m-0">
          <span className="suave">{duracion(i.time_spent_ms)} de ~{i.estimated_minutes} min{i.changes > 0 && ` · ${i.changes} cambio${i.changes === 1 ? "" : "s"}`}</span>
          <span className={`etiqueta etiqueta-grande estado-${clave}`}>{estado}</span>
          <strong>{puntos(i.score)}</strong>
        </span>
      </header>
      <p className="pre-linea">{i.statement}</p>
      {i.scenario && <p>{i.scenario}</p>}
      {i.code && <pre>{i.code}</pre>}
      {i.options && (
        <ul className="opciones-revision">
          {i.options.map((o, k) => (
            <li key={o.id} className={o.is_correct ? "es-correcta" : i.response?.option_id === o.id ? "es-errada" : ""}>
              <strong>{String.fromCharCode(65 + k)}.</strong> {o.text}
              {o.is_correct && <span className="etiqueta ok-et">correcta</span>}
              {i.response?.option_id === o.id && <span className="etiqueta">eligió</span>}
            </li>
          ))}
        </ul>
      )}
      {i.correct_answer !== undefined && (
        <div className="verdadero-falso-revision">
          <p className="m-0">Respondió: <strong className={i.response === null ? "" : i.response.value === i.correct_answer ? "correcta" : "errada"}>{i.response === null ? "—" : i.response.value ? "Verdadero" : "Falso"}</strong></p>
          <p className="m-0">Respuesta correcta: <strong className="correcta">{i.correct_answer ? "Verdadero" : "Falso"}</strong></p>
        </div>
      )}
      {!i.options && i.correct_answer === undefined && (
        <div className="comparar">
          <div><h4>Respuesta</h4>{texto ? <pre>{texto}</pre> : <p className="suave">Sin responder.</p>}</div>
          <div><h4>Referencia</h4><pre>{i.reference_answer}</pre>{i.unit_tests && <><h4>Pruebas (no se ejecutan)</h4><pre>{i.unit_tests}</pre></>}</div>
        </div>
      )}
      {i.ai_details && (
        <div className="aviso recomendacion">
          <strong>Recomendación de la IA: {puntos(i.ai_score)}</strong> <span className="suave">({i.ai_model})</span>
          {i.ai_details.summary && <p className="m-0">{i.ai_details.summary}</p>}
          <ul>{i.ai_details.criteria.map((c) => <li key={c.name}><strong>{c.name}: {c.score}/3.</strong> {c.reason}</li>)}</ul>
        </div>
      )}
      <details open={(i.score === null && i.ai_score === null) || undefined}>
        <summary className="boton-puntuar"><Icono nombre="editar" /> {i.final_score === null ? "Puntuar" : "Cambiar el puntaje"}</summary>
        {conRubrica ? rubrica.map((c, k) => (
          <fieldset key={c.name} className="criterio-nivel">
            <legend>{c.name} <span className="suave">· peso {c.weight}</span></legend>
            <div className="niveles-rubrica">
              {c.levels.map((l) => (
                <label key={l.score} className={`nivel-opcion nivel-${l.score}${niveles[k] === l.score ? " elegido" : ""}`}>
                  <input type="radio" name={`p${i.position}-c${k}`} checked={niveles[k] === l.score} onChange={() => setNiveles(niveles.map((n, j) => (j === k ? l.score : n)))} />
                  <strong>{l.score}</strong><span>{l.descriptor}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )) : (
          <div className="puntaje-directo">
            <label className="corto-puntaje">Puntaje (0 a 100 %)
              <input type="number" min={0} max={100} value={directo} onChange={(e) => setDirecto(e.target.value)} />
            </label>
            <input type="range" min={0} max={100} step={5} aria-label="Deslizar el puntaje" value={directo === "" ? 0 : Math.min(100, Math.max(0, numero))} onChange={(e) => setDirecto(e.target.value)} />
            <div className="atajos-puntaje">
              {[0, 25, 50, 75, 100].map((n) => <button type="button" key={n} className={directo !== "" && numero === n ? "activa" : ""} aria-pressed={directo !== "" && numero === n} onClick={() => setDirecto(String(n))}>{n} %</button>)}
            </div>
          </div>
        )}
        <label className="campo-comentario">Comentario (opcional)
          <textarea rows={2} maxLength={1000} value={comentario} onChange={(e) => setComentario(e.target.value)} />
        </label>
        <div className="acciones">
          <button className="primario" disabled={!listo} onClick={() => alGuardar(conRubrica ? { criteria: niveles, comment: comentario } : { score: numero / 100, comment: comentario })}>
            Guardar puntaje{calculado !== null && ` (${puntos(calculado)})`}
          </button>
          {i.final_score !== null && <button onClick={alQuitar}>Quitar mi revisión</button>}
        </div>
      </details>
    </article>
  );
}
