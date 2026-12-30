'use strict';

const mongoose = require('mongoose');
const { env } = require('../config/env');

let isConnected = false;

/**
 * Connects to MongoDB Atlas using a SINGLE Mongoose connection.
 * Mongoose internally manages the official native MongoDB Node.js driver pool;
 * native driver operations reuse getNativeDb() and getNativeClient() below.
 *
 * Security: NEVER logs MONGO_URI or database credentials.
 */
async function connectMongo(uri = env.MONGO_URI) {
  if (mongoose.connection.readyState === 1) {
    isConnected = true;
    return mongoose.connection;
  }

  if (!uri) {
    throw new Error('MONGO_URI is missing. Add your MongoDB Atlas URI to .env');
  }

  mongoose.set('strictQuery', true);

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 10,
  });

  isConnected = true;
  return mongoose.connection;
}

/**
 * Exposes the underlying native MongoDB Db instance from Mongoose's single connection.
 */
function getNativeDb() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    throw new Error('MongoDB connection is not ready.');
  }
  return mongoose.connection.db;
}

/**
 * Exposes the underlying native MongoClient from Mongoose's single connection.
 */
function getNativeClient() {
  if (mongoose.connection.readyState !== 1) {
    throw new Error('MongoDB connection is not ready.');
  }
  return mongoose.connection.getClient();
}

async function pingMongo() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return false;
  }
  try {
    const result = await mongoose.connection.db.admin().ping();
    return Boolean(result && result.ok === 1);
  } catch {
    return false;
  }
}

/**
 * Uses the NATIVE MongoDB driver API (db.stats, listCollections, indexes)
 * on the shared Mongoose connection — zero extra connections or pools.
 */
async function getNativeDbDiagnostics() {
  const db = getNativeDb();
  const [stats, collections] = await Promise.all([
    db.stats(),
    db.listCollections({}, { nameOnly: true }).toArray(),
  ]);

  const collectionNames = collections.map((c) => c.name).sort();
  const indexSummary = {};

  for (const name of collectionNames) {
    const indexes = await db.collection(name).indexes();
    indexSummary[name] = indexes.map((idx) => ({
      name: idx.name,
      keys: idx.key,
      unique: Boolean(idx.unique),
      partialFilterExpression: idx.partialFilterExpression || null,
    }));
  }

  return {
    databaseName: db.databaseName,
    driver: 'native-mongodb-via-mongoose',
    collectionsCount: stats.collections,
    objectsCount: stats.objects,
    dataSizeBytes: stats.dataSize,
    storageSizeBytes: stats.storageSize,
    indexesCount: stats.indexes,
    collections: collectionNames,
    indexes: indexSummary,
  };
}

/**
 * Ensures all Mongoose model indexes (including partial unique indexes) exist in Atlas.
 */
async function syncModelIndexes(models) {
  for (const model of Object.values(models)) {
    await model.createIndexes();
  }
}

async function closeMongo() {
  if (mongoose.connection.readyState === 0) {
    isConnected = false;
    return;
  }
  await mongoose.disconnect();
  isConnected = false;
}

function isMongoConnected() {
  return isConnected && mongoose.connection.readyState === 1;
}

module.exports = {
  connectMongo,
  closeMongo,
  pingMongo,
  isMongoConnected,
  getNativeDb,
  getNativeClient,
  getNativeDbDiagnostics,
  syncModelIndexes,
};
