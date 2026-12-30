// URLs de los módulos del backend (se pueden cambiar con variables NEXT_PUBLIC_* en el entorno).
export const IDENTITY_URL = process.env.NEXT_PUBLIC_IDENTITY_URL ?? "http://localhost:8001";
export const CATALOG_URL = process.env.NEXT_PUBLIC_CATALOG_URL ?? "http://localhost:8002";
export const CONTENT_URL = process.env.NEXT_PUBLIC_CONTENT_URL ?? "http://localhost:8004";
export const BUILDER_URL = process.env.NEXT_PUBLIC_BUILDER_URL ?? "http://localhost:8005";
// Dirección del portal del postulante, a donde apuntan los links de acceso de cada invitado (el portal llega en el Sprint 3).
export const POSTULANTE_URL = process.env.NEXT_PUBLIC_POSTULANTE_URL ?? "http://localhost:5174/";
export const SCORING_URL = process.env.NEXT_PUBLIC_SCORING_URL ?? "http://localhost:8007";
export const ANALYTICS_URL = process.env.NEXT_PUBLIC_ANALYTICS_URL ?? "http://localhost:8008";
