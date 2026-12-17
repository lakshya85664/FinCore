-- FinCore Batch 03: Payment processing infrastructure

ALTER TABLE payment_intents
ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(150),
ADD COLUMN IF NOT EXISTS request_hash TEXT,
ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ
    NOT NULL DEFAULT NOW(),
ADD COLUMN IF NOT EXISTS failure_reason TEXT,
ADD COLUMN IF NOT EXISTS provider_metadata JSONB
    NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE payment_intents
DROP CONSTRAINT IF EXISTS payment_intents_status_check;

ALTER TABLE payment_intents
ADD CONSTRAINT payment_intents_status_check
CHECK (
    status IN (
        'creating',
        'pending',
        'processing',
        'succeeded',
        'failed',
        'expired',
        'cancelled'
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS
idx_payment_intents_idempotency
ON payment_intents (
    tenant_id,
    user_id,
    idempotency_key
);

CREATE INDEX IF NOT EXISTS
idx_payment_intents_owner
ON payment_intents (
    tenant_id,
    user_id,
    created_at DESC
);

CREATE INDEX IF NOT EXISTS
idx_payment_intents_status
ON payment_intents (status, expires_at);

ALTER TABLE provider_events
ADD COLUMN IF NOT EXISTS payload_hash TEXT,
ADD COLUMN IF NOT EXISTS payment_intent_id UUID
    REFERENCES payment_intents(id),
ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS attempts INTEGER
    NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS last_error TEXT;

CREATE INDEX IF NOT EXISTS
idx_provider_events_status
ON provider_events (status, created_at);

ALTER TABLE settlements
ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ
    NOT NULL DEFAULT NOW(),
ADD COLUMN IF NOT EXISTS reconciliation_status VARCHAR(30)
    NOT NULL DEFAULT 'pending',
ADD COLUMN IF NOT EXISTS failure_reason TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS
idx_settlements_transaction
ON settlements (transaction_id)
WHERE transaction_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS notification_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    tenant_id UUID NOT NULL
        REFERENCES tenants(id),

    user_id UUID NOT NULL
        REFERENCES users(id),

    channel VARCHAR(20) NOT NULL
        CHECK (channel IN ('email', 'sms')),

    event_type VARCHAR(100) NOT NULL,

    recipient TEXT NOT NULL,

    payload JSONB NOT NULL DEFAULT '{}'::jsonb,

    idempotency_key VARCHAR(150) NOT NULL UNIQUE,

    status VARCHAR(30) NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'processing',
                'sent',
                'failed'
            )
        ),

    attempts INTEGER NOT NULL DEFAULT 0,

    provider_reference TEXT,

    last_error TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    sent_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS payment_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    topic VARCHAR(100) NOT NULL,

    aggregate_id UUID NOT NULL,

    payload JSONB NOT NULL DEFAULT '{}'::jsonb,

    deduplication_key VARCHAR(150) NOT NULL UNIQUE,

    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (
            status IN (
                'pending',
                'published'
            )
        ),

    attempts INTEGER NOT NULL DEFAULT 0,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    published_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS
idx_payment_outbox_pending
ON payment_outbox (created_at)
WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS
idx_notification_events_status
ON notification_events (status, created_at);