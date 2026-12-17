import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";

import { env } from "../config/env";
import { pool } from "../config/db";
import { AppError } from "../utils/errors";

export interface AuthUser {
  id: string;
  tenantId: string;
  role: string;
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const roleSchema = z.enum([
  "customer",
  "support_agent",
  "operations_analyst",
  "finance_admin",
  "platform_admin"
]);

const tokenClaimsSchema = z.object({
  id: z.string().uuid(),
  sessionId: z.string().uuid(),
  exp: z.number().int().positive()
});

const databaseUserSchema = z.object({
  id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  role: roleSchema
});

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  try {
    const header = req.headers.authorization;

    if (!header?.startsWith("Bearer ")) {
      throw new AppError(
        401,
        "UNAUTHORIZED",
        "Authentication required"
      );
    }

    const token = header.slice(7);

    if (!token || token.length > 4096) {
      throw new AppError(
        401,
        "INVALID_TOKEN",
        "Invalid or expired token"
      );
    }

    let payload: z.infer<typeof tokenClaimsSchema>;

    try {
      const decoded = jwt.verify(
        token,
        env.JWT_ACCESS_SECRET,
        {
          algorithms: ["HS256"]
        }
      );

      payload = tokenClaimsSchema.parse(decoded);

    } catch {
      throw new AppError(
        401,
        "INVALID_TOKEN",
        "Invalid or expired token"
      );
    }

    const result = await pool.query(`
      SELECT u.id, u.tenant_id, u.role
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.id = $1
        AND u.id = $2
        AND s.revoked_at IS NULL
        AND s.expires_at > NOW()
        AND u.active = TRUE
    `, [
      payload.sessionId,
      payload.id
    ]);

    if (!result.rowCount) {
      throw new AppError(
        401,
        "SESSION_REVOKED",
        "Session is no longer active"
      );
    }

    const parsed = databaseUserSchema.safeParse(
      result.rows[0]
    );

    if (!parsed.success) {
      throw new AppError(
        403,
        "INVALID_IDENTITY",
        "Account identity is not authorized"
      );
    }

    req.user = {
      id: parsed.data.id,
      tenantId: parsed.data.tenant_id,
      role: parsed.data.role,
      sessionId: payload.sessionId
    };

    next();

  } catch (error) {
    next(error);
  }
}

export function requireRoles(...roles: string[]) {
  return (
    req: Request,
    _res: Response,
    next: NextFunction
  ) => {
    if (!req.user) {
      next(new AppError(
        401,
        "UNAUTHORIZED",
        "Authentication required"
      ));

      return;
    }

    if (!roles.includes(req.user.role)) {
      next(new AppError(
        403,
        "FORBIDDEN",
        "Insufficient permissions"
      ));

      return;
    }

    next();
  };
}