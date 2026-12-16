import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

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

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  try {
    const header = req.headers.authorization;

    if (!header?.startsWith("Bearer ")) {
      throw new AppError(
        401, "UNAUTHORIZED", "Authentication required"
      );
    }

    let payload: AuthUser;

    try {
      payload = jwt.verify(
        header.slice(7),
        env.JWT_ACCESS_SECRET,
        { algorithms: ["HS256"] }
      ) as AuthUser;
    } catch {
      throw new AppError(
        401, "INVALID_TOKEN", "Invalid or expired token"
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
    `, [payload.sessionId, payload.id]);

    if (!result.rowCount) {
      throw new AppError(
        401, "SESSION_REVOKED", "Session is no longer active"
      );
    }

    const user = result.rows[0];

    req.user = {
      id: user.id,
      tenantId: user.tenant_id,
      role: user.role,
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
    if (!req.user || !roles.includes(req.user.role)) {
      next(new AppError(
        403, "FORBIDDEN", "Insufficient permissions"
      ));
      return;
    }

    next();
  };
}