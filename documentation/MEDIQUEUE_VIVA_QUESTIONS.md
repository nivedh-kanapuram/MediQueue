# MediQueue — Viva & Examiner Preparation Guide (64 Questions)

## Part A — Beginner Questions (1–20)
1. **What is MediQueue?** A backend-driven smart hospital appointment, queue token, medical record, and SLA reporting platform built with Node.js, Express, MongoDB Atlas, SQLite, and a React/Vite frontend.
2. **What is Node.js?** A JavaScript runtime built on Chrome's V8 engine that executes JS on the server with non-blocking I/O.
3. **What is Express.js?** A lightweight web framework running on Node's `http` module for routing, middleware, and HTTP responses.
4. **What is an API?** A structured contract allowing clients (Postman or React frontend) to exchange data with the backend over HTTP.
5. **What is REST?** An architectural style using resource URLs, stateless requests, standard HTTP methods, and status codes.
6. **What is JSON?** JavaScript Object Notation — the lightweight text format used for MediQueue API requests and responses.
7. **What is npm?** Node Package Manager, used to install dependencies and run scripts (`start`, `dev`, `test`) defined in `package.json`.
8. **What is `nodemon`?** A development tool that auto-restarts the server whenever source files change.
9. **What is middleware?** A function `(req, res, next)` that runs between receiving a request and sending a response.
10. **What is MongoDB?** A NoSQL document database storing JSON-like BSON records in collections.
11. **What is MongoDB Atlas?** The managed cloud version of MongoDB used by MediQueue (with replica-set transaction support).
12. **What is SQLite?** A lightweight embedded relational SQL database stored in a single local file (`database/mediqueue_reports.sqlite`).
13. **What are the three user roles in MediQueue?** Admin, Doctor, and Patient.
14. **Can a public user register as Admin?** No. Public `/auth/register` always creates a `patient` account and Zod rejects any `role` field (`422`).
15. **What is a queue token?** An immutable sequential booking code like `MQ001` unique per doctor and date.
16. **What is the default hospital timezone?** `Asia/Kolkata` (IST), configurable via `DEFAULT_TIMEZONE`.
17. **What is Postman?** A GUI tool for sending HTTP requests, testing APIs, and running automated assertions.
18. **What is Newman?** The command-line runner for executing Postman collections automatically in CI or terminal.
19. **What is `.env`?** A local, gitignored file holding environment secrets (`MONGO_URI`, `JWT_SECRET`, `PORT`).
20. **What is the difference between `200`, `201`, and `204`?** `200 OK` (read/update), `201 Created` (new resource), `204 No Content` (successful delete with empty body).

## Part B — Intermediate Questions (21–42)
21. **Why use `async/await`?** It makes asynchronous Promise code read sequentially and integrates cleanly with `try/catch`.
22. **What is a Promise?** An object representing the eventual result (`fulfilled` or `rejected`) of an async operation.
23. **How does `src/db/sqlite.js` modernize `sqlite3`?** It wraps callback methods (`db.run`, `db.get`, `db.all`, `db.exec`) inside `new Promise(...)`.
24. **What is JWT?** JSON Web Token — a signed token (`header.payload.signature`) proving caller identity on each request.
25. **What claims are inside MediQueue's JWT?** `sub` (user ID), `role`, `tv` (`tokenVersion`), `iss` (`mediqueue-api`), and expiry (`exp`).
26. **What is bcrypt?** A slow, automatically salted one-way password hashing algorithm resisting brute-force and rainbow-table attacks.
27. **Authentication vs Authorization?** Authentication checks *who you are* (`401`); Authorization checks *what you may do* (`403`).
28. **What is RBAC?** Role-Based Access Control — implemented by `authorizeRoles(...allowedRoles)`.
29. **Why use parameterized SQL queries (`?`)?** Separates SQL code from user input, preventing SQL injection attacks.
30. **Why can't `ORDER BY` columns use `?` placeholders?** SQL parameters bind *values*, not identifiers. MediQueue uses a strict allowlist (`SLA_SORT_COLUMNS`).
31. **What is Mongoose?** An ODM (Object Document Mapper) for MongoDB providing schemas, validation, references, transactions, and queries.
32. **What is `populate()`?** Replaces stored `ObjectId` references with the related document's selected fields (e.g., doctor's user name & department).
33. **What is `zod`?** A schema validation library used in MediQueue for both `.env` startup validation and request `params`/`query`/`body`.
34. **Why `422` vs `400`?** `400` for malformed JSON syntax; `422` for syntactically valid JSON that fails schema/business validation.
35. **What is a Readable stream?** Produces data chunks on demand (`fs.createReadStream`, `Readable.from`).
36. **What is a Writable stream?** Consumes data chunks (`fs.createWriteStream`, HTTP `res`).
37. **What is a Transform stream?** A stream that reads, transforms, and emits chunks (`CsvTransformStream` converts row objects → CSV text).
38. **What is a Duplex stream?** Both readable and writable (e.g., Node HTTP `req`/`res` sockets). MediQueue covers it conceptually without writing an unnecessary custom subclass.
39. **What is `Buffer`?** Node's binary byte-array type used in `fileHelper.js` to read the first 12 bytes of uploaded files.
40. **Why use `Multer`?** Express middleware for parsing `multipart/form-data` file uploads with size limits, filename control, and filters.
41. **What is soft delete?** Setting `isActive: false` and `deletedAt` instead of removing rows, preserving historical appointment/medical references.
42. **What is `X-Request-Id`?** A unique correlation ID attached to every request/response and logged with errors for easy debugging.

## Part C — Advanced Questions (43–56)
43. **How does atomic token generation work?** `QueueCounter.findOneAndUpdate({ doctorId, queueDate }, { $inc: { lastTokenNumber: 1, capacityUsedCount: 1 } }, { upsert: true, returnDocument: 'after', session })` inside a MongoDB transaction.
44. **How do you prevent concurrent booking race conditions?** Three layers: (1) write-fence updates on `Patient` and `QueueCounter`, (2) `runWithRetry()` retrying MongoDB transient write conflicts, (3) partial unique indexes on `Appointments` and `Queues`.
45. **How do you detect overlapping appointments?** Interval test: `existing.startAt < new.endAt AND existing.endAt > new.startAt` checked for both the doctor and the patient (across *all* doctors).
46. **Why use both MongoDB and SQLite?** Clear separation: MongoDB handles flexible operational/clinical documents and ACID booking transactions; SQLite provides an independent relational SLA & KPI reporting ledger demonstrating SQL `CHECK`/`FK`/`JOIN` without duplicating patient records.
47. **How does `tokenVersion` revoke existing JWTs?** `User.tokenVersion` increments on logout, password change, role change, or deactivation. `authenticate` rejects tokens where `payload.tv !== user.tokenVersion`.
48. **What is IDOR and how does MediQueue block it?** Accessing another user's resource by guessing its ID (e.g., `/patients/:otherId`). Blocked by `ensureSelfOrAdmin` and service-level ownership/assignment checks returning `403`.
49. **Why use `stream/promises` `pipeline()` instead of `.pipe()`?** `.pipe()` does not reliably propagate errors or destroy upstream/downstream streams on client disconnect; `pipeline()` handles both automatically.
50. **How does the queue state machine work?** `ALLOWED_QUEUE_TRANSITIONS` in `src/config/constants.js` explicitly defines valid transitions (`waiting → consulting | cancelled | missed`, `consulting → completed | missed`, `missed → waiting (via /requeue) | cancelled`). Completed/cancelled are terminal.
51. **Why keep `lastTokenNumber` separate from `capacityUsedCount`?** `lastTokenNumber` never decrements so cancelled tokens are never reused; `capacityUsedCount` decrements *only* on cancel/reschedule-out so completed/missed appointments still count toward `maxDailyPatients`.
52. **How do you handle failed transactions?** MongoDB `session.withTransaction()` automatically aborts on thrown errors and `finally` closes the session. SQLite `withTransaction()` runs `ROLLBACK` in `catch`.
53. **How does MongoDB aggregation feed SQLite reporting?** `syncDailyMetricsFromMongo()` runs `$match`/`$group`/`$avg` pipelines on `Appointments` & `Queues`, then upserts into SQLite `daily_department_metrics` inside a transaction (`ON CONFLICT DO UPDATE`).
54. **How do you prevent orphaned uploaded files?** `uploadDocument()` wraps auth, magic-byte validation, and DB save in `try/catch`, calling `safeDeleteFile(file.path)` on any error.
55. **How does MediQueue prevent timezone midnight bugs?** `src/utils/timezone.js` uses built-in `Intl.DateTimeFormat` with `DEFAULT_TIMEZONE=Asia/Kolkata` to derive `queueDate` and convert local `(date, time)` to UTC `Date` instants (two-pass offset resolution for DST readiness).
56. **How do you use BOTH Mongoose and the native MongoDB driver with one connection?** `getNativeDb()` returns `mongoose.connection.db` and `getNativeClient()` returns `mongoose.connection.getClient()` — sharing the same connection pool.

## Part D — Tough Examiner Questions (57–64)
57. **Why do you call `PRAGMA foreign_keys = ON` in `connectSqlite`?** SQLite ignores `FOREIGN KEY` constraints unless explicitly enabled per connection.
58. **Why does `dbRun` avoid arrow functions?** `sqlite3` sets `this.lastID` and `this.changes` on the callback context; arrow functions don't have their own `this`.
59. **What happens if a 2:00 PM patient books before a 9:00 AM patient?** Tokens stay permanent (`MQ001` = 2:00 PM, `MQ002` = 9:00 AM), while `sortWaitingEntries()` orders physical turns by `(isRequeued ASC, startAt ASC, tokenNumber ASC)` so 9:00 AM is served first.
60. **What if an attacker renames `malware.exe` to `scan.pdf` and spoofs `Content-Type: application/pdf`?** `verifyFileMagicBytes()` reads the first 12 bytes into a `Buffer`, detects it lacks `%PDF-`, rejects with `415`, and deletes the file from disk.
61. **What if `req.query` is mutated directly in Express 5?** Express 5 makes `req.query` getter-only; `validate()` stores sanitized query data on `req.validated`.
62. **Why `withTransaction` serialization queue (`txQueue`) in SQLite?** Because `sqlite3` uses one shared connection, interleaving two concurrent `BEGIN`/`COMMIT` blocks would fail; chaining onto `txQueue` serializes transactions safely.
63. **How does `sanitizeMetadata()` protect Audit Logs?** Recursively replaces values for keys matching `/(password|token|secret|authorization|cookie|credential)/i` with `'[REDACTED]'`.
64. **What are MediQueue's honest V1 boundaries?** No custom `Duplex` subclass, no WebSockets/SSE (uses 20s polling with overlap guard), no external email/SMS, no cron jobs, and Receptionist role reserved for V2.
