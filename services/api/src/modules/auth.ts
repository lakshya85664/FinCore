import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { rateLimit } from "express-rate-limit";

import { pool, withTransaction } from "../config/db";
import { env } from "../config/env";
import { AppError, asyncHandler } from "../utils/errors";
import { authenticate } from "../middleware/auth";
import { audit } from "../utils/audit";

export const authRouter = Router();

const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false
});

function accessToken(user: any, sessionId: string) {
  return jwt.sign({
    id: user.id,
    tenantId: user.tenant_id,
    role: user.role,
    sessionId
  }, env.JWT_ACCESS_SECRET, {
    algorithm: "HS256",
    expiresIn: "15m"
  });
}

authRouter.post("/register", authLimiter, asyncHandler(
  async (req, res) => {
    const input = z.object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().email().max(255),
      password: z.string().min(10).max(72)
    }).parse(req.body);

    const user = await withTransaction(async client => {
      const tenant = await client.query(`
        SELECT id FROM tenants
        WHERE name = 'FinCore Demo'
        LIMIT 1
      `);

      if (!tenant.rowCount) {
        throw new AppError(
          503, "SETUP_REQUIRED", "Demo tenant not initialized"
        );
      }

      const passwordHash = await bcrypt.hash(input.password, 12);

      const result = await client.query(`
        INSERT INTO users (
          tenant_id, email, password_hash, full_name, role
        )
        VALUES ($1, $2, $3, $4, 'customer')
        RETURNING id, tenant_id, email, full_name, role
      `, [
        tenant.rows[0].id,
        input.email.toLowerCase(),
        passwordHash,
        input.fullName
      ]);

      return result.rows[0];
    });

    res.status(201).json({ success: true, data: user });
  }
));

authRouter.post("/login", authLimiter, asyncHandler(
  async (req, res) => {
    const input = z.object({
      email: z.string().email(),
      password: z.string().min(1).max(72)
    }).parse(req.body);

    const result = await pool.query(`
      SELECT * FROM users
      WHERE email = $1 AND active = TRUE
    `, [input.email.toLowerCase()]);

    const user = result.rows[0];

    if (!user || !await bcrypt.compare(
      input.password, user.password_hash
    )) {
      throw new AppError(
        401, "INVALID_CREDENTIALS", "Invalid email or password"
      );
    }

    const code = String(randomInt(100000, 1000000));

    const challenge = await pool.query(`
      INSERT INTO auth_challenges (
        user_id, code_hash, expires_at
      )
      VALUES ($1, $2, NOW() + INTERVAL '5 minutes')
      RETURNING id
    `, [
      user.id,
      hash(code + env.INTERNAL_SERVICE_TOKEN)
    ]);

    // Local-only simulated MFA delivery.
    if (env.APP_ENV === "development") {
      console.log(
        `[SIMULATED MFA] ${challenge.rows[0].id}: ${code}`
      );
    }

    res.json({
      success: true,
      data: {
        mfaRequired: true,
        challengeId: challenge.rows[0].id
      }
    });
  }
));

authRouter.post("/verify-mfa", authLimiter, asyncHandler(
  async (req, res) => {
    const input = z.object({
      challengeId: z.string().uuid(),
      code: z.string().regex(/^\d{6}$/)
    }).parse(req.body);

    const result = await withTransaction(async client => {
      const challengeResult = await client.query(`
        SELECT c.*, u.tenant_id, u.role, u.active
        FROM auth_challenges c
        JOIN users u ON u.id = c.user_id
        WHERE c.id = $1
        FOR UPDATE OF c
      `, [input.challengeId]);

      const challenge = challengeResult.rows[0];

      if (
        !challenge ||
        !challenge.active ||
        challenge.consumed_at ||
        new Date(challenge.expires_at) <= new Date() ||
        challenge.attempts >= 5
      ) {
        return null;
      }

      await client.query(`
        UPDATE auth_challenges
        SET attempts = attempts + 1
        WHERE id = $1
      `, [challenge.id]);

      if (
        challenge.code_hash !==
        hash(input.code + env.INTERNAL_SERVICE_TOKEN)
      ) {
        return null;
      }

      await client.query(`
        UPDATE auth_challenges
        SET consumed_at = NOW()
        WHERE id = $1
      `, [challenge.id]);

      const refreshToken = randomBytes(48).toString("hex");

      const session = await client.query(`
        INSERT INTO sessions (
          user_id, refresh_hash, expires_at
        )
        VALUES ($1, $2, NOW() + INTERVAL '7 days')
        RETURNING id
      `, [challenge.user_id, hash(refreshToken)]);

      await audit(client, {
        tenantId: challenge.tenant_id,
        actorId: challenge.user_id,
        action: "LOGIN_SUCCESS",
        resourceType: "session",
        resourceId: session.rows[0].id
      });

      return {
        accessToken: accessToken({
          id: challenge.user_id,
          tenant_id: challenge.tenant_id,
          role: challenge.role
        }, session.rows[0].id),
        refreshToken,
        role: challenge.role
      };
    });

    if (!result) {
      throw new AppError(
        401, "INVALID_MFA", "Invalid or expired MFA challenge"
      );
    }

    res.json({ success: true, data: result });
  }
));

authRouter.post("/refresh", authLimiter, asyncHandler(
  async (req, res) => {
    const input = z.object({
      refreshToken: z.string().length(96)
    }).parse(req.body);

    const result = await withTransaction(async client => {
      const sessionResult = await client.query(`
        SELECT s.id AS session_id, u.*
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.refresh_hash = $1
          AND s.revoked_at IS NULL
          AND s.expires_at > NOW()
          AND u.active = TRUE
        FOR UPDATE OF s
      `, [hash(input.refreshToken)]);

      const user = sessionResult.rows[0];

      if (!user) {
        throw new AppError(
          401, "INVALID_REFRESH", "Invalid refresh token"
        );
      }

      const refreshToken = randomBytes(48).toString("hex");

      await client.query(`
        UPDATE sessions
        SET refresh_hash = $1
        WHERE id = $2
      `, [hash(refreshToken), user.session_id]);

      return {
        accessToken: accessToken(user, user.session_id),
        refreshToken
      };
    });

    res.json({ success: true, data: result });
  }
));

authRouter.post("/logout", authenticate, asyncHandler(
  async (req, res) => {
    await pool.query(`
      UPDATE sessions SET revoked_at = NOW()
      WHERE id = $1
    `, [req.user!.sessionId]);

    res.json({ success: true });
  }
));

authRouter.get("/me", authenticate, asyncHandler(
  async (req, res) => {
    const result = await pool.query(`
      SELECT id, email, full_name, role, tenant_id
      FROM users WHERE id = $1
    `, [req.user!.id]);

    res.json({ success: true, data: result.rows[0] });
  }
));