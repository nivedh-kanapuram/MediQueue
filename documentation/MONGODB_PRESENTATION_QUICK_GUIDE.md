# MediQueue — MongoDB Presentation Quick Guide

> **Fast code-based reference for presenting MongoDB & Database Integration.** Every path, function, index, and snippet below is verbatim from the live repository.

---

## 1. Examiner Quick Code Map (18 Questions)

| If sir asks... | Open this file | Show this function / code | What to explain |
| :--- | :--- | :--- | :--- |
| Where do you connect to MongoDB Atlas? | `src/db/mongo.js` | `connectMongo()` (L15–L34) | Single Mongoose connection (`maxPoolSize: 10`, `strictQuery: true`, `serverSelectionTimeoutMS: 10000`). Reads `env.MONGO_URI` and never logs credentials. |
| How do you use the native MongoDB driver AND Mongoose together? | `src/db/mongo.js` | `getNativeDb()`, `getNativeClient()`, `getNativeDbDiagnostics()` | Mongoose wraps the official native driver internally. Reusing `mongoose.connection.db` runs `db.stats()`, `listCollections()`, and `indexes()` with **zero extra connection pools**. |
| Where is the native driver exposed as an API? | `src/routes/diagnostics.routes.js` & `src/controllers/diagnostics.controller.js` | `GET /api/v1/diagnostics/db-stats` → `getDbStats()` | Admin-only endpoint returning live collection counts, index names, and partial filter expressions. |
| Where do you verify all indexes exist on boot? | `src/db/mongo.js` & `src/server.js` | `syncModelIndexes(models)` (L109–L113) | Iterates all 10 Mongoose models and runs `model.createIndexes()` before `server.listen()`. |
| How do you show all 10 collections? | `src/models/index.js` | Export barrel (L1–L25) | `User`, `Department`, `Patient`, `Doctor`, `Appointment`, `Queue`, `QueueCounter`, `MedicalRecord`, `Notification`, `AuditLog`. |
| How do you hide password hashes in MongoDB? | `src/models/user.model.js` | `passwordHash: { select: false }` + `toJSON.transform` | Excluded from normal queries automatically and stripped on JSON serialization. Only `loginUser` / `changePassword` opt in with `.select('+passwordHash')`. |
| Show a MongoDB reference (`ref`) and `populate()`. | `src/services/doctor.service.js` | `listDoctors()` (L250–L258) | `Doctor` references `User` and `Department` via `ObjectId`; `.populate()` joins `fullName`, `email`, `code`, `name`, `floor`. |
| Show filtering, case-insensitive search, sorting & pagination. | `src/services/doctor.service.js` | `listDoctors()` (L195–L270) | Combines `$regex` (`$options: 'i'`) wrapped in `escapeRegex()`, `$gte`/`$lte` fee range, `$or`, `$in`, `.sort()`, `.skip()`, `.limit()`, and `Promise.all([find, countDocuments])`. |
| How do you prevent duplicate bookings at the DB level? | `src/models/appointment.model.js` | `uniq_active_doctor_slot`, `uniq_active_patient_slot` | **Partial unique indexes** apply only when `status` is `scheduled` or `consulting`, so cancelled slots can be rebooked cleanly. |
| How do you prevent two patients consulting at once? | `src/models/queue.model.js` | `uniq_consulting_per_doctor_date` | Partial unique index on `{ doctorId, queueDate }` where `status === 'consulting'`. |
| How do you generate sequential tokens safely under concurrency? | `src/services/appointment.service.js` | `bookAppointment()` (L300–L335) + `src/models/queueCounter.model.js` | Atomic `QueueCounter.findOneAndUpdate(..., { $inc: { lastTokenNumber: 1, capacityUsedCount: 1 } }, { upsert: true, returnDocument: 'after', session })`. |
| How do you prevent race conditions & overlapping bookings? | `src/services/appointment.service.js` | `runWithRetry()` + `assertNoOverlaps()` + `Patient` write-fence | Touches `Patient` + `QueueCounter` inside `session.withTransaction()`, checks `startAt < new.endAt && endAt > new.startAt`, retries transient write conflicts (`code 112/251`). |
| How do you do soft deletes instead of hard deletes? | `src/services/department.service.js` / `doctor.service.js` / `patient.service.js` | `deleteDepartment()`, `deleteDoctor()`, `deletePatient()` | Sets `isActive: false`, `deletedAt: new Date()` so historical appointments/queues never break. |
| How do you handle MongoDB errors cleanly? | `src/middleware/errorHandler.middleware.js` | `errorHandler()` (L52–L79) | Maps `CastError` → `400`, `ValidationError` → `422`, duplicate key `11000` → `409`. |
| How does JWT auth talk to MongoDB? | `src/middleware/auth.middleware.js` | `authenticate()` (L12–L75) | Loads live `User.findById(payload.sub)`, verifies `isActive`, `!deletedAt`, and `user.tokenVersion === payload.tv` (instant revocation). |
| Show a MongoDB aggregation pipeline. | `src/services/reporting.service.js` | `syncDailyMetricsFromMongo()` | Uses `$match`, `$project`, `$cond`, `$subtract`, `$divide`, `$max`, `$group`, `$sum`, `$avg` on `Appointments` & `Queues`. |
| How does MongoDB sync with SQLite? | `src/services/reporting.service.js` & `src/repositories/reporting.repository.js` | `syncDailyMetricsFromMongo()` → `upsertDailyMetric()` | Aggregates MongoDB data, matches `Departments.code` to SQLite `department_sla_targets`, and runs idempotent `ON CONFLICT DO UPDATE` inside SQLite `withTransaction()`. |
| Where do you verify MongoDB Atlas is live? | `src/controllers/health.controller.js` & `src/db/mongo.js` | `GET /api/v1/health` → `pingMongo()` | Calls `mongoose.connection.db.admin().ping()` in parallel with `pingSqlite()`. |

---

## 2. 2-Minute MongoDB Introduction (Speak Verbatim)
> *"In MediQueue, **MongoDB Atlas** is our primary operational database because hospital data is naturally document-shaped and nested — for example, a Doctor holds `weeklySchedule` and `blockedDates` arrays, an Appointment holds `rescheduleHistory`, and a Medical Record holds `vitals`, `prescriptions`, and document metadata without awkward multi-table joins.*
>
> *We maintain **one single Mongoose connection** in `src/db/mongo.js`, which gives us schemas, validation, references, and Atlas multi-document ACID transactions. Because Mongoose wraps the official native MongoDB driver internally, we reuse `mongoose.connection.db` for native commands like `db.stats()`, `listCollections()`, and `indexes()` inside our Admin diagnostics endpoint — with zero extra connection pools.*
>
> *Meanwhile, SQLite handles only independent departmental SLA targets and daily KPI reporting, keeping both databases cleanly separated with zero unnecessary duplication."*

---

## 3. 5-Minute Technical Walkthrough (Order to Open Files)
1. **`src/db/mongo.js`** — Explain `connectMongo()`, `getNativeDb()`, `getNativeDbDiagnostics()`, and `syncModelIndexes()`.
2. **`src/models/index.js`** — Name the **10 collections**: `users`, `patients`, `doctors`, `departments`, `appointments`, `queues`, `queueCounters`, `medicalRecords`, `notifications`, `auditLogs`.
3. **`src/models/appointment.model.js` & `src/models/queue.model.js`** — Point out **partial unique indexes** (`uniq_active_doctor_slot`, `uniq_active_patient_slot`, `uniq_active_queue_per_appointment`, `uniq_consulting_per_doctor_date`).
4. **`src/services/doctor.service.js` (`listDoctors`)** — Show real CRUD + `$regex` (`escapeRegex`) + `$gte`/`$lte` + `populate` + `sort` + `skip`/`limit` pagination.
5. **`src/services/appointment.service.js` (`bookAppointment`)** — Show `runWithRetry`, `Patient` write-fence, atomic `QueueCounter` `$inc`, and `assertNoOverlaps()`.
6. **`src/services/reporting.service.js` (`syncDailyMetricsFromMongo`)** — Show MongoDB aggregation feeding SQLite `daily_department_metrics`.

---

## 4. Key Real Code Snippets to Highlight

### A. Single Connection + Native Driver (`src/db/mongo.js`)
```js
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
  return {
    databaseName: db.databaseName,
    driver: 'native-mongodb-via-mongoose',
    collectionsCount: stats.collections,
    indexesCount: stats.indexes,
    collections: collections.map((c) => c.name).sort(),
  };
}
```
- **Why:** Shows both Mongoose and native MongoDB driver without wasting Atlas connection pool slots.
- **Input / Output:** `GET /api/v1/diagnostics/db-stats` (Admin JWT) → `200 OK` JSON with `collections`, `indexes`, `dataSizeBytes`.

### B. Filtering, Search, Sort & Pagination (`src/services/doctor.service.js`)
```js
if (specialization) {
  filter.specialization = { $regex: escapeRegex(specialization), $options: 'i' };
}
if (minFee !== undefined || maxFee !== undefined) {
  filter.consultationFee = {};
  if (minFee !== undefined) filter.consultationFee.$gte = minFee;
  if (maxFee !== undefined) filter.consultationFee.$lte = maxFee;
}
const [doctors, total] = await Promise.all([
  Doctor.find(filter)
    .populate('userId', 'fullName email phone')
    .populate('departmentId', 'code name floor')
    .sort({ [sortBy]: order === 'asc' ? 1 : -1 })
    .skip((page - 1) * limit)
    .limit(limit),
  Doctor.countDocuments(filter),
]);
```
- **Why:** Safe case-insensitive search (`escapeRegex` blocks ReDoS), fast parallel count + query.

### C. Atomic Counter & Write-Fence (`src/services/appointment.service.js`)
```js
const patient = await Patient.findOneAndUpdate(
  { _id: targetPatientId, isActive: true, deletedAt: null },
  { $set: { updatedAt: new Date() } },
  { returnDocument: 'after', session }
);

const counter = await QueueCounter.findOneAndUpdate(
  { doctorId: doctor._id, queueDate: payload.queueDate },
  { $inc: { lastTokenNumber: 1, capacityUsedCount: 1 } },
  { upsert: true, returnDocument: 'after', session }
);
```
- **Why:** Prevents duplicate `MQxxx` tokens and race conditions during simultaneous bookings.

---

## 5. Common Mistakes to Avoid
- Do **not** say we open two connections to MongoDB — it is **one** Mongoose connection reused for native driver access.
- Do **not** say uploaded PDF/image bytes are stored in MongoDB — **only metadata** is stored (`documents[]`); bytes live in private `storage/uploads/`.
- Do **not** say `lastTokenNumber` decrements on cancel — it is **monotonic** (tokens are never reused). Only `capacityUsedCount` decrements on cancel/reschedule-out.
- Do **not** say Mongoose replaces SQL — explain cleanly why MongoDB handles operations and SQLite handles independent SLA reporting.

---

## 6. Quick Answers for Hard Viva Questions
- **Why MongoDB Atlas instead of local MongoDB?** Cloud replica set gives built-in multi-document ACID transactions (`session.withTransaction()`), which standalone local MongoDB does not support by default.
- **Why `.lean()` on read-only queries?** Skips Mongoose document hydration overhead and returns plain JS objects (faster, less RAM).
- **What happens if `session.withTransaction()` throws midway?** MongoDB automatically aborts and rolls back *all* writes inside that session (Appointment, Queue, Counter, Notification, AuditLog).
- **How does `error 11000` get handled?** Caught in `errorHandler.middleware.js` and mapped to `409 Conflict` with a clean JSON message.
- **Why `escapeRegex()` before `$regex`?** User input like `[[[` or `(.+)+$` could throw regex syntax errors or cause ReDoS slowdowns.
