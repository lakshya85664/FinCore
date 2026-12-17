import { withTransaction } from "../config/db";

import {
  notificationConfig as config,
} from "../config/notification";


export async function reconcileTenant(
  tenantId: string
) {

  return withTransaction(async client => {

    await client.query(`
      SELECT pg_advisory_xact_lock(
        hashtextextended($1, 0)
      )
    `, [`reconciliation-${tenantId}`]);

    const count = await client.query(`
      SELECT COUNT(*)::integer AS count
      FROM payment_intents
      WHERE tenant_id = $1
    `, [tenantId]);

    const findings = await client.query(`
      SELECT
        p.id AS payment_intent_id,
        'SETTLEMENT_MISMATCH' AS finding_type,
        s.expected_minor,
        s.received_minor
      FROM payment_intents p
      JOIN settlements s
        ON s.payment_intent_id = p.id
      WHERE p.tenant_id = $1
        AND (
          s.reconciliation_status = 'mismatch'
          OR s.expected_minor <> s.received_minor
          OR s.expected_minor <> p.amount_minor
        )

      UNION ALL

      SELECT
        p.id,
        'MISSING_SUCCESSFUL_SETTLEMENT',
        p.amount_minor,
        NULL::bigint
      FROM payment_intents p
      LEFT JOIN settlements s
        ON s.payment_intent_id = p.id
        AND s.status = 'completed'
      WHERE p.tenant_id = $1
        AND p.status = 'succeeded'
        AND s.id IS NULL

      UNION ALL

      SELECT
        p.id,
        'INVALID_SETTLEMENT_LEDGER',
        p.amount_minor,
        s.received_minor
      FROM payment_intents p
      JOIN settlements s
        ON s.payment_intent_id = p.id
      LEFT JOIN transactions t
        ON t.id = s.transaction_id
      WHERE p.tenant_id = $1
        AND s.status = 'completed'
        AND (
          t.id IS NULL
          OR t.tenant_id <> p.tenant_id
          OR t.amount_minor <> p.amount_minor
          OR t.destination_wallet_id <> p.wallet_id
          OR t.currency <> p.currency
          OR t.type <> 'funding'
          OR t.status NOT IN ('completed', 'reversed')
          OR (
            SELECT COUNT(*)
            FROM ledger_entries le
            WHERE le.transaction_id = t.id
          ) <> 2
          OR (
            SELECT COALESCE(SUM(
              CASE
                WHEN le.direction = 'debit'
                  THEN -le.amount_minor
                ELSE le.amount_minor
              END
            ), 0)
            FROM ledger_entries le
            WHERE le.transaction_id = t.id
          ) <> 0
        )

      UNION ALL

      SELECT DISTINCT
        p.id,
        'STALE_PROVIDER_EVENT',
        p.amount_minor,
        NULL::bigint
      FROM payment_intents p
      JOIN provider_events pe
        ON pe.payment_intent_id = p.id
      WHERE p.tenant_id = $1
        AND pe.status = 'received'
        AND pe.created_at <
            NOW() - ($2 * INTERVAL '1 minute')

      UNION ALL

      SELECT DISTINCT
        p.id,
        'PROVIDER_EVENT_REVIEW_REQUIRED',
        p.amount_minor,
        NULL::bigint
      FROM payment_intents p
      JOIN provider_events pe
        ON pe.payment_intent_id = p.id
      WHERE p.tenant_id = $1
        AND pe.status = 'review_required'
    `, [
      tenantId,
      config.RECONCILIATION_STALE_EVENT_MINUTES,
    ]);

    const checkedCount =
      count.rows[0].count;

    const exceptionCount =
      findings.rows.length;

    const status = exceptionCount
      ? "review_required"
      : "matched";

    const created = await client.query(`
      INSERT INTO reconciliation_runs (
        tenant_id,
        status,
        checked_count,
        exception_count
      )
      VALUES ($1, $2, $3, $4)
      RETURNING id, created_at
    `, [
      tenantId,
      status,
      checkedCount,
      exceptionCount,
    ]);

    const run = created.rows[0];

    for (const finding of findings.rows) {

      await client.query(`
        INSERT INTO reconciliation_findings (
          run_id,
          payment_intent_id,
          finding_type,
          expected_minor,
          received_minor
        )
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT DO NOTHING
      `, [
        run.id,
        finding.payment_intent_id,
        finding.finding_type,
        finding.expected_minor,
        finding.received_minor,
      ]);
    }

    return {
      runId: run.id,
      tenantId,
      status,
      checkedCount,
      exceptionCount,
      findings: findings.rows,
      createdAt: run.created_at,
    };
  });
}