import crypto from "crypto";
import multer from "multer";
import path from "path";

/* =========================================================
   UPLOAD LIMITS
========================================================= */

const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20 MB

/* =========================================================
   SAFE FILE NAME
========================================================= */

const MAX_SOURCE_FILENAME_CHARS = 150;
const MAX_SAFE_STEM_CHARS = 100;

function isAsciiAlphaNumeric(code) {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122)
  );
}

function isWhitespace(code) {
  return code === 32 || code === 9 || code === 10 || code === 13;
}

function createSafeFileName(originalName) {
  const baseName = path.basename(String(originalName || ""));

  const extension = path.extname(baseName).toLowerCase();

  const nameWithoutExtension = path.basename(
    baseName,
    extension
  );

  /*
   * Sanitize character-by-character instead of using regular expressions on
   * user-controlled input, so a crafted filename cannot trigger polynomial
   * backtracking. Runs of whitespace/underscores collapse to a single
   * underscore, other punctuation is dropped, and leading/trailing separators
   * are removed, matching the previous filename normalization.
   */
  const safeChars = [];
  let lastWasSeparator = true;

  for (const char of nameWithoutExtension.slice(
    0,
    MAX_SOURCE_FILENAME_CHARS
  )) {
    const code = char.charCodeAt(0);

    if (isAsciiAlphaNumeric(code) || char === "-") {
      safeChars.push(char);
      lastWasSeparator = false;
    } else if (
      (char === "_" || isWhitespace(code)) &&
      !lastWasSeparator
    ) {
      safeChars.push("_");
      lastWasSeparator = true;
    }
  }

  let start = 0;
  let end = safeChars.length;

  while (
    start < end &&
    (safeChars[start] === "-" || safeChars[start] === "_")
  ) {
    start += 1;
  }

  while (
    end > start &&
    (safeChars[end - 1] === "-" || safeChars[end - 1] === "_")
  ) {
    end -= 1;
  }

  let safeName = safeChars
    .slice(start, end)
    .slice(0, MAX_SAFE_STEM_CHARS)
    .join("");

  if (!safeName) {
    safeName = "dataset";
  }

  const timestamp = Date.now();

  const randomSuffix = crypto.randomBytes(4).toString("hex");

  return `${timestamp}-${randomSuffix}-${safeName}.csv`;
}

/* =========================================================
   CSV FILE FILTER
========================================================= */

function fileFilter(req, file, callback) {
  const extension =
    path
      .extname(file.originalname)
      .toLowerCase();

  if (extension !== ".csv") {
    const error =
      new Error(
        "Only CSV files are allowed."
      );

    error.statusCode = 400;

    return callback(error);
  }

  const allowedMimeTypes =
    new Set([
      "text/csv",
      "application/csv",
      "text/plain",
      "application/vnd.ms-excel",
      "application/octet-stream",
    ]);

  if (
    file.mimetype &&
    !allowedMimeTypes.has(
      file.mimetype
    )
  ) {
    const error =
      new Error(
        "Invalid CSV file type."
      );

    error.statusCode = 400;

    return callback(error);
  }

  return callback(null, true);
}

/* =========================================================
   MULTER CONFIGURATION

   CSV files are parsed in memory from a bounded buffer. This
   avoids temporary files on disk and never builds filesystem
   paths from request data.
========================================================= */

const upload =
  multer({

    storage: multer.memoryStorage(),

    fileFilter,

    limits: {
      fileSize: MAX_FILE_SIZE,
      files: 1,
    },

  });

/* =========================================================
   EXPORTS
========================================================= */

export {
  createSafeFileName,
  MAX_FILE_SIZE,
};

export default upload;
