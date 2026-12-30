"use client";

// Editor de una evaluación en dos pasos: 1 Armado (nombre, skills e ítems en una sola pantalla, con guardado automático) y
// 2 Resumen (solo para revisar, sin acciones). Una evaluación con ejecuciones o descartada ya no se modifica: se abre en solo lectura.
import { useEffect, useState } from "react";
import { api } from "../shared/api";
import { BUILDER_URL } from "../shared/config";
import type { EvaluationDetail } from "../shared/types";
import { ArmarEvaluacion } from "./ArmarEvaluacion";
import { EvaluacionSoloLectura } from "./EvaluacionSoloLectura";
import { ResumenSkills } from "./ResumenSkills";
import { Icono } from "../shared/Estrellas";

interface Props {
  id: string | null; // null = evaluación nueva
  alSalir: () => void;
  /** Abre otra evaluación (por ejemplo, la creada a partir de una plantilla o un duplicado). */
  alAbrir: (id: string) => void;
  /** Va a crear una ejecución de la evaluación (HU-11-16). */
  alEjecutar: (evaluationId: string) => void;
}

export function EditorEvaluacion({ id, alSalir, alAbrir, alEjecutar }: Props) {
  const [detalle, setDetalle] = useState<EvaluationDetail | null>(null);
  const [listo, setListo] = useState(id === null);
  const [paso, setPaso] = useState<1 | 2>(1);
  const [error, setError] = useState("");

  useEffect(() => {
    if (id === null) return;
    let vigente = true;
    api<EvaluationDetail>("docente", `${BUILDER_URL}/evaluations/${id}`)
      .then((d) => { if (vigente) { setDetalle(d); setListo(true); } })
      .catch((e) => { if (vigente) setError(e.message); });
    return () => { vigente = false; };
  }, [id]);

  const soloLectura = detalle !== null && (detalle.status !== "draft" || detalle.locked);
  const botonPaso = (n: 1 | 2, texto: string, habilitado: boolean, titulo?: string) => (
    <button type="button" className={`paso-item ${paso === n ? "activo" : ""}`} aria-pressed={paso === n} disabled={!habilitado}
            title={habilitado ? undefined : titulo} onClick={() => setPaso(n)}><b>{n}</b> {texto}</button>
  );

  const barraPasos = (
    <div className="pasos-barra" aria-label="Pasos">
      {botonPaso(1, "Armado", true)}
      {botonPaso(2, "Resumen", detalle !== null && detalle.items.length > 0, "Agrega al menos un ítem")}
    </div>
  );
  const armando = listo && !soloLectura && paso === 1;

  return (
    <section>
      {!armando && (
        <div className="acciones entre">
          <h2 className="m-0">{detalle ? detalle.name : "Nueva evaluación"}</h2>
          <button onClick={alSalir}><Icono nombre="volver" /> Mis evaluaciones</button>
        </div>
      )}
      {!soloLectura && !armando && barraPasos}
      {error && <p className="error">{error}</p>}
      {listo && soloLectura && detalle && <EvaluacionSoloLectura detalle={detalle} alAbrir={alAbrir} alSalir={alSalir} alEjecutar={alEjecutar} />}
      {armando && <ArmarEvaluacion detalle={detalle} alCambio={setDetalle} alAbrir={alAbrir} alSiguiente={() => setPaso(2)} alSalir={alSalir} barraPasos={barraPasos} />}
      {listo && !soloLectura && paso === 2 && detalle && (
        <section className="panel">
          <ResumenSkills detalle={detalle} />
          <div className="acciones mt-6"><button className="izquierda" onClick={() => setPaso(1)}><Icono nombre="volver" /> Volver al armado</button></div>
        </section>
      )}
    </section>
  );
}
