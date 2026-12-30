# MediQueue — Complete System Workflow Guide

Every workflow below traces the exact path through MediQueue's real frontend, HTTP routes, middleware, controllers, services, databases, and error cases.

---

## Standard Request Pipeline (All Endpoints)
`Client → requestIdMiddleware → helmet → cors → morgan → express.json → /api/v1 router → [rateLimit / authenticate / authorizeRoles / validate / uploadSingleDocument] → Controller (asyncHandler) → Service → MongoDB / SQLite / fs / Streams → sendSuccess() or errorHandler()`

---

### 1. User Registration (Patient Only)
- **Frontend:** `RegisterPage.jsx` → `authService.register()`.
- **HTTP:** `POST /api/v1/auth/register` (`src/routes/auth.routes.js`).
- **Middleware:** `authRateLimiter` → `validate(registerSchema)` (`.strict()` blocks `role` injection!).
- **Service:** `auth.service.js → registerPatient()` checks duplicate email (`409`), hashes password with `bcrypt`, opens Atlas transaction creating `User` (`role: 'patient'`) + `Patient` (`PAT-XXXXXX`), signs JWT, writes `AUTH_REGISTER` audit log.
- **Response:** `201 Created` with `{ user, patient, accessToken }` (zero `passwordHash`).

### 2. User Login & JWT Authentication
- **HTTP:** `POST /api/v1/auth/login` → `authRateLimiter` → `validate(loginSchema)` → `loginUser()`.
- **Checks:** Finds user with `.select('+passwordHash')`; generic `401` if missing or wrong password; `403` if deactivated; updates `lastLoginAt`; signs `{ sub, role, tv }`; writes `AUTH_LOGIN` audit log.
- **Frontend:** `AuthContext.jsx` stores JWT in `localStorage` (`mediqueue_access_token`) and hydrates `/auth/me`.

### 3. Role-Based Route Protection & Revocation
- **Middleware:** `authenticate` verifies Bearer JWT, checks DB `user.isActive`, `!user.deletedAt`, and `user.tokenVersion === payload.tv` (`401` on logout/password-change/deactivation). Attaches `req.user.patientId` or `req.user.doctorId`.
- **RBAC:** `authorizeRoles(...)` checks allowed role (`403`). Services enforce ownership/assignment (IDOR guard).

### 4. Department & Doctor Management
- **Departments:** `GET /departments` (public), `POST/PATCH/DELETE /departments` (Admin). Soft-delete blocked (`409`) if active doctors are still assigned.
- **Doctors:** `POST /doctors` (Admin) creates `User` (`role: 'doctor'`) + `Doctor` (`DOC-XXXXXX`) atomically. `GET /doctors` supports `departmentCode`, `specialization`, `minFee`/`maxFee`, `search` (escaped regex), `sortBy`, `order`, `page`, `limit`.

### 5. Doctor Weekly Schedule & Availability
- **HTTP:** `PUT /api/v1/doctors/:id/schedule` (Admin or owning Doctor). `assertScheduleHasNoOverlaps()` rejects overlapping windows (`422`).
- **Blocked Dates:** `POST/DELETE /api/v1/doctors/:id/blocked-dates`.
- **Availability:** `GET /api/v1/doctors/:id/availability?date=YYYY-MM-DD` computes live slots in `Asia/Kolkata`, marks `PAST_SLOT`, `BOOKED`, or `DAILY_LIMIT_REACHED`, and returns capacity metrics.

### 6. Appointment Booking & 7. Atomic Queue Token Generation
- **Frontend:** `BookAppointmentPage.jsx` → `POST /api/v1/appointments`.
- **Transaction (`appointment.service.js → bookAppointment` inside `runWithRetry`):**
  1. Validates doctor active, department active, date not blocked, slot in `weeklySchedule`, slot in future.
  2. Touches `Patient` doc (concurrency write-fence).
  3. Atomically increments `QueueCounter` (`lastTokenNumber +1`, `capacityUsedCount +1`). Rejects `409 DAILY_LIMIT_REACHED` if `capacityUsedCount > maxDailyPatients`.
  4. Runs overlap query (doctor & cross-doctor patient).
  5. Creates `Appointment` (`APT-YYYYMMDD-XXXX`, UTC `startAt`/`endAt`, local `queueDate`, `timezone`) + `Queue` (`MQ001`, `waiting`).
  6. Creates `Notification` (`APPOINTMENT_BOOKED`) + `AuditLog` (`APPOINTMENT_BOOKED`).
- **Response:** `201 Created` with token code, `queuePosition`, and `estimatedWaitMinutes`.

### 8. Duplicate & Overlapping Appointment Prevention
- **Exact duplicate:** Partial unique indexes `uniq_active_doctor_slot` and `uniq_active_patient_slot` → `409 DUPLICATE_SLOT`.
- **Partial overlap:** `existing.startAt < new.endAt AND existing.endAt > new.startAt` → `409 DOCTOR_OVERLAP` or `409 PATIENT_OVERLAP` (across *all* doctors for that patient).

### 9. Appointment Rescheduling
- **HTTP:** `PATCH /api/v1/appointments/:id/reschedule` (Patient own / Admin).
- **Atomic flow:** Retains original `appointmentId` → marks old `Queue` entry `cancelled` (never reused/renumbered) → same doctor+date nets `capacityUsedCount = 0` (diff doctor/date decrements old `-1`, increments new `+1`) → increments `lastTokenNumber` for new `MQxxx` token → pushes snapshot into `rescheduleHistory[]` → notifies & audits.

### 10. Appointment Cancellation
- **HTTP:** `PATCH /api/v1/appointments/:id/cancel`.
- **Atomic flow:** Marks `Appointment` & active `Queue` `cancelled`; decrements `capacityUsedCount` (guarded `> 0`); `lastTokenNumber` **never** decrements; notifies & audits.

### 11. Queue Calling & Consultation
- **HTTP:** `POST /api/v1/queues/doctor/:doctorId/call-next` (Doctor own / Admin).
- **Checks:** Blocks (`409 DOCTOR_ALREADY_CONSULTING`) if any entry is currently `consulting` (backed by `uniq_consulting_per_doctor_date`).
- **Order:** `sortWaitingEntries()` picks first entry by `(isRequeued ASC, startAt ASC, tokenNumber ASC)`. Transitions to `consulting`, syncs parent appointment, notifies patient (`QUEUE_CALLED`).
- **Complete:** `PATCH /api/v1/queues/:queueId/status` `{ status: "completed" }` leaves `capacityUsedCount` unchanged.

### 12. Grace Period & Missed Status
- **Rule:** Marking a `waiting` entry `missed` checks `now >= startAt + QUEUE_GRACE_PERIOD_MINUTES` (15 min default), returning `409` if too early unless `bypassGracePeriod: true` is explicitly passed. `capacityUsedCount` stays unchanged.

### 13. Same-Token Re-Queue Behaviour
- **HTTP:** `POST /api/v1/queues/:queueId/requeue`.
- **Rule:** Only `missed` entries can be re-queued. Keeps the **same `MQxxx` token**, sets `isRequeued: true` & `requeuedAt: now` so it waits behind on-time patients, restores appointment status to `scheduled`, notifies & audits.

### 14. Medical Record Upload & Validation
- **HTTP:** `POST /api/v1/medical-records/:id/documents` (Authoring Doctor / Admin).
- **Pipeline:** `uploadSingleDocument` (Multer UUID filename, MIME+extension filter, 5 MB limit) → `assertCanModifyRecord` → `verifyFileMagicBytes` (12-byte `Buffer.alloc(12)` check for PDF/PNG/JPEG) → push **metadata only** to `MedicalRecord.documents[]`.
- **Error cleanup:** Any error triggers `safeDeleteFile(file.path)` in `catch` (zero orphans).

### 15. Medical Record Download & CSV History Export (Streams)
- **Download:** `GET /api/v1/medical-records/:id/documents/:docId/download` verifies auth + ownership → checks `resolveSafeUploadPath` + `fileExists` (`404` if missing) → `fs.createReadStream` + `pipeline(fileStream, res)` with `X-Content-Type-Options: nosniff`.
- **CSV Export:** `GET /api/v1/medical-records/patient/:patientId/export` pipes Mongoose `.cursor()` → `Readable.from` → `CsvTransformStream` → HTTP `res`.

### 16. Notifications & 17. Audit Logging
- **Notifications:** `GET /api/v1/notifications/me` (`unreadCount` in `meta`), `PATCH /:id/read` (ownership `403` guard), `PATCH /read-all`.
- **Audit Logs:** `GET /api/v1/audit-logs` & `/:id` (Admin only). `sanitizeMetadata()` redacts sensitive keys recursively before saving.

### 18. MongoDB → SQLite Daily Reporting Sync
- **HTTP:** `POST /api/v1/reports/sync-daily` (Admin only).
- **Flow:** Runs MongoDB aggregation pipelines on `Appointments` & `Queues` for `metricDate` → matches `Departments.code` to SQLite `department_sla_targets` → runs idempotent `ON CONFLICT DO UPDATE` upsert inside SQLite `withTransaction()`.

### 19. SQLite CSV Report Generation & Export
- **HTTP:** `GET /api/v1/reports/export` (Admin only).
- **Flow:** Fetches JOINed SQLite rows → writes CSV via `writeCsvToFile` (`fs.createWriteStream` + `CsvTransformStream` + `pipeline`) into `storage/exports/` → records metadata in SQLite `report_exports` → logs `REPORT_EXPORTED` audit entry → streams CSV back via `streamFileToResponse`.
