// Gráficos sencillos del resumen de una evaluación: torta (con su leyenda) y barras por nivel de responsabilidad.
import type { ReactNode } from "react";

export interface Porcion { etiqueta: string; valor: number; color: string; icono?: ReactNode }

/** Torta en forma de anillo: cada porción con su color y, al lado, la leyenda con la cantidad y el porcentaje. */
export function Torta({ porciones, titulo }: { porciones: Porcion[]; titulo: string }) {
  const total = porciones.reduce((n, p) => n + p.valor, 0);
  let acumulado = 0;
  return (
    <figure className="grafico torta">
      <figcaption>{titulo}</figcaption>
      <div className="torta-cuerpo">
        <svg viewBox="0 0 42 42" className="torta-anillo" role="img" aria-label={titulo}>
          <circle cx="21" cy="21" r="15.9155" fill="none" stroke="#e8eaee" strokeWidth="6" />
          {total > 0 && porciones.filter((p) => p.valor > 0).map((p) => {
            const largo = (p.valor / total) * 100;
            const inicio = acumulado;
            acumulado += largo;
            return <circle key={p.etiqueta} cx="21" cy="21" r="15.9155" fill="none" stroke={p.color} strokeWidth="6"
                           strokeDasharray={`${largo} ${100 - largo}`} strokeDashoffset={25 - inicio} />;
          })}
          <text x="21" y="22.5" textAnchor="middle" className="torta-total">{total}</text>
        </svg>
        <ul className="torta-leyenda">
          {porciones.filter((p) => p.valor > 0).map((p) => (
            <li key={p.etiqueta}>
              <span className="muestra" style={{ background: p.color }} />
              {p.icono}
              <span>{p.etiqueta}</span>
              <span className="suave">{p.valor} · {Math.round((p.valor / total) * 100)} %</span>
            </li>
          ))}
          {total === 0 && <li className="suave">Sin ítems</li>}
        </ul>
      </div>
    </figure>
  );
}

/** Barras verticales: una por categoría (los niveles de responsabilidad 1 a 7, o las alternativas A a D). Son frecuencias,
 *  por eso se usan barras y no líneas (HU-11-12). */
export function Barras({ datos, titulo, color = "#1f5fbf" }: { datos: { etiqueta: string; valor: number }[]; titulo: string; color?: string }) {
  const maximo = Math.max(2, ...datos.map((d) => d.valor));
  const ancho = 112 / datos.length;
  const y = (v: number) => 54 - (v / maximo) * 46;
  const marcas = Array.from({ length: maximo + 1 }, (_, i) => i).filter((v) => maximo <= 8 || v % Math.ceil(maximo / 6) === 0);
  return (
    <figure className="grafico">
      <figcaption>{titulo}</figcaption>
      <svg viewBox="0 0 130 68" className="linea-niveles" role="img" aria-label={titulo}>
        {marcas.map((v) => (
          <g key={v}>
            <line x1="14" x2="126" y1={y(v)} y2={y(v)} className="linea-rejilla" />
            <text x="10" y={y(v) + 1.5} textAnchor="end" className="linea-texto">{v}</text>
          </g>
        ))}
        {datos.map((d, n) => {
          const x = 14 + n * ancho;
          return (
            <g key={d.etiqueta}>
              <rect x={x + ancho * 0.18} y={y(d.valor)} width={ancho * 0.64} height={54 - y(d.valor)} fill={color} rx="1">
                <title>{d.etiqueta}: {d.valor} ítem{d.valor === 1 ? "" : "s"}</title>
              </rect>
              <text x={x + ancho / 2} y="63" textAnchor="middle" className="linea-texto">{d.etiqueta}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
