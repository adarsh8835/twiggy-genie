import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { getPrismaClient } from "@twiggy/db";
import { parseApiEnv, resolveApiPort } from "@twiggy/shared";
import { createApp, type DatabaseHealthStatus } from "./app.js";
import { createPrismaEvalAuthStore } from "./auth/eval-service.js";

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
    const safeName = error instanceof Error ? error.name : "UnknownError";
    const safeCode =
      error && typeof error === "object" && "code" in error && typeof error.code === "string"
        ? error.code
        : undefined;
    console.error(
      `Database health check failed (${safeName}${safeCode ? `:${safeCode}` : ""})`,
    );
    return "disconnected";
  }
}

const prisma = env.DATABASE_URL ? getPrismaClient() : undefined;
const authStore = prisma ? createPrismaEvalAuthStore(prisma) : undefined;

const app = createApp({ env, checkDatabase, prisma, authStore });

const port = resolveApiPort(env);
const host = "0.0.0.0";

const server = app.listen(port, host, () => {
  console.info(
    `Twiggy Genie API listening on http://${host}:${port} (env=${env.NODE_ENV})`,
  );
});

function shutdown(signal: string): void {
  console.info(`Received ${signal}, shutting down gracefully...`);
  const mcpHandle = app.locals.mcp as { closeAllSessions?: () => Promise<void> } | undefined;
  const closeMcp = mcpHandle?.closeAllSessions ? mcpHandle.closeAllSessions() : Promise.resolve();
  void closeMcp.finally(() => {
    server.close(() => {
      process.exit(0);
    });
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
