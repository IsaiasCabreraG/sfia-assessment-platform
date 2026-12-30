// Tipos y formatos de la corrección y los reportes (Sprint 3).
export type EstadoInvitado = "not_started" | "in_progress" | "completed" | "abandoned";

export const ESTADO_INVITADO: Record<EstadoInvitado, string> = { not_started: "Sin comenzar", in_progress: "Rindiendo", completed: "Entregada", abandoned: "Abandonada" };

export interface Resultado { score: number | null; pending: number | null; answered: number; items: number }

export interface FilaInvitado {
  invitee_id: string; email: string; session_id: string | null; participant_name: string | null; status: EstadoInvitado;
  finish_reason: "submitted" | "timeout" | "focus" | null; focus_losses: number; result: Resultado | null;
}

export interface ResultadosEjecucion {
  execution: { id: string; evaluation_id: string; evaluation_name: string; name: string; state: string };
  invitees: FilaInvitado[];
}

export interface Criterio { name: string; weight: number; score: number; reason?: string }
export interface CriterioRubrica { name: string; weight: number; levels: { score: number; descriptor: string }[] }

export interface ItemRevision {
  position: number; type: string; statement: string; level: number; skill_code: string; skill_name: string; evaluation_goal: string;
  time_spent_ms: number; changes: number; estimated_minutes: number; comment: string | null;
  response: { option_id?: number; value?: boolean; text?: string; code?: string } | null;
  auto_score: number | null; ai_score: number | null; final_score: number | null; score: number | null;
  ai_details: { criteria: Criterio[]; summary: string } | null; ai_model: string | null; final_details: { criteria: Criterio[] } | null;
  options?: { id: number; text: string; is_correct: boolean }[]; correct_answer?: boolean;
  reference_answer?: string; code?: string; scenario?: string; unit_tests?: string; symptom_expected?: string; symptom_observed?: string;
  rubric?: CriterioRubrica[];
}

export interface Revision {
  session: { id: string; execution_id: string; email: string; participant_name: string; status: EstadoInvitado; finish_reason: string | null };
  items: ItemRevision[];
  summary: { score: number; pending: number; answered: number; items: number };
  focus_events: { position: number | null; away_ms: number | null; created_at: string }[];
}

export interface Percentil { percentile: number; group_size: number }
export interface ReporteSesion {
  session: Revision["session"]; execution_name: string; evaluation_name: string; total: Revision["summary"]; gap_threshold: number;
  skills: { code: string; name: string; score: number; items: number; pending: number; levels: number[]; gap: boolean }[];
  process: { total_ms: number; focus_losses: number; away_ms: number; changes: number;
    items: { position: number; type: string; skill_code: string; time_spent_ms: number; estimated_minutes: number; changes: number; score: number | null }[] };
  benchmark: { execution: Percentil | null; evaluation: Percentil | null };
}

export interface Comparacion {
  evaluation: { id: string; name: string };
  executions: { id: string; name: string; starts_at: string; ends_at: string; invited: number; started: number; completed: number; pending: number;
    average: number | null; min: number | null; max: number | null }[];
}

export function duracion(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s` : ""}`.trim();
}

export const puntos = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)} %`);

/** Descarga una tabla como CSV. Las celdas que empiezan como fórmula se neutralizan para las hojas de cálculo. */
export function descargarCsv(nombre: string, filas: (string | number | null)[][]) {
  const celda = (v: string | number | null) => {
    let t = v === null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
    return `"${t.replace(/"/g, '""')}"`;
  };
  const url = URL.createObjectURL(new Blob(["﻿" + filas.map((f) => f.map(celda).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = `${nombre.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "resultados"}.csv`; a.click();
  URL.revokeObjectURL(url);
}
