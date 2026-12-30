"use client";

// Paso «Armado» del constructor (HU-11): el nombre (arriba, con lápiz para editarlo) y los ítems en una sola pantalla sin
// desplazamiento de página: solo se desplazan las dos listas. Ya no se eligen skills para la evaluación: las skills de la
// evaluación son las de los ítems que se agregan, con el rango de niveles de esos ítems; el filtro de skills de la lista
// de ítems reemplaza a la antigua selección. El constructor guarda solo (HU-11-15): la evaluación se crea en cuanto tiene
// nombre y cada cambio posterior se guarda al instante. La duración y las demás reglas son de cada ejecución (HU-12-4).
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { ItemGuardado } from "../docente/AccionesItem";
import { api } from "../shared/api";
import { BUILDER_URL, CATALOG_URL } from "../shared/config";
import { Icono } from "../shared/Estrellas";
import { FilaItem } from "../shared/FilaItem";
import { FiltroSkills } from "../shared/FiltroSkills";
import { FiltroTipo } from "../shared/FiltroTipo";
import { Ordenar } from "../shared/Ordenar";
import { Paginacion } from "../shared/Paginacion";
import { useConfirmar } from "../shared/useConfirmar";
import { useVigencia } from "../shared/useVigencia";
import { Ventana } from "../shared/Ventana";
import type { AvailableItem, EvaluationDetail, EvaluationItem, RoleProfile, RoleProfileDetail, Skill, TemplateSummary } from "../shared/types";
import { FichaItem } from "./FichaItem";

/** Alto aproximado de una fila de ítem (con su margen): define cuántas caben en la lista sin desplazamiento. */
const ALTO_FILA = 92;
const ORDENES: [string, string][] = [
  ["skill", "Skill y nivel"], ["recent", "Más recientes"], ["score", "Mejor puntuados"],
  ["level_asc", "Nivel (menor a mayor)"], ["level_desc", "Nivel (mayor a menor)"], ["time", "Tiempo (menor a mayor)"],
];

/** Lo que se necesita de un ítem para guardar la evaluación: de él salen las skills y sus niveles. */
interface Ref { item_version_id: string; skill_id: string; level: number }

const deItem = (i: EvaluationItem): Ref => ({ item_version_id: i.item_version_id, skill_id: i.skill_id, level: i.level });
/** Las skills de la evaluación son las de sus ítems, con el rango de niveles de esos ítems. */
const derivarSkills = (refs: Ref[]) => {
  const por = new Map<string, { skill_id: string; min_level: number; max_level: number }>();
  refs.forEach((r) => {
    const s = por.get(r.skill_id);
    por.set(r.skill_id, s ? { ...s, min_level: Math.min(s.min_level, r.level), max_level: Math.max(s.max_level, r.level) }
      : { skill_id: r.skill_id, min_level: r.level, max_level: r.level });
  });
  return [...por.values()];
};

/** Fila de un ítem de la evaluación, que se arrastra con el asa de puntos (HU-11-11). */
function FilaEvaluacion({ it, indice, categoria, alVer, alQuitar }: {
  it: EvaluationItem; indice: number; categoria: string | null; alVer: () => void; alQuitar: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: it.item_version_id });
  const estilo = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.6 : 1 };
  return (
    <div ref={setNodeRef} style={estilo} className="fila-eval-contenedor">
      <FilaItem alPulsar={alVer}
                d={{ type: it.type, skill_code: it.skill_code, category: categoria, level: it.level, estimated_minutes: it.estimated_minutes, statement: it.statement,
                     average_score: it.average_score, scores_count: it.scores_count }}
                inicio={<>
                  <button type="button" className="asa" aria-label={`Mover el ítem ${indice + 1}`} title="Arrastra para ordenar" onClick={(e) => e.stopPropagation()} {...attributes} {...listeners}>
                    <Icono nombre="arrastre" />
                  </button>
                  <b>{indice + 1}</b>
                </>}
                acciones={<button type="button" className="icono-btn peligro" aria-label="Quitar de la evaluación" title="Quitar de la evaluación (el ítem sigue en el banco)" onClick={alQuitar}><Icono nombre="menos" /></button>} />
    </div>
  );
}

interface Props {
  detalle: EvaluationDetail | null;
  /** Se llama con la evaluación guardada, para que el asistente la conserve al pasar de paso. */
  alCambio: (d: EvaluationDetail) => void;
  /** Abre otra evaluación (por ejemplo, la creada desde una plantilla). */
  alAbrir: (id: string) => void;
  alSiguiente: () => void;
  alSalir: () => void;
  /** Barra de pasos del editor, que va entre el título y el contenido. */
  barraPasos: ReactNode;
}

export function ArmarEvaluacion({ detalle: inicial, alCambio, alAbrir, alSiguiente, alSalir, barraPasos }: Props) {
  const [confirmar, dialogoConfirmar] = useConfirmar();
  const [catalogo, setCatalogo] = useState<Skill[]>([]);
  const [perfiles, setPerfiles] = useState<RoleProfile[]>([]);
  const [disponibles, setDisponibles] = useState<Record<string, number>>({});
  const [detalle, setDetalle] = useState<EvaluationDetail | null>(inicial);
  const [nombre, setNombre] = useState(inicial?.name ?? "");
  const [editandoNombre, setEditandoNombre] = useState(inicial === null);
  const [guardado, setGuardado] = useState<"" | "guardando" | "guardado">("");
  const [ventanaPlantilla, setVentanaPlantilla] = useState(false);
  const [plantillas, setPlantillas] = useState<TemplateSummary[] | null>(null);
  const [error, setError] = useState("");

  // Banco de ítems
  const [filtros, setFiltros] = useState<{ item_types: string[]; order: string }>({ item_types: [], order: "skill" });
  const [skillIds, setSkillIds] = useState<string[]>([]);
  const [texto, setTexto] = useState("");
  const [q, setQ] = useState("");
  const [pagina, setPagina] = useState(0);
  const [soloDiscriminantes, setSoloDiscriminantes] = useState(false);
  const [lista, setLista] = useState<{ total: number; items: AvailableItem[] }>({ total: 0, items: [] });
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(true);
  const [limite, setLimite] = useState(8);
  const [ficha, setFicha] = useState<{ itemId: string; version?: number; versionEnEvaluacion?: string } | null>(null);

  // Lo último que hay guardado: el guardado automático corre en una cola y debe partir de lo más reciente.
  const ultimo = useRef({ detalle });
  ultimo.current.detalle = detalle;
  const idRef = useRef<string | null>(inicial?.id ?? null);
  const cola = useRef<Promise<void>>(Promise.resolve());
  const listaEval = useRef<HTMLDivElement>(null);
  const paginaItems = useRef<HTMLDivElement>(null);
  const cantidadAnterior = useRef(inicial?.items.length ?? 0);

  const sensores = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const cargarDisponibles = useCallback(() => {
    api<{ skill_id: string; items_count: number }[]>("docente", `${BUILDER_URL}/available-skills`)
      .then((r) => setDisponibles(Object.fromEntries(r.map((x) => [x.skill_id, x.items_count])))).catch(() => {});
  }, []);
  useEffect(() => {
    api<Skill[]>("docente", `${CATALOG_URL}/skills`).then(setCatalogo).catch((e) => setError(e.message));
    api<RoleProfile[]>("docente", `${CATALOG_URL}/role-profiles`).then(setPerfiles).catch(() => {});
    cargarDisponibles();
  }, [cargarDisponibles]);

  /** Guarda de forma automática, en cola para que nunca se crucen dos peticiones. `items` recibe los ítems vigentes al
   * momento de guardar y devuelve los nuevos; las skills se derivan de ellos. Sin nombre no se crea. */
  const persistir = (cambios: { name?: string; items?: (actuales: Ref[]) => Ref[] }): Promise<void> => {
    cola.current = cola.current.then(async () => {
      const actual = ultimo.current.detalle;
      const nombreOk = (cambios.name ?? actual?.name ?? "").trim();
      if (!idRef.current && !nombreOk) return;
      setGuardado("guardando"); setError("");
      try {
        let d: EvaluationDetail;
        if (!idRef.current) {
          d = await api<EvaluationDetail>("docente", `${BUILDER_URL}/evaluations`, { method: "POST", body: { name: nombreOk, role_profile_id: null, skills: [] } });
          idRef.current = d.id;
        } else {
          const body: Record<string, unknown> = {};
          if (cambios.name !== undefined) body.name = cambios.name.trim();
          if (cambios.items) {
            const nuevos = cambios.items((actual?.items ?? []).map(deItem));
            body.item_version_ids = nuevos.map((r) => r.item_version_id);
            body.skills = derivarSkills(nuevos);
          }
          d = await api<EvaluationDetail>("docente", `${BUILDER_URL}/evaluations/${idRef.current}`, { method: "PUT", body });
        }
        ultimo.current.detalle = d;
        setDetalle(d); setNombre(d.name); alCambio(d);
        setGuardado("guardado");
      } catch (e) {
        setError((e as Error).message); setGuardado("");
        setNombre(ultimo.current.detalle?.name ?? "");
      }
    });
    return cola.current;
  };

  const confirmarNombre = () => {
    const limpio = nombre.trim();
    if (!limpio) { if (detalle) { setNombre(detalle.name); setEditandoNombre(false); } return; }
    setEditandoNombre(false);
    if (limpio !== (detalle?.name ?? "")) persistir({ name: limpio });
  };
  const cambiarItems = (fn: (actuales: Ref[]) => Ref[]) => persistir({ items: fn });

  const porId = new Map(catalogo.map((s) => [s.id, s]));
  const skillsConItems = catalogo.filter((s) => (disponibles[s.id] ?? 0) > 0);

  const abrirPlantillas = () => {
    setVentanaPlantilla(true);
    api<TemplateSummary[]>("docente", `${BUILDER_URL}/templates`).then(setPlantillas).catch((e) => setError(e.message));
  };
  const usarPlantilla = async (t: TemplateSummary) => {
    if ((nombre.trim() || (detalle?.items.length ?? 0) > 0) && !await confirmar("Se creará una evaluación nueva desde la plantilla y se dejará lo que llevas. ¿Continuar?")) return;
    try {
      const nueva = await api<{ id: string }>("docente", `${BUILDER_URL}/templates/${t.id}/use`, { method: "POST", body: {} });
      alAbrir(nueva.id);
    } catch (e) { setError((e as Error).message); setVentanaPlantilla(false); }
  };

  // ---- Ítems ----
  const nueva = useVigencia();
  const parametros = (limite: number, desplazamiento: number) => {
    const p = new URLSearchParams({ evaluation_id: detalle!.id, exclude_added: "true", limit: String(limite),
      offset: String(desplazamiento), order: filtros.order });
    if (soloDiscriminantes) p.set("discriminating", "true");
    filtros.item_types.forEach((t) => p.append("item_type", t));
    if (q) p.set("q", q);
    skillIds.forEach((id) => p.append("skill_ids", id));
    return p.toString();
  };
  const cargar = useCallback(() => {
    if (!detalle) return;
    const vigente = nueva();
    api<{ total: number; items: AvailableItem[] }>("docente", `${BUILDER_URL}/available-items?${parametros(limite, pagina * limite)}`)
      .then((r) => { if (vigente()) setLista(r); })
      .catch((e) => { if (vigente()) setError(e.message); });
  }, [detalle, filtros, skillIds, q, pagina, limite, soloDiscriminantes, nueva]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(cargar, [cargar]);
  useEffect(() => { const t = setTimeout(() => { setQ(texto); setPagina(0); }, 300); return () => clearTimeout(t); }, [texto]);

  // La lista de ítems no se desplaza: se muestran tantos como caben y el resto se ve con la paginación. Al plegar los filtros caben más.
  const hayEvaluacion = detalle !== null;
  useEffect(() => {
    const el = paginaItems.current;
    if (!el) return;
    const medir = () => { const n = Math.max(3, Math.floor(el.clientHeight / ALTO_FILA)); setLimite((l) => { if (l !== n) setPagina(0); return n; }); };
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, [hayEvaluacion, filtrosAbiertos]);

  // Al agregar ítems, la evaluación baja hasta el final para mostrar dónde quedaron.
  const cantidad = detalle?.items.length ?? 0;
  useEffect(() => {
    if (cantidad > cantidadAnterior.current) listaEval.current?.scrollTo({ top: listaEval.current.scrollHeight, behavior: "smooth" });
    cantidadAnterior.current = cantidad;
  }, [cantidad]);

  const cambiarFiltro = (campo: string, valor: string | string[]) => { setFiltros({ ...filtros, [campo]: valor }); setPagina(0); };
  const filtrosActivos = skillIds.length + filtros.item_types.length + (texto.trim() ? 1 : 0) + (soloDiscriminantes ? 1 : 0);
  const marcar = async (i: AvailableItem) => {
    try {
      await api("docente", `${BUILDER_URL}/items/${i.id}/discriminating`, { method: "PUT", body: { value: !i.discriminating } });
      setLista((l) => ({ ...l, items: l.items.map((x) => (x.id === i.id ? { ...x, discriminating: !i.discriminating } : x)) }));
    } catch (e) { setError((e as Error).message); }
  };
  const deDisponible = (i: AvailableItem): Ref => ({ item_version_id: i.version_id, skill_id: i.skill_id, level: i.level });
  const agregarItems = (nuevos: Ref[]) => cambiarItems((act) => [...act, ...nuevos.filter((n) => !act.some((a) => a.item_version_id === n.item_version_id))]);

  /** HU-11-9: agrega todos los ítems que cumplen los filtros (todas las páginas), sin duplicar. */
  const agregarTodos = async () => {
    if (!detalle) return;
    try {
      const nuevos: AvailableItem[] = [];
      for (let desde = 0; ; desde += 100) {
        const r = await api<{ total: number; items: AvailableItem[] }>("docente", `${BUILDER_URL}/available-items?${parametros(100, desde)}`);
        nuevos.push(...r.items);
        if (nuevos.length >= r.total || r.items.length === 0) break;
      }
      await agregarItems(nuevos.map(deDisponible));
    } catch (e) { setError((e as Error).message); }
  };

  const alSoltar = (e: DragEndEvent) => {
    if (!detalle || !e.over || e.active.id === e.over.id) return;
    const ids = detalle.items.map((i) => i.item_version_id);
    const de = ids.indexOf(String(e.active.id)), a = ids.indexOf(String(e.over.id));
    const orden = arrayMove(detalle.items, de, a).map((i, n) => ({ ...i, position: n + 1 }));
    setDetalle({ ...detalle, items: orden });  // se ve el nuevo orden al instante; luego se guarda
    const fijo = orden.map(deItem);
    cambiarItems(() => fijo);
  };

  /** HU-11-10: si el ítem se editó desde la evaluación, esta pasa a la versión nueva; si se editó desde los disponibles, no cambia. */
  const alGuardadoItem = (r: ItemGuardado) => {
    const vieja = ficha?.versionEnEvaluacion;
    if (!vieja) return;
    cambiarItems((act) => act.map((x) => (x.item_version_id === vieja ? { ...x, item_version_id: r.version_id } : x)));
    setFicha((f) => (f ? { ...f, versionEnEvaluacion: r.version_id } : f));
  };

  const siguiente = async () => {
    if (editandoNombre) confirmarNombre();
    await cola.current;
    if (idRef.current) alSiguiente();
  };

  return (
    <div className="armado">
      {dialogoConfirmar}
      <div className="armado-cabecera">
        {editandoNombre ? (
          <input className="titulo-input" aria-label="Nombre de la evaluación" value={nombre} maxLength={100} autoFocus placeholder="Nombre de la evaluación"
                 onChange={(e) => setNombre(e.target.value)} onBlur={confirmarNombre}
                 onKeyDown={(e) => { if (e.key === "Enter") confirmarNombre(); if (e.key === "Escape" && detalle) { setNombre(detalle.name); setEditandoNombre(false); } }} />
        ) : (
          <h2 className="m-0 titulo-evaluacion">
            {nombre}
            <button type="button" className="icono-btn" aria-label="Editar el nombre" title="Editar el nombre" onClick={() => setEditandoNombre(true)}><Icono nombre="editar" /></button>
          </h2>
        )}
        <span className="suave" aria-live="polite">{guardado === "guardando" ? "Guardando…" : hayEvaluacion ? "Todo guardado" : ""}</span>
        <div className="acciones a-la-derecha m-0">
          {!hayEvaluacion && <button type="button" onClick={abrirPlantillas}>Partir de una plantilla…</button>}
          <button type="button" onClick={alSalir}><Icono nombre="volver" /> Mis evaluaciones</button>
          <button type="button" className="primario" disabled={!hayEvaluacion || cantidad === 0} onClick={siguiente}>Ver el resumen <Icono nombre="siguiente" /></button>
        </div>
      </div>
      {barraPasos}
      {error && <p className="error m-0">{error}</p>}

      <div className="dos-columnas cols-banco armado-cuerpo">
        <section className="panel columna">
          <h3 className="mb-3">Ítems</h3>
          {!hayEvaluacion ? <p className="suave">Escribe el nombre de la evaluación para ver los ítems que se pueden agregar.</p> : (
            <>
              <button type="button" className="plegable plegable-filtros" aria-expanded={filtrosAbiertos} onClick={() => setFiltrosAbiertos(!filtrosAbiertos)}>
                <span><Icono nombre="desplegar" /> Filtros{filtrosActivos > 0 && <span className="etiqueta">{filtrosActivos} activo{filtrosActivos === 1 ? "" : "s"}</span>}</span>
              </button>
              {filtrosAbiertos && (
              <div className="filtros">
                  <FiltroSkills skills={skillsConItems} catalogo={catalogo} disponibles={disponibles} seleccion={skillIds} alCambiar={(ids) => { setSkillIds(ids); setPagina(0); }}
                                perfiles={perfiles} cargarPerfil={(rid) => api<RoleProfileDetail>("docente", `${CATALOG_URL}/role-profiles/${rid}`)} />
                  <FiltroTipo valor={filtros.item_types} alCambiar={(t) => cambiarFiltro("item_types", t)} />
                  <label>Texto
                    <input type="search" aria-label="Buscar ítems" placeholder="buscar…" value={texto} onChange={(e) => setTexto(e.target.value)} />
                  </label>
                  <Ordenar valor={filtros.order} opciones={ORDENES} alCambiar={(v) => cambiarFiltro("order", v)} />
                  <button type="button" className="icono-btn marca-discriminante filtro-discriminantes" aria-pressed={soloDiscriminantes} aria-label="Solo discriminantes"
                          title={soloDiscriminantes ? "Mostrando solo las preguntas discriminantes (clic para ver todas)" : "Mostrar solo las preguntas discriminantes"}
                          onClick={() => { setSoloDiscriminantes(!soloDiscriminantes); setPagina(0); }}><Icono nombre={soloDiscriminantes ? "marcador-relleno" : "marcador"} /></button>
                </div>
              )}
              <div className="lista-cabecera">
                <span className="suave">{lista.total} ítem{lista.total === 1 ? "" : "s"}</span>
                <Paginacion pagina={pagina} total={lista.total} limite={limite} alCambiar={setPagina} />
              </div>
              <div className="acciones m-0 mb-3">
                <button type="button" disabled={lista.total === 0} onClick={agregarTodos} title="Agrega todos los que cumplen los filtros, sin repetir los que ya están">
                  <Icono nombre="mas" /> Agregar todos ({lista.total})
                </button>
              </div>
              <div className="pagina-items" ref={paginaItems}>
                {lista.items.map((i) => (
                  <div key={i.id} className="fila-banco-contenedor">
                    <FilaItem alPulsar={() => setFicha({ itemId: i.id })}
                              d={{ type: i.type, skill_code: i.skill_code, category: i.category, level: i.level, estimated_minutes: i.estimated_minutes,
                                   statement: i.statement, privado: !i.available_to_experts, average_score: i.average_score, scores_count: i.scores_count }}
                              acciones={<>
                                <button type="button" className="icono-btn marca-discriminante" aria-pressed={i.discriminating} aria-label="Marcar como discriminante"
                                        title={i.discriminating ? "Discriminante (quitar la marca)" : "Marcar como pregunta discriminante"} onClick={() => marcar(i)}><Icono nombre={i.discriminating ? "marcador-relleno" : "marcador"} /></button>
                                <button type="button" className="icono-btn primario" aria-label="Agregar" title="Agregar a la evaluación"
                                        onClick={() => agregarItems([deDisponible(i)])}><Icono nombre="mas" /></button>
                              </>} />
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        <section className="panel columna">
          <h3 className="mb-3">Evaluación ({cantidad} ítem{cantidad === 1 ? "" : "s"})</h3>
          <div className="desplazable" ref={listaEval}>
            {cantidad === 0 && <p className="suave">Todavía no hay ítems. Agrégalos desde la lista de la izquierda.</p>}
            <DndContext sensors={sensores} collisionDetection={closestCenter} onDragEnd={alSoltar}>
              <SortableContext items={(detalle?.items ?? []).map((i) => i.item_version_id)} strategy={verticalListSortingStrategy}>
                {(detalle?.items ?? []).map((it, n) => (
                  <FilaEvaluacion key={it.item_version_id} it={it} indice={n} categoria={porId.get(it.skill_id)?.category ?? null}
                                  alVer={() => setFicha({ itemId: it.item_id, version: it.version, versionEnEvaluacion: it.item_version_id })}
                                  alQuitar={() => cambiarItems((act) => act.filter((x) => x.item_version_id !== it.item_version_id))} />
                ))}
              </SortableContext>
            </DndContext>
          </div>
          {detalle && <p className="mt-3 mb-0"><strong>{detalle.recommended_minutes} min</strong> recomendados <span className="suave">(suma de los ítems)</span></p>}
        </section>
      </div>

      {ventanaPlantilla && (
        <Ventana titulo="Partir de una plantilla" alCerrar={() => setVentanaPlantilla(false)}>
          {plantillas === null ? <p className="suave">Cargando…</p> : plantillas.length === 0
            ? <p className="suave">No hay plantillas disponibles.</p>
            : plantillas.map((t) => (
              <button key={t.id} type="button" className="rol-opcion" disabled={!t.available} onClick={() => usarPlantilla(t)}>
                <span>
                  <strong>{t.name}</strong>{" "}
                  <span className="etiqueta">{t.visibility === "public" ? "pública" : "privada"}</span>
                  <span className="etiqueta">{t.mine ? "mía" : `de ${t.owner_name ?? "otro docente"}`}</span>
                  {!t.available && <span className="etiqueta">no disponible</span>}
                  <span className="suave bloque">
                    {t.skills_count} skills · {t.items_count} ítems
                    {!t.available && t.blocked_items && ` · ${t.blocked_items.map((b) => `${b.skill_code}: ${b.reason}`).join(", ")}`}
                  </span>
                </span>
              </button>
            ))}
        </Ventana>
      )}
      {ficha && <FichaItem itemId={ficha.itemId} version={ficha.version} alGuardado={alGuardadoItem}
                           alCerrar={() => { setFicha(null); cargar(); cargarDisponibles(); }} />}
    </div>
  );
}
