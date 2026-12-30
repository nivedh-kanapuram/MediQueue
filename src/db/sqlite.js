'use strict';

const fs = require('fs/promises');
const path = require('path');
const sqlite3 = require('sqlite3');
const { env } = require('../config/env');

let dbInstance = null;
// Simple promise queue to serialize BEGIN/COMMIT/ROLLBACK on sqlite3's single connection
let txQueue = Promise.resolve();

function getDb() {
  if (!dbInstance) {
    throw new Error('SQLite database is not initialized. Call connectSqlite() first.');
  }
  return dbInstance;
}

/**
 * Callback-to-Promise wrappers over sqlite3 (demonstrating Module 2 & Module 6).
 */
function dbRun(sql, params = []) {
  const db = getDb();
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRunComplete(err) {
      if (err) {
        return reject(err);
      }
      // Regular function syntax preserves `this.lastID` and `this.changes`
      return resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function dbGet(sql, params = []) {
  const db = getDb();
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) {
        return reject(err);
      }
      return resolve(row);
    });
  });
}

function dbAll(sql, params = []) {
  const db = getDb();
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) {
        return reject(err);
      }
      return resolve(rows);
    });
  });
}

function dbExec(sql) {
  const db = getDb();
  return new Promise((resolve, reject) => {
    db.exec(sql, (err) => {
      if (err) {
        return reject(err);
      }
      return resolve();
    });
  });
}

/**
 * Opens the SQLite database file (or ':memory:' in tests) and enables critical PRAGMAs.
 */
async function connectSqlite(dbPath = env.SQLITE_DB_PATH) {
  if (dbInstance) {
    return dbInstance;
  }

  const isMemory = dbPath === ':memory:';
  const resolvedPath = isMemory ? ':memory:' : path.resolve(dbPath);

  if (!isMemory) {
    // Ensure parent folder exists asynchronously via fs/promises
    await fs.mkdir(path.dirname(resolvedPath), { recursive: true });
  }

  dbInstance = await new Promise((resolve, reject) => {
    const db = new sqlite3.Database(resolvedPath, (err) => {
      if (err) {
        return reject(err);
      }
      return resolve(db);
    });
  });

  // SQLite disables foreign key enforcement by default on every connection!
  await dbExec('PRAGMA foreign_keys = ON;');
  await dbExec('PRAGMA busy_timeout = 5000;');

  if (!isMemory) {
    await dbExec('PRAGMA journal_mode = WAL;');
  }

  return dbInstance;
}

/**
 * Runs SQL DDL migration scripts idempotently (safe on every server startup).
 */
async function runMigrations() {
  const migrationsDir = path.join(__dirname, 'migrations');
  const entries = await fs.readdir(migrationsDir);
  const sqlFiles = entries.filter((name) => name.endsWith('.sql')).sort();

  for (const file of sqlFiles) {
    const fullPath = path.join(migrationsDir, file);
    const sql = await fs.readFile(fullPath, 'utf8');
    await dbExec(sql);
  }
}

/**
 * Executes an async callback inside an isolated SQLite transaction.
 * Serialized so concurrent requests cannot interleave BEGIN/COMMIT statements.
 */
function withTransaction(workFn) {
  const run = async () => {
    await dbExec('BEGIN IMMEDIATE TRANSACTION;');
    try {
      const result = await workFn();
      await dbExec('COMMIT;');
      return result;
    } catch (err) {
      try {
        await dbExec('ROLLBACK;');
      } catch {
        // Ignore rollback failure if SQLite already auto-rolled back
      }
      throw err;
    }
  };

  const next = txQueue.then(run, run);
  txQueue = next.catch(() => {});
  return next;
}

async function pingSqlite() {
  if (!dbInstance) {
    return false;
  }
  try {
    const row = await dbGet('SELECT 1 AS ok');
    return Boolean(row && row.ok === 1);
  } catch {
    return false;
  }
}

async function closeSqlite() {
  if (!dbInstance) {
    return;
  }
  const dbToClose = dbInstance;
  dbInstance = null;

  await new Promise((resolve, reject) => {
    dbToClose.close((err) => {
      if (err) {
        return reject(err);
      }
      return resolve();
    });
  });
}

module.exports = {
  connectSqlite,
  runMigrations,
  dbRun,
  dbGet,
  dbAll,
  dbExec,
  withTransaction,
  pingSqlite,
  closeSqlite,
};
