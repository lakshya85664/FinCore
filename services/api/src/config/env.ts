import dotenv from "dotenv";
import path from "node:path";
import { z } from "zod";

dotenv.config({
  path: path.resolve(__dirname, "../../../../.env")
});

const schema = z.object({
  NODE_ENV: z.string().default("development"),
  APP_ENV: z.string().default("development"),
  API_PORT: z.coerce.number().default(4100),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  INTERNAL_SERVICE_TOKEN: z.string().min(32),
  DEFAULT_CURRENCY: z.string().default("INR")
});

const parsed = schema.parse(process.env);

const runningInDocker = process.env.RUNNING_IN_DOCKER === "true";

export const env = {
  ...parsed,
  DATABASE_URL: runningInDocker
    ? parsed.DATABASE_URL
    : parsed.DATABASE_URL.replace(
        "@postgres:5432",
        "@127.0.0.1:5433"
      ),
  REDIS_URL: runningInDocker
    ? parsed.REDIS_URL
    : parsed.REDIS_URL.replace(
        "redis:6379",
        "127.0.0.1:6380"
      )
};