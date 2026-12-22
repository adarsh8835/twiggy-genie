import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { getPrismaClient } from "@twiggy/db";
import { parseApiEnv } from "@twiggy/shared";
import { createApp, type DatabaseHealthStatus } from "./app.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(currentDir, "../../../.env") });
dotenv.config();

const env = parseApiEnv(process.env);

async function checkDatabase(): Promise<DatabaseHealthStatus> {
  if (!env.DATABASE_URL) {
    return "unconfigured";
  }
  try {
    const prisma = getPrismaClient();
    await prisma.$queryRaw`SELECT 1`;
    return "connected";
  } catch (error) {
    console.error("Database health check failed:", error);
    return "disconnected";
  }
}

const app = createApp({ env, checkDatabase });

const server = app.listen(env.API_PORT, () => {
  console.info(
    `Twiggy Genie API listening on http://localhost:${env.API_PORT} (env=${env.NODE_ENV})`,
  );
});

function shutdown(signal: string): void {
  console.info(`Received ${signal}, shutting down gracefully...`);
  server.close(() => {
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
