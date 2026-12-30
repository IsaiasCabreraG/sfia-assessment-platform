"use client";

// Agregar correos de a uno, como elementos de una lista, o importarlos desde una planilla de Excel (.xlsx) o un CSV.
// Con `lista` (y `alCambiar`) la lista se arma aquí; sin ella, cada correo se entrega de inmediato a `alAgregar`.
import { useRef, useState } from "react";
import { correosDeArchivo, esCorreo, normalizar, separar, sinRepetir } from "./correos";
import { Icono } from "./Estrellas";

interface Props {
  lista?: string[];
  alCambiar?: (correos: string[]) => void;
  /** Con la lista armada aquí se llama al agregar; sin ella es lo que hace «agregar». Devuelve un texto de error si falla. */
  alAgregar?: (nuevos: string[]) => Promise<string | void>;
  /** Correos que ya están (para no ofrecerlos de nuevo). */
  existentes?: string[];
}

export function ListaCorreos({ lista, alCambiar, alAgregar, existentes = [] }: Props) {
  const [texto, setTexto] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);

  const recibir = async (candidatos: string[]) => {
    const limpios = sinRepetir(candidatos);
    const validos = limpios.filter(esCorreo), malos = limpios.filter((c) => !esCorreo(c));
    const ya = new Set([...(lista ?? []), ...existentes].map(normalizar));
    const nuevos = validos.filter((c) => !ya.has(c));
    const repetidos = validos.length - nuevos.length;
    const notas = [malos.length ? `No parecen correos: ${malos.join(", ")}` : "", repetidos ? `${repetidos} ya estaba${repetidos === 1 ? "" : "n"}` : ""].filter(Boolean);
    if (nuevos.length) {
      if (alCambiar && lista) alCambiar([...lista, ...nuevos]);
      if (alAgregar) { setOcupado(true); const e = await alAgregar(nuevos); setOcupado(false); if (e) notas.push(e); }
    }
    setAviso(notas.join(" · "));
    return malos.length === 0;
  };
  const agregar = async () => { if (texto.trim() && await recibir(separar(texto))) setTexto(""); };
  const importar = async (f: File | undefined) => {
    if (!f) return;
    try {
      const encontrados = await correosDeArchivo(f);
      if (encontrados.length === 0) setAviso("No se encontró ningún correo en el archivo.");
      else await recibir(encontrados);
    } catch (e) { setAviso((e as Error).message); }
    if (archivo.current) archivo.current.value = "";
  };

  return (
    <div className="lista-correos">
      <div className="acciones m-0">
        <input type="text" inputMode="email" aria-label="Correo del invitado" placeholder="correo@dominio.cl" value={texto} disabled={ocupado}
               onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); agregar(); } }} />
        <button type="button" className="primario" disabled={!texto.trim() || ocupado} onClick={agregar}><Icono nombre="mas" /> Agregar</button>
        <button type="button" disabled={ocupado} onClick={() => archivo.current?.click()} title="Lee los correos de una planilla de Excel (.xlsx) o un CSV"><Icono nombre="importar" /> Importar desde Excel</button>
        <a className="boton" href="/plantilla-invitados.xlsx" download="plantilla-invitados.xlsx" title="Planilla de ejemplo: una columna «Correo» con un invitado por fila"><Icono nombre="descargar" /> Descargar plantilla</a>
        <input ref={archivo} type="file" accept=".xlsx,.csv,.txt" hidden aria-label="Archivo con correos" onChange={(e) => importar(e.target.files?.[0])} />
      </div>
      {aviso && <p className="aviso m-0" role="status">{aviso}</p>}
      {lista && lista.length > 0 && (
        <>
          <ul className="correos">
            {lista.map((c) => (
              <li key={c}><span>{c}</span>
                <button type="button" className="icono-btn peligro" aria-label={`Quitar a ${c}`} title="Quitar" onClick={() => alCambiar?.(lista.filter((x) => x !== c))}><Icono nombre="menos" /></button>
              </li>
            ))}
          </ul>
          <p className="suave m-0">{lista.length} invitado{lista.length === 1 ? "" : "s"}. Cada uno recibirá un token único.</p>
        </>
      )}
    </div>
  );
}
