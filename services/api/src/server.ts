import { app } from "./app";
import { env } from "./config/env";
import { pool } from "./config/db";

const server = app.listen(
  env.API_PORT,
  process.env.RUNNING_IN_DOCKER === "true"
    ? "0.0.0.0"
    : "127.0.0.1",
  () => {
    console.log("====================================");
    console.log("FinCore Financial API");
    console.log(`Port: ${env.API_PORT}`);
    console.log("SIMULATION MODE");
    console.log("====================================");
  }
);

async function shutdown() {
  console.log("FinCore API shutting down");

  server.close(async () => {
    await pool.end();
    process.exit(0);
  });

  setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);