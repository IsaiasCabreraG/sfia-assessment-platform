export const RUNTIME_URL = process.env.NEXT_PUBLIC_RUNTIME_URL ?? "http://localhost:8006";

export type ItemType = "single_choice" | "true_false" | "open_question" | "coding" | "system_design" | "debugging";

export const TIPOS: Record<ItemType, string> = {
  single_choice: "Alternativa única", true_false: "Verdadero o falso", open_question: "Pregunta de desarrollo",
  coding: "Desafío de programación", system_design: "Diseño de sistemas", debugging: "Depuración",
};

export interface Acceso {
  state: "ready" | "not_started" | "closed" | "in_progress" | "finished";
  evaluation_name: string; execution_name: string; email: string; starts_at: string; ends_at: string;
  duration_minutes: number; available_minutes: number; items_count: number; max_focus_losses: number | null;
}

export interface Sesion {
  id: string; status: "in_progress" | "completed" | "abandoned"; finish_reason: "submitted" | "timeout" | "focus" | null;
  evaluation_name: string; participant_name: string; remaining_ms: number; current_position: number | null;
  focus_losses: number; max_focus_losses: number | null; items: { position: number; type: ItemType; answered: boolean }[];
}

export interface Respuesta { option_id?: number; value?: boolean; text?: string; code?: string }

export interface ItemVista {
  position: number; remaining_ms: number; response: Respuesta | null;
  item: {
    type: ItemType; statement: string; estimated_minutes: number; options?: { id: number; text: string }[];
    language?: string; function_signature?: string; starter_code?: string | null; time_limit_seconds?: number; memory_limit_mb?: number;
    scenario?: string; functional_requirements?: string[] | null; non_functional_requirements?: string[] | null; constraints?: string[] | null;
    code?: string; symptom_input?: string | null; symptom_expected?: string; symptom_observed?: string;
  };
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, mensaje: string) { super(mensaje); this.status = status; }
}

export async function api<T>(ruta: string, opciones: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(`${RUNTIME_URL}${ruta}`, {
      method: opciones.method ?? "GET",
      headers: {
        ...(opciones.token ? { Authorization: `Bearer ${opciones.token}` } : {}),
        ...(opciones.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: opciones.body !== undefined ? JSON.stringify(opciones.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "No hay conexión con el servidor. Revisa tu internet; lo ya guardado no se pierde.");
  }
  const datos = await resp.json().catch(() => null);
  if (!resp.ok) throw new ApiError(resp.status, typeof datos?.detail === "string" ? datos.detail : `Error ${resp.status}`);
  return datos as T;
}
