"use client";

// Mis evaluaciones: activas y descartadas. De cada una se puede crear una ejecución («play»), continuar editándola, ver su
// resumen, duplicarla, guardarla como plantilla o descartarla (HU-11-14, HU-11-16). Con ejecuciones la evaluación se bloquea
// (HU-12-5) y se muestra cuántas tiene y cuántas están en curso (HU-33).
import { useConfirmar } from "../shared/useConfirmar";
import { useCallback, useEffect, useState } from "react";
import { api, consulta } from "../shared/api";
import { Icono } from "../shared/Estrellas";
import { BUILDER_URL } from "../shared/config";
import { ErrorCarga } from "../shared/EstadoCarga";
import type { EvaluationDetail, EvaluationSummary } from "../shared/types";
import { useVigencia } from "../shared/useVigencia";
import { DialogoPlantilla } from "./DialogoPlantilla";

type Estado = EvaluationSummary["status"];
const ESTADOS: [Estado, string][] = [["draft", "Activas"], ["discarded", "Descartadas"]];

/** «2 · 1 en curso»: cuántas ejecuciones tiene y cuántas están en curso. */
function ejecuciones(e: EvaluationSummary): string {
  const { total, active } = e.executions;
  if (total === 0) return "—";
  return active > 0 ? `${total} · ${active} en curso` : String(total);
}

interface Props { alAbrir: (id: string | null) => void; alEjecutar: (evaluationId: string) => void; alVerEjecuciones: (evaluationId: string, nombre: string) => void }

export function ListaEvaluaciones({ alAbrir, alEjecutar, alVerEjecuciones }: Props) {
  const [confirmar, dialogoConfirmar] = useConfirmar();
  const [estado, setEstado] = useState<Estado>("draft");
  const [lista, setLista] = useState<EvaluationSummary[] | null>(null);
  const [plantilla, setPlantilla] = useState<EvaluationDetail | null>(null);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const [resaltada, setResaltada] = useState<string | null>(null);

  const nueva = useVigencia();
  const cargar = useCallback(() => {
    const vigente = nueva();
    api<EvaluationSummary[]>("docente", `${BUILDER_URL}/evaluations${consulta({ status: estado })}`)
      .then((r) => { if (vigente()) { setLista(r); setError(""); } })
      .catch((e) => { if (vigente()) setError(e.message); });
  }, [estado, nueva]);
  useEffect(() => { setLista(null); cargar(); }, [cargar]);

  const duplicar = async (e: EvaluationSummary) => {
    try {
      const nueva = await api<{ id: string }>("docente", `${BUILDER_URL}/evaluations/${e.id}/duplicate`, { method: "POST", body: {} });
      if (estado !== "draft") setEstado("draft");
      cargar();
      setResaltada(nueva.id);  // la copia aparece en la lista y brilla un instante; no se abre
      setTimeout(() => setResaltada((r) => (r === nueva.id ? null : r)), 2800);
    } catch (err) { setError((err as Error).message); }
  };
  useEffect(() => {
    if (resaltada) document.getElementById(`evaluacion-${resaltada}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [resaltada, lista]);

  const descartar = async (e: EvaluationSummary) => {
    if (!await confirmar(`¿Descartar «${e.name}»? Dejará de aparecer entre las disponibles.`)) return;
    try {
      await api("docente", `${BUILDER_URL}/evaluations/${e.id}/discard`, { method: "POST", body: {} });
      cargar();
    } catch (err) { setError((err as Error).message); }
  };

  const guardarPlantilla = async (e: EvaluationSummary) => {
    try { setAviso(""); setPlantilla(await api<EvaluationDetail>("docente", `${BUILDER_URL}/evaluations/${e.id}`)); }
    catch (err) { setError((err as Error).message); }
  };

  return (
    <section>
      {dialogoConfirmar}
      <div className="acciones entre">
        <h2 className="m-0">Mis evaluaciones</h2>
        <button className="primario" onClick={() => alAbrir(null)}>+ Nueva evaluación</button>
      </div>
      <div className="acciones">
        {ESTADOS.map(([e, texto]) => (
          <button key={e} className={estado === e ? "activa" : ""} aria-pressed={estado === e} onClick={() => setEstado(e)}>{texto}</button>
        ))}
      </div>
      {aviso && <p className="ok">{aviso}</p>}
      {error && lista !== null && <p className="error">{error}</p>}
      {lista === null ? (error ? <ErrorCarga mensaje={error} alReintentar={() => { setError(""); cargar(); }} /> : <p className="suave">Cargando…</p>) : lista.length === 0 ? (
        <p className="suave">No hay evaluaciones {estado === "draft" ? "activas" : "descartadas"}.</p>
      ) : (
        <ul className="lista-eval">
          <li className="fila-evaluacion cabecera-eval" aria-hidden="true">
            <span>Evaluación</span><span>Skills</span><span>Ítems</span><span>Ejecuciones</span><span>Creada</span><span />
          </li>
          {lista.map((e) => (
            <li key={e.id} id={`evaluacion-${e.id}`} className={`fila-evaluacion ${resaltada === e.id ? "recien-creada" : ""}`}>
              <strong className="fila-evaluacion-nombre">{e.name}</strong>
              <span>{e.skills_count}</span>
              <span>{e.items_count}</span>
              <span>{ejecuciones(e)}</span>
              <span>{new Date(e.created_at).toLocaleDateString("es-CL")}</span>
              <div className="acciones">
                {e.status === "draft" && (
                  <button className="icono-btn accion-ejecutar" aria-label="Crear una ejecución" title={e.items_count === 0 ? "Agrega ítems para poder ejecutarla" : "Crear una ejecución"}
                          disabled={e.items_count === 0} onClick={() => alEjecutar(e.id)}><Icono nombre="play" /></button>
                )}
                <button className="icono-btn accion-ejecuciones" aria-label="Ver sus ejecuciones" title={e.executions.total === 0 ? "Todavía no tiene ejecuciones" : "Ver sus ejecuciones"}
                        disabled={e.executions.total === 0} onClick={() => alVerEjecuciones(e.id, e.name)}><Icono nombre="historial" /></button>
                <button className="icono-btn accion-ver" aria-label={e.status === "draft" && !e.locked ? "Editar" : "Ver"}
                        title={e.status === "draft" && !e.locked ? "Editar" : e.locked ? "Ver (tiene ejecuciones: no se puede modificar)" : "Ver"}
                        onClick={() => alAbrir(e.id)}><Icono nombre={e.status === "draft" && !e.locked ? "editar" : "ojo"} /></button>
                <button className="icono-btn accion-duplicar" aria-label="Duplicar" title="Duplicar" onClick={() => duplicar(e)}><Icono nombre="copiar" /></button>
                <button className="icono-btn" aria-label="Guardar como plantilla" title="Guardar como plantilla" onClick={() => guardarPlantilla(e)}><Icono nombre="plantilla" /></button>
                {e.status !== "discarded" && (
                  <button className="icono-btn peligro" aria-label="Descartar" title={e.executions.open > 0 ? "Tiene ejecuciones abiertas" : "Descartar"}
                          disabled={e.executions.open > 0} onClick={() => descartar(e)}><Icono nombre="descartar" /></button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {plantilla && (
        <DialogoPlantilla titulo="Guardar como plantilla" nombreInicial={plantilla.name} items={plantilla.items} textoGuardar="Guardar plantilla"
          alCerrar={() => setPlantilla(null)}
          alGuardar={async (nombre, visibilidad, hacerPublicos) => {
            await api("docente", `${BUILDER_URL}/evaluations/${plantilla.id}/template`, {
              method: "POST", body: { name: nombre, visibility: visibilidad, make_items_public: hacerPublicos } });
            setAviso(`Plantilla «${nombre}» guardada (${visibilidad === "public" ? "pública" : "privada"}).`);
          }} />
      )}
    </section>
  );
}
