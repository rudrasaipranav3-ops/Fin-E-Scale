import { PrismaClient } from "@prisma/client";

/*
|--------------------------------------------------------------------------
| PRISMA CLIENT
|--------------------------------------------------------------------------
|
| Create a single Prisma Client instance for the backend.
|
| Process-level lifecycle (SIGINT/SIGTERM, uncaught exceptions) is owned by
| src/server.js so that HTTP connections are drained before the database
| connection is closed.
|
*/

const prisma = new PrismaClient();

/*
|--------------------------------------------------------------------------
| EXPORT
|--------------------------------------------------------------------------
*/

export default prisma;
