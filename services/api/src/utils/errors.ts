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
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

export function errorHandler(
  error: any,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  const requestId = res.locals.requestId;

  if (error instanceof ZodError) {
    res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid request input",
        details: error.issues.map(issue => ({
          path: issue.path.join("."),
          message: issue.message
        }))
      },
      requestId
    });
    return;
  }

  if (error instanceof AppError) {
    res.status(error.status).json({
      success: false,
      error: {
        code: error.code,
        message: error.message
      },
      requestId
    });
    return;
  }

  if (error.code === "23505") {
    res.status(409).json({
      success: false,
      error: {
        code: "DUPLICATE_RESOURCE",
        message: "Resource already exists"
      },
      requestId
    });
    return;
  }

  if (error.type === "entity.parse.failed") {
    res.status(400).json({
      success: false,
      error: {
        code: "INVALID_JSON",
        message: "Malformed JSON request"
      },
      requestId
    });
    return;
  }

  console.error(JSON.stringify({
    level: "error",
    requestId,
    path: req.path,
    errorType: error.name,
    databaseCode: error.code
  }));

  res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected error occurred"
    },
    requestId
  });
}