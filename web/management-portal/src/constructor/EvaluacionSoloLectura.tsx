"use client";

// Una evaluación con ejecuciones (ya no se modifica, HU-12-5) o descartada: solo se puede ver. Desde aquí se crea una ejecución,
// se duplica (para cambiarla), se guarda como plantilla o se descarta. Las ejecuciones se gestionan en su pestaña.
import { useState } from "react";
import type { EvaluationDetail } from "../shared/types";
import { AccionesEvaluacion } from "./AccionesEvaluacion";
import { FilaItem } from "../shared/FilaItem";
import { FichaItem } from "./FichaItem";
import { ResumenSkills } from "./ResumenSkills";

interface Props { detalle: EvaluationDetail; alAbrir: (id: string) => void; alSalir: () => void; alEjecutar: (evaluationId: string) => void }

export function EvaluacionSoloLectura({ detalle, alAbrir, alSalir, alEjecutar }: Props) {
  const [ficha, setFicha] = useState<{ itemId: string; version: number } | null>(null);
  const descartada = detalle.status === "discarded";
  const categoriaDe = (skillId: string) => detalle.skills.find((s) => s.id === skillId)?.category ?? null;
  const { total, open, active } = detalle.executions;
  return (
    <div>
      <div className="dos-columnas cols-igual">
        <section className="panel">
          <h3 className="mb-5">Evaluación {descartada && <span className="etiqueta">descartada</span>}</h3>
          <p className="aviso">
            {descartada ? "Esta evaluación está descartada."
              : <>Esta evaluación tiene {total} ejecución{total === 1 ? "" : "es"} ({open} abierta{open === 1 ? "" : "s"}, {active} en curso) y ya no se puede modificar. Para cambiarla, duplícala.</>}
          </p>
          <ResumenSkills detalle={detalle} />
          <div className="mt-8">
            <AccionesEvaluacion detalle={detalle} alAbrir={alAbrir} alSalir={alSalir} puedeDescartar={!descartada && open === 0}>
              {!descartada && <button className="primario" onClick={() => alEjecutar(detalle.id)}>Crear una ejecución</button>}
            </AccionesEvaluacion>
          </div>
        </section>
        <section className="panel">
          <h3 className="mb-5">Ítems</h3>
          {detalle.items.map((it) => (
            <FilaItem key={it.item_version_id} alPulsar={() => setFicha({ itemId: it.item_id, version: it.version })}
                      inicio={<b>{it.position}</b>}
                      d={{ type: it.type, skill_code: it.skill_code, category: categoriaDe(it.skill_id), level: it.level, estimated_minutes: it.estimated_minutes, statement: it.statement }} />
          ))}
        </section>
      </div>
      {ficha && <FichaItem itemId={ficha.itemId} version={ficha.version} alCerrar={() => setFicha(null)} />}
    </div>
  );
}
