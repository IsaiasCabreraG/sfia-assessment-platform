"use client";

// Reporte de una persona (HU-24): puntaje, desglose por skill con brechas, proceso (tiempo, cambios, salidas) y percentiles.
// Y la comparación de las ejecuciones de una evaluación (HU-32).
import { useEffect, useState } from "react";
import { api } from "../shared/api";
import { ANALYTICS_URL } from "../shared/config";
import { NOMBRE_TIPO } from "../shared/tipos";
import { duracion, puntos, type Comparacion as DatosComparacion, type Percentil, type ReporteSesion } from "./tiposResultados";
import { Icono } from "../shared/Estrellas";

/** Radar de porcentajes por skill (necesita 3 o más ejes). */
function Radar({ datos }: { datos: { etiqueta: string; valor: number }[] }) {
  const n = datos.length;
  const punto = (k: number, v: number) => {
    const a = (2 * Math.PI * k) / n - Math.PI / 2;
    return [60 + Math.cos(a) * v * 0.4, 52 + Math.sin(a) * v * 0.4] as const;
  };
  const poligono = (v: (k: number) => number) => datos.map((_, k) => punto(k, v(k)).join(",")).join(" ");
  return (
    <svg viewBox="0 0 120 82" className="radar" role="img" aria-label={`Puntaje por skill: ${datos.map((d) => `${d.etiqueta} ${d.valor} %`).join(", ")}`}>
      {[25, 50, 75, 100].map((v) => <polygon key={v} points={poligono(() => v)} fill="none" stroke="#d5d9e0" strokeWidth=".4" />)}
      <polygon points={poligono((k) => datos[k].valor)} fill="#1f5fbf" fillOpacity=".25" stroke="#1f5fbf" strokeWidth=".9" />
      {datos.map((d, k) => {
        const [x, y] = punto(k, 118);
        return <text key={d.etiqueta} x={x} y={y + 1.5} textAnchor="middle" fontSize="4.6">{d.etiqueta}</text>;
      })}
    </svg>
  );
}

const frase = (p: Percentil | null) => (p ? `Percentil ${p.percentile} (grupo de ${p.group_size})` : "—");

export function Reporte({ sessionId, alVolver }: { sessionId: string; alVolver: () => void }) {
  const [r, setR] = useState<ReporteSesion | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<ReporteSesion>("docente", `${ANALYTICS_URL}/analytics/session/${sessionId}`).then(setR).catch((e) => setError(e.message));
  }, [sessionId]);
  if (!r) return <><button onClick={alVolver}><Icono nombre="volver" /> Volver</button>{error ? <p className="error">{error}</p> : <p className="suave">Cargando…</p>}</>;
  return (
    <section className="reporte">
      <div className="acciones entre">
        <h2 className="m-0">Reporte de {r.session.participant_name}</h2>
        <span className="acciones m-0 no-imprimir"><button onClick={() => window.print()}>Imprimir o guardar PDF</button><button onClick={alVolver}><Icono nombre="volver" /> Volver</button></span>
      </div>
      <p className="suave">{r.evaluation_name} · {r.execution_name} · {r.session.email}</p>
      <div className="panel puntaje-total">
        <span className="puntaje-grande">{r.total.score} %</span>
        <span>{r.total.pending ? `Provisional: ${r.total.pending} ítem(s) por corregir.` : `${r.total.answered} de ${r.total.items} respondidas.`}</span>
        <span>En esta ejecución: <strong>{frase(r.benchmark.execution)}</strong><br />En la evaluación: <strong>{frase(r.benchmark.evaluation)}</strong></span>
      </div>
      <div className="panel mt-6">
        <h3 className="mb-5">Por skill SFIA</h3>
        {r.skills.length >= 3 && <Radar datos={r.skills.map((s) => ({ etiqueta: s.code, valor: s.score }))} />}
        <ul className="barras-skill">
          {r.skills.map((s) => (
            <li key={s.code}>
              <span><strong>{s.code}</strong> {s.name} <span className="suave">· {s.levels.length === 1 ? "nivel" : "niveles"} {s.levels.join(", ")} · {s.items} ítem{s.items === 1 ? "" : "s"}</span></span>
              <span className="barra-fondo"><span className={s.gap ? "barra-valor brecha" : "barra-valor"} style={{ width: `${s.score}%` }} /></span>
              <span><strong>{s.score} %</strong>{s.gap && <span className="etiqueta aviso-et">brecha</span>}{s.pending > 0 && <span className="suave"> ({s.pending} por corregir)</span>}</span>
            </li>
          ))}
        </ul>
        <p className="suave mb-0">Brecha: skill bajo {r.gap_threshold} %.</p>
      </div>
      <div className="panel mt-6">
        <h3 className="mb-5">Proceso</h3>
        <p>Duración total <strong>{duracion(r.process.total_ms)}</strong> · respuestas cambiadas <strong>{r.process.changes}</strong> · salidas de la pestaña <strong>{r.process.focus_losses}</strong>
          {r.process.focus_losses > 0 && ` (${duracion(r.process.away_ms)} fuera)`}</p>
        <div className="tabla-scroll">
          <table className="tabla-resultados">
            <thead><tr><th>#</th><th>Tipo</th><th>Skill</th><th>Tiempo usado</th><th>Estimado</th><th>Cambios</th><th>Puntaje</th></tr></thead>
            <tbody>
              {r.process.items.map((i) => (
                <tr key={i.position}><td>{i.position}</td><td>{NOMBRE_TIPO[i.type]}</td><td>{i.skill_code}</td><td>{duracion(i.time_spent_ms)}</td>
                  <td>{i.estimated_minutes} min</td><td>{i.changes}</td><td>{puntos(i.score)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export function Comparacion({ evaluationId, alAbrir, alVolver }: { evaluationId: string; alAbrir: (id: string) => void; alVolver: () => void }) {
  const [c, setC] = useState<DatosComparacion | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<DatosComparacion>("docente", `${ANALYTICS_URL}/analytics/evaluation/${evaluationId}`).then(setC).catch((e) => setError(e.message));
  }, [evaluationId]);
  const dia = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" });
  const pct = (v: number | null) => (v === null ? "—" : `${v} %`);
  return (
    <section>
      <div className="acciones entre"><h2 className="m-0">Comparar ejecuciones{c && `: ${c.evaluation.name}`}</h2><button onClick={alVolver}><Icono nombre="volver" /> Volver</button></div>
      {error && <p className="error">{error}</p>}
      {!c ? !error && <p className="suave">Cargando…</p> : (
        <div className="panel tabla-scroll">
          <table className="tabla-resultados">
            <thead><tr><th>Ejecución</th><th>Inicio</th><th>Invitados</th><th>Comenzaron</th><th>Entregaron</th><th>Por corregir</th><th>Promedio</th><th>Mínimo</th><th>Máximo</th></tr></thead>
            <tbody>
              {c.executions.map((x) => (
                <tr key={x.id}>
                  <td><button className="enlace" onClick={() => alAbrir(x.id)}>{x.name}</button></td><td>{dia(x.starts_at)}</td><td>{x.invited}</td>
                  <td>{x.started}</td><td>{x.completed}</td><td>{x.pending}</td><td><strong>{pct(x.average)}</strong></td><td>{pct(x.min)}</td><td>{pct(x.max)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="suave mb-0">Los promedios son provisionales mientras haya personas con ítems por corregir.</p>
        </div>
      )}
    </section>
  );
}
