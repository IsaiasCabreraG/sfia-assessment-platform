-- Sprint 2 (cierre): «publicada» deja de ser un estado (HU-12-5), el link nace con cada ejecución (HU-16-5) y la
-- duración pasa a la ejecución (HU-12-4). Paso 2: limpieza. Aplicarlo SOLO cuando ya corra el código nuevo
-- (el anterior usa `published`, `share_token`, `published_at` y `designs.duration_minutes`).
UPDATE evaluation.evaluations SET status = 'draft' WHERE status = 'published';
ALTER TABLE evaluation.evaluations DROP CONSTRAINT IF EXISTS evaluations_status_check;
ALTER TABLE evaluation.evaluations ADD CONSTRAINT evaluations_status_check CHECK (status IN ('draft', 'discarded'));
ALTER TABLE evaluation.evaluations DROP COLUMN IF EXISTS share_token;
ALTER TABLE evaluation.evaluations DROP COLUMN IF EXISTS published_at;
ALTER TABLE evaluation.designs DROP COLUMN IF EXISTS duration_minutes;
