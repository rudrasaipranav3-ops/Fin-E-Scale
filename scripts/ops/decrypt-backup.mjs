#!/usr/bin/env node

/*
 * Decrypts a backup produced by scripts/ops/backup-database.mjs.
 * The key is read from BACKUP_ENCRYPTION_KEY and never printed.
 */

import { createDecipheriv, createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const HELP = `Usage: node scripts/ops/decrypt-backup.mjs <encrypted-file> [options]

Options:
  --output <file>  Output path (default: <encrypted-file> without .enc)
  --force          Overwrite the output file if it exists
  --help           Show this help

Environment:
  BACKUP_ENCRYPTION_KEY  32-byte key encoded as base64 or 64 hex characters

The output contains production data. Write it outside the repository and
delete it after verification or restore.`;

const MAGIC = Buffer.from("FINESCALE-BACKUP-1\n", "ascii");
const IV_BYTES = 12;
const TAG_BYTES = 16;

function parseArgs(argv) {
  const options = { input: "", output: "", force: false, help: false };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    if (argument === "--help") {
      options.help = true;
    } else if (argument === "--force") {
      options.force = true;
    } else if (argument === "--output") {
      const value = argv[++index];
      if (!value) {
        throw new Error("--output requires a value.");
      }
      options.output = value;
    } else if (argument.startsWith("--output=")) {
      options.output = argument.slice("--output=".length);
      if (!options.output) {
        throw new Error("--output requires a value.");
      }
    } else if (argument.startsWith("--")) {
      throw new Error(`Unknown option: ${argument}`);
    } else if (!options.input) {
      options.input = argument;
    } else {
      throw new Error(`Unexpected argument: ${argument}`);
    }
  }

  return options;
}

function parseKey(value) {
  const raw = (value || "").trim();

  if (!raw) {
    throw new Error("BACKUP_ENCRYPTION_KEY is required.");
  }

  const key = /^[0-9a-fA-F]{64}$/.test(raw)
    ? Buffer.from(raw, "hex")
    : Buffer.from(raw, "base64");

  if (key.length !== 32) {
    throw new Error("BACKUP_ENCRYPTION_KEY must decode to exactly 32 bytes.");
  }

  return key;
}

function isInsideRepository(filePath) {
  let current = path.dirname(path.resolve(filePath));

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

function main() {
  const options = parseArgs(process.argv.slice(2));

  if (options.help) {
    console.log(HELP);
    return;
  }

  if (!options.input) {
    throw new Error("An encrypted backup file is required.");
  }

  const inputPath = path.resolve(options.input);
  const outputPath = path.resolve(
    options.output ||
      (inputPath.endsWith(".enc") ? inputPath.slice(0, -4) : `${inputPath}.decrypted`)
  );

  if (isInsideRepository(outputPath)) {
    throw new Error("Decrypted backup output must be outside the repository.");
  }

  const key = parseKey(process.env.BACKUP_ENCRYPTION_KEY);

  let payload;

  try {
    payload = fs.readFileSync(inputPath);
  } catch (error) {
    if (error?.code === "ENOENT") {
      throw new Error(`Encrypted backup not found: ${inputPath}`);
    }

    throw error;
  }

  if (
    payload.length < MAGIC.length + IV_BYTES + TAG_BYTES ||
    !payload.subarray(0, MAGIC.length).equals(MAGIC)
  ) {
    throw new Error("Not a recognized Fin E-Scale encrypted backup file.");
  }

  const iv = payload.subarray(MAGIC.length, MAGIC.length + IV_BYTES);
  const tag = payload.subarray(
    MAGIC.length + IV_BYTES,
    MAGIC.length + IV_BYTES + TAG_BYTES
  );
  const ciphertext = payload.subarray(MAGIC.length + IV_BYTES + TAG_BYTES);

  let plaintext;

  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(MAGIC);
    decipher.setAuthTag(tag);
    plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error("Decryption failed: invalid key or corrupted backup file.");
  }

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  try {
    fs.writeFileSync(outputPath, plaintext, {
      mode: 0o600,
      flag: options.force ? "w" : "wx",
    });
  } catch (error) {
    if (error?.code === "EEXIST") {
      throw new Error(`Output already exists: ${outputPath} (use --force to overwrite).`);
    }

    throw error;
  }

  console.log(`Decrypted backup: ${outputPath}`);
  console.log(`Size: ${plaintext.length} bytes`);
  console.log(`SHA-256: ${createHash("sha256").update(plaintext).digest("hex")}`);
  console.log("Contains production data: delete after verification or restore.");
}

try {
  main();
} catch (error) {
  console.error(error?.message || String(error));
  process.exitCode = 1;
}
