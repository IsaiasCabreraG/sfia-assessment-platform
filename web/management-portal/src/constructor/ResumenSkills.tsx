"use client";

// Resumen de una evaluación: cifras, gráficos (tipo de ítem, nivel, forma de corrección y respuestas correctas en A–D)
// y las skills con sus niveles. Sirve para ver de un vistazo si la prueba está equilibrada. No tiene acciones (HU-11-14).
import { colorDe } from "../shared/categorias";
import { Barras, Torta } from "../shared/Graficos";
import { COLOR_TIPO, IconoTipo } from "../shared/IconoTipo";
import { Niveles } from "../shared/Niveles";
import { NOMBRE_TIPO } from "../shared/tipos";
import type { EvaluationDetail } from "../shared/types";

const ABIERTOS = ["open_question", "coding", "system_design", "debugging"]; // los que no se corrigen solos

interface Props { detalle: EvaluationDetail }

export function ResumenSkills({ detalle }: Props) {
  const items = detalle.items;
  const total = items.length;
  const duracion = detalle.recommended_minutes; // la duración que se usa la fija cada ejecución (HU-12-4)
  const porTipo = Object.keys(NOMBRE_TIPO).map((tipo) => ({
    etiqueta: NOMBRE_TIPO[tipo], valor: items.filter((i) => i.type === tipo).length, color: COLOR_TIPO[tipo], icono: <IconoTipo tipo={tipo} decorativo />,
  }));
  const porNivel: Record<number, number> = {};
  for (const i of items) porNivel[i.level] = (porNivel[i.level] ?? 0) + 1;
  const letras = ["A", "B", "C", "D"];
  const correctas = letras.map((l, n) => ({ etiqueta: l, valor: items.filter((i) => i.type === "single_choice" && i.correct_position === n + 1).length }));
  const vf = [{ etiqueta: "Verdadero", valor: items.filter((i) => i.type === "true_false" && i.correct_answer === true).length },
              { etiqueta: "Falso", valor: items.filter((i) => i.type === "true_false" && i.correct_answer === false).length }];
  const manuales = items.filter((i) => ABIERTOS.includes(i.type)).length;
  const conItems = detalle.skills.filter((s) => s.items_count > 0);
  const sinItems = detalle.skills.filter((s) => s.items_count === 0);

  const fila = (s: EvaluationDetail["skills"][number]) => (
    <li key={s.id} className="skill-resumen">
      <span className="skill-codigo" style={{ background: colorDe(s.category) }}>{s.code}</span>
      <span className="skill-resumen-nombre">{s.name}</span>
      <Niveles min={s.min_level} max={s.max_level} color={colorDe(s.category)} />
      <span className="skill-resumen-cantidad">{s.items_count} ítem{s.items_count === 1 ? "" : "s"}</span>
    </li>
  );

  return (
    <div className="resumen-eval">
      <div className="resumen-cifras">
        <div><strong>{total}</strong><span className="suave">ítems</span></div>
        <div><strong>{detalle.skills.length}</strong><span className="suave">skills</span></div>
        <div><strong>{duracion}</strong><span className="suave">min recomendados</span></div>
      </div>
      {detalle.role_profile && (
        <p className="suave m-0">Rol de base: {detalle.role_profile.name}{detalle.role_customized ? " (rol personalizado)" : ""}</p>
      )}

      <div className="graficos">
        <Torta titulo="Por tipo de ítem" porciones={porTipo} />
        <Barras titulo="Por nivel de responsabilidad" datos={[1, 2, 3, 4, 5, 6, 7].map((n) => ({ etiqueta: String(n), valor: porNivel[n] ?? 0 }))} />
        <Barras titulo="Respuesta correcta (alternativa única)" color="#1f5fbf" datos={correctas} />
        <Barras titulo="Respuesta correcta (verdadero o falso)" color="#0e8a8a" datos={vf} />
        <Torta titulo="Forma de corrección" porciones={[
          { etiqueta: "Automática", valor: total - manuales, color: "#1f5fbf" },
          { etiqueta: "Con rúbrica", valor: manuales, color: "#b8860b" },
        ]} />
      </div>

      <h4>Skills</h4>
      <ul className="skills-resumen">{conItems.map(fila)}</ul>
      {sinItems.length > 0 && (
        <div className="skills-sin-items">
          <strong>Sin ítems todavía ({sinItems.length})</strong>
          <ul className="skills-resumen">{sinItems.map(fila)}</ul>
        </div>
      )}
    </div>
  );
}
