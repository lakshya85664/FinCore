
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { mfaSchema } from "@/schemas/auth";
import { tokenPairSchema } from "@/types/auth";

export const runtime = "nodejs";

const COOKIE_NAME = "fincore_refresh";

const API_TARGET = (
  process.env.API_PROXY_TARGET ||
  "http://127.0.0.1:4100"
).replace(/\/+$/, "");

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/api/session",
};

function failure(
  status: number,
  code: string,
  message: string
) {
  return NextResponse.json(
    {
      success: false,
      error: { code, message },
    },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

function clearCookie(response: NextResponse) {
  response.cookies.set(COOKIE_NAME, "", {
    ...cookieOptions,
    maxAge: 0,
  });

  return response;
}

async function upstream(
  path: string,
  body?: unknown,
  token?: string
) {
  return fetch(`${API_TARGET}/api/v1/auth${path}`, {
    method: "POST",

    headers: {
      "Content-Type": "application/json",

      ...(token
        ? { Authorization: `Bearer ${token}` }
        : {}),
    },

    body: JSON.stringify(body ?? {}),

    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
}

const tokenEnvelope = z.object({
  success: z.literal(true),
  data: tokenPairSchema,
});

function sessionResponse(
  data: z.infer<typeof tokenPairSchema>
) {
  const response = NextResponse.json(
    {
      success: true,
      data: {
        accessToken: data.accessToken,
      },
    },
    {
      headers: { "Cache-Control": "no-store" },
    }
  );

  response.cookies.set(
    COOKIE_NAME,
    data.refreshToken,
    {
      ...cookieOptions,
      maxAge: 7 * 24 * 60 * 60,
    }
  );

  return response;
}

export async function POST(
  request: NextRequest,
  context: {
    params: Promise<{ action: string }>;
  }
) {
  const { action } = await context.params;

  // Protect cookie-based session operations
  // against cross-origin requests.
  const origin = request.headers.get("origin");

  const expectedOrigin =
    process.env.APP_ORIGIN ||
    request.nextUrl.origin;

  if (
    origin !== expectedOrigin ||
    request.headers.get("sec-fetch-site") === "cross-site"
  ) {
    return failure(
      403,
      "ORIGIN_DENIED",
      "Request origin is not allowed"
    );
  }

  try {
    if (action === "verify") {
      const input = mfaSchema.safeParse(
        await request.json().catch(() => null)
      );

      if (!input.success) {
        return failure(
          400,
          "INVALID_MFA_INPUT",
          "Invalid verification details"
        );
      }

      const result = await upstream(
        "/verify-mfa",
        input.data
      );

      if (!result.ok) {
        return failure(
          result.status,
          "MFA_FAILED",
          "Verification failed or challenge expired"
        );
      }

      const parsed = tokenEnvelope.parse(
        await result.json()
      );

      return sessionResponse(parsed.data);
    }

    const refreshToken =
      request.cookies.get(COOKIE_NAME)?.value;

    if (action === "refresh") {
      if (!refreshToken) {
        return failure(
          401,
          "SESSION_REQUIRED",
          "Please sign in"
        );
      }

      const result = await upstream(
        "/refresh",
        { refreshToken }
      );

      if (result.status === 401) {
        return clearCookie(
          failure(
            401,
            "SESSION_EXPIRED",
            "Your session has expired"
          )
        );
      }

      if (!result.ok) {
        return failure(
          503,
          "REFRESH_UNAVAILABLE",
          "Unable to refresh the session"
        );
      }

      const parsed = tokenEnvelope.parse(
        await result.json()
      );

      return sessionResponse(parsed.data);
    }

    if (action === "logout") {
      let token = request.headers
        .get("authorization")
        ?.replace(/^Bearer\s+/i, "");

      if (token) {
        const result = await upstream(
          "/logout",
          {},
          token
        );

        if (result.ok) {
          return clearCookie(
            NextResponse.json({ success: true })
          );
        }

        if (result.status !== 401) {
          return failure(
            503,
            "LOGOUT_UNAVAILABLE",
            "Unable to revoke the session"
          );
        }
      }

      if (refreshToken) {
        const refreshed = await upstream(
          "/refresh",
          { refreshToken }
        );

        if (refreshed.ok) {
          const parsed = tokenEnvelope.parse(
            await refreshed.json()
          );

          token = parsed.data.accessToken;

          const result = await upstream(
            "/logout",
            {},
            token
          );

          if (!result.ok) {
            const response = failure(
              503,
              "LOGOUT_UNAVAILABLE",
              "Unable to revoke the session"
            );

            response.cookies.set(
              COOKIE_NAME,
              parsed.data.refreshToken,
              {
                ...cookieOptions,
                maxAge: 7 * 24 * 60 * 60,
              }
            );

            return response;
          }
        } else if (refreshed.status !== 401) {
          return failure(
            503,
            "LOGOUT_UNAVAILABLE",
            "Unable to revoke the session"
          );
        }
      }

      return clearCookie(
        NextResponse.json({ success: true })
      );
    }

    return failure(
      404,
      "NOT_FOUND",
      "Unknown session operation"
    );

  } catch {
    return failure(
      503,
      "SESSION_SERVICE_UNAVAILABLE",
      "Authentication service temporarily unavailable"
    );
  }
}
