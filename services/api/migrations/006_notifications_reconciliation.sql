CREATE TABLE IF NOT EXISTS notification_contacts (
    user_id UUID PRIMARY KEY REFERENCES users(id),
    phone_number VARCHAR(20),
    sms_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (
        phone_number IS NULL
        OR phone_number ~ '^\+[1-9][0-9]{7,14}$'
    )
);

ALTER TABLE notification_events
    ADD COLUMN IF NOT EXISTS updated_at
        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS next_attempt_at
        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS payment_intent_id
        UUID REFERENCES payment_intents(id);

CREATE INDEX IF NOT EXISTS idx_notifications_pending
    ON notification_events(next_attempt_at, created_at)
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_notifications_tenant
    ON notification_events(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS reconciliation_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    status VARCHAR(30) NOT NULL,
    checked_count INTEGER NOT NULL DEFAULT 0,
    exception_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (status IN ('matched', 'review_required'))
);

CREATE TABLE IF NOT EXISTS reconciliation_findings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id UUID NOT NULL REFERENCES reconciliation_runs(id),
    payment_intent_id UUID NOT NULL REFERENCES payment_intents(id),
    finding_type VARCHAR(100) NOT NULL,
    expected_minor BIGINT,
    received_minor BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (run_id, payment_intent_id, finding_type)
);

CREATE INDEX IF NOT EXISTS idx_reconciliation_runs_tenant
    ON reconciliation_runs(tenant_id, created_at DESC);