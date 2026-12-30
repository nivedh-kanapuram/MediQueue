// =============================================================================
// MEDIQUEUE – PRESENTATION MAIN CODEBOOK (REFERENCE ONLY, NOT EXECUTABLE)
// =============================================================================
// Every excerpt below is taken verbatim from the real MediQueue repository at:
//   C:\Users\mrniv\OneDrive\Desktop\projects\MediQueue
// Purpose: Beginner-friendly study & presentation guide across all 6 members
// and all 10 academic syllabus modules.
// Do NOT run this file as a replacement for src/server.js.
// =============================================================================

// =============================================================================
// MEMBER 1 – NODE.JS, EXPRESS & BACKEND ARCHITECTURE (MODULE 1)
// =============================================================================

// -----------------------------------------------------------------------------
// Concept: Express App Factory & Middleware Execution Order
// Syllabus: Module 1 (Express.js, Routing, Request/Response) & Module 5
// Source: src/app.js (lines 15-64)
// Function: createApp()
// Why it exists: Configures security, parsing, logging, routes, and error
//   handling in one deterministic order — testable without binding a port.
// What happens on each request:
//   requestId -> helmet -> cors -> morgan -> express.json -> express.urlencoded
//   -> /api/v1 feature routers -> notFoundHandler (404) -> errorHandler (4-arg)
// -----------------------------------------------------------------------------
function createApp() {
  const app = express();

  app.disable('x-powered-by'); // Hide Express fingerprint header
  app.use(requestIdMiddleware); // 1. Attach unique X-Request-Id for log tracing
  app.use(helmet()); // 2. Set secure HTTP response headers

  app.use(
    cors({
      origin(origin, callback) {
        // Postman/curl send no Origin header; browsers must be in allowlist
        if (!origin || env.CORS_ORIGINS.includes(origin)) {
          return callback(null, true);
        }
        return callback(
          new AppError(
            `Origin ${origin} is not allowed by CORS policy`,
            403,
            ERROR_CODES.FORBIDDEN
          )
        );
      },
      credentials: true,
    })
  );

  if (env.NODE_ENV !== 'test') {
    morgan.token('req-id', (req) => req.requestId || '-');
    app.use(morgan(':method :url :status :response-time ms [reqId=:req-id]'));
  }

  app.use(express.json({ limit: '1mb' })); // Parse JSON body safely
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(env.API_PREFIX, apiV1Routes); // Mount all 13 modular routers at /api/v1
  app.use(notFoundHandler); // Catch unmatched routes -> 404 AppError
  app.use(errorHandler); // Must be LAST — 4-arg centralized error handler

  return app;
}

// -----------------------------------------------------------------------------
// Concept: Native HTTP Server Wrapper & Startup Sequence
// Syllabus: Module 1 (HTTP Server Setup, Asynchronous Startup)
// Source: src/server.js (lines 10-12, 54-72)
// Functions: http.createServer(app), startServer()
// Why it exists: Explicitly connects SQLite (with migrations) and MongoDB Atlas
//   (with index sync) BEFORE opening the HTTP port to live traffic.
// -----------------------------------------------------------------------------
const app = createApp();
const server = http.createServer(app);

async function startServer() {
  await connectSqlite();
  await runMigrations();
  console.log(`[DATABASE] SQLite connected & migrated (${env.SQLITE_DB_PATH})`);

  const mongoConn = await connectMongo();
  await syncModelIndexes(models);
  // Security rule: never log MONGO_URI or credentials
  console.log(`[DATABASE] MongoDB Atlas connected (db: ${mongoConn.name})`);

  server.listen(env.PORT, () => {
    console.log(`  URL         : http://localhost:${env.PORT}${env.API_PREFIX}`);
  });
}

// (See full graceful shutdown logic in src/server.js lines 16-52.)

// =============================================================================
// MEMBER 2 – SQLITE, RELATIONAL DB & REST VALIDATION (MODULES 2 AND 3)
// =============================================================================

// -----------------------------------------------------------------------------
// Concept: Callback-to-Promise Wrapper for sqlite3
// Syllabus: Module 2 (SQLite-Node Integration) & Module 6 (Callbacks -> Promises)
// Source: src/db/sqlite.js (lines 22-34)
// Function: dbRun(sql, params)
// Why it exists: sqlite3 uses Node-style callbacks. Wrapping in a Promise lets
//   services use clean async/await. Regular `function` preserves `this.lastID`.
// -----------------------------------------------------------------------------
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

// -----------------------------------------------------------------------------
// Concept: Parameterized Multi-Table INNER JOIN with Calculated SLA Flags
// Syllabus: Module 2 (Parameterized Queries, Joins, Constraints)
// Source: src/repositories/reporting.repository.js (lines 193-259)
// Function: getDepartmentPerformanceReport()
// Why it exists: Joins daily KPI metrics against SLA target thresholds using
//   ? placeholders to prevent SQL injection.
// -----------------------------------------------------------------------------
async function getDepartmentPerformanceReport({
  departmentCode,
  dateFrom,
  dateTo,
  breachOnly = false,
} = {}) {
  const conditions = [];
  const params = [];

  if (departmentCode) {
    conditions.push('t.department_code = ?');
    params.push(departmentCode);
  }
  if (dateFrom) {
    conditions.push('m.metric_date >= ?');
    params.push(dateFrom);
  }
  if (dateTo) {
    conditions.push('m.metric_date <= ?');
    params.push(dateTo);
  }
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  return dbAll(
    `SELECT
       m.metric_date,
       t.department_code,
       t.department_name,
       m.total_booked,
       m.completed_count,
       m.avg_wait_minutes,
       t.max_wait_minutes,
       CASE WHEN m.avg_wait_minutes > t.max_wait_minutes THEN 1 ELSE 0 END AS wait_sla_breached
     FROM daily_department_metrics m
     INNER JOIN department_sla_targets t ON m.department_id = t.id
     ${whereClause}
     ORDER BY m.metric_date DESC, t.department_name ASC`,
    params
  );
}

// -----------------------------------------------------------------------------
// Concept: Generic Zod Validation Middleware (Express 5 safe)
// Syllabus: Module 3 (REST Validation, HTTP 422, Request Parameters)
// Source: src/middleware/validate.middleware.js (lines 14-61)
// Function: validate(schemas)
// Why it exists: Validates params, query, and body once before the controller
//   runs. Stores results on req.validated because req.query is read-only in Express 5.
// -----------------------------------------------------------------------------
function validate(schemas = {}) {
  return function validateRequest(req, _res, next) {
    const issues = [];
    const validated = {};

    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) continue;

      const result = schema.safeParse(req[part]);
      if (!result.success) {
        for (const issue of result.error.issues) {
          issues.push({
            location: part,
            field: issue.path.join('.') || part,
            message: issue.message,
          });
        }
      } else {
        validated[part] = result.data;
      }
    }

    if (issues.length > 0) {
      return next(
        new AppError('Request validation failed', 422, ERROR_CODES.VALIDATION_ERROR, issues)
      );
    }

    req.validated = { ...(req.validated || {}), ...validated };
    if (validated.body !== undefined) req.body = validated.body;
    return next();
  };
}

// =============================================================================
// MEMBER 3 – AUTHENTICATION, RBAC, IDOR & ERROR HANDLING (MODULES 4 AND 5)
// =============================================================================

// -----------------------------------------------------------------------------
// Concept: JWT Authentication + tokenVersion Revocation
// Syllabus: Module 4 (JWT Validation, Auth Middleware) & Module 5 (Security)
// Source: src/middleware/auth.middleware.js (lines 12-75, key excerpt)
// Function: authenticate(req, _res, next)
// Why it exists: Verifies Bearer JWT, confirms user is still active in MongoDB,
//   checks tokenVersion (instant logout/password-change revocation), and attaches
//   req.user.patientId or req.user.doctorId for ownership checks.
// -----------------------------------------------------------------------------
async function authenticate(req, _res, next) {
  const authHeader = req.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError('Authentication token required', 401, ERROR_CODES.UNAUTHORIZED));
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyAccessToken(token); // Throws on invalid/expired JWT

  const user = await User.findById(payload.sub);
  if (!user || user.deletedAt || !user.isActive) {
    return next(new AppError('Account is inactive or no longer exists', 401, ERROR_CODES.UNAUTHORIZED));
  }
  if ((user.tokenVersion || 0) !== (payload.tv || 0)) {
    return next(new AppError('Session has been revoked. Please log in again.', 401, ERROR_CODES.UNAUTHORIZED));
  }
  req.user = { id: String(user._id), role: user.role, email: user.email, fullName: user.fullName };
  return next();
}

// -----------------------------------------------------------------------------
// Concept: Role-Based Access Control (RBAC) Middleware Factory
// Syllabus: Module 5 (Higher-Order Middleware, Authorization, RBAC)
// Source: src/middleware/auth.middleware.js (lines 80-101)
// Function: authorizeRoles(...allowedRoles)
// -----------------------------------------------------------------------------
function authorizeRoles(...allowedRoles) {
  return function checkRole(req, _res, next) {
    if (!req.user) {
      return next(new AppError('Authentication required', 401, ERROR_CODES.UNAUTHORIZED));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError('You do not have permission to perform this action', 403, ERROR_CODES.FORBIDDEN)
      );
    }
    return next();
  };
}

// -----------------------------------------------------------------------------
// Concept: Centralized 4-Argument Express Error Handler
// Syllabus: Module 5 (Error Handling, Security Enforcement)
// Source: src/middleware/errorHandler.middleware.js (lines 27-93, excerpt)
// Function: errorHandler(err, req, res, _next)
// Why 4 parameters: Express only recognizes error middleware when fn.length === 4.
// -----------------------------------------------------------------------------
function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || 500;
  let code = err.code || ERROR_CODES.INTERNAL_ERROR;
  let message = err.isOperational ? err.message : 'Something went wrong on the server';

  if (err.name === 'CastError') { statusCode = 400; code = ERROR_CODES.VALIDATION_ERROR; }
  if (err.name === 'ValidationError') { statusCode = 422; code = ERROR_CODES.VALIDATION_ERROR; }
  if (err.code === 11000) { statusCode = 409; code = ERROR_CODES.CONFLICT; }

  return sendError(res, {
    statusCode,
    code,
    message,
    requestId: req.requestId || null,
    stack: env.NODE_ENV === 'development' ? err.stack : undefined,
  });
}

// =============================================================================
// MEMBER 4 – FILE HANDLING, BUFFER & STREAMS (MODULES 6 AND 7)
// =============================================================================

// -----------------------------------------------------------------------------
// Concept: Memory-Safe 12-Byte Buffer Magic-Byte Verification
// Syllabus: Module 6 (fs.promises, Buffer Management, Async Error Handling)
// Source: src/utils/fileHelper.js (lines 103-125)
// Function: verifyFileMagicBytes(filePath, declaredMimeType)
// Why it exists: Prevents spoofed extensions (e.g., text file renamed .pdf)
//   without loading the entire uploaded file into RAM.
// -----------------------------------------------------------------------------
async function verifyFileMagicBytes(filePath, declaredMimeType) {
  const expected = ALLOWED_MIME_TYPES[declaredMimeType];
  if (!expected) return { valid: false, detected: null };

  let handle;
  try {
    handle = await fs.open(filePath, 'r');
    const headerBuffer = Buffer.alloc(12); // Fixed 12-byte Buffer
    const { bytesRead } = await handle.read(headerBuffer, 0, 12, 0);
    const slice = headerBuffer.subarray(0, bytesRead);
    const detected = detectFileSignature(slice); // Checks %PDF-, PNG, JPEG bytes
    return { valid: detected === expected.signature, detected };
  } finally {
    if (handle) await handle.close(); // Always release file descriptor
  }
}

// -----------------------------------------------------------------------------
// Concept: Custom CSV Transform Stream + stream/promises pipeline()
// Syllabus: Module 7 (Readable, Writable, Transform, Piping, Error Handling)
// Source: src/streams/csvTransform.js (lines 25-73)
// Class/Function: CsvTransformStream, streamRowsAsCsv()
// Why it exists: Streams DB cursor rows directly into RFC-4180 CSV chunks
//   without buffering the entire dataset in memory.
// -----------------------------------------------------------------------------
class CsvTransformStream extends Transform {
  constructor({ columns }) {
    super({ readableObjectMode: false, writableObjectMode: true });
    this.columns = columns;
    this.headerSent = false;
  }

  _transform(row, _encoding, callback) {
    try {
      if (!this.headerSent) {
        this.push(`${this.columns.map((c) => escapeCsvCell(c.label || c.key)).join(',')}\n`);
        this.headerSent = true;
      }
      const line = this.columns
        .map((col) => escapeCsvCell(typeof col.value === 'function' ? col.value(row) : row[col.key]))
        .join(',');
      this.push(`${line}\n`);
      callback();
    } catch (err) {
      callback(err);
    }
  }

  _flush(callback) {
    if (!this.headerSent) {
      this.push(`${this.columns.map((c) => escapeCsvCell(c.label || c.key)).join(',')}\n`);
      this.headerSent = true;
    }
    callback();
  }
}

async function streamRowsAsCsv(rowsOrAsyncIterable, columns, destinationWritable) {
  const sourceReadable = Readable.from(rowsOrAsyncIterable, { objectMode: true });
  const csvTransform = new CsvTransformStream({ columns });
  await pipeline(sourceReadable, csvTransform, destinationWritable);
}

// =============================================================================
// MEMBER 5 – MONGODB ATLAS, NATIVE DRIVER & CRUD (MODULES 8 AND 9)
// =============================================================================

// -----------------------------------------------------------------------------
// Concept: Single Mongoose Connection Exposing Native MongoDB Driver
// Syllabus: Module 8 (Atlas, Mongoose, Native MongoDB Driver)
// Source: src/db/mongo.js (lines 40-56, 72-104)
// Functions: getNativeDb(), getNativeClient(), getNativeDbDiagnostics()
// Why it exists: Reuses Mongoose's existing connection pool for native driver
//   commands (db.stats, listCollections, indexes) — zero extra connections.
// -----------------------------------------------------------------------------
function getNativeDb() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    throw new Error('MongoDB connection is not ready.');
  }
  return mongoose.connection.db;
}

async function getNativeDbDiagnostics() {
  const db = getNativeDb();
  const [stats, collections] = await Promise.all([
    db.stats(),
    db.listCollections({}, { nameOnly: true }).toArray(),
  ]);
  const collectionNames = collections.map((c) => c.name).sort();
  return {
    databaseName: db.databaseName,
    driver: 'native-mongodb-via-mongoose',
    collectionsCount: stats.collections,
    indexesCount: stats.indexes,
    collections: collectionNames,
  };
}

// (See full Doctor search/filter/sort/paginate in src/services/doctor.service.js
//  and all 10 Mongoose schemas/partial unique indexes in src/models/*.model.js.)

// =============================================================================
// MEMBER 6 – ATOMIC BOOKING, SMART QUEUE & INTEGRATION (MODULE 10)
// =============================================================================

// -----------------------------------------------------------------------------
// Concept: Queue Turn Ordering Rule (Slot Time + Late-Arrival Re-Queue)
// Syllabus: Module 10 (Core Domain Integration)
// Source: src/services/queue.service.js (lines 25-42)
// Function: sortWaitingEntries(entries)
// Rule: On-time patients (isRequeued=false) go by (startAt ASC, tokenNumber ASC);
//   re-queued late arrivals go behind them ordered by (requeuedAt ASC, tokenNumber ASC).
// -----------------------------------------------------------------------------
function sortWaitingEntries(entries) {
  return [...entries].sort((a, b) => {
    const reqA = a.isRequeued ? 1 : 0;
    const reqB = b.isRequeued ? 1 : 0;
    if (reqA !== reqB) return reqA - reqB;

    if (reqA === 0) {
      const startDiff = new Date(a.startAt).getTime() - new Date(b.startAt).getTime();
      if (startDiff !== 0) return startDiff;
      return a.tokenNumber - b.tokenNumber;
    }

    const rTimeA = a.requeuedAt ? new Date(a.requeuedAt).getTime() : 0;
    const rTimeB = b.requeuedAt ? new Date(b.requeuedAt).getTime() : 0;
    if (rTimeA !== rTimeB) return rTimeA - rTimeB;
    return a.tokenNumber - b.tokenNumber;
  });
}

// -----------------------------------------------------------------------------
// Concept: Atomic Booking-Time Token Generation & Write-Fence Concurrency
// Syllabus: Module 10 (Transactions, Atomic Ops, Overlap Guards)
// Source: src/services/appointment.service.js (lines 300-335, key excerpt)
// Function: bookAppointment() inside runWithRetry()
// Why it exists: Prevents duplicate MQxxx tokens and race conditions when two
//   patients book the same doctor/time simultaneously.
// -----------------------------------------------------------------------------
// Touch Patient doc as concurrency write-fence
const patient = await Patient.findOneAndUpdate(
  { _id: targetPatientId, isActive: true, deletedAt: null },
  { $set: { updatedAt: new Date() } },
  { returnDocument: 'after', session }
);

// Atomic increment on (doctorId, queueDate):
// lastTokenNumber NEVER decrements; capacityUsedCount enforces maxDailyPatients
const counter = await QueueCounter.findOneAndUpdate(
  { doctorId: doctor._id, queueDate: payload.queueDate },
  { $inc: { lastTokenNumber: 1, capacityUsedCount: 1 } },
  { upsert: true, returnDocument: 'after', session }
);

if (counter.capacityUsedCount > doctor.maxDailyPatients) {
  throw new AppError('Daily limit reached', 409, ERROR_CODES.DAILY_LIMIT_REACHED);
}

// Interval-overlap check: existing.startAt < new.endAt && existing.endAt > new.startAt
await assertNoOverlaps(
  { doctorId: doctor._id, patientId: patient._id, startAt, endAt },
  session
);

// (Full transaction creating Appointment, Queue, Notification, and AuditLog:
//  src/services/appointment.service.js lines 269-425.
//  MongoDB -> SQLite daily aggregation sync:
//  src/services/reporting.service.js -> syncDailyMetricsFromMongo().)
