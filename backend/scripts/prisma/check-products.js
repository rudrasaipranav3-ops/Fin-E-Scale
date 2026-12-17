import "dotenv/config";
import { createPrismaClient } from "../../src/lib/prisma-client.js";

const prisma = createPrismaClient();

try {
  const products = await prisma.product.findMany({
    select: {
      id: true,
      name: true,
      category: true,
      price: true
    },
    orderBy: {
      name: "asc"
    }
  });

  console.dir(products, { depth: null });
} finally {
  await prisma.$disconnect();
}
