-- Sprint 3 (prototipo): runtime (HU-17 a HU-19, HU-39, HU-40), corrección (HU-20, 22, 23) y marcas (HU-35). Aditiva.
ALTER TABLE evaluation.executions ADD COLUMN IF NOT EXISTS shuffle_options boolean NOT NULL DEFAULT false;
ALTER TABLE evaluation.executions ADD COLUMN IF NOT EXISTS max_focus_losses int CHECK (max_focus_losses >= 1);

CREATE TABLE IF NOT EXISTS evaluation.discriminating_items (
    owner_id uuid NOT NULL REFERENCES identity.users(id),
    item_id  uuid NOT NULL REFERENCES content.items(id) ON DELETE CASCADE,
    PRIMARY KEY (owner_id, item_id)
);

CREATE SCHEMA IF NOT EXISTS execution;

-- Una sesión por invitado: un solo intento (un nuevo intento es otra ejecución, HU-34).
CREATE TABLE IF NOT EXISTS execution.sessions (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    execution_id     uuid        NOT NULL REFERENCES evaluation.executions(id),
    invitee_id       uuid        NOT NULL UNIQUE REFERENCES evaluation.execution_invitees(id),
    participant_name varchar     NOT NULL,
    status           varchar     NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed', 'abandoned')),
    finish_reason    varchar     CHECK (finish_reason IN ('submitted', 'timeout', 'focus')),
    started_at       timestamptz NOT NULL DEFAULT now(),
    expires_at       timestamptz NOT NULL,
    finished_at      timestamptz,
    current_position int,
    current_since    timestamptz
);

-- Los ítems de la sesión se fijan (con su versión) al iniciarla.
CREATE TABLE IF NOT EXISTS execution.attempts (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id      uuid NOT NULL REFERENCES execution.sessions(id),
    item_version_id uuid NOT NULL REFERENCES content.item_versions(id),
    position        int  NOT NULL CHECK (position >= 1),
    option_order    int[],                          -- orden en que se mostraron las alternativas (HU-39)
    first_viewed_at timestamptz,
    answered_at     timestamptz,
    time_spent_ms   bigint NOT NULL DEFAULT 0,
    changes         int    NOT NULL DEFAULT 0,      -- veces que se cambió una respuesta ya guardada
    UNIQUE (session_id, position)
);

CREATE TABLE IF NOT EXISTS execution.responses (
    attempt_id uuid PRIMARY KEY REFERENCES execution.attempts(id),
    payload    jsonb       NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS execution.focus_events (
    id         bigserial PRIMARY KEY,
    session_id uuid        NOT NULL REFERENCES execution.sessions(id),
    position   int,
    away_ms    int,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE SCHEMA IF NOT EXISTS scoring;

-- Puntajes de 0 a 1. `auto_score`: comparación exacta. `ai_*`: recomendación del juez. `final_score`: decisión del docente.
CREATE TABLE IF NOT EXISTS scoring.results (
    attempt_id  uuid PRIMARY KEY REFERENCES execution.attempts(id),
    auto_score  numeric(5,4),
    ai_score    numeric(5,4),
    ai_details  jsonb,
    ai_model    varchar,
    ai_at       timestamptz,
    final_score numeric(5,4) CHECK (final_score BETWEEN 0 AND 1),
    final_details jsonb,
    comment     text,
    reviewer_id uuid REFERENCES identity.users(id),
    reviewed_at timestamptz
);
