import { z } from "zod";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "/api/v1";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type ApiOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  token?: string;
  idempotencyKey?: string;
  signal?: AbortSignal;
};

const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

export async function requestJson<T>(
  url: string,
  schema: z.ZodType<T>,
  options: ApiOptions = {}
): Promise<T> {
  const headers = new Headers({
    Accept: "application/json",
  });

  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  if (options.token) {
    headers.set(
      "Authorization",
      `Bearer ${options.token}`
    );
  }

  if (options.idempotencyKey) {
    headers.set(
      "Idempotency-Key",
      options.idempotencyKey
    );
  }

  const timeout = AbortSignal.timeout(35_000);

  const signal = options.signal
    ? AbortSignal.any([options.signal, timeout])
    : timeout;

  const response = await fetch(url, {
    method: options.method ?? "GET",
    headers,

    body: options.body === undefined
      ? undefined
      : JSON.stringify(options.body),

    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal,
  });

  const payload: unknown =
    await response.json().catch(() => null);

  if (!response.ok) {
    const parsed = errorSchema.safeParse(payload);

    throw new ApiError(
      response.status,
      parsed.success
        ? parsed.data.error.code
        : "REQUEST_FAILED",

      parsed.success
        ? parsed.data.error.message
        : "Unable to complete the request"
    );
  }

  const result = schema.safeParse(payload);

  if (!result.success) {
    throw new ApiError(
      502,
      "INVALID_RESPONSE",
      "Unexpected server response"
    );
  }

  return result.data;
}

export async function apiRequest<T>(
  path: string,
  schema: z.ZodType<T>,
  options: ApiOptions = {}
): Promise<T> {
  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new Error("Invalid API path");
  }

  const result = await requestJson(
    `${API_BASE}${path}`,

    z.object({
      success: z.literal(true),
      data: schema,
    }),

    options
  );

  return result.data;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }

  if (
    error instanceof Error &&
    error.name === "TimeoutError"
  ) {
    return "The request timed out. Please try again.";
  }

  return "The service is temporarily unavailable.";
}