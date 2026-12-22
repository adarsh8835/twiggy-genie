import path from "node:path";
import { fileURLToPath } from "node:url";
import { getPrismaClient } from "./index.js";
import {
  importOfficialDataset,
  loadOfficialDatasetFromDisk,
} from "./dataset-importer.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(currentDir, "../../../data");

async function main(): Promise<void> {
  const dataset = loadOfficialDatasetFromDisk(dataDir);
  const prisma = getPrismaClient();
  try {
    const summary = await importOfficialDataset(prisma, dataset);
    console.info("Official dataset import complete:", JSON.stringify(summary, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error("Dataset import failed:", message);
  process.exit(1);
});
