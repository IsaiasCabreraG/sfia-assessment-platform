"use client";

// Datos de una ejecución: cuántos la comenzaron y entregaron, cuántos faltan por revisar y, por pregunta, el tiempo medio
// que se usó (frente al estimado) y el puntaje medio.
import { useEffect, useState } from "react";
import { api } from "../shared/api";
import { ANALYTICS_URL } from "../shared/config";
import { ErrorCarga } from "../shared/EstadoCarga";
import { Icono } from "../shared/Estrellas";
import { EtiquetasItem } from "../shared/EtiquetasItem";
import { duracion } from "./tiposResultados";

interface Datos {
  execution: { id: string; name: string; evaluation_name: string; state: string; duration_minutes: number };
  invited: number; started: number; in_progress: number; completed: number; to_review: number; items_to_review: number;
  average: number | null; min: number | null; max: number | null; average_total_ms: number | null;
  items: { position: number; type: string; skill_code: string; level: number; estimated_minutes: number; answered: number; average_time_ms: number | null; average_score: number | null }[];
}

function Dato({ valor, etiqueta, nota, destacado = false }: { valor: string | number; etiqueta: string; nota?: string; destacado?: boolean }) {
  return <div className={`dato-ejecucion${destacado ? " destacado" : ""}`}><strong>{valor}</strong><span>{etiqueta}</span>{nota && <span className="suave">{nota}</span>}</div>;
}

export function EstadisticasEjecucion({ executionId, alVolver, alVerInvitados }: { executionId: string; alVolver: () => void; alVerInvitados: () => void }) {
  const [d, setD] = useState<Datos | null>(null);
  const [error, setError] = useState("");
  const cargar = () => api<Datos>("docente", `${ANALYTICS_URL}/analytics/execution/${executionId}`).then((x) => { setD(x); setError(""); }).catch((e) => setError(e.message));
  useEffect(() => { cargar(); }, [executionId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!d) return error ? <ErrorCarga mensaje={error} alReintentar={cargar} /> : <p className="suave">Cargando…</p>;
  const mayor = Math.max(1, ...d.items.map((i) => Math.max(i.average_time_ms ?? 0, i.estimated_minutes * 60000)));
  return (
    <section>
      <div className="acciones entre">
        <h2 className="m-0">Datos de {d.execution.name}</h2>
        <button onClick={alVolver}><Icono nombre="volver" /> Ejecución</button>
      </div>
      <p className="suave">{d.execution.evaluation_name} · {d.execution.duration_minutes} min</p>

      <div className="datos-ejecucion">
        <Dato valor={d.invited} etiqueta="invitados" />
        <Dato valor={d.started} etiqueta="la comenzaron" nota={d.in_progress ? `${d.in_progress} rindiendo ahora` : undefined} />
        <Dato valor={d.completed} etiqueta="la entregaron" nota={d.invited ? `${Math.round((100 * d.completed) / d.invited)} % de los invitados` : undefined} />
        <Dato valor={d.to_review} etiqueta="faltan por revisar" destacado={d.to_review > 0}
              nota={d.to_review ? `${d.items_to_review} respuesta${d.items_to_review === 1 ? "" : "s"} sin puntaje` : "todo corregido"} />
        <Dato valor={d.average === null ? "—" : `${d.average} %`} etiqueta="puntaje medio" nota={d.min === null ? undefined : `de ${d.min} % a ${d.max} %`} />
        <Dato valor={d.average_total_ms === null ? "—" : duracion(d.average_total_ms)} etiqueta="tiempo medio total" nota={`de ${d.execution.duration_minutes} min`} />
      </div>
      {d.to_review > 0 && <p><button className="primario" onClick={alVerInvitados}>Ir a revisar</button></p>}

      <div className="panel mt-6">
        <h3 className="mb-5">Por pregunta <span className="suave">(solo quienes ya entregaron)</span></h3>
        {d.items.length === 0 ? <p className="suave">Todavía nadie entrega esta ejecución.</p> : (
          <div className="tabla-scroll">
            <table className="tabla-resultados">
              <thead><tr><th>#</th><th>Pregunta</th><th>Respondieron</th><th>Tiempo medio usado</th><th>Puntaje medio</th></tr></thead>
              <tbody>
                {d.items.map((i) => (
                  <tr key={i.position}>
                    <td>{i.position}</td>
                    <td><EtiquetasItem tipo={i.type} skillCode={i.skill_code} nivel={i.level} /></td>
                    <td>{i.answered} de {d.completed}</td>
                    <td className="celda-tiempo">
                      {i.average_time_ms === null ? "—" : <>
                        <span className="barra-fondo"><span className="barra-valor" style={{ width: `${(100 * i.average_time_ms) / mayor}%` }} />
                          <span className="marca-estimado" title={`Estimado: ${i.estimated_minutes} min`} style={{ left: `${(100 * i.estimated_minutes * 60000) / mayor}%` }} /></span>
                        <span>{duracion(i.average_time_ms)} <span className="suave">de ~{i.estimated_minutes} min</span></span></>}
                    </td>
                    <td>{i.average_score === null ? "—" : `${i.average_score} %`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
