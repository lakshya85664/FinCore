import { Router } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";

import { pool, withTransaction } from "../config/db";
import { authenticate, requireRoles } from "../middleware/auth";
import { AppError, asyncHandler } from "../utils/errors";
import { transfer, reverseTransaction } from "./ledger";
import { audit } from "../utils/audit";

export const financeRouter = Router();

financeRouter.use(authenticate);

const uuid = z.string().uuid();

const amount = z.number()
  .int()
  .positive()
  .max(10000000000);

const pagination = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0)
});

function idempotencyKey(value: unknown) {
  return z.string().min(8).max(150).parse(value);
}

async function confirmPassword(
  userId: string,
  password: string
) {
  const result = await pool.query(
    "SELECT password_hash FROM users WHERE id = $1",
    [userId]
  );

  if (
    !result.rowCount ||
    !await bcrypt.compare(
      password, result.rows[0].password_hash
    )
  ) {
    throw new AppError(
      403,
      "REAUTHENTICATION_FAILED",
      "Transaction confirmation failed"
    );
  }
}

financeRouter.get("/wallets", asyncHandler(
  async (req, res) => {
    const user = req.user!;

    const result = await pool.query(`
      SELECT id, name, currency, balance_minor,
             status, created_at
      FROM wallets
      WHERE tenant_id = $1 AND user_id = $2
      ORDER BY created_at DESC
    `, [user.tenantId, user.id]);

    res.json({ success: true, data: result.rows });
  }
));

financeRouter.post("/wallets",
  requireRoles("customer"),
  asyncHandler(async (req, res) => {
    const input = z.object({
      name: z.string().trim().min(2).max(120)
    }).parse(req.body);

    const user = req.user!;

    const wallet = await withTransaction(async client => {
      const result = await client.query(`
        INSERT INTO wallets (
          tenant_id, user_id, name, currency
        )
        VALUES ($1, $2, $3, 'INR')
        RETURNING *
      `, [user.tenantId, user.id, input.name]);

      await audit(client, {
        tenantId: user.tenantId,
        actorId: user.id,
        action: "WALLET_CREATED",
        resourceType: "wallet",
        resourceId: result.rows[0].id
      });

      return result.rows[0];
    });

    res.status(201).json({ success: true, data: wallet });
  })
);

financeRouter.get("/beneficiaries", asyncHandler(
  async (req, res) => {
    const result = await pool.query(`
      SELECT b.id, b.nickname, b.wallet_id,
             w.currency, b.created_at
      FROM beneficiaries b
      JOIN wallets w ON w.id = b.wallet_id
      WHERE b.owner_id = $1 AND b.tenant_id = $2
      ORDER BY b.created_at DESC
    `, [req.user!.id, req.user!.tenantId]);

    res.json({ success: true, data: result.rows });
  }
));

financeRouter.post("/beneficiaries",
  requireRoles("customer"),
  asyncHandler(async (req, res) => {
    const input = z.object({
      walletId: uuid,
      nickname: z.string().trim().min(2).max(120)
    }).parse(req.body);

    const user = req.user!;

    const result = await pool.query(`
      INSERT INTO beneficiaries (
        tenant_id, owner_id, wallet_id, nickname
      )
      SELECT $1, $2, id, $4
      FROM wallets
      WHERE id = $3
        AND tenant_id = $1
        AND kind = 'customer'
        AND status = 'active'
      RETURNING *
    `, [
      user.tenantId,
      user.id,
      input.walletId,
      input.nickname
    ]);

    if (!result.rowCount) {
      throw new AppError(
        404, "WALLET_NOT_FOUND", "Beneficiary wallet not found"
      );
    }

    res.status(201).json({
      success: true,
      data: result.rows[0]
    });
  })
);

financeRouter.post("/transfers",
  requireRoles("customer"),
  asyncHandler(async (req, res) => {
    const input = z.object({
      sourceWalletId: uuid,
      destinationWalletId: uuid,
      amountMinor: amount,
      confirmationPassword: z.string().min(1).max(72)
    }).parse(req.body);

    await confirmPassword(
      req.user!.id,
      input.confirmationPassword
    );

    const result = await transfer(req.user!, {
      sourceWalletId: input.sourceWalletId,
      destinationWalletId: input.destinationWalletId,
      amountMinor: input.amountMinor,
      idempotencyKey: idempotencyKey(
        req.headers["idempotency-key"]
      )
    });

    res.status(result.replayed ? 200 : 201).json({
      success: true,
      data: result
    });
  })
);

financeRouter.get("/transactions", asyncHandler(
  async (req, res) => {
    const { limit, offset } = pagination.parse(req.query);

    const user = req.user!;

    const result = await pool.query(`
      SELECT t.id, t.source_wallet_id,
             t.destination_wallet_id,
             t.amount_minor, t.currency,
             t.type, t.status, t.created_at
      FROM transactions t
      JOIN wallets s ON s.id = t.source_wallet_id
      JOIN wallets d ON d.id = t.destination_wallet_id
      WHERE t.tenant_id = $1
        AND (s.user_id = $2 OR d.user_id = $2)
      ORDER BY t.created_at DESC, t.id
      LIMIT $3 OFFSET $4
    `, [user.tenantId, user.id, limit, offset]);

    res.json({
      success: true,
      data: result.rows,
      pagination: { limit, offset }
    });
  }
));

for (const type of ["refund", "reversal"] as const) {
  financeRouter.post(
    `/transactions/:id/${type}`,
    requireRoles("finance_admin", "platform_admin"),
    asyncHandler(async (req, res) => {
      const transactionId = uuid.parse(req.params.id);

      const input = z.object({
        confirmationPassword: z.string().min(1).max(72)
      }).parse(req.body);

      await confirmPassword(
        req.user!.id,
        input.confirmationPassword
      );

      const result = await reverseTransaction(
        req.user!,
        transactionId,
        idempotencyKey(req.headers["idempotency-key"]),
        type
      );

      res.status(result.replayed ? 200 : 201).json({
        success: true,
        data: result
      });
    })
  );
}

financeRouter.get("/wallets/:id/statement", asyncHandler(
  async (req, res) => {
    const walletId = uuid.parse(req.params.id);

    const { limit, offset } = pagination.parse(req.query);

    const wallet = await pool.query(`
      SELECT id, name, balance_minor, currency
      FROM wallets
      WHERE id = $1 AND tenant_id = $2 AND user_id = $3
    `, [
      walletId,
      req.user!.tenantId,
      req.user!.id
    ]);

    if (!wallet.rowCount) {
      throw new AppError(
        404, "WALLET_NOT_FOUND", "Wallet not found"
      );
    }

    const entries = await pool.query(`
      SELECT transaction_id, direction, amount_minor,
             currency, created_at
      FROM ledger_entries
      WHERE wallet_id = $1
      ORDER BY created_at DESC, id
      LIMIT $2 OFFSET $3
    `, [walletId, limit, offset]);

    res.json({
      success: true,
      data: {
        wallet: wallet.rows[0],
        entries: entries.rows
      },
      pagination: { limit, offset }
    });
  }
));

financeRouter.post("/disputes",
  requireRoles("customer"),
  asyncHandler(async (req, res) => {
    const input = z.object({
      transactionId: uuid,
      reason: z.string().trim().min(10).max(1000)
    }).parse(req.body);

    const user = req.user!;

    const result = await pool.query(`
      INSERT INTO disputes (
        tenant_id, user_id, transaction_id, reason
      )
      SELECT $1, $2, t.id, $4
      FROM transactions t
      JOIN wallets s ON s.id = t.source_wallet_id
      JOIN wallets d ON d.id = t.destination_wallet_id
      WHERE t.id = $3 AND t.tenant_id = $1
        AND (s.user_id = $2 OR d.user_id = $2)
      RETURNING *
    `, [
      user.tenantId,
      user.id,
      input.transactionId,
      input.reason
    ]);

    if (!result.rowCount) {
      throw new AppError(
        404, "TRANSACTION_NOT_FOUND", "Transaction not found"
      );
    }

    res.status(201).json({
      success: true,
      data: result.rows[0]
    });
  })
);

financeRouter.get("/disputes", asyncHandler(
  async (req, res) => {
    const { limit, offset } = pagination.parse(req.query);

    const user = req.user!;

    const staff = [
      "support_agent",
      "operations_analyst",
      "finance_admin",
      "platform_admin"
    ].includes(user.role);

    const result = await pool.query(`
      SELECT * FROM disputes
      WHERE tenant_id = $1
        AND ($2::boolean OR user_id = $3)
      ORDER BY created_at DESC
      LIMIT $4 OFFSET $5
    `, [user.tenantId, staff, user.id, limit, offset]);

    res.json({ success: true, data: result.rows });
  }
));

financeRouter.patch("/disputes/:id",
  requireRoles("support_agent", "platform_admin"),
  asyncHandler(async (req, res) => {
    const id = uuid.parse(req.params.id);

    const input = z.object({
      status: z.enum(["investigating", "resolved", "rejected"]),
      resolution: z.string().trim().min(5).max(1000)
    }).parse(req.body);

    const user = req.user!;

    const dispute = await withTransaction(async client => {
      const result = await client.query(`
        UPDATE disputes
        SET status = $1, resolution = $2
        WHERE id = $3 AND tenant_id = $4
          AND status IN ('open', 'investigating')
        RETURNING *
      `, [
        input.status,
        input.resolution,
        id,
        user.tenantId
      ]);

      if (!result.rowCount) {
        throw new AppError(
          404, "DISPUTE_UNAVAILABLE", "Dispute unavailable"
        );
      }

      await audit(client, {
        tenantId: user.tenantId,
        actorId: user.id,
        action: "DISPUTE_UPDATED",
        resourceType: "dispute",
        resourceId: id,
        metadata: { status: input.status }
      });

      return result.rows[0];
    });

    res.json({ success: true, data: dispute });
  })
);

financeRouter.get("/operations/summary",
  requireRoles(
    "operations_analyst",
    "finance_admin",
    "platform_admin"
  ),
  asyncHandler(async (req, res) => {
    const result = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM wallets
          WHERE tenant_id = $1) AS wallets,
        (SELECT COUNT(*) FROM transactions
          WHERE tenant_id = $1) AS transactions,
        (SELECT COUNT(*) FROM disputes
          WHERE tenant_id = $1
            AND status = 'open') AS open_disputes,
        (SELECT COUNT(*) FROM risk_alerts
          WHERE tenant_id = $1
            AND status = 'open') AS risk_alerts,
        (SELECT COALESCE(SUM(
          CASE WHEN l.direction = 'credit'
            THEN l.amount_minor
            ELSE -l.amount_minor END
        ), 0)
        FROM ledger_entries l
        JOIN transactions t ON t.id = l.transaction_id
        WHERE t.tenant_id = $1) AS ledger_difference_minor
    `, [req.user!.tenantId]);

    res.json({
      success: true,
      data: result.rows[0]
    });
  })
);

financeRouter.get("/operations/audit",
  requireRoles("finance_admin", "platform_admin"),
  asyncHandler(async (req, res) => {
    const { limit, offset } = pagination.parse(req.query);

    const result = await pool.query(`
      SELECT * FROM audit_events
      WHERE tenant_id = $1
      ORDER BY created_at DESC
      LIMIT $2 OFFSET $3
    `, [req.user!.tenantId, limit, offset]);

    res.json({ success: true, data: result.rows });
  })
);