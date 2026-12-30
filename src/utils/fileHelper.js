'use strict';

const fs = require('fs/promises');
const path = require('path');

const UPLOAD_DIR = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.resolve(__dirname, '../../storage/uploads');
const EXPORT_DIR = process.env.EXPORT_DIR
  ? path.resolve(process.env.EXPORT_DIR)
  : path.resolve(__dirname, '../../storage/exports');

const ALLOWED_MIME_TYPES = Object.freeze({
  'application/pdf': { ext: '.pdf', signature: 'pdf' },
  'image/png': { ext: '.png', signature: 'png' },
  'image/jpeg': { ext: '.jpg', signature: 'jpeg' },
});

const ALLOWED_EXTENSIONS = Object.freeze({
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
});

async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

/**
 * Strips path separators and unsafe header characters from user-supplied filenames.
 */
function sanitizeOriginalFilename(rawName) {
  const base = path.basename(String(rawName || 'document'));
  const cleaned = base
    .replace(/[\r\n"\\/:*?<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || 'document').slice(0, 120);
}

/**
 * Resolves a stored UUID filename safely inside UPLOAD_DIR, blocking path traversal.
 */
function resolveSafeUploadPath(storedName) {
  const safeBase = path.basename(String(storedName || ''));
  if (!safeBase || safeBase !== storedName || safeBase.includes('..')) {
    return null;
  }
  const fullPath = path.resolve(UPLOAD_DIR, safeBase);
  if (!fullPath.startsWith(UPLOAD_DIR + path.sep)) {
    return null;
  }
  return fullPath;
}

/**
 * Inspects Buffer magic bytes to detect real binary file format regardless of extension.
 */
function detectFileSignature(headerBuffer) {
  if (!Buffer.isBuffer(headerBuffer) || headerBuffer.length < 4) {
    return null;
  }

  // PDF: "%PDF-" (25 50 44 46 2D)
  if (
    headerBuffer.length >= 5 &&
    headerBuffer[0] === 0x25 &&
    headerBuffer[1] === 0x50 &&
    headerBuffer[2] === 0x44 &&
    headerBuffer[3] === 0x46 &&
    headerBuffer[4] === 0x2d
  ) {
    return 'pdf';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    headerBuffer.length >= 8 &&
    headerBuffer[0] === 0x89 &&
    headerBuffer[1] === 0x50 &&
    headerBuffer[2] === 0x4e &&
    headerBuffer[3] === 0x47 &&
    headerBuffer[4] === 0x0d &&
    headerBuffer[5] === 0x0a &&
    headerBuffer[6] === 0x1a &&
    headerBuffer[7] === 0x0a
  ) {
    return 'png';
  }

  // JPEG: FF D8 FF
  if (
    headerBuffer[0] === 0xff &&
    headerBuffer[1] === 0xd8 &&
    headerBuffer[2] === 0xff
  ) {
    return 'jpeg';
  }

  return null;
}

/**
 * Reads only the first 12 bytes of a file into a Buffer (memory-safe even for large files)
 * and verifies that its real magic bytes match the declared MIME type.
 */
async function verifyFileMagicBytes(filePath, declaredMimeType) {
  const expected = ALLOWED_MIME_TYPES[declaredMimeType];
  if (!expected) {
    return { valid: false, detected: null };
  }

  let handle;
  try {
    handle = await fs.open(filePath, 'r');
    const headerBuffer = Buffer.alloc(12);
    const { bytesRead } = await handle.read(headerBuffer, 0, 12, 0);
    const slice = headerBuffer.subarray(0, bytesRead);
    const detected = detectFileSignature(slice);
    return {
      valid: detected === expected.signature,
      detected,
    };
  } finally {
    if (handle) {
      await handle.close();
    }
  }
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Safely deletes a file via fs.promises.unlink; ignores ENOENT so cleanup
 * inside catch blocks never masks the real error.
 */
async function safeDeleteFile(filePath) {
  if (!filePath) return false;
  try {
    await fs.unlink(filePath);
    return true;
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return false;
    }
    throw err;
  }
}

module.exports = {
  UPLOAD_DIR,
  EXPORT_DIR,
  ALLOWED_MIME_TYPES,
  ALLOWED_EXTENSIONS,
  ensureDir,
  sanitizeOriginalFilename,
  resolveSafeUploadPath,
  detectFileSignature,
  verifyFileMagicBytes,
  fileExists,
  safeDeleteFile,
};
