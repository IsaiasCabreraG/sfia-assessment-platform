"use client";

// Invitados de una ejecución con su estado y puntaje (HU-22-2), y las acciones sobre cada uno: revisar, reporte y repetir (HU-34).
import { useCallback, useEffect, useState } from "react";
import { api } from "../shared/api";
import { SCORING_URL } from "../shared/config";
import { Icono } from "../shared/Estrellas";
import { descargarCsv, ESTADO_INVITADO, type FilaInvitado, type ResultadosEjecucion } from "./tiposResultados";

interface Props {
  executionId: string;
  estado: string;
  /** Cambia cuando se agregan o quitan invitados, para volver a cargar. */
  version: number;
  links: Record<string, string>;
  acciones: (f: FilaInvitado) => React.ReactNode;
  alRevisar: (sessionId: string) => void;
  alReporte: (sessionId: string) => void;
  alRepetir: (f: FilaInvitado) => void;
  alComparar: (evaluationId: string) => void;
}

export function InvitadosYResultados({ executionId, estado, version, links, acciones, alRevisar, alReporte, alRepetir, alComparar }: Props) {
  const [r, setR] = useState<ResultadosEjecucion | null>(null);
  const [error, setError] = useState("");
  const cargar = useCallback(() => {
    api<ResultadosEjecucion>("docente", `${SCORING_URL}/executions/${executionId}/results`)
      .then((x) => { setR(x); setError(""); }).catch((e) => setError(e.message));
  }, [executionId]);
  useEffect(cargar, [cargar, version, estado]);
  useEffect(() => { // mientras la ejecución está en curso, el estado de los invitados se actualiza solo
    if (estado !== "active") return;
    const t = window.setInterval(cargar, 10000);
    return () => window.clearInterval(t);
  }, [estado, cargar]);

  if (!r) return error ? <p className="error">{error} <button onClick={cargar}>Reintentar</button></p> : <p className="suave">Cargando resultados…</p>;
  const entregadas = r.invitees.filter((i) => i.status === "completed");
  const promedio = entregadas.length ? Math.round(entregadas.reduce((n, i) => n + (i.result?.score ?? 0), 0) / entregadas.length) : null;
  const exportar = () => descargarCsv(`${r.execution.evaluation_name} - ${r.execution.name}`, [
    ["Correo", "Nombre", "Estado", "Puntaje (%)", "Ítems por corregir", "Respondidas", "Ítems", "Salidas de la pestaña"],
    ...r.invitees.map((i) => [i.email, i.participant_name, ESTADO_INVITADO[i.status], i.result?.score ?? null, i.result?.pending ?? null,
      i.result?.answered ?? null, i.result?.items ?? null, i.session_id ? i.focus_losses : null])]);

  return (
    <>
      <div className="acciones entre">
        <h3 className="m-0">Invitados y resultados ({r.invitees.length})</h3>
        <span className="acciones m-0">
          <button onClick={() => alComparar(r.execution.evaluation_id)}>Comparar ejecuciones</button>
          <button onClick={exportar} disabled={r.invitees.length === 0}>Exportar CSV</button>
        </span>
      </div>
      <p className="suave">{entregadas.length} de {r.invitees.length} entregada{entregadas.length === 1 ? "" : "s"}{promedio !== null && ` · promedio ${promedio} %`}</p>
      {r.invitees.length === 0 ? <p className="suave">Todavía no hay invitados.</p> : (
        <div className="tabla-scroll">
          <table className="tabla-resultados">
            <thead><tr><th>Invitado</th><th>Estado</th><th>Respondidas</th><th>Puntaje</th><th>Salidas</th><th><span className="solo-lector">Acciones</span></th></tr></thead>
            <tbody>
              {r.invitees.map((i) => (
                <tr key={i.invitee_id}>
                  <td><strong>{i.participant_name ?? i.email}</strong>{i.participant_name && <span className="suave bloque">{i.email}</span>}
                    {links[i.invitee_id] && <span className="suave bloque enlace-token">{links[i.invitee_id]}</span>}</td>
                  <td><span className={i.status === "completed" ? "etiqueta ok-et" : i.status === "in_progress" ? "etiqueta puntuado" : "etiqueta"}>{ESTADO_INVITADO[i.status]}</span>
                    {i.finish_reason === "timeout" && <span className="suave bloque">por tiempo</span>}
                    {i.finish_reason === "focus" && <span className="suave bloque">por salidas</span>}</td>
                  <td>{i.result ? `${i.result.answered} / ${i.result.items}` : "—"}</td>
                  <td>{i.result?.score != null ? <><strong>{i.result.score} %</strong>{!!i.result.pending && <span className="suave bloque">provisional: {i.result.pending} por corregir</span>}</> : "—"}</td>
                  <td>{i.session_id ? i.focus_losses : "—"}</td>
                  <td>
                    <span className="acciones m-0 fin">
                      {i.session_id && i.status !== "in_progress" && <>
                        <button className="primario" onClick={() => alRevisar(i.session_id!)}>Revisar</button>
                        <button onClick={() => alReporte(i.session_id!)}>Reporte</button>
                      </>}
                      {i.status !== "not_started" && i.status !== "in_progress" && <button onClick={() => alRepetir(i)} title="Nueva ejecución solo para esta persona">Repetir</button>}
                      {i.status === "not_started" && estado === "closed" && <button onClick={() => alRepetir(i)} title="Nueva ejecución solo para esta persona"><Icono nombre="play" /> Nueva ejecución</button>}
                      {acciones(i)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </>
  );
}
