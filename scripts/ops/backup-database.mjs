#!/usr/bin/env node

/*
 * Creates a compressed PostgreSQL custom-format dump, validates it with
 * pg_restore --list, encrypts it with AES-256-GCM, writes a checksum manifest,
 * and deletes the plaintext dump by default.
 *
 * Output must be outside the repository so production data cannot be
 * accidentally committed. Never prints the database URL or encryption key.
 */

import { spawnSync } from "node:child_process";
import {
  createCipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HELP = `Usage: node scripts/ops/backup-database.mjs [options]

Options:
  --output-dir <dir>  Directory for the encrypted backup and manifest
                      (default: a new directory under the OS temp dir)
  --keep-plaintext    Keep the unencrypted .dump beside the encrypted file
  --json              Print machine-readable JSON
  --help              Show this help

Environment:
  DATABASE_URL           PostgreSQL connection URL (never passed on argv)
  BACKUP_ENCRYPTION_KEY  32-byte key encoded as base64 or 64 hex characters
  APP_RELEASE            Release identifier recorded in the manifest
  PG_DUMP                pg_dump executable (default: pg_dump)
  PG_RESTORE             pg_restore executable (default: pg_restore)

The encrypted file layout is:
  magic ("FINESCALE-BACKUP-1\\n") || 12-byte IV || 16-byte GCM tag || ciphertext
The magic bytes are authenticated as additional data.`;

const MAGIC = Buffer.from("FINESCALE-BACKUP-1\n", "ascii");
const IV_BYTES = 12;
const TAG_BYTES = 16;

function parseCli(argv) {
  const options = { json: false, keepPlaintext: false, help: false, outputDir: "" };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    if (argument === "--help") {
      options.help = true;
    } else if (argument === "--json") {
      options.json = true;
    } else if (argument === "--keep-plaintext") {
      options.keepPlaintext = true;
    } else if (argument === "--output-dir") {
      const value = argv[++index];
      if (!value) {
        throw new Error("--output-dir requires a value.");
      }
      options.outputDir = value;
    } else if (argument.startsWith("--output-dir=")) {
      options.outputDir = argument.slice("--output-dir=".length);
      if (!options.outputDir) {
        throw new Error("--output-dir requires a value.");
      }
    } else {
      throw new Error(`Unknown option: ${argument}`);
    }
  }

  return options;
}

function isInsideRepository(directory) {
  let current = path.resolve(directory);

  while (true) {
    if (fs.existsSync(path.join(current, ".git"))) {
      return true;
    }

    const parent = path.dirname(current);
    if (parent === current) {
      return false;
    }

    current = parent;
  }
}

function parseDatabaseUrl(value) {
  if (!value) {
    throw new Error("DATABASE_URL is required.");
  }

  let parsed;

  try {
    parsed = new URL(value);
  } catch {
    throw new Error("DATABASE_URL is not a valid URL.");
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL must use the postgres or postgresql scheme.");
  }

  const host = parsed.hostname;
  const port = parsed.port || "5432";
  const user = decodeURIComponent(parsed.username);
  const password = decodeURIComponent(parsed.password);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, "")) || "postgres";

  if (!host || !user || !database) {
    throw new Error("DATABASE_URL must include host, user, and database.");
  }

  const sslmode =
    parsed.searchParams.get("sslmode") ||
    (host === "localhost" || host === "127.0.0.1" || host === "::1" ? "prefer" : "require");

  return { host, port, user, password, database, sslmode };
}

function parseEncryptionKey(value) {
  const raw = (value || "").trim();

  if (!raw) {
    throw new Error("BACKUP_ENCRYPTION_KEY is required (32 bytes base64 or 64 hex characters).");
  }

  let key;

  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    key = Buffer.from(raw, "hex");
  } else {
    key = Buffer.from(raw, "base64");
  }

  if (key.length !== 32) {
    throw new Error("BACKUP_ENCRYPTION_KEY must decode to exactly 32 bytes.");
  }

  return key;
}

function redact(text, secrets) {
  let output = text || "";

  for (const secret of secrets) {
    if (secret) {
      output = output.split(secret).join("<redacted>");
    }
  }

  return output;
}

function run(command, args, env, secrets, timeoutMs = 600_000) {
  const startedAt = process.hrtime.bigint();
  const result = spawnSync(command, args, {
    env,
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 10 * 1024 * 1024,
  });
  const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;

  if (result.error) {
    throw new Error(
      `${path.basename(command)} failed to start: ${redact(result.error.message, secrets)}`
    );
  }

  if (result.status !== 0) {
    const details = redact((result.stderr || result.stdout || "").trim(), secrets)
      .replace(/\s+/g, " ")
      .slice(0, 600);

    throw new Error(
      `${path.basename(command)} exited with code ${result.status}${details ? `: ${details}` : ""}`
    );
  }

  return { durationMs: Math.round(durationMs), stdout: result.stdout || "" };
}

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function makeStamp(date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
}

function main() {
  const options = parseCli(process.argv.slice(2));

  if (options.help) {
    console.log(HELP);
    return;
  }

  const database = parseDatabaseUrl(process.env.DATABASE_URL);
  const key = parseEncryptionKey(process.env.BACKUP_ENCRYPTION_KEY);
  const pgDump = process.env.PG_DUMP || "pg_dump";
  const pgRestore = process.env.PG_RESTORE || "pg_restore";

  const stamp = makeStamp(new Date());
  const release =
    process.env.APP_RELEASE ||
    process.env.SENTRY_RELEASE ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.GITHUB_SHA ||
    "unknown";
  const releaseTag = release.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 12) || "unknown";
  const baseName = `sentinel_ai-${stamp}-${releaseTag}`;

  const outputDir = options.outputDir
    ? path.resolve(options.outputDir)
    : fs.mkdtempSync(path.join(os.tmpdir(), "fin-e-scale-backup-"));

  if (isInsideRepository(outputDir)) {
    throw new Error("Backup output directory must be outside the repository.");
  }

  fs.mkdirSync(outputDir, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(outputDir, 0o700);
  } catch {
    // Best-effort restriction on platforms without POSIX modes.
  }

  const dumpPath = path.join(outputDir, `${baseName}.dump`);
  const encryptedPath = path.join(outputDir, `${baseName}.dump.enc`);
  const manifestPath = path.join(outputDir, `${baseName}.manifest.json`);
  const rawUrl = process.env.DATABASE_URL;
  const secrets = [
    rawUrl,
    database.password,
    encodeURIComponent(database.password),
    process.env.BACKUP_ENCRYPTION_KEY,
  ];
  const pgEnv = {
    ...process.env,
    PGHOST: database.host,
    PGPORT: database.port,
    PGUSER: database.user,
    PGPASSWORD: database.password,
    PGDATABASE: database.database,
    PGSSLMODE: database.sslmode,
    PGCONNECT_TIMEOUT: "15",
    PGAPPNAME: "fin-e-scale-backup",
  };
  const startedAt = new Date();

  try {
    const dumpVersion = run(pgDump, ["--version"], pgEnv, secrets).stdout.trim();
    const dump = run(
      pgDump,
      [
        "--format=custom",
        "--compress=9",
        "--no-owner",
        "--no-privileges",
        "--no-password",
        "--file",
        dumpPath,
      ],
      pgEnv,
      secrets
    );

    if (!fs.existsSync(dumpPath)) {
      throw new Error("pg_dump completed without creating the expected file.");
    }

    const list = run(pgRestore, ["--list", dumpPath], pgEnv, secrets);
    const listEntries = list.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith(";"));
    const prismaPostgresExtension = /EXTENSION - prisma_postgres\b/.test(list.stdout);

    const encryptStarted = process.hrtime.bigint();
    const plaintext = fs.readFileSync(dumpPath);
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(MAGIC);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();
    const encrypted = Buffer.concat([MAGIC, iv, tag, ciphertext]);
    fs.writeFileSync(encryptedPath, encrypted);
    const encryptMs = Math.round(Number(process.hrtime.bigint() - encryptStarted) / 1e6);

    const manifest = {
      format: "fin-e-scale-backup-manifest-v1",
      createdAt: startedAt.toISOString(),
      release,
      tooling: {
        pgDumpVersion: dumpVersion,
      },
      backup: {
        file: path.basename(encryptedPath),
        dumpFormat: "custom",
        compression: 9,
        plaintextBytes: plaintext.length,
        encryptedBytes: encrypted.length,
        plaintextSha256: sha256(plaintext),
        encryptedSha256: sha256(encrypted),
        encryption: {
          algorithm: "aes-256-gcm",
          keyBytes: 32,
          ivBytes: IV_BYTES,
          tagBytes: TAG_BYTES,
          magic: MAGIC.toString("ascii").replace(/\n$/, ""),
        },
      },
      validation: {
        pgRestoreListExitCode: 0,
        tocEntries: listEntries.length,
        prismaPostgresExtension,
      },
      timings: {
        dumpMs: dump.durationMs,
        listMs: list.durationMs,
        encryptMs,
        totalMs: Date.now() - startedAt.getTime(),
      },
    };

    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    if (!options.keepPlaintext) {
      fs.unlinkSync(dumpPath);
    }

    const summary = {
      ok: true,
      outputDir,
      encryptedFile: encryptedPath,
      manifestFile: manifestPath,
      plaintextKept: options.keepPlaintext,
      plaintextBytes: plaintext.length,
      encryptedBytes: encrypted.length,
      plaintextSha256: manifest.backup.plaintextSha256,
      encryptedSha256: manifest.backup.encryptedSha256,
      tocEntries: listEntries.length,
      prismaPostgresExtension,
      dumpMs: dump.durationMs,
      encryptMs,
    };

    if (options.json) {
      console.log(JSON.stringify(summary, null, 2));
    } else {
      console.log(`Encrypted backup: ${summary.encryptedFile}`);
      console.log(`Manifest: ${summary.manifestFile}`);
      console.log(
        `Size: ${summary.plaintextBytes} bytes plaintext -> ${summary.encryptedBytes} bytes encrypted`
      );
      console.log(`SHA-256 (plaintext): ${summary.plaintextSha256}`);
      console.log(`SHA-256 (encrypted): ${summary.encryptedSha256}`);
      console.log(
        `Validated: pg_restore --list OK, ${summary.tocEntries} TOC entries${
          summary.prismaPostgresExtension ? " (includes prisma_postgres extension)" : ""
        }`
      );
      console.log(`Plaintext dump removed: ${!options.keepPlaintext}`);
    }
  } catch (error) {
    for (const file of [dumpPath, encryptedPath, manifestPath]) {
      try {
        if (fs.existsSync(file)) {
          fs.unlinkSync(file);
        }
      } catch {
        // Best-effort cleanup only.
      }
    }

    throw error;
  }
}

try {
  main();
} catch (error) {
  console.error(redact(error?.message || String(error), [process.env.DATABASE_URL, process.env.BACKUP_ENCRYPTION_KEY]));
  process.exitCode = 1;
}
