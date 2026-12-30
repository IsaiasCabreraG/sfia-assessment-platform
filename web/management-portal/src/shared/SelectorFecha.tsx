"use client";

// Campo de fecha y hora con un calendario grande. El campo de texto sigue siendo un `datetime-local`
// (se puede escribir), y el botón abre un calendario de celdas amplias con la hora al pie.
import { useEffect, useRef, useState } from "react";
import { Icono } from "./Estrellas";

const DIAS = ["lu", "ma", "mi", "ju", "vi", "sá", "do"];
const dos = (n: number) => String(n).padStart(2, "0");

interface Props { etiqueta: string; valor: string; alCambiar: (v: string) => void; deshabilitado?: boolean }

export function SelectorFecha({ etiqueta, valor, alCambiar, deshabilitado }: Props) {
  const [abierto, setAbierto] = useState(false);
  const base = valor ? new Date(valor) : new Date();
  const [mes, setMes] = useState(new Date(base.getFullYear(), base.getMonth(), 1));
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => { if (!raiz.current?.contains(e.target as Node)) setAbierto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setAbierto(false); };
    document.addEventListener("mousedown", fuera); document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("mousedown", fuera); document.removeEventListener("keydown", tecla); };
  }, [abierto]);

  const hora = valor ? valor.slice(11, 16) : "09:00";
  const elegir = (d: Date) => alCambiar(`${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${hora}`);
  const abrir = () => { const b = valor ? new Date(valor) : new Date(); setMes(new Date(b.getFullYear(), b.getMonth(), 1)); setAbierto(!abierto); };

  const primero = (mes.getDay() + 6) % 7; // semana desde el lunes
  const dias = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
  const celdas: (Date | null)[] = [...Array(primero).fill(null), ...Array.from({ length: dias }, (_, i) => new Date(mes.getFullYear(), mes.getMonth(), i + 1))];
  const hoy = new Date(), sel = valor ? new Date(valor) : null;
  const igual = (a: Date, b: Date | null) => !!b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const titulo = mes.toLocaleDateString("es-CL", { month: "long", year: "numeric" });

  return (
    <div className="selector-fecha" ref={raiz}>
      <div className="campo-fecha">
        <label>{etiqueta}
          <input type="datetime-local" value={valor} disabled={deshabilitado} onChange={(e) => alCambiar(e.target.value)} />
        </label>
        <button type="button" className="icono-btn" disabled={deshabilitado} aria-label={`Abrir calendario de ${etiqueta.toLowerCase()}`} title="Calendario" onClick={abrir}><Icono nombre="calendario" /></button>
      </div>
      {abierto && (
        <div className="calendario" role="dialog" aria-label={`Calendario de ${etiqueta.toLowerCase()}`}>
          <div className="calendario-cab">
            <button type="button" className="icono-btn" aria-label="Mes anterior" onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1))}><Icono nombre="volver" /></button>
            <strong>{titulo}</strong>
            <button type="button" className="icono-btn" aria-label="Mes siguiente" onClick={() => setMes(new Date(mes.getFullYear(), mes.getMonth() + 1, 1))}><Icono nombre="siguiente" /></button>
          </div>
          <div className="calendario-rejilla">
            {DIAS.map((d) => <span key={d} className="dia-nombre">{d}</span>)}
            {celdas.map((d, i) => d
              ? <button type="button" key={i} className={`dia${igual(d, sel) ? " elegido" : ""}${igual(d, hoy) ? " hoy" : ""}`} aria-pressed={igual(d, sel)} onClick={() => elegir(d)}>{d.getDate()}</button>
              : <span key={i} />)}
          </div>
          <div className="calendario-pie">
            <label>Hora<input type="time" value={hora} onChange={(e) => { const [y, m, d] = (valor || `${hoy.getFullYear()}-${dos(hoy.getMonth() + 1)}-${dos(hoy.getDate())}`).slice(0, 10).split("-"); alCambiar(`${y}-${m}-${d}T${e.target.value || "00:00"}`); }} /></label>
            <button type="button" onClick={() => setAbierto(false)}>Listo</button>
          </div>
        </div>
      )}
    </div>
  );
}
