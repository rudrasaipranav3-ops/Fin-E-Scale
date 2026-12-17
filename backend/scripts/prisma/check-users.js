import "dotenv/config";
import { createPrismaClient } from "../../src/lib/prisma-client.js";

const prisma = createPrismaClient();

try {
  const users = await prisma.user.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isVerified: true
    }
  });

  console.table(users);
} finally {
  await prisma.$disconnect();
}
