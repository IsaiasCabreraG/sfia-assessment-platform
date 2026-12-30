"use client";

// Eliminar un ítem privado (HU-09-3). Si está en evaluaciones o plantillas del docente, el modal las lista y permite quitarlo
// de ahí mismo. Una evaluación con ejecuciones ya no se puede modificar: el ítem no se elimina hasta que esa evaluación deje de usarlo.
import { useEffect, useState } from "react";
import { api } from "../shared/api";
import { BUILDER_URL, CONTENT_URL } from "../shared/config";
import { Modal } from "../shared/Modal";

interface Uso {
  mine_evaluations: { id: string; name: string; has_executions: boolean }[];
  mine_templates: { id: string; name: string; visibility: string }[];
}

interface Props { itemId: string; alCerrar: () => void; alEliminado: () => void }

export function EliminarItem({ itemId, alCerrar, alEliminado }: Props) {
  const [uso, setUso] = useState<Uso | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");

  const cargar = () => api<Uso>("docente", `${BUILDER_URL}/items/${itemId}/usage`).then(setUso).catch((e) => setError(e.message));
  useEffect(() => { cargar(); }, [itemId]);

  /** Quita el ítem (cualquiera de sus versiones) de una evaluación o plantilla. */
  const quitar = async (tipo: "evaluations" | "templates", id: string) => {
    setOcupado(true); setError("");
    try {
      const d = await api<{ items: { item_id: string; item_version_id: string }[] }>("docente", `${BUILDER_URL}/${tipo}/${id}`);
      await api("docente", `${BUILDER_URL}/${tipo}/${id}`, { method: "PUT", body: { item_version_ids: d.items.filter((i) => i.item_id !== itemId).map((i) => i.item_version_id) } });
      await cargar();
    } catch (e) { setError((e as Error).message); }
    finally { setOcupado(false); }
  };

  const eliminar = async () => {
    setOcupado(true); setError("");
    try { await api("docente", `${CONTENT_URL}/items/${itemId}`, { method: "DELETE" }); alEliminado(); }
    catch (e) { setError((e as Error).message); setOcupado(false); }
  };

  const total = uso ? uso.mine_evaluations.length + uso.mine_templates.length : 0;
  const bloqueado = uso?.mine_evaluations.some((e) => e.has_executions) ?? false;
  return (
    <Modal etiqueta="Eliminar ítem" alCerrar={alCerrar} angosto encabezado={<div className="menu-cabecera"><strong>Eliminar ítem</strong></div>}
           pie={<div className="acciones fin">
             <button onClick={alCerrar}>Cancelar</button>
             <button className="peligro" disabled={ocupado || uso === null || total > 0} onClick={eliminar}>{ocupado ? "Eliminando…" : "Eliminar ítem"}</button>
           </div>}>
      {uso === null && !error && <p className="suave">Revisando dónde se usa…</p>}
      {uso !== null && total === 0 && <p>El ítem no está en ninguna evaluación ni plantilla. Se eliminará con todas sus versiones y no se puede deshacer.</p>}
      {total > 0 && <p>Este ítem está en {total} evaluación{total === 1 ? "" : "es"} o plantilla{total === 1 ? "" : "s"}. Quítalo de ahí para poder eliminarlo:</p>}
      <ul className="lista-uso">
        {uso?.mine_evaluations.map((e) => (
          <li key={e.id}>
            <span><strong>{e.name}</strong> <span className="etiqueta">evaluación</span></span>
            {e.has_executions
              ? <span className="aviso-et etiqueta">tiene ejecuciones: no se puede modificar</span>
              : <button disabled={ocupado} onClick={() => quitar("evaluations", e.id)}>Quitar de aquí</button>}
          </li>
        ))}
        {uso?.mine_templates.map((t) => (
          <li key={t.id}>
            <span><strong>{t.name}</strong> <span className="etiqueta">plantilla {t.visibility === "public" ? "pública" : "privada"}</span></span>
            <button disabled={ocupado} onClick={() => quitar("templates", t.id)}>Quitar de aquí</button>
          </li>
        ))}
      </ul>
      {bloqueado && <p className="aviso">Una evaluación con ejecuciones ya no se puede modificar, así que el ítem no se puede eliminar mientras esté en ella.</p>}
      {error && <p className="error">{error}</p>}
    </Modal>
  );
}
