'use strict';

const http = require('http');
const createApp = require('./app');
const { env } = require('./config/env');
const { connectSqlite, runMigrations, closeSqlite } = require('./db/sqlite');
const { connectMongo, syncModelIndexes, closeMongo } = require('./db/mongo');
const models = require('./models');

const app = createApp();
// Explicitly wrapping Express inside Node's native http.createServer (Module 1)
const server = http.createServer(app);

let isShuttingDown = false;

function shutdown(signal, exitCode = 0) {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  console.log(`\n[SHUTDOWN] Received ${signal}. Closing MediQueue server...`);

  server.close(async (err) => {
    if (err) {
      console.error('[SHUTDOWN] Error while closing HTTP server:', err);
    }
    try {
      await closeMongo();
      console.log('[SHUTDOWN] MongoDB connection closed cleanly.');
    } catch (dbErr) {
      console.error('[SHUTDOWN] Error closing MongoDB connection:', dbErr);
      exitCode = 1;
    }
    try {
      await closeSqlite();
      console.log('[SHUTDOWN] SQLite database closed cleanly.');
    } catch (dbErr) {
      console.error('[SHUTDOWN] Error closing SQLite database:', dbErr);
      exitCode = 1;
    }
    console.log('[SHUTDOWN] HTTP server closed cleanly.');
    process.exit(exitCode);
  });

  // Safety timeout if open connections hang
  setTimeout(() => {
    console.error('[SHUTDOWN] Forced exit after timeout.');
    process.exit(1);
  }, 5000).unref();
}

async function startServer() {
  await connectSqlite();
  await runMigrations();
  console.log(`[DATABASE] SQLite connected & migrated (${env.SQLITE_DB_PATH})`);

  const mongoConn = await connectMongo();
  await syncModelIndexes(models);
  // Never log MONGO_URI or credentials — only database name
  console.log(`[DATABASE] MongoDB Atlas connected (db: ${mongoConn.name})`);

  server.listen(env.PORT, () => {
    console.log('====================================================');
    console.log('  MediQueue Backend Server Started');
    console.log(`  Environment : ${env.NODE_ENV}`);
    console.log(`  URL         : http://localhost:${env.PORT}${env.API_PREFIX}`);
    console.log(`  Health      : http://localhost:${env.PORT}${env.API_PREFIX}/health`);
    console.log(`  Timezone    : ${env.DEFAULT_TIMEZONE}`);
    console.log('====================================================');
  });
}

startServer().catch((err) => {
  console.error('[STARTUP ERROR]', err);
  process.exit(1);
});

server.on('error', (err) => {
  console.error('[SERVER ERROR]', err);
  process.exit(1);
});

process.on('SIGINT', () => shutdown('SIGINT', 0));
process.on('SIGTERM', () => shutdown('SIGTERM', 0));
process.on('unhandledRejection', (reason) => {
  console.error('[UNHANDLED REJECTION]', reason);
  shutdown('unhandledRejection', 1);
});
process.on('uncaughtException', (err) => {
  console.error('[UNCAUGHT EXCEPTION]', err);
  shutdown('uncaughtException', 1);
});
