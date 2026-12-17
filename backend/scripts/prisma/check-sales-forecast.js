import "dotenv/config";
import { createPrismaClient } from "../../src/lib/prisma-client.js";

const prisma = createPrismaClient();

try {
  const rows = await prisma.salesForecast.findMany({
    orderBy: {
      generatedAt: "desc"
    },
    take: 5
  });

  console.dir(rows, { depth: null });
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
