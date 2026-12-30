"use client";

// Tipo (ícono y color), skill (con el color de su categoría) y nivel de responsabilidad (número y color) de un ítem,
// para las pantallas donde solo se tiene el código de la skill (revisión de respuestas).
import { useEffect, useState } from "react";
import { api } from "./api";
import { colorDe } from "./categorias";
import { CATALOG_URL } from "./config";
import { IconoTipo } from "./IconoTipo";
import { NivelChip } from "./Niveles";
import { NOMBRE_TIPO } from "./tipos";
import type { Skill } from "./types";

let categorias: Promise<Record<string, string | null>> | null = null;
const cargarCategorias = () => (categorias ??= api<Skill[]>("docente", `${CATALOG_URL}/skills`)
  .then((l) => Object.fromEntries(l.map((s) => [s.code, s.category])))
  .catch(() => { categorias = null; return {}; }));

export function EtiquetasItem({ tipo, skillCode, skillName, nivel }: { tipo: string; skillCode: string; skillName?: string; nivel: number }) {
  const [porCodigo, setPorCodigo] = useState<Record<string, string | null>>({});
  useEffect(() => { cargarCategorias().then(setPorCodigo); }, []);
  const color = colorDe(porCodigo[skillCode] ?? null);
  return (
    <span className="etiquetas-item">
      <IconoTipo tipo={tipo} decorativo /> <span>{NOMBRE_TIPO[tipo] ?? tipo}</span>
      <span className="skill-codigo" style={{ background: color }} title={skillName}>{skillCode}</span>
      <NivelChip nivel={nivel} color={color} />
    </span>
  );
}
