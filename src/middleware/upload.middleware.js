'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const AppError = require('../utils/AppError');
const { ERROR_CODES } = require('../config/constants');
const { env } = require('../config/env');
const {
  UPLOAD_DIR,
  ALLOWED_MIME_TYPES,
  ALLOWED_EXTENSIONS,
} = require('../utils/fileHelper');

// Ensure uploads directory exists safely
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination(_req, _file, cb) {
    cb(null, UPLOAD_DIR);
  },
  filename(_req, file, cb) {
    const allowed = ALLOWED_MIME_TYPES[file.mimetype];
    const ext = allowed ? allowed.ext : '.bin';
    // UUID filename prevents path traversal, collisions, and user-controlled paths
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

function fileFilter(_req, file, cb) {
  const mimeAllowed = Boolean(ALLOWED_MIME_TYPES[file.mimetype]);
  const ext = path.extname(String(file.originalname || '')).toLowerCase();
  const extMappedMime = ALLOWED_EXTENSIONS[ext];

  if (!mimeAllowed || !extMappedMime || extMappedMime !== file.mimetype) {
    return cb(
      new AppError(
        'Unsupported file type. Only PDF, PNG, and JPEG files with matching extensions are allowed.',
        415,
        ERROR_CODES.UNSUPPORTED_FILE_TYPE
      )
    );
  }
  return cb(null, true);
}

const multerInstance = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: env.MAX_UPLOAD_SIZE_MB * 1024 * 1024,
    files: 1,
  },
});

/**
 * Middleware wrapper translating Multer errors into consistent AppError JSON responses.
 */
function uploadSingleDocument(req, res, next) {
  multerInstance.single('document')(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(
          new AppError(
            `File exceeds maximum allowed size of ${env.MAX_UPLOAD_SIZE_MB} MB`,
            413,
            ERROR_CODES.VALIDATION_ERROR
          )
        );
      }
      return next(
        new AppError(`File upload error: ${err.message}`, 400, ERROR_CODES.VALIDATION_ERROR)
      );
    }

    return next(err);
  });
}

module.exports = {
  uploadSingleDocument,
};
