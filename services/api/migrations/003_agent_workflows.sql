-- FinCore Migration 003
-- Persistent financial agent workflow controls.

ALTER TABLE agent_runs
ADD CONSTRAINT agent_runs_state_check
CHECK (
    state IN (
        'created',
        'investigating',
        'awaiting_approval',
        'approved',
        'rejected',
        'completed',
        'failed'
    )
);

ALTER TABLE agent_runs
ADD CONSTRAINT agent_runs_step_count_check
CHECK (
    step_count >= 0
    AND step_count <= 10
);

CREATE UNIQUE INDEX approvals_one_per_run
ON approvals(agent_run_id);

CREATE INDEX agent_runs_tenant_state_idx
ON agent_runs(
    tenant_id,
    state,
    created_at DESC
);

CREATE INDEX approvals_status_idx
ON approvals(
    status,
    created_at DESC
);

ALTER TABLE approvals
ADD CONSTRAINT approvals_reviewer_consistency
CHECK (
    (
        status = 'pending'
        AND reviewer_id IS NULL
        AND reviewed_at IS NULL
    )
    OR
    (
        status IN ('approved', 'rejected')
        AND reviewer_id IS NOT NULL
        AND reviewed_at IS NOT NULL
    )
);