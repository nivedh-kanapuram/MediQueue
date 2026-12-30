# MediQueue — Six-Member Technical Presentation Plan

> **Important Disclosure:** MediQueue was primarily implemented by one developer. This document allocates **presentation and viva explanation responsibilities** evenly across six team members so every presenter deeply owns a coherent technical slice covering all **10 syllabus modules**. It is **not** a claim that six people separately authored these files.

---

## Allocation Overview

| Member | Assigned Modules | Core Focus | Primary Files |
| :---: | :--- | :--- | :--- |
| **1** | **Module 1** | Node.js, Express, HTTP server, env config, modular routing, frontend shell overview | `src/server.js`, `src/app.js`, `src/config/env.js`, `src/config/constants.js`, `src/routes/index.js`, `src/utils/timezone.js` |
| **2** | **Modules 2 & 3** | SQLite schema, constraints, Promise wrapper, parameterized SQL, JOINs, REST design & Zod validation | `src/db/migrations/001_init_reporting.sql`, `src/db/sqlite.js`, `src/repositories/reporting.repository.js`, `src/middleware/validate.middleware.js`, `src/validators/reporting.validator.js`, `src/utils/apiResponse.js` |
| **3** | **Modules 4 & 5** | Authentication (JWT + bcrypt + `tokenVersion`), RBAC, IDOR guards, middleware order & error handling | `src/utils/jwt.js`, `src/services/auth.service.js`, `src/middleware/auth.middleware.js`, `src/middleware/rateLimit.middleware.js`, `src/middleware/errorHandler.middleware.js`, `src/utils/audit.js` |
| **4** | **Modules 6 & 7** | `fs/promises`, async/await, Multer uploads, 12-byte `Buffer` magic-byte checks, Readable/Writable/Transform streams | `src/utils/fileHelper.js`, `src/middleware/upload.middleware.js`, `src/streams/csvTransform.js`, `src/services/medicalRecord.service.js` |
| **5** | **Modules 8 & 9** | MongoDB Atlas, single Mongoose connection, native driver diagnostics, 10 schemas/indexes, CRUD, search/filter/sort/paginate | `src/db/mongo.js`, `src/models/*.model.js`, `src/controllers/diagnostics.controller.js`, `src/services/doctor.service.js`, `src/services/department.service.js`, `src/services/patient.service.js` |
| **6** | **Module 10** | Atomic appointments, Smart Queue engine, reschedule history, notifications, Mongo→SQLite sync, Postman/Newman & E2E demo | `src/services/appointment.service.js`, `src/services/queue.service.js`, `src/services/reporting.service.js`, `src/services/notification.service.js`, `tests/phase6.test.js`, `tests/postman/MediQueue.postman_collection.json` |

---

## Member 1 — Node.js, Express.js & Backend Architecture *(Module 1)*

- **Functions to understand:** `createApp()` (`src/app.js`), `startServer()` & `shutdown()` (`src/server.js`), `parseEnv()` (`src/config/env.js`), `isValidTimezone()`, `localDateTimeToUtc()`, `getLocalDateString()` (`src/utils/timezone.js`).
- **Presentation narrative:** Introduce MediQueue's problem (hospital waiting chaos), why we chose a modular layered monolith (`Routes → Middleware → Controllers → Services → DB/Files`), how `http.createServer(app)` starts cleanly after validating `.env` with Zod and connecting both databases, and how `routes/index.js` mounts 13 feature modules under `/api/v1`.
- **Demo sequence:** Run `npm run dev` → show startup logs → hit `GET /api/v1/health` showing live `Asia/Kolkata` local date/time + both DB statuses + `X-Request-Id` header.
- **Common mistakes to avoid:** Don't say Express *replaces* Node.js (it runs on top of Node's `http` module). Don't say `process.exit(0)` immediately on `SIGINT` (explain graceful shutdown).
- **Handover:** *"Once the HTTP server and Express routes are ready, Member 2 will show how our REST APIs validate requests and run our independent SQLite reporting database."*
- **10 Viva Questions & Answers:**
  1. *What is Node.js?* — A JavaScript runtime built on Chrome's V8 engine for building fast, non-blocking servers.
  2. *Why Express over raw `http`?* — Express adds clean routing, middleware chaining, JSON parsing, and error handling without boilerplate.
  3. *What is the difference between `server.js` and `app.js`?* — `app.js` configures Express (testable without binding a port); `server.js` connects DBs, creates the HTTP server, listens, and handles shutdown.
  4. *Why CommonJS (`require`) in backend and ES Modules (`import`) in frontend?* — Backend uses `"type": "commonjs"` for smooth Node/sqlite3/Mongoose compatibility; Vite frontend uses native ES Modules (`"type": "module"`).
  5. *What does `nodemon` do?* — Dev-only tool that restarts Node automatically whenever source files change.
  6. *Why validate `.env` with Zod at startup?* — Fail-fast behavior catches missing/invalid `PORT`, `API_PREFIX`, or `DEFAULT_TIMEZONE` before users hit broken endpoints.
  7. *Why convert `Asia/Kolkata` dates using `Intl.DateTimeFormat`?* — Avoids UTC midnight date-split bugs with zero extra npm packages.
  8. *What HTTP methods does MediQueue use?* — `GET`, `POST`, `PUT` (full schedule replace), `PATCH` (partial update/status), `DELETE`.
  9. *Why version APIs as `/api/v1`?* — Allows introducing breaking `/api/v2` changes later without breaking existing clients.
  10. *What happens on `SIGINT` (Ctrl+C)?* — `shutdown()` stops accepting new HTTP requests, closes MongoDB, closes SQLite, and exits cleanly.

---

## Member 2 — SQLite, Relational Design & REST Validation *(Modules 2 & 3)*

- **Functions to understand:** `connectSqlite()`, `dbRun()`, `dbGet()`, `dbAll()`, `withTransaction()` (`src/db/sqlite.js`); `createSlaTarget()`, `listSlaTargets()`, `upsertDailyMetric()`, `getDepartmentPerformanceReport()` (`src/repositories/reporting.repository.js`); `validate()` (`src/middleware/validate.middleware.js`); `sendSuccess()`, `sendError()` (`src/utils/apiResponse.js`).
- **Presentation narrative:** Explain why SQLite exists *alongside* MongoDB without duplicating live patient records (independent SLA targets, daily KPIs, export catalog). Show PK/FK/CHECK/UNIQUE constraints, parameterized `?` queries blocking SQL injection, `INNER JOIN` calculating SLA breaches, and Zod validation returning `422`.
- **Demo sequence:** Admin Portal → **Reports & SLA** → create/edit SLA target → show `department-performance` JOIN table → trigger breach filter → show `422` validation error in Postman.
- **Common mistakes to avoid:** Don't claim SQLite stores patient accounts. Don't forget SQLite disables foreign keys unless `PRAGMA foreign_keys = ON` is run.
- **Handover:** *"Now that requests are validated and reporting tables are structured, Member 3 will explain how we authenticate users and protect every route."*
- **10 Viva Questions & Answers:**
  1. *Why use SQLite in a MongoDB project?* — Demonstrates genuine relational modeling (`FK`, `CHECK`, `JOIN`, SQL transactions) for reporting without duplicating operational MongoDB data.
  2. *Why `PRAGMA foreign_keys = ON`?* — SQLite turns FK checks off by default on each connection.
  3. *What does `PRAGMA journal_mode = WAL` improve?* — Better concurrent read/write behavior and crash safety.
  4. *Why use regular `function` instead of arrow function inside `db.run`?* — `sqlite3` binds `this.lastID` and `this.changes` to the callback's `this`.
  5. *How do `?` placeholders prevent SQL injection?* — SQLite compiles SQL structure separately from parameter data so input is never executed as SQL.
  6. *Why use `SLA_SORT_COLUMNS` allowlist for `ORDER BY`?* — Placeholders cannot bind column names/directions.
  7. *What does `ON CONFLICT DO UPDATE` do?* — Makes daily metric sync idempotent (re-running updates instead of duplicating).
  8. *Why `422` for Zod errors vs `400` for bad JSON?* — `400` means malformed syntax; `422` means valid JSON that violates business/schema rules.
  9. *Why store validated values on `req.validated`?* — Express 5 makes `req.query` getter-only.
  10. *What does `ON DELETE RESTRICT` do on `daily_department_metrics`?* — Blocks deleting an SLA target that already has historical metrics (`409 Conflict`).

---

## Member 3 — Authentication, RBAC, IDOR & Error Handling *(Modules 4 & 5)*

- **Functions to understand:** `registerPatient()`, `loginUser()`, `logoutUser()`, `changePassword()` (`src/services/auth.service.js`); `signAccessToken()`, `verifyAccessToken()` (`src/utils/jwt.js`); `authenticate()`, `authorizeRoles()`, `ensureSelfOrAdmin()` (`src/middleware/auth.middleware.js`); `errorHandler()` (`src/middleware/errorHandler.middleware.js`); `sanitizeMetadata()` (`src/utils/audit.js`).
- **Presentation narrative:** Walk through the exact middleware order in `app.js`, how `bcrypt` protects passwords, how JWTs carry `{ sub, role, tv }`, why `tokenVersion` solves stateless JWT revocation, and why ownership checks (IDOR protection) matter beyond RBAC.
- **Demo sequence:** Register attempt with `role: "admin"` (`422`) → valid login → inspect JWT structure → Patient tries `/users` (`403`) → Patient 1 tries reading Patient 2 (`403`) → logout → old JWT fails (`401`).
- **Common mistakes to avoid:** Don't confuse *authentication* (who you are) with *authorization* (what you can access). Don't say `bcrypt` is encryption (it's one-way hashing).
- **Handover:** *"With identity and security locked down, Member 4 will explain how we handle medical file uploads, binary Buffer validation, and memory-safe Streams."*
- **10 Viva Questions & Answers:**
  1. *Authentication vs Authorization?* — Auth verifies identity (`401`); AuthZ verifies permission (`403`).
  2. *Why bcrypt over SHA-256?* — Bcrypt is intentionally slow and automatically salted, resisting brute-force and rainbow-table attacks.
  3. *How does `passwordHash` stay out of responses?* — `select: false` on the Mongoose schema + `toJSON.transform` + explicit `toSafeUser()`.
  4. *How do you revoke a JWT before it expires?* — Increment `user.tokenVersion`; `authenticate()` rejects tokens whose `tv` claim doesn't match the DB.
  5. *What is IDOR and how do we prevent it?* — Insecure Direct Object Reference (e.g., changing `:id` to another patient's ID); blocked by `ensureSelfOrAdmin` and service-level ownership/assignment checks.
  6. *Why force `role: 'patient'` on `/auth/register`?* — Prevents privilege escalation; Zod `.strict()` also rejects unexpected `role` fields.
  7. *Why return a generic "Invalid email or password"?* — Prevents user enumeration.
  8. *Why must `errorHandler` have 4 parameters `(err, req, res, next)`?* — Express identifies error-handling middleware strictly by function arity (4 args).
  9. *Why mount `notFoundHandler` and `errorHandler` last?* — So valid routes run first and any unmatched route or forwarded `next(err)` reaches them.
  10. *What does `sanitizeMetadata()` protect against?* — Redacts `password`, `token`, `secret`, `authorization`, etc. before saving to `auditLogs`.

---

## Member 4 — File Handling, Async Ops, Buffer & Streams *(Modules 6 & 7)*

- **Functions to understand:** `detectFileSignature()`, `verifyFileMagicBytes()`, `resolveSafeUploadPath()`, `safeDeleteFile()` (`src/utils/fileHelper.js`); `uploadSingleDocument()` (`src/middleware/upload.middleware.js`); `CsvTransformStream`, `streamRowsAsCsv()`, `writeCsvToFile()`, `streamFileToResponse()` (`src/streams/csvTransform.js`); `uploadDocument()`, `downloadDocument()`, `exportPatientHistoryCsv()` (`src/services/medicalRecord.service.js`).
- **Presentation narrative:** Show why client MIME types/extensions can't be trusted, how we read only 12 bytes with `Buffer.alloc(12)` to check real magic bytes, how `catch` blocks prevent orphaned files, and how `CsvTransformStream` + `stream/promises` `pipeline()` streams downloads and CSV exports without loading everything into RAM.
- **Demo sequence:** Upload valid PDF → download streamed PDF → try uploading fake `.pdf` text file (`415`, zero orphan file on disk) → export patient history CSV.
- **Common mistakes to avoid:** Don't claim we implemented a custom `Duplex` subclass (we use HTTP sockets conceptually). Don't claim uploaded files are stored inside MongoDB (only metadata is stored; bytes live in private `storage/uploads/`).
- **Handover:** *"Next, Member 5 will dive into MongoDB Atlas, our single Mongoose connection, schemas, indexes, and query operations."*
- **10 Viva Questions & Answers:**
  1. *Why check magic bytes instead of file extension?* — Anyone can rename `virus.txt` to `report.pdf` and spoof the MIME header.
  2. *Why read only 12 bytes during verification?* — PDF/PNG/JPEG signatures live in the first 3–8 bytes; reading 12 bytes avoids loading a 5 MB file into memory.
  3. *Why UUID filenames on disk?* — Prevents filename collisions, overwrites, and path-traversal attacks.
  4. *Why aren't `storage/uploads/` served with `express.static`?* — Medical files require JWT + ownership checks before streaming.
  5. *How do we prevent orphaned files?* — `uploadDocument` calls `safeDeleteFile(file.path)` inside `catch` if auth, magic-byte check, or DB save fails.
  6. *What does `safeDeleteFile` do on `ENOENT`?* — Ignores "file not found" so cleanup never hides the original error.
  7. *What is a `Transform` stream?* — A stream that reads chunks, transforms them (here: JS row object → RFC-4180 CSV text), and pushes output downstream.
  8. *Why `pipeline()` instead of `.pipe()`?* — `pipeline()` propagates errors from every stage and automatically destroys streams on failure/disconnect.
  9. *Why use Mongoose `.cursor()` for CSV export?* — Streams rows one-by-one from MongoDB as an async iterable instead of loading all records at once.
  10. *What is `X-Content-Type-Options: nosniff`?* — Stops browsers from MIME-sniffing downloaded medical files as executable HTML/JS.

---

## Member 5 — MongoDB Atlas, Mongoose, Native Driver & CRUD *(Modules 8 & 9)*

- **Functions to understand:** `connectMongo()`, `getNativeDb()`, `getNativeClient()`, `getNativeDbDiagnostics()`, `syncModelIndexes()` (`src/db/mongo.js`); all 10 schemas in `src/models/`; `escapeRegex()` (`src/utils/idGenerator.js`); `listDoctors()`, `getDoctorAvailability()` (`src/services/doctor.service.js`).
- **Presentation narrative:** Explain why MongoDB Atlas fits clinical/scheduling data, how **one** Mongoose connection exposes the native MongoDB driver (`db.stats`, `listCollections`, `indexes`) with zero extra connection pools, highlight key partial unique indexes, and walk through filtering, case-insensitive search, sorting, and pagination.
- **Demo sequence:** Admin → Overview (DB Engine Status card) → Postman `GET /diagnostics/db-stats` → Patient → **Find Doctors** (filter by department, search, sort by fee) → show `GET /doctors/:id/availability`.
- **Common mistakes to avoid:** Don't say we open two MongoDB connections. Don't forget to explain *why* `escapeRegex` matters on `$regex` search.
- **Handover:** *"With our 10 MongoDB collections and queries ready, Member 6 will present the heart of MediQueue: atomic appointments, the Smart Queue engine, Mongo-to-SQLite sync, and verification."*
- **10 Viva Questions & Answers:**
  1. *Why MongoDB over SQL for core hospital operations?* — Flexible nested documents (`weeklySchedule`, `rescheduleHistory`, `prescriptions`, `vitals`) and Atlas multi-document transactions.
  2. *How do we use BOTH Mongoose and the native driver with one connection?* — Via `mongoose.connection.db` and `mongoose.connection.getClient()`.
  3. *What is a partial unique index?* — A unique index applied only to documents matching a filter (e.g., `status: { $in: ['scheduled', 'consulting'] }`), allowing cancelled slots to be rebooked.
  4. *Name the 3 key partial unique indexes.* — `uniq_active_doctor_slot`, `uniq_active_patient_slot`, `uniq_active_queue_per_appointment`, plus `uniq_consulting_per_doctor_date` (4 total!).
  5. *Why soft delete instead of hard delete?* — Preserves historical appointments, queues, and medical records without dangling `ObjectId` references.
  6. *What does `.lean()` do?* — Returns plain JS objects instead of full Mongoose documents, reducing memory/CPU overhead on read-only queries.
  7. *Why escape regex characters in search?* — Prevents malformed regex errors and ReDoS attacks from user input like `(((.*)*`.
  8. *How does pagination work?* — `skip = (page - 1) * limit` paired with `countDocuments(filter)` to compute `totalPages`.
  9. *Why separate `QueueCounters` from `Queues`?* — Provides an atomic per-(doctor, date) write-fence for monotonic token numbers and daily capacity.
  10. *What does `syncModelIndexes` do on server boot?* — Ensures every unique/partial/compound index exists in Atlas before accepting traffic.

---

## Member 6 — Smart Queue Engine, Integration & Verification *(Module 10)*

- **Functions to understand:** `bookAppointment()`, `rescheduleAppointment()`, `cancelAppointment()`, `runWithRetry()`, `assertNoOverlaps()` (`src/services/appointment.service.js`); `sortWaitingEntries()`, `callNextPatient()`, `updateQueueStatus()`, `requeueMissedPatient()`, `computeQueueMetricsForDoctorDate()` (`src/services/queue.service.js`); `syncDailyMetricsFromMongo()` (`src/services/reporting.service.js`).
- **Presentation narrative:** Show the complete end-to-end MediQueue workflow: booking-time tokens, interval-overlap protection, write-fence concurrency retries, capacity counter semantics (`lastTokenNumber` vs `capacityUsedCount`), slot-time queue ordering, 15-min grace period + same-token re-queue, Mongo→SQLite aggregation sync, and live test/Newman proof.
- **Demo sequence:** Patient books 10:00 (`MQ001`) → books 09:00 (`MQ002`, jumps to pos #1!) → Doctor Queue Console calls next (`MQ002`) → completes → marks `MQ001` missed → re-queues (`MQ001` preserved) → Admin syncs daily metrics → exports CSV → show `npm test` (49/49) and Newman summary (77/77, 135/135).
- **Common mistakes to avoid:** Don't say token order = physical turn order (turn order sorts by `(isRequeued, startAt, tokenNumber)`). Don't say completed/missed decrements capacity (only cancel/reschedule-out decrements).
- **Handover:** Wrap up with conclusion, key engineering highlights, and invite viva questions.
- **10 Viva Questions & Answers:**
  1. *Why not use `countDocuments() + 1` for tokens?* — Two simultaneous requests read the same count and generate duplicate tokens. Atomic `$inc` inside a transaction prevents races.
  2. *What is the overlap formula?* — `existing.startAt < new.endAt AND existing.endAt > new.startAt`.
  3. *Why touch `Patient` and `QueueCounter` in `bookAppointment`?* — Creates a write-fence so concurrent overlapping transactions trigger MongoDB write-conflicts and safely retry/reject.
  4. *Difference between `lastTokenNumber` and `capacityUsedCount`?* — `lastTokenNumber` never decrements (immutable tokens); `capacityUsedCount` decrements only on cancel/reschedule-out.
  5. *Why doesn't completing a consultation decrement capacity?* — The patient still consumed one of the doctor's daily slots.
  6. *What happens to the `appointmentId` on reschedule?* — Kept identical; old queue row marked `cancelled`, new queue row created with a new monotonic token, snapshot pushed to `rescheduleHistory[]`.
  7. *How does `sortWaitingEntries` handle late arrivals?* — On-time entries (`isRequeued: false`) always go before re-queued late arrivals (`isRequeued: true`), ordered by `requeuedAt`.
  8. *How is `estimatedWaitMinutes` computed?* — `consultingRemainingMinutes + (patientsAhead * avgConsultationMinutes)`.
  9. *How do we prevent two patients consulting simultaneously?* — Both an explicit query check and the partial unique index `uniq_consulting_per_doctor_date`.
  10. *What do the automated test suite and Newman verify?* — `npm test`: 49/49 tests across 9 suites; Newman: 77/77 requests, 135/135 assertions covering auth, RBAC, IDOR, overlap, race conditions, streams, and sync.
