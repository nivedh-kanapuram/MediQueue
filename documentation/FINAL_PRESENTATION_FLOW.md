# MediQueue — Final Six-Member Presentation Flow

> Adjustable structure with **no hardcoded time limit** — scale each section up or down to match your faculty's allotted slot.

---

### Stage 1 — Opening & Problem Statement *(Member 1)*
- **Talking Points:** Greet panel → introduce **MediQueue** → explain hospital pain points (overlapping bookings, long unpredictable waiting rooms, paper prescriptions, scattered reporting) → present the solution (3-role backend-driven platform) → show high-level layered architecture & `src/server.js` + `GET /api/v1/health`.
- **Handover:** *"Once our Express server and routes are up, Member 2 will show how requests are validated and how SQLite handles departmental reporting."*

### Stage 2 — Relational Reporting & REST Validation *(Member 2)*
- **Talking Points:** Why dual-DB without duplicating patient data → `001_init_reporting.sql` constraints (`PK`, `FK`, `CHECK`, `UNIQUE`) → Promise-wrapped `sqlite3` → parameterized `?` queries & `ORDER BY` allowlist → `INNER JOIN` SLA report → Zod `validate()` (`422`).
- **Quick Demo:** Admin → **Reports & SLA** (edit target, breach filter, show `422` validation in Postman).
- **Handover:** *"With data validated and structured, Member 3 will cover authentication, security, and error handling."*

### Stage 3 — Security, Auth, RBAC & Error Handling *(Member 3)*
- **Talking Points:** Middleware chain in `app.js` → patient-only registration → `bcrypt` hashing → JWT `{ sub, role, tv }` + `tokenVersion` revocation → `authorizeRoles` (RBAC) vs IDOR ownership checks → centralized 4-arg `errorHandler` → audit secret redaction.
- **Quick Demo:** Role-injection blocked (`422`) → login → Patient hits Admin `/users` (`403`) → logout revokes JWT (`401`).
- **Handover:** *"Now Member 4 will demonstrate medical document uploads, Buffer magic-byte checks, and streaming."*

### Stage 4 — Files, Buffer Validation & Streams *(Member 4)*
- **Talking Points:** `Multer` UUID disk storage in private `storage/uploads/` → 12-byte `Buffer` magic-byte verification (PDF/PNG/JPEG) → orphan cleanup in `catch` → `fs.createReadStream` downloads → custom `CsvTransformStream` + `stream/promises` `pipeline()` → honest note on `Duplex`.
- **Quick Demo:** Show `tests/phase7.test.js` spoofed-PDF rejection + Patient/Doctor **Medical Records → Export CSV**.
- **Handover:** *"Next, Member 5 will walk through MongoDB Atlas, our single Mongoose connection, schemas, and query APIs."*

### Stage 5 — MongoDB Atlas, Mongoose & CRUD *(Member 5)*
- **Talking Points:** Why MongoDB for clinical documents → single Mongoose connection exposing native driver (`getNativeDb()`) → 10 collections + 4 partial unique indexes → soft deletes → search (`escapeRegex`), filter, sort, paginate.
- **Quick Demo:** Admin → **Overview** (DB Engine Status card) → Postman `GET /diagnostics/db-stats` → Patient **Find Doctors**.
- **Handover:** *"Finally, Member 6 will present our Smart Queue Engine, concurrent booking safety, Mongo-to-SQLite sync, and test proof."*

### Stage 6 — Smart Queue, E2E Integration, Testing & Conclusion *(Member 6)*
- **Talking Points:** Booking-time `MQxxx` tokens → write-fence + retry transactions → overlap formula → `lastTokenNumber` vs `capacityUsedCount` → reschedule history retaining `appointmentId` → slot-time ordering + 15-min grace period + same-token re-queue → `sync-daily` Mongo aggregation into SQLite → test results (`npm test` 49/49, Newman 77/77 & 135/135, `vite build` 0 errors) → future V2 roadmap (Receptionist role, SSE/WebSockets, email/SMS).
- **Live Demo:** Book two slots out of order → Doctor Queue Console calls earlier slot first → Complete → Missed → Re-queue → Sync daily metrics → Export CSV.
- **Closing:** Summarize how every single one of the **10 syllabus modules** lives inside one real, working healthcare system, and invite viva questions.
