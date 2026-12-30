# MediQueue — Complete 10-Module Syllabus Technical Mapping

> **Source of Truth:** Every status, file path, symbol name, and line range in this document was verified directly against `C:\Users\mrniv\OneDrive\Desktop\projects\MediQueue`. No production code was modified.
>
> **Legend:**
> - **Implemented** = Directly written and actively used in runtime code.
> - **Indirect / Built-in** = Used through Node.js/Express internals or a library, rather than custom code.
> - **Partial** = Implemented for the core case, with noted scope boundaries.
> - **Test/Dev Only** = Present only in `tests/` or dev tooling.

---

## Module 1 — Node.js and Express.js Fundamentals

| Syllabus Topic | Status | File Path & Symbol | Why Needed & How MediQueue Uses It |
| :--- | :--- | :--- | :--- |
| Introduction to Backend Development | Implemented | `src/server.js`, `src/app.js`, `src/routes/index.js` | Separates HTTP server, Express pipeline, routing, business logic, and data access into a modular layered monolith. |
| JavaScript Concepts for Backend | Implemented | Whole `src/` tree (CommonJS) & `frontend/src/` (ES Modules) | Uses `const`/`let`, arrow functions, async/await, Promises, destructuring, spread/rest, classes (`AppError`, `CsvTransformStream`), array methods (`map`, `filter`, `reduce`, `sort`). |
| Node.js Basics & Environment Setup | Implemented | `package.json`, `.env.example`, `src/config/env.js` (`parseEnv`) | Targets Node.js (`v24.20.0` verified), CommonJS (`"type": "commonjs"`), Zod validates env vars fail-fast at startup. |
| NPM & Package Management | Implemented | `package.json`, `package-lock.json` | 12 runtime dependencies (`bcrypt`, `cors`, `dotenv`, `express`, `express-rate-limit`, `helmet`, `jsonwebtoken`, `mongoose`, `morgan`, `multer`, `sqlite3`, `zod`) + 1 dev dependency (`nodemon`). Scripts: `start`, `dev`, `test`. |
| HTTP Server Setup | Implemented | `src/server.js` L10–L12 (`http.createServer(app)`), L54–L72 (`startServer`) | Explicitly wraps Express inside Node's native `http` module, with graceful shutdown (`shutdown`) on `SIGINT`, `SIGTERM`, `unhandledRejection`, `uncaughtException`. |
| HTTP Methods & Status Codes | Implemented | `src/routes/*.routes.js`, `src/controllers/*.controller.js` | Uses `GET`, `POST`, `PUT`, `PATCH`, `DELETE` and accurate codes: `200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `413`, `415`, `422`, `500`. |
| Handling HTTP Requests & Responses | Implemented | `src/utils/apiResponse.js` (`sendSuccess`, `sendError`) | Standardizes JSON response envelopes (`{ success, message, data, meta }` and `{ success, error, requestId }`). |
| Express.js Introduction | Implemented | `src/app.js` L15–L64 (`createApp`) | Express `^5.3.0` app factory configuring middleware order, body parsers, routers, and error handlers. |
| Routing & Modular Routing | Implemented | `src/routes/index.js` L1–L35 + 13 feature routers | Mounts `/health`, `/auth`, `/users`, `/diagnostics`, `/departments`, `/doctors`, `/patients`, `/appointments`, `/queues`, `/medical-records`, `/notifications`, `/audit-logs`, `/reports` under `/api/v1`. |
| Request & Response Objects | Implemented | `src/controllers/*.controller.js`, `src/middleware/*.middleware.js` | Reads `req.params`, `req.query`, `req.body`, `req.validated`, `req.user`, `req.file`, `req.get(...)`; writes `res.status()`, `res.json()`, `res.setHeader()`, `res.status(204).send()`. |
| Basic Error Handling | Implemented | `src/middleware/errorHandler.middleware.js` (`notFoundHandler`, `errorHandler`), `src/utils/AppError.js` | Centralized 4-arg error handler catches operational `AppError`, malformed JSON (`SyntaxError`), `ZodError`, Mongoose `CastError`/`ValidationError`/`11000`. |

**Simple student explanation:** Node.js lets JavaScript run outside the browser as a server. `server.js` opens the HTTP door, `app.js` sets up security and parsing checkpoints, and `routes/index.js` directs each URL to the right department folder.

**Likely Viva Q&A:** *Why wrap Express inside `http.createServer(app)` in `src/server.js`?* — It makes the Node HTTP server lifecycle explicit so we can attach `server.on('error')` and gracefully close active connections on `SIGINT`/`SIGTERM` before closing MongoDB and SQLite.

---

## Module 2 — SQLite and Relational Database Operations

| Syllabus Topic | Status | File Path & Symbol | Why Needed & How MediQueue Uses It |
| :--- | :--- | :--- | :--- |
| Introduction to SQLite | Implemented | `src/db/sqlite.js`, `database/mediqueue_reports.sqlite` | Independent embedded relational database for departmental SLA targets, daily roll-up KPIs, and report export metadata (no duplication of patient/appointment docs). |
| SQLite Database Creation & Integration | Implemented | `src/db/sqlite.js` L74–L105 (`connectSqlite`), L110–L120 (`runMigrations`) | Creates folder/file automatically, connects via `sqlite3.Database`, enables `PRAGMA foreign_keys = ON`, `busy_timeout = 5000`, `journal_mode = WAL`, and runs `.sql` migrations idempotently. |
| Database Schema & Tables | Implemented | `src/db/migrations/001_init_reporting.sql` | Creates 3 tables: `department_sla_targets`, `daily_department_metrics`, `report_exports`, plus 3 indexes (`idx_metrics_date`, `idx_metrics_dept_date`, `idx_exports_created`). |
| Primary Keys & Constraints | Implemented | `src/db/migrations/001_init_reporting.sql` | Uses `INTEGER PRIMARY KEY AUTOINCREMENT`, `NOT NULL`, `UNIQUE`, `CHECK` (`max_wait_minutes BETWEEN 5 AND 240`, `completed + cancelled + missed <= total_booked`, `date_to >= date_from`), and `FOREIGN KEY` (`ON DELETE RESTRICT` / `ON DELETE SET NULL`). |
| SQL Query Writing | Implemented | `src/repositories/reporting.repository.js` | Writes `INSERT`, `SELECT`, `UPDATE`, `DELETE`, `ON CONFLICT ... DO UPDATE` upsert, `CASE WHEN` calculated SLA breach flags, `ROUND(...)`, and `ORDER BY`. |
| Parameterized Queries | Implemented | `src/repositories/reporting.repository.js` (all functions) | Every dynamic value uses `?` placeholders; `ORDER BY` uses strict allowlist `SLA_SORT_COLUMNS` (L9–L15) to prevent SQL injection. |
| Basic Joins | Implemented | `src/repositories/reporting.repository.js` (`getDepartmentPerformanceReport`, `listReportExports`) | `INNER JOIN department_sla_targets t ON m.department_id = t.id` for SLA compliance reports; `LEFT JOIN` on `report_exports`. |
| CRUD Operations | Implemented | `src/repositories/reporting.repository.js` (`createSlaTarget`, `listSlaTargets`, `getSlaTargetById`, `updateSlaTarget`, `deleteSlaTarget`) | Full Create, Read, Update, Delete exposed under `/api/v1/reports/sla-targets`. |
| Integrating SQLite with Node.js | Implemented | `src/db/sqlite.js` (`dbRun`, `dbGet`, `dbAll`, `dbExec`, `withTransaction`, `pingSqlite`, `closeSqlite`) | Wraps callback-based `sqlite3` into Promises with serialized `BEGIN IMMEDIATE TRANSACTION` / `COMMIT` / `ROLLBACK`. |

**Simple student explanation:** MongoDB runs the live hospital day-to-day; SQLite acts like the hospital's structured Excel-style reporting ledger with strict rules (`CHECK`, `FOREIGN KEY`) and SQL `JOIN`s to check if each department met its waiting-time target.

**Likely Viva Q&A:** *Why does `connectSqlite` execute `PRAGMA foreign_keys = ON;`?* — SQLite disables foreign key enforcement by default on every new connection. Enabling it ensures `daily_department_metrics` cannot reference a non-existent department or silently orphan rows on delete.

---

## Module 3 — RESTful API Development and Validation

| Syllabus Topic | Status | File Path & Symbol | Why Needed & How MediQueue Uses It |
| :--- | :--- | :--- | :--- |
| REST Principles | Implemented | `src/routes/*.routes.js` | Stateless JWT-authenticated endpoints, resource-oriented URLs (`/doctors`, `/appointments`, `/medical-records`), uniform JSON envelopes, proper HTTP verbs. |
| RESTful API Architecture | Implemented | `src/routes/index.js` + Controllers + Services + Validators | Clean separation: route → validate/auth → controller → service → DB/file. |
| API Endpoints & HTTP Methods | Implemented | All 13 route files under `src/routes/` | Versioned under `/api/v1` using `GET` (read), `POST` (create/action), `PUT` (replace weekly schedule), `PATCH` (partial update/state change), `DELETE` (soft/hard delete). |
| Request Parameters & Query Parameters | Implemented | `src/validators/*.validator.js` | Path params (`:id`, `:doctorId`, `:queueId`, `:appointmentId`, `:docId`, `:date`) and query params (`search`, `page`, `limit`, `sortBy`, `order`, `date`, `breachOnly`, `isRead`, `status`). |
| RESTful API Development | Implemented | 13 feature modules across `src/` | Complete hospital API lifecycle from health check to CSV export. |
| JSON Request & Response Handling | Implemented | `src/app.js` (`express.json({ limit: '1mb' })`), `src/utils/apiResponse.js` | Parses JSON with 1 MB safety limit; rejects malformed JSON with `400 INVALID_JSON`. |
| Request Validation | Implemented | `src/middleware/validate.middleware.js` (`validate`), 10 files in `src/validators/` | Zod validates `params`, `query`, and `body` using `.strict()` to reject unknown fields (like `role: "admin"` injection). Stores validated output on Express 5-safe `req.validated`. |
| Response Formatting | Implemented | `src/utils/apiResponse.js` (`sendSuccess`, `sendError`) | Consistent `{ success, message, data, meta }` and `{ success, error: { code, message, details }, requestId }`. |
| HTTP Status Codes | Implemented | `src/controllers/*.controller.js`, `src/middleware/errorHandler.middleware.js` | `200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `413`, `415`, `422`, `500`. |
| API Testing & Debugging | Implemented | `tests/phase1.test.js`–`tests/phase8.test.js`, `tests/postman/MediQueue.postman_collection.json`, `requestId.middleware.js` | Automated `node --test` integration tests + Newman/Postman collection with 77 requests & correlation `X-Request-Id`. |

**Likely Viva Q&A:** *Why store validated query data on `req.validated` instead of overwriting `req.query`?* — In Express 5 (`^5.3.0`), `req.query` is a getter-only property; mutating it directly throws a `TypeError`. Storing parsed values on `req.validated` is safe and explicit.

---

## Module 4 — Authentication and User Management

| Syllabus Topic | Status | File Path & Symbol | Why Needed & How MediQueue Uses It |
| :--- | :--- | :--- | :--- |
| Authentication Concepts | Implemented | `src/services/auth.service.js`, `src/middleware/auth.middleware.js` | Verifies *who* the caller is before any protected route executes. |
| Authentication Strategies | Implemented | Bearer JWT strategy (`src/utils/jwt.js`) | Stateless signed JWT access token combined with server-side `tokenVersion` check in MongoDB for instant revocation. *(No third-party auth like Firebase/Supabase.)* |
| User Registration & Login | Implemented | `src/services/auth.service.js` (`registerPatient` L46–L109, `loginUser` L111–L147) | Public register always forces `role: ROLES.PATIENT` inside an Atlas transaction creating `User` + `Patient`. Login checks generic error message to prevent user enumeration. |
| JWT Token Authentication | Implemented | `src/utils/jwt.js` (`signAccessToken`, `verifyAccessToken`) | Signs `{ sub, role, tv }` with `issuer: 'mediqueue-api'` and `expiresIn: env.JWT_EXPIRES_IN`. |
| Token Generation & Validation | Implemented | `src/utils/jwt.js`, `src/middleware/auth.middleware.js` (`authenticate` L12–L75) | Verifies signature, issuer, expiry, live DB user existence, `isActive`, `deletedAt`, and `user.tokenVersion === payload.tv`. |
| Password Hashing | Implemented | `src/services/auth.service.js` (`bcrypt.hash`, `bcrypt.compare`), `src/models/user.model.js` (`select: false`) | Salted bcrypt hashing (`BCRYPT_SALT_ROUNDS`, default `10`). `passwordHash` is excluded by `select: false` AND stripped by schema `toJSON.transform`. |
| User Management | Implemented | `src/routes/user.routes.js`, `src/services/auth.service.js` (`listUsers`, `getUserById`, `updateUserStatus`, `updateUserRole`) | Admin lists/searches/paginates users, activates/deactivates accounts (incrementing `tokenVersion`), updates roles, with self-deactivation/self-demotion guards. |
| Authentication Middleware | Implemented | `src/middleware/auth.middleware.js` (`authenticate`) | Attaches `req.user` including resolved `patientId` or `doctorId` for downstream ownership checks. |
| Security Best Practices | Implemented | `auth.validator.js`, `rateLimit.middleware.js`, `auth.service.js` | Blocks mass-assignment role injection (`.strict()` Zod), rate-limits `/auth/register` and `/auth/login`, revokes JWTs on logout/password-change/deactivation. |

---

## Module 5 — Middleware, Authorization and Error Handling

| Syllabus Topic | Status | File Path & Symbol | Why Needed & How MediQueue Uses It |
| :--- | :--- | :--- | :--- |
| Middleware Functions | Implemented | `src/middleware/*.middleware.js` | Every cross-cutting concern (request ID, rate limiting, Zod validation, JWT auth, RBAC, ownership, Multer, errors) is isolated as middleware. |
| Built-in & Custom Middleware | Implemented | `src/app.js` L22–L61 | Built-in: `express.json`, `express.urlencoded`. Third-party: `helmet`, `cors`, `morgan`, `express-rate-limit`, `multer`. Custom: `requestIdMiddleware`, `validate`, `authenticate`, `authorizeRoles`, `ensureSelfOrAdmin`, `uploadSingleDocument`, `notFoundHandler`, `errorHandler`. |
| Middleware Execution Flow | Implemented | `src/app.js` L22–L61 | Exact order: `requestId → helmet → cors → morgan → express.json → express.urlencoded → /api/v1 routers → notFoundHandler → errorHandler`. |
| Authorization | Implemented | `src/middleware/auth.middleware.js`, service ownership checks | Decides *what* an authenticated user may access. |
| Role-Based Access Control (RBAC) | Implemented | `src/middleware/auth.middleware.js` (`authorizeRoles` L80–L101) | Restricts routes by role (`admin`, `doctor`, `patient`), returning `403 FORBIDDEN`. |
| Protected Routes & IDOR Prevention | Implemented | `ensureSelfOrAdmin`, `patient.service.js`, `appointment.service.js`, `medicalRecord.service.js`, `notification.service.js`, `queue.service.js` | Role checks alone are insufficient — services verify record ownership/assignment (e.g., Patient A cannot view Patient B's records or notifications). |
| Error Handling | Implemented | `src/utils/AppError.js`, `src/utils/asyncHandler.js`, `src/middleware/errorHandler.middleware.js` | Centralized 4-arg handler converts known errors into clean JSON and hides stack traces when `NODE_ENV !== 'development'`. |
| Error Logging | Implemented | `errorHandler.middleware.js` L81–L83, `src/app.js` L46–L49 (`morgan`) | Logs correlation `reqId` with HTTP request timing and `5xx` stack traces; writes domain audit events to `auditLogs` via `src/utils/audit.js` with `sanitizeMetadata` secret redaction. |
| Security Enforcement | Implemented | `helmet`, `cors` allowlist, `authRateLimiter`, `escapeRegex` | Blocks unauthorized browser origins (`403`), sets security headers, rate-limits auth endpoints, escapes regex metacharacters. |

---

## Module 6 — File Handling and Asynchronous Operations

| Syllabus Topic | Status | File Path & Symbol | Why Needed & How MediQueue Uses It |
| :--- | :--- | :--- | :--- |
| File Handling using `fs` | Implemented | `src/utils/fileHelper.js`, `src/db/sqlite.js`, `src/middleware/upload.middleware.js`, `src/streams/csvTransform.js` | Uses `fs/promises` for async directory creation, reads, access checks, and deletions; `fs.createReadStream` / `fs.createWriteStream` for streaming. |
| File System Operations | Implemented | `src/utils/fileHelper.js` (`ensureDir`, `fileExists`, `safeDeleteFile`, `resolveSafeUploadPath`, `sanitizeOriginalFilename`) | Blocks path traversal (`..`, slashes), stores uploads with UUID names inside private `storage/uploads/`. |
| Reading & Writing Files | Implemented | `src/db/sqlite.js` L111–L118 (`fs.readdir`, `fs.readFile`), `fileHelper.js` L110–L124 (`fs.open`, `handle.read`), `csvTransform.js` (`writeCsvToFile`) | Reads SQL migrations, reads 12-byte file headers, writes CSV reports to `storage/exports/`. |
| Synchronous vs Asynchronous Ops | Implemented | `upload.middleware.js` L17 (`fs.mkdirSync` once on boot) vs. `fs/promises` everywhere per-request | Uses sync setup only once at startup; keeps all request-time I/O strictly non-blocking. |
| Callbacks, Promises & `async/await` | Implemented | `src/db/sqlite.js` (callback→Promise wrappers), `upload.middleware.js` (`fileFilter` cb), `src/services/*.service.js` (`async/await`, `Promise.all`) | Explicitly wraps `sqlite3` callbacks in `new Promise(...)` using regular function syntax to preserve `this.lastID`/`this.changes`. |
| Buffer Management | Implemented | `src/utils/fileHelper.js` (`detectFileSignature`, `verifyFileMagicBytes` L54–L125) | Allocates a 12-byte `Buffer.alloc(12)`, reads file header only, slices with `subarray`, checks PDF (`25 50 44 46 2D`), PNG (`89 50 4E 47 0D 0A 1A 0A`), and JPEG (`FF D8 FF`) magic bytes. |
| Asynchronous Error Handling | Implemented | `src/utils/asyncHandler.js`, `try/catch/finally` in `medicalRecord.service.js` (`uploadDocument`) | Rejected Promises forward to `errorHandler`; upload failures unlink temp disk files inside `catch` (zero orphan files). |

---

## Module 7 — Streams and Data Processing

| Syllabus Topic | Status | File Path & Symbol | Why Needed & How MediQueue Uses It |
| :--- | :--- | :--- | :--- |
| Introduction to Streams | Implemented | `src/streams/csvTransform.js` | Processes files and CSV exports chunk-by-chunk without loading entire files/collections into RAM. |
| File Streams | Implemented | `src/streams/csvTransform.js` (`writeCsvToFile` L78–L81, `streamFileToResponse` L86–L96) | `fs.createWriteStream` writes report exports; `fs.createReadStream` streams authenticated document downloads. |
| Readable Streams | Implemented | `src/streams/csvTransform.js` (`Readable.from`, `fs.createReadStream`), `medicalRecord.service.js` (`.cursor()`) | Mongoose `.cursor()` acts as an async iterable source fed into `Readable.from(..., { objectMode: true })`. |
| Writable Streams | Implemented | `src/streams/csvTransform.js` (`fs.createWriteStream`), Express HTTP `res` | Writes CSV files to `storage/exports/` and streams binary/CSV downloads directly into HTTP `res`. |
| Duplex Streams | Indirect / Conceptual Only | Express `req`/`res` sockets (Node `http` module) | **No custom `Duplex` subclass is written in V1** (intentionally avoided overengineering per approved plan). Conceptually demonstrated via HTTP sockets. |
| Transform Streams | Implemented | `src/streams/csvTransform.js` L25–L64 (`class CsvTransformStream extends Transform`) | Custom `Transform` stream converting JS row objects (`writableObjectMode: true`) into RFC-4180 CSV UTF-8 chunks (`readableObjectMode: false`). |
| Data Transformation | Implemented | `src/streams/csvTransform.js` (`escapeCsvCell`, `_transform`, `_flush`) | Properly escapes commas, quotes, and newlines; emits CSV header even for 0-row datasets. |
| Stream Piping | Implemented | `src/streams/csvTransform.js` (`pipeline` from `stream/promises`) | Connects `Readable → CsvTransformStream → Writable` and `fs.createReadStream → res` safely with automatic backpressure. |
| Buffer Management | Implemented | `src/utils/fileHelper.js` (`Buffer.alloc(12)`), `csvTransform.js` (string/UTF-8 chunks) | Binary magic-byte header check + chunked streaming. |
| Asynchronous Data Processing & Stream Errors | Implemented | `await pipeline(...)` in `csvTransform.js` | Unlike `.pipe()`, `stream/promises` `pipeline()` propagates errors from *any* stream in the chain and destroys all streams to prevent leaks. |

---

## Module 8 — MongoDB and Node.js Integration

| Syllabus Topic | Status | File Path & Symbol | Why Needed & How MediQueue Uses It |
| :--- | :--- | :--- | :--- |
| Introduction to MongoDB & NoSQL | Implemented | `src/models/*.model.js` | Document model naturally represents nested `weeklySchedule`, `blockedDates`, `rescheduleHistory`, `prescriptions`, `vitals`, and document metadata. |
| MongoDB Atlas & Setup | Implemented | `src/db/mongo.js` (`connectMongo`), `.env` (`MONGO_URI`) | Live Atlas replica-set cluster supporting multi-document ACID transactions (`session.withTransaction`). |
| MongoDB–Node.js Integration | Implemented | `src/db/mongo.js`, `src/server.js` L59–L62 | Single Mongoose connection (`maxPoolSize: 10`), index synchronization on boot, clean disconnect on shutdown. |
| Native MongoDB Driver | Implemented (Shared) | `src/db/mongo.js` (`getNativeDb`, `getNativeClient`, `getNativeDbDiagnostics`), `src/routes/diagnostics.routes.js` | **Reuses Mongoose's underlying native driver** (no duplicate `mongodb` package/pool) for `db.admin().ping()`, `db.stats()`, `db.listCollections().toArray()`, and `db.collection(name).indexes()`. |
| Mongoose | Implemented | `package.json` (`mongoose: ^9.13.6`), `src/models/*.model.js` | ODM providing schemas, validation, refs (`populate`), transactions, cursors, and aggregations. |
| Schema Design, Models & Collections | Implemented | 10 models in `src/models/` + barrel `src/models/index.js` | `User`, `Department`, `Patient`, `Doctor`, `Appointment`, `Queue`, `QueueCounter`, `MedicalRecord`, `Notification`, `AuditLog` — plus unique, compound, and **partial unique** indexes. |

---

## Module 9 — MongoDB CRUD APIs and Query Operations

| Syllabus Topic | Status | File Path & Symbol | Why Needed & How MediQueue Uses It |
| :--- | :--- | :--- | :--- |
| MongoDB CRUD Operations | Implemented | All services under `src/services/` | Create, Read, Update, and Soft-Delete across departments, doctors, patients, users, appointments, queues, records, notifications. |
| Mongoose Model Methods | Implemented | `src/services/*.service.js` | Uses `create`, `find`, `findOne`, `findById`, `findOneAndUpdate`, `findByIdAndUpdate`, `updateMany`, `countDocuments`, `distinct`, `exists`, `aggregate`, `.cursor()`, `.populate()`, `.lean()`, `.sort()`, `.skip()`, `.limit()`. |
| Read, Update & Delete | Implemented | Departments, Doctors, Patients, Appointments, Records, Notifications | Prefers **soft deletes** (`isActive: false`, `deletedAt: new Date()`) to preserve historical integrity. |
| HTTP Status Codes | Implemented | All controllers + `errorHandler.middleware.js` | Maps Mongoose `CastError` → `400`, `ValidationError` → `422`, duplicate key `11000` → `409`. |
| Query Parameters | Implemented | `src/validators/*.validator.js` | Supports `page`, `limit`, `sortBy`, `order`, `search`, `departmentCode`, `specialization`, `minFee`, `maxFee`, `isAvailable`, `status`, `queueDate`, `dateFrom`, `dateTo`, `isRead`. |
| Filtering & Case-Insensitive Search | Implemented | `doctor.service.js` (`listDoctors`), `department.service.js`, `auth.service.js`, `auditLog.service.js` | Uses `$regex` with `$options: 'i'` safely wrapped in `escapeRegex()` (`src/utils/idGenerator.js`) to avoid malformed regex / ReDoS. |
| Sorting & Pagination | Implemented | `listDoctors`, `listUsers`, `listPatients`, `listAppointments`, `listAuditLogs`, `listMyNotifications` | Calculates `skip = (page - 1) * limit`, returns `{ page, limit, total, totalPages }` in `meta`. |
| Query-Based APIs & Aggregation | Implemented | `reporting.service.js` (`syncDailyMetricsFromMongo`, `getAdminDashboardStats`) | Uses `$match`, `$project`, `$cond`, `$subtract`, `$divide`, `$max`, `$group`, `$sum`, `$avg`. |
| Postman Testing & Debugging | Implemented | `tests/postman/MediQueue.postman_collection.json`, `MediQueue_Local.postman_environment.json` | 77-request chained collection + Newman verification. |

---

## Module 10 — Secure MongoDB APIs and Backend Integration

| Syllabus Topic | Status | File Path & Symbol | Why Needed & How MediQueue Uses It |
| :--- | :--- | :--- | :--- |
| Integrated CRUD + bcrypt + JWT + RBAC | Implemented | `src/routes/*.routes.js`, `src/middleware/auth.middleware.js`, `src/services/auth.service.js` | Every operational MongoDB endpoint enforces auth, role permissions, validation, and ownership. |
| Protected MongoDB APIs | Implemented | All routes except `/health`, `/auth/register`, `/auth/login`, and public reads on `/departments` & `/doctors` | Sensitive patient, queue, medical record, notification, audit, diagnostic, and reporting routes require Bearer JWT. |
| Transactions & Atomic Concurrency | Implemented | `appointment.service.js` (`bookAppointment`, `rescheduleAppointment`, `cancelAppointment`, `runWithRetry`) | Multi-document Atlas transactions with write-fences on `Patient` and `QueueCounter`, plus partial unique indexes. |
| Dual-DB Integration (Mongo → SQLite) | Implemented | `reporting.service.js` (`syncDailyMetricsFromMongo`) | Aggregates MongoDB `Appointments` & `Queues`, upserts idempotently into SQLite `daily_department_metrics` inside `withTransaction()`. |
| Frontend Integration | Implemented | `frontend/src/services/api.js`, `frontend/src/services/index.js`, `frontend/src/context/AuthContext.jsx` | React + Vite + Tailwind app connects to all `/api/v1` endpoints with Axios JWT interceptors and role-based routing. |
| Testing & Debugging End-to-End | Implemented | `tests/phase1.test.js`–`tests/phase8.test.js` (49 tests), Newman (77 requests / 135 assertions) | Verifies auth, RBAC, IDOR, concurrent race conditions, overlaps, file magic-byte rejection, streams, and Mongo→SQLite sync. |

---

## Explicit Gaps / Scope Notes (Honesty Checklist)
- **Custom `Duplex` stream subclass:** Not implemented (intentionally omitted per approved plan to avoid overengineering; `Duplex` is explained conceptually via Node HTTP `req`/`res` sockets).
- **WebSockets / SSE:** Not implemented in V1; live queues use 20-second REST polling with toggle & overlap protection on `QueueConsolePage` and `PatientDashboardPage`.
- **External Email/SMS / Cron Jobs:** Not implemented in V1; notifications are in-app MongoDB documents, `missed` status and `sync-daily` are explicit user/admin actions.
- **Receptionist role:** Reserved as a future enhancement.
