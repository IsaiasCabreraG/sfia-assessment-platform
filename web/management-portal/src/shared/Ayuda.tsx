"use client";

// Texto con una explicación o un ejemplo que aparece al pasar el cursor (o al enfocarlo con el teclado) por encima.
// Se reconoce por el subrayado de puntos (HU-06-2).
import type { ReactNode } from "react";

/** Ícono «i» junto a un título de campo cuya explicación es un concepto (HU-06-2): se abre con el cursor, con el foco del
 *  teclado o con un clic (en pantallas táctiles). Para lo que se entiende solo, basta `title` o `Ayuda`. */
export function AyudaI({ texto }: { texto: string }) {
  return <span className="ayuda-i" tabIndex={0} role="note" aria-description={texto} data-texto={texto}
               onClick={(e) => { e.preventDefault(); e.stopPropagation(); e.currentTarget.focus(); }} />;
}

export function Ayuda({ texto, children }: { texto: string; children: ReactNode }) {
  return <span className="ayuda" tabIndex={0} aria-description={texto} data-texto={texto}>{children}</span>;
}
