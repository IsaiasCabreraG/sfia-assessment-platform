"use client";

// Constructor de evaluaciones (HU-11, HU-12 y HU-38) y ejecuciones (HU-16, HU-32 y HU-33): mis evaluaciones y su editor,
// las ejecuciones con sus invitados, las plantillas y mis roles propios.
import { useState } from "react";
import type { InviteeWithToken } from "../shared/types";
import { EditorEvaluacion } from "./EditorEvaluacion";
import { EstadisticasEjecucion } from "./EstadisticasEjecucion";
import { DetalleEjecucion, FormularioEjecucion, ListaEjecuciones } from "./Ejecuciones";
import { ListaEvaluaciones } from "./ListaEvaluaciones";
import { ListaPlantillas } from "./ListaPlantillas";
import { ListaRoles } from "./ListaRoles";
import { Comparacion, Reporte } from "./Reporte";
import { Revision } from "./Revision";

type Pestana = "evaluaciones" | "ejecuciones" | "plantillas" | "roles";
type Vista =
  | { tipo: "lista" }
  | { tipo: "editor"; id: string | null }
  | { tipo: "ejecucion-nueva"; evaluationId: string }
  | { tipo: "ejecucion"; id: string; links: InviteeWithToken[] }
  | { tipo: "datos"; id: string }
  | { tipo: "revision"; sessionId: string; executionId: string }
  | { tipo: "reporte"; sessionId: string; executionId: string }
  | { tipo: "comparacion"; evaluationId: string; executionId: string };
const PESTANAS: [Pestana, string][] = [["evaluaciones", "Evaluaciones"], ["ejecuciones", "Ejecuciones"], ["plantillas", "Plantillas"], ["roles", "Mis roles"]];

export function ConstructorApp() {
  const [pestana, setPestana] = useState<Pestana>("evaluaciones");
  const [vista, setVista] = useState<Vista>({ tipo: "lista" });
  /** Con una evaluación elegida desde «Mis evaluaciones», la lista de ejecuciones muestra solo las suyas. */
  const [deEvaluacion, setDeEvaluacion] = useState<{ id: string; nombre: string } | null>(null);
  const enEditor = pestana === "evaluaciones" && vista.tipo === "editor";
  const abrir = (id: string | null) => { setPestana("evaluaciones"); setVista({ tipo: "editor", id }); };
  const ejecutar = (evaluationId: string) => { setPestana("ejecuciones"); setVista({ tipo: "ejecucion-nueva", evaluationId }); };
  const aLista = () => setVista({ tipo: "lista" });
  const aEjecucion = (id: string, links: InviteeWithToken[] = []) => setVista({ tipo: "ejecucion", id, links });

  return (
    <div>
      {!enEditor && (
        <div className="acciones" role="tablist" aria-label="Constructor">
          {PESTANAS.map(([p, texto]) => (
            <button key={p} role="tab" aria-selected={pestana === p} className={pestana === p ? "activa" : ""} onClick={() => { setPestana(p); setDeEvaluacion(null); aLista(); }}>{texto}</button>
          ))}
        </div>
      )}
      {pestana === "evaluaciones" && (vista.tipo === "editor"
        ? <EditorEvaluacion key={vista.id ?? "nueva"} id={vista.id} alSalir={aLista} alAbrir={abrir} alEjecutar={ejecutar} />
        : <ListaEvaluaciones alAbrir={abrir} alEjecutar={ejecutar} alVerEjecuciones={(id, nombre) => { setDeEvaluacion({ id, nombre }); setPestana("ejecuciones"); aLista(); }} />)}
      {pestana === "ejecuciones" && (
        vista.tipo === "ejecucion-nueva"
          ? <FormularioEjecucion evaluationId={vista.evaluationId} alCancelar={aLista} alCreada={(x, links) => aEjecucion(x.id, links)} />
          : vista.tipo === "ejecucion"
            ? <DetalleEjecucion key={vista.id} id={vista.id} linksIniciales={vista.links} alVolver={aLista} alAbrir={aEjecucion} alDatos={() => setVista({ tipo: "datos", id: vista.id })}
                alRevisar={(sessionId) => setVista({ tipo: "revision", sessionId, executionId: vista.id })}
                alReporte={(sessionId) => setVista({ tipo: "reporte", sessionId, executionId: vista.id })}
                alComparar={(evaluationId) => setVista({ tipo: "comparacion", evaluationId, executionId: vista.id })} />
            : vista.tipo === "datos"
              ? <EstadisticasEjecucion key={vista.id} executionId={vista.id} alVolver={() => aEjecucion(vista.id)} alVerInvitados={() => aEjecucion(vista.id)} />
            : vista.tipo === "revision"
              ? <Revision key={vista.sessionId} sessionId={vista.sessionId} alVolver={() => aEjecucion(vista.executionId)}
                  alReporte={() => setVista({ tipo: "reporte", sessionId: vista.sessionId, executionId: vista.executionId })} />
              : vista.tipo === "reporte"
                ? <Reporte sessionId={vista.sessionId} alVolver={() => aEjecucion(vista.executionId)} />
                : vista.tipo === "comparacion"
                  ? <Comparacion evaluationId={vista.evaluationId} alAbrir={aEjecucion} alVolver={() => aEjecucion(vista.executionId)} />
                  : <ListaEjecuciones alAbrir={(id) => aEjecucion(id)} alDatos={(id) => setVista({ tipo: "datos", id })} deEvaluacion={deEvaluacion} alQuitarFiltro={() => setDeEvaluacion(null)} />
      )}
      {pestana === "plantillas" && <ListaPlantillas alUsar={abrir} />}
      {pestana === "roles" && <ListaRoles />}
    </div>
  );
}
