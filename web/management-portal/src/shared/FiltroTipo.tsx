"use client";

// Filtro por tipo de ítem: un botón con el icono de cada tipo. Se pueden marcar varios; sin ninguno marcado se ven todos.
import { IconoTipo } from "./IconoTipo";
import { NOMBRE_TIPO } from "./tipos";

export function FiltroTipo({ valor, alCambiar }: { valor: string[]; alCambiar: (tipos: string[]) => void }) {
  return (
    <div className="filtro-tipo" role="group" aria-label="Tipo">
      <span>Tipo</span>
      <div className="acciones m-0">
        {Object.entries(NOMBRE_TIPO).map(([t, nombre]) => {
          const marcado = valor.includes(t);
          return (
            <button key={t} type="button" className="icono-btn" aria-pressed={marcado} aria-label={nombre}
                    title={marcado ? `${nombre} (clic para quitarlo del filtro)` : `Incluir ${nombre.toLowerCase()}`}
                    onClick={() => alCambiar(marcado ? valor.filter((x) => x !== t) : [...valor, t])}><IconoTipo tipo={t} decorativo /></button>
          );
        })}
      </div>
    </div>
  );
}
