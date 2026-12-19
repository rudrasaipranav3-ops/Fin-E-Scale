import "dotenv/config";

import { createPrismaClient } from "../src/lib/prisma-client.js";
import {
  isValidRole,
  normalizeRole,
  VALID_ROLES,
} from "../src/lib/roles.js";
import { updateUserRole } from "../src/services/user-role.service.js";

const HELP = `Usage:
  node scripts/set-role.js --email <email> --role <user|admin>
  npm run admin:promote -- --email <email>
  npm run admin:demote -- --email <email>

Options:
  --email <email>   Existing account email to update
  --role <role>     Target role (${VALID_ROLES.join(" or ")})
  --help            Show this help

This is the supported bootstrap and break-glass path for creating the first
admin because public registration always creates standard "user" accounts.
It never prints credentials, password hashes, or the database URL.`;

function parseArgs(argv) {
  const values = {};

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    if (argument === "--help" || argument === "-h") {
      return { help: true };
    }

    if (argument === "--email" || argument === "--role") {
      const next = argv[index + 1];

      if (!next || next.startsWith("--")) {
        return { error: `Missing value for ${argument}.` };
      }

      values[argument.slice(2)] = next;
      index += 1;
      continue;
    }

    if (argument.startsWith("--email=") || argument.startsWith("--role=")) {
      const [name, ...rest] = argument.slice(2).split("=");
      values[name] = rest.join("=");
      continue;
    }

    return { error: `Unknown argument: ${argument}` };
  }

  return { values };
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));

  if (parsed.help) {
    console.log(HELP);
    return;
  }

  if (parsed.error) {
    console.error(parsed.error);
    console.error("Run with --help for usage.");
    process.exitCode = 1;
    return;
  }

  const email = parsed.values.email?.trim().toLowerCase();
  const role = normalizeRole(parsed.values.role);

  if (!email) {
    console.error("--email is required.");
    console.error("Run with --help for usage.");
    process.exitCode = 1;
    return;
  }

  if (!isValidRole(role)) {
    console.error(`--role must be one of: ${VALID_ROLES.join(", ")}.`);
    process.exitCode = 1;
    return;
  }

  const prisma = createPrismaClient();

  try {
    const user = await prisma.user.findFirst({
      where: {
        email: {
          equals: email,
          mode: "insensitive",
        },
      },
      select: {
        id: true,
        role: true,
      },
    });

    if (!user) {
      console.error("No user account found for that email.");
      process.exitCode = 1;
      return;
    }

    const result = await updateUserRole(prisma, {
      targetUserId: user.id,
      newRole: role,
    });

    if (result.outcome === "not_found") {
      console.error("No user account found for that email.");
      process.exitCode = 1;
      return;
    }

    if (result.outcome === "invalid_role") {
      console.error(`--role must be one of: ${VALID_ROLES.join(", ")}.`);
      process.exitCode = 1;
      return;
    }

    if (result.outcome === "last_admin") {
      console.error("Refusing to demote the last admin account.");
      process.exitCode = 1;
      return;
    }

    if (result.outcome === "unchanged") {
      console.log(
        `User ${result.user.id} already has role "${result.user.role}".`
      );
      return;
    }

    console.log(
      `Updated user ${result.user.id}: role ${result.previousRole} -> ${result.user.role}.`
    );
  } catch (error) {
    console.error(
      "Failed to update user role:",
      error?.code || error?.name || "unknown error"
    );
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

await main();
