-- Allow durable payment reservations before provider creation.
ALTER TABLE payment_intents
ALTER COLUMN provider_reference DROP NOT NULL;

-- Enforce one system funding wallet per tenant and currency.
CREATE UNIQUE INDEX IF NOT EXISTS
idx_payment_system_wallet
ON wallets (tenant_id, currency)
WHERE kind = 'system'
AND name = 'Payment Settlement Treasury';

-- Support provider event processing and recovery.
CREATE INDEX IF NOT EXISTS
idx_provider_events_payment
ON provider_events (payment_intent_id);

CREATE INDEX IF NOT EXISTS
idx_settlements_reconciliation
ON settlements (reconciliation_status, created_at);

-- Protect payment reservations from incomplete identifiers.
ALTER TABLE payment_intents
ADD CONSTRAINT payment_intent_reservation_check
CHECK (
    status <> 'creating'
    OR (
        idempotency_key IS NOT NULL
        AND request_hash IS NOT NULL
    )
);