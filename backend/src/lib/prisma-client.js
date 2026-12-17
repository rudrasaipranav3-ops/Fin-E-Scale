import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

/*
|--------------------------------------------------------------------------
| PRISMA CLIENT FACTORY (Prisma ORM 7)
|--------------------------------------------------------------------------
|
| Prisma ORM 7 requires a driver adapter for direct PostgreSQL connections.
| The node-postgres adapter reads the connection string from DATABASE_URL so
| credentials remain in environment variables and are never passed on the
| command line.
|
| Prisma ORM 6 defaulted to a 5-second connection timeout; node-postgres waits
| indefinitely by default, so the adapter sets an explicit timeout and a
| bounded pool size suitable for small/serverless deployments.
|
*/

const DEFAULT_POOL_MAX = 5;
const CONNECTION_TIMEOUT_MS = 5_000;
const IDLE_TIMEOUT_MS = 30_000;

export function createPrismaClient(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to connect to PostgreSQL.");
  }

  const adapter = new PrismaPg({
    connectionString,
    max: DEFAULT_POOL_MAX,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    idleTimeoutMillis: IDLE_TIMEOUT_MS,
  });

  return new PrismaClient({ adapter });
}
