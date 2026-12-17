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

function createSafeFileName(originalName) {
  const baseName = path.basename(originalName);

  const extension = path.extname(baseName).toLowerCase();

  const nameWithoutExtension = path.basename(
    baseName,
    extension
  );

  let safeName = nameWithoutExtension
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .replace(/_+/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "");

  if (!safeName) {
    safeName = "dataset";
  }

  safeName = safeName.slice(0, 100);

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
