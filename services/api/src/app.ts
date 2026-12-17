import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { randomUUID } from "node:crypto";

import { pool } from "./config/db";
import { authRouter } from "./modules/auth";
import { financeRouter } from "./modules/finance";
import { asyncHandler, errorHandler } from "./utils/errors";
import { assistantRouter } from "./modules/assistant";
import { agentsRouter } from "./modules/agents";
import { paymentsRouter } from "./modules/payments";
import { webhooksRouter } from "./modules/webhooks";
import {
  paymentOperationsRouter,
} from "./modules/payment-operations";

export const app = express();

app.disable("x-powered-by");

app.use(helmet());

app.use(cors({
  origin: [
    "http://localhost:3100",
    "http://127.0.0.1:3100"
  ]
}));

app.use((req, res, next) => {
  const requestId = randomUUID();
  const start = Date.now();

  res.locals.requestId = requestId;
  res.setHeader("X-Request-ID", requestId);

  res.on("finish", () => {
    console.log(JSON.stringify({
      level: "info",
      requestId,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      latencyMs: Date.now() - start
    }));
  });

  next();
});

app.use(rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false
}));

app.use("/api/v1", webhooksRouter);
app.use(express.json({ limit: "100kb" }));

app.get("/health", (_req, res) => {
  res.json({
    service: "fincore-api",
    status: "healthy",
    simulation: true
  });
});

app.get("/ready", asyncHandler(async (_req, res) => {
  try {
    await pool.query("SELECT 1");

    res.json({
      service: "fincore-api",
      status: "ready",
      database: "connected"
    });
  } catch {
    res.status(503).json({
      status: "not_ready",
      database: "unavailable"
    });
  }
}));

app.use("/api/v1/auth", authRouter);
app.use("/api/v1", assistantRouter);
app.use("/api/v1", agentsRouter);
app.use("/api/v1", paymentsRouter);
app.use("/api/v1", paymentOperationsRouter);
app.use("/api/v1", financeRouter);

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: "NOT_FOUND",
      message: "Endpoint not found"
    },
    requestId: res.locals.requestId
  });
});

app.use(errorHandler);