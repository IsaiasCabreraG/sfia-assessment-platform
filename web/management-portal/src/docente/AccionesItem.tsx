"use client";

// Acciones del docente sobre un ítem del banco: editar (HU-13), regenerar con un nuevo contexto (HU-14) y, solo en los ítems
// privados propios, desactivar o eliminar (HU-09-2, HU-09-3). Un ítem público no se desactiva, no se vuelve privado ni se
// elimina. Editar y regenerar guardan una versión nueva del ítem o, si es de otro docente, una copia propia (HU-15).
// La edición reemplaza el detalle en el mismo lugar (HU-13-2) y se confirma con «Guardar» o «Descartar» (HU-13-4).
import { Contador } from "../shared/Contador";
import { useConfirmar } from "../shared/useConfirmar";
import { useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../shared/api";
import { Icono } from "../shared/Estrellas";
import { BUILDER_URL, CONTENT_URL } from "../shared/config";
import type { ItemDetailData } from "../shared/types";
import { VistaItem } from "../shared/VistaItem";
import { DraftEditor } from "./DraftEditor";
import { EliminarItem } from "./EliminarItem";
import { limpiar } from "./ReviewView";

type Modo = null | "editar" | "regenerar";
type Contenido = Record<string, any>;

/** Lo que devuelve el backend al guardar una versión nueva o una copia. */
export interface ItemGuardado { id: string; version_id: string; version: number; copy: boolean }

/** Contenido del ítem en el formato que edita DraftEditor (el mismo de un borrador). */
function contenidoEditable(item: ItemDetailData): Contenido {
  const c: Contenido = { statement: item.statement, evaluation_goal: item.evaluation_goal, ...item.content };
  if (item.rubric) c.rubric = item.rubric;
  if (c.options) c.options = c.options.map((o: { text: string; is_correct: boolean }) => ({ text: o.text, is_correct: o.is_correct }));
  return c;
}

interface Props {
  item: ItemDetailData;
  recargar: () => void;
  /** Abre otro ítem del banco (por ejemplo, la copia recién creada). */
  abrir: (id: string) => void;
  /** Dónde dibujar los botones con icono (arriba a la derecha del detalle). */
  barra: HTMLElement | null;
  /** Avisa que el detalle pasa a ser un editor (y deja de serlo) para que quien lo muestra lo oculte (HU-13-2). */
  alEditar?: (editando: boolean) => void;
  /** Se llama tras guardar una versión nueva o una copia (por ejemplo, para cambiarla dentro de una evaluación). */
  alGuardado?: (r: ItemGuardado) => void;
  /** Se llama tras eliminar el ítem. */
  alEliminado?: () => void;
}

export function AccionesItem({ item, recargar, abrir, barra, alEditar, alGuardado, alEliminado }: Props) {
  const [confirmar, dialogoConfirmar] = useConfirmar();
  const [modo, setModo] = useState<Modo>(null);
  const [contenido, setContenido] = useState<Contenido>({});
  const [minutos, setMinutos] = useState(item.estimated_minutes);
  const [disponible, setDisponible] = useState(false); // desmarcada = uso privado
  const [contexto, setContexto] = useState("");
  const [vista, setVista] = useState<{ draft: Contenido; context: string } | null>(null);
  const [eliminando, setEliminando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");

  const cerrar = () => { setModo(null); setVista(null); alEditar?.(false); };

  const abrirModo = (m: Exclude<Modo, null>) => {
    if (modo === m) return cerrar();
    setError(""); setAviso(""); setModo(m); setVista(null); setContexto("");
    setContenido(contenidoEditable(item)); setMinutos(item.estimated_minutes);
    setDisponible(item.is_mine ? item.available_to_experts : false);
    alEditar?.(m === "editar");
  };

  /** Antes de desactivar un ítem privado, avisa en cuántas evaluaciones suyas está. Devuelve false si el docente se arrepiente. */
  const confirmarUso = async (): Promise<boolean> => {
    try {
      const u = await api<{ mine_evaluations: unknown[]; mine_templates: unknown[] }>("docente", `${BUILDER_URL}/items/${item.id}/usage`);
      const n = u.mine_evaluations.length + u.mine_templates.length;
      if (n === 0) return true;
      return await confirmar(`Este ítem está en ${n} evaluación${n === 1 ? "" : "es"} o plantilla${n === 1 ? "" : "s"} tuya${n === 1 ? "" : "s"}: no cambiarán, pero el ítem dejará de ofrecerse para armar otras. ¿Desactivarlo?`);
    } catch (e) {
      setError(`No se pudo comprobar dónde se usa el ítem: ${(e as Error).message}`);
      return false;
    }
  };

  const cambiarEstado = async () => {
    if (item.status === "active" && !(await confirmarUso())) return;
    try {
      await api("docente", `${CONTENT_URL}/items/${item.id}/status`, { method: "PATCH", body: { status: item.status === "active" ? "inactive" : "active" } });
      recargar();
    } catch (e) { setError((e as Error).message); }
  };

  const guardar = async (origen: "edited" | "regenerated") => {
    setOcupado(true); setError("");
    try {
      const r = await api<ItemGuardado>("docente", `${CONTENT_URL}/items/${item.id}`, {
        method: "PUT",
        body: {
          item: origen === "edited" ? limpiar(contenido) : vista!.draft, estimated_minutes: minutos,
          available_to_experts: disponible, origin: origen, context: origen === "regenerated" ? vista!.context : null,
        },
      });
      cerrar(); recargar(); alGuardado?.(r);
      if (r.copy) abrir(r.id); else setAviso(`Se guardó la versión ${r.version}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  const generarVista = async () => {
    setOcupado(true); setError("");
    try {
      const r = await api<{ draft: Contenido; context: string; estimated_minutes: number }>(
        "docente", `${CONTENT_URL}/items/${item.id}/regenerate`, { method: "POST", body: { context: contexto } });
      setVista({ draft: r.draft, context: r.context }); setMinutos(r.estimated_minutes);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  const publicoPropio = item.is_mine && item.available_to_experts; // HU-09-2: queda público para siempre
  const privadoPropio = item.is_mine && !item.available_to_experts;

  const pie = (origen: "edited" | "regenerated") => (
    <>
      {!item.is_mine && <p className="aviso">Este ítem es de otro docente: se guardará como una copia tuya y el original no cambia.</p>}
      <label className="check">
        <input type="checkbox" checked={disponible} disabled={publicoPropio} onChange={(e) => setDisponible(e.target.checked)} />
        Disponible para expertos (desmarcada = uso privado){item.is_mine && " — afecta a todas las versiones del ítem"}
      </label>
      {publicoPropio && <p className="suave m-0">Un ítem público no se puede volver privado.</p>}
      <div className="acciones-item">
        <button type="button" className="primario" disabled={ocupado} onClick={() => guardar(origen)}>
          {ocupado ? "Guardando…" : item.is_mine ? "Guardar como versión nueva" : "Guardar como copia mía"}
        </button>
        <button type="button" disabled={ocupado} onClick={cerrar}>Descartar cambios</button>
      </div>
    </>
  );

  return (
    <>
      {dialogoConfirmar}
      {barra && createPortal(
        <>
          {/* Solo acciones sobre el ítem (HU-26-2); cada botón dice lo que hace. */}
          <button type="button" className="boton-accion" aria-pressed={modo === "editar"} onClick={() => abrirModo("editar")}><Icono nombre="editar" /> Editar</button>
          <button type="button" className="boton-accion" aria-pressed={modo === "regenerar"} onClick={() => abrirModo("regenerar")}><Icono nombre="regenerar" /> Regenerar</button>
          {privadoPropio && (
            <button type="button" className="boton-accion" onClick={cambiarEstado}>
              <Icono nombre={item.status === "active" ? "desactivar" : "activar"} /> {item.status === "active" ? "Desactivar" : "Activar"}
            </button>
          )}
          {privadoPropio && <button type="button" className="boton-accion peligro" onClick={() => setEliminando(true)}><Icono nombre="descartar" /> Eliminar</button>}
        </>, barra)}
      {eliminando && <EliminarItem itemId={item.id} alCerrar={() => setEliminando(false)} alEliminado={() => { setEliminando(false); alEliminado?.(); }} />}
      {aviso && <p className="ok">{aviso}</p>}
      {error && <p className="error">{error}</p>}

      {modo === "editar" && (
        <div className="acciones-caja">
          <DraftEditor type={item.type} content={contenido} onChange={setContenido} />
          <span className="check">Tiempo (min)
            <Contador etiqueta="Tiempo estimado" valor={minutos} alCambiar={(n) => setMinutos(n ?? 1)} />
          </span>
          {pie("edited")}
        </div>
      )}

      {modo === "regenerar" && (
        <div className="acciones-caja">
          <label>Nuevo contexto (empresa, cargo, lenguaje…)
            <textarea rows={2} value={contexto} onChange={(e) => setContexto(e.target.value)}
                      placeholder="Ej.: un banco chileno, backend en Java" />
          </label>
          <div className="acciones-item">
            <button type="button" className="primario" disabled={ocupado || !contexto.trim()} onClick={generarVista}>
              {ocupado && !vista ? "Generando…" : vista ? "Generar otra vista previa" : "Generar vista previa"}
            </button>
          </div>
          {vista && (
            <>
              <VistaItem type={item.type} c={vista.draft} />
              {pie("regenerated")}
            </>
          )}
        </div>
      )}

    </>
  );
}
