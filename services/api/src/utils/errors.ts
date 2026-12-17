import {
  Request,
  Response,
  NextFunction,
  RequestHandler
} from "express";

import { ZodError } from "zod";

export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function asyncHandler(
  handler: (
    req: Request,
    res: Response,
    next: NextFunction
  ) => Promise<unknown>
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(
      handler(req, res, next)
    ).catch(next);
  };
}

export function errorHandler(
  error: any,
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (res.headersSent) {
    next(error);
    return;
  }

  const requestId = res.locals.requestId;

  function respond(
    status: number,
    code: string,
    message: string
  ) {
    res.status(status).json({
      success: false,
      error: {
        code,
        message
      },
      requestId
    });
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid request input",
        details: error.issues.map(issue => ({
          path: issue.path.join("."),
          message: "Invalid field value"
        }))
      },
      requestId
    });

    return;
  }

  if (error instanceof AppError) {
    respond(
      error.status,
      error.code,
      error.message
    );

    return;
  }

  if (error?.type === "entity.too.large") {
    respond(
      413,
      "PAYLOAD_TOO_LARGE",
      "Request body exceeds the allowed size"
    );

    return;
  }

  if (error?.type === "entity.parse.failed") {
    respond(
      400,
      "INVALID_JSON",
      "Malformed JSON request"
    );

    return;
  }

  if (
    error?.type === "encoding.unsupported" ||
    error?.type === "charset.unsupported"
  ) {
    respond(
      415,
      "UNSUPPORTED_ENCODING",
      "Unsupported request encoding"
    );

    return;
  }

  if (
    error?.type === "request.aborted" ||
    error?.type === "request.size.invalid"
  ) {
    respond(
      400,
      "INVALID_REQUEST",
      "Invalid request body"
    );

    return;
  }

  if (error?.code === "23505") {
    respond(
      409,
      "DUPLICATE_RESOURCE",
      "Resource already exists"
    );

    return;
  }

  console.error(JSON.stringify({
    level: "error",
    requestId,
    method: req.method,
    errorType: error?.name ?? "UnknownError",
    databaseCode:
      typeof error?.code === "string"
        ? error.code
        : undefined
  }));

  respond(
    500,
    "INTERNAL_ERROR",
    "An unexpected error occurred"
  );
}