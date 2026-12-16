-- FinCore Migration 002
-- Upgrade AI token usage from integer to structured JSONB.
-- Preserve historical token totals where applicable.

ALTER TABLE ai_requests
    ALTER COLUMN token_usage TYPE JSONB
    USING jsonb_build_object(
        'input_tokens', 0,
        'output_tokens', 0,
        'total_tokens', COALESCE(token_usage, 0),
        'estimated', TRUE
    );

ALTER TABLE ai_requests
    ALTER COLUMN token_usage SET DEFAULT
    '{
        "input_tokens": 0,
        "output_tokens": 0,
        "total_tokens": 0,
        "estimated": true
    }'::jsonb;

ALTER TABLE ai_requests
    ALTER COLUMN token_usage SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ai_requests_correlation
    ON ai_requests(correlation_id);

CREATE INDEX IF NOT EXISTS idx_ai_requests_tenant_created
    ON ai_requests(tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_requests_status
    ON ai_requests(status);