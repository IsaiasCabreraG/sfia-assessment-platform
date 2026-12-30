-- Sprint 2 (cierre): ejecuciones con duración propia (HU-12-4) y fecha de alta de los invitados.
-- Paso 1: solo agrega columnas, así que también lo tolera el código anterior. Se puede aplicar con el sistema en marcha.
ALTER TABLE evaluation.executions
    ADD COLUMN IF NOT EXISTS duration_minutes int NOT NULL DEFAULT 30 CHECK (duration_minutes > 0);
ALTER TABLE evaluation.execution_invitees
    ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
