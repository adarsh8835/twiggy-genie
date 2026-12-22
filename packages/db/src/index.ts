import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  __twiggyPrisma?: PrismaClient;
};

export function createPrismaClient(databaseUrl?: string): PrismaClient {
  return new PrismaClient(
    databaseUrl
      ? {
          datasources: {
            db: { url: databaseUrl },
          },
        }
      : undefined,
  );
}

/**
 * Returns a lazy singleton PrismaClient only when a database URL is configured.
 * Never throws at import time during builds or DB-less Phase 1 tests.
 */
export function getPrismaClient(): PrismaClient {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is not configured. Add your Neon PostgreSQL connection string to .env.",
    );
  }
  if (!globalForPrisma.__twiggyPrisma) {
    globalForPrisma.__twiggyPrisma = createPrismaClient();
  }
  return globalForPrisma.__twiggyPrisma;
}

export { PrismaClient };
export * from "@prisma/client";
