'use strict';

const fs = require('fs');
const { Readable, Transform } = require('stream');
const { pipeline } = require('stream/promises');

/**
 * Escapes a single cell value according to RFC 4180 CSV rules.
 */
function escapeCsvCell(value) {
  if (value === null || value === undefined) {
    return '';
  }
  const str = value instanceof Date ? value.toISOString() : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Custom Transform Stream converting JS row objects into CSV chunks on the fly
 * without buffering the entire dataset in memory (Module 7).
 */
class CsvTransformStream extends Transform {
  constructor({ columns }) {
    super({ readableObjectMode: false, writableObjectMode: true });
    if (!Array.isArray(columns) || columns.length === 0) {
      throw new Error('CsvTransformStream requires a non-empty columns array');
    }
    this.columns = columns;
    this.headerSent = false;
  }

  _writeHeaderIfNeeded() {
    if (!this.headerSent) {
      const header = this.columns.map((c) => escapeCsvCell(c.label || c.key)).join(',');
      this.push(`${header}\n`);
      this.headerSent = true;
    }
  }

  _transform(row, _encoding, callback) {
    try {
      this._writeHeaderIfNeeded();
      const line = this.columns
        .map((col) => {
          const val = typeof col.value === 'function' ? col.value(row) : row[col.key];
          return escapeCsvCell(val);
        })
        .join(',');
      this.push(`${line}\n`);
      callback();
    } catch (err) {
      callback(err);
    }
  }

  _flush(callback) {
    // Emit header even when dataset is empty
    this._writeHeaderIfNeeded();
    callback();
  }
}

/**
 * Streams an array or async iterable of row objects through CsvTransformStream
 * directly into any Writable stream (HTTP response or file stream) via pipeline.
 */
async function streamRowsAsCsv(rowsOrAsyncIterable, columns, destinationWritable) {
  const sourceReadable = Readable.from(rowsOrAsyncIterable, { objectMode: true });
  const csvTransform = new CsvTransformStream({ columns });
  await pipeline(sourceReadable, csvTransform, destinationWritable);
}

/**
 * Writes CSV rows to disk using a Writable file stream + CsvTransformStream + pipeline.
 */
async function writeCsvToFile(rowsOrAsyncIterable, columns, filePath) {
  const writable = fs.createWriteStream(filePath, { encoding: 'utf8' });
  await streamRowsAsCsv(rowsOrAsyncIterable, columns, writable);
}

/**
 * Streams a file from disk to an HTTP response using a Readable file stream + pipeline.
 */
async function streamFileToResponse(filePath, res, { mimeType, downloadName }) {
  res.setHeader('Content-Type', mimeType || 'application/octet-stream');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${String(downloadName || 'download').replace(/"/g, '')}"`
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const fileStream = fs.createReadStream(filePath);
  await pipeline(fileStream, res);
}

module.exports = {
  escapeCsvCell,
  CsvTransformStream,
  streamRowsAsCsv,
  writeCsvToFile,
  streamFileToResponse,
};
