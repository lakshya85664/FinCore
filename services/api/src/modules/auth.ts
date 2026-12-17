import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomBytes, randomInt } from "node:crypto";
import { rateLimit } from "express-rate-limit";

import { pool, withTransaction } from "../config/db";
import { env } from "../config/env";
import { AppError, asyncHandler } from "../utils/errors";
import { authenticate } from "../middleware/auth";
import { audit } from "../utils/audit";

import {
  registrationSchema,
  loginSchema,
  mfaVerificationSchema,
  refreshSchema,
  sha256 as hash,
  secureHashEquals
} from "../utils/security";

export const authRouter = Router();

// ============================================================
// Authentication rate limiting
// ============================================================

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false
});

// ============================================================
// Access token generation
// ============================================================

function accessToken(
  user: {
    id: string;
    tenant_id: string;
    role: string;
  },
  sessionId: string
) {
  return jwt.sign(
    {
      id: user.id,
      tenantId: user.tenant_id,
      role: user.role,
      sessionId
    },
    env.JWT_ACCESS_SECRET,
    {
      algorithm: "HS256",
      expiresIn: "15m"
    }
  );
}

// ============================================================
// Customer registration
// ============================================================

authRouter.post(
  "/register",
  authLimiter,
  asyncHandler(async (req, res) => {
    const input = registrationSchema.parse(req.body);

    const user = await withTransaction(async client => {
      const tenant = await client.query(`
        SELECT id FROM tenants
        WHERE name = 'FinCore Demo'
        LIMIT 1
      `);

      if (!tenant.rowCount) {
        throw new AppError(
          503,
          "SETUP_REQUIRED",
          "Demo tenant not initialized"
        );
      }

      const passwordHash = await bcrypt.hash(
        input.password,
        12
      );

      const result = await client.query(`
        INSERT INTO users (
          tenant_id,
          email,
          password_hash,
          full_name,
          role
        )
        VALUES ($1, $2, $3, $4, 'customer')
        RETURNING
          id,
          tenant_id,
          email,
          full_name,
          role
      `, [
        tenant.rows[0].id,
        input.email,
        passwordHash,
        input.fullName
      ]);

      return result.rows[0];
    });

    res.status(201).json({
      success: true,
      data: user
    });
  })
);

// ============================================================
// Login and MFA challenge creation
// ============================================================

authRouter.post(
  "/login",
  authLimiter,
  asyncHandler(async (req, res) => {
    const input = loginSchema.parse(req.body);

    const result = await pool.query(`
      SELECT * FROM users
      WHERE email = $1
        AND active = TRUE
    `, [input.email]);

    const user = result.rows[0];

    if (
      !user ||
      !await bcrypt.compare(
        input.password,
        user.password_hash
      )
    ) {
      throw new AppError(
        401,
        "INVALID_CREDENTIALS",
        "Invalid email or password"
      );
    }

    const code = String(
      randomInt(100000, 1000000)
    );

    const challenge = await pool.query(`
      INSERT INTO auth_challenges (
        user_id,
        code_hash,
        expires_at
      )
      VALUES (
        $1,
        $2,
        NOW() + INTERVAL '5 minutes'
      )
      RETURNING id
    `, [
      user.id,
      hash(code + env.INTERNAL_SERVICE_TOKEN)
    ]);

    // Local-only simulated MFA delivery.
    // Never expose MFA codes in production logs.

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
  })
);

// ============================================================
// MFA verification and session creation
// ============================================================

authRouter.post(
  "/verify-mfa",
  authLimiter,
  asyncHandler(async (req, res) => {
    const input = mfaVerificationSchema.parse(
      req.body
    );

    const result = await withTransaction(
      async client => {
        const challengeResult = await client.query(`
          SELECT
            c.*,
            u.tenant_id,
            u.role,
            u.active
          FROM auth_challenges c
          JOIN users u ON u.id = c.user_id
          WHERE c.id = $1
          FOR UPDATE OF c
        `, [input.challengeId]);

        const challenge =
          challengeResult.rows[0];

        // Reject invalid, expired, consumed,
        // disabled or exhausted challenges.

        if (
          !challenge ||
          !challenge.active ||
          challenge.consumed_at ||
          new Date(challenge.expires_at) <= new Date() ||
          challenge.attempts >= 5
        ) {
          return null;
        }

        // Persist the verification attempt,
        // including unsuccessful attempts.

        await client.query(`
          UPDATE auth_challenges
          SET attempts = attempts + 1
          WHERE id = $1
        `, [challenge.id]);

        // Constant-time hash comparison.

        if (
          !secureHashEquals(
            challenge.code_hash,
            hash(
              input.code +
              env.INTERNAL_SERVICE_TOKEN
            )
          )
        ) {
          return null;
        }

        // Prevent successful MFA challenge replay.

        await client.query(`
          UPDATE auth_challenges
          SET consumed_at = NOW()
          WHERE id = $1
        `, [challenge.id]);

        // Generate a cryptographically secure
        // opaque refresh token.

        const refreshToken = randomBytes(48)
          .toString("hex");

        const session = await client.query(`
          INSERT INTO sessions (
            user_id,
            refresh_hash,
            expires_at
          )
          VALUES (
            $1,
            $2,
            NOW() + INTERVAL '7 days'
          )
          RETURNING id
        `, [
          challenge.user_id,
          hash(refreshToken)
        ]);

        // Record successful authentication.

        await audit(client, {
          tenantId: challenge.tenant_id,
          actorId: challenge.user_id,
          action: "LOGIN_SUCCESS",
          resourceType: "session",
          resourceId: session.rows[0].id
        });

        return {
          accessToken: accessToken(
            {
              id: challenge.user_id,
              tenant_id: challenge.tenant_id,
              role: challenge.role
            },
            session.rows[0].id
          ),
          refreshToken,
          role: challenge.role
        };
      }
    );

    if (!result) {
      throw new AppError(
        401,
        "INVALID_MFA",
        "Invalid or expired MFA challenge"
      );
    }

    res.setHeader(
      "Cache-Control",
      "no-store"
    );

    res.json({
      success: true,
      data: result
    });
  })
);

// ============================================================
// Refresh token rotation
// ============================================================

authRouter.post(
  "/refresh",
  authLimiter,
  asyncHandler(async (req, res) => {
    const input = refreshSchema.parse(req.body);

    const result = await withTransaction(
      async client => {
        const sessionResult = await client.query(`
          SELECT
            s.id AS session_id,
            u.*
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
            401,
            "INVALID_REFRESH",
            "Invalid refresh token"
          );
        }

        // Rotate the refresh token.
        // The previous token becomes invalid.

        const refreshToken = randomBytes(48)
          .toString("hex");

        await client.query(`
          UPDATE sessions
          SET refresh_hash = $1
          WHERE id = $2
        `, [
          hash(refreshToken),
          user.session_id
        ]);

        return {
          accessToken: accessToken(
            user,
            user.session_id
          ),
          refreshToken
        };
      }
    );

    res.setHeader(
      "Cache-Control",
      "no-store"
    );

    res.json({
      success: true,
      data: result
    });
  })
);

// ============================================================
// Logout and audited session revocation
// ============================================================

authRouter.post(
  "/logout",
  authenticate,
  asyncHandler(async (req, res) => {
    const actor = req.user!;

    await withTransaction(async client => {
      const result = await client.query(`
        UPDATE sessions
        SET revoked_at = NOW()
        WHERE id = $1
          AND user_id = $2
          AND revoked_at IS NULL
        RETURNING id
      `, [
        actor.sessionId,
        actor.id
      ]);

      // Record logout only when a session
      // was successfully revoked.

      if (result.rowCount) {
        await audit(client, {
          tenantId: actor.tenantId,
          actorId: actor.id,
          action: "LOGOUT_SUCCESS",
          resourceType: "session",
          resourceId: actor.sessionId
        });
      }
    });

    res.setHeader(
      "Cache-Control",
      "no-store"
    );

    res.json({
      success: true
    });
  })
);

// ============================================================
// Authenticated user profile
// ============================================================

authRouter.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    const result = await pool.query(`
      SELECT
        id,
        email,
        full_name,
        role,
        tenant_id
      FROM users
      WHERE id = $1
    `, [req.user!.id]);

    res.setHeader(
      "Cache-Control",
      "no-store"
    );

    res.json({
      success: true,
      data: result.rows[0]
    });
  })
);