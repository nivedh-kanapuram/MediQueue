# MediQueue — Project Verification & Testing Report

All verification commands below were executed against the real MediQueue repository (`C:\Users\mrniv\OneDrive\Desktop\projects\MediQueue`) with **live MongoDB Atlas**, **SQLite**, and **real HTTP servers**.

---

## 1. Automated Backend Regression Suite (`npm test`)
- **Command:** `npm test` (`node --test tests/*.test.js` using Node's built-in test runner)
- **Latest Verified Result:** **49 / 49 passed, 0 failed, 0 skipped** across **9 suites** (re-verified after final frontend UX polish).

| Test File | What It Verifies | Count |
| :--- | :--- | :---: |
| `tests/phase1.test.js` | `Asia/Kolkata` & DST timezone conversion, impossible dates, Zod env validation, `/health`, `X-Request-Id`, Helmet headers, `404`, `400 INVALID_JSON`, `403` CORS, `validate()` `422` | **13** |
| `tests/phase2.test.js` | SQLite `:memory:` connection, `PRAGMA foreign_keys = ON`, `CHECK`/`FK` constraints, Admin JWT guard (`401`/`403`), SLA CRUD, SQLi resistance, idempotent upsert, `INNER JOIN` breach report, `RESTRICT` delete (`409`), transaction rollback | **10** |
| `tests/phase3_4.test.js` | Live Atlas ping, shared native driver indexes (all 10 collections), role-injection block (`422`), bcrypt hashing & zero `passwordHash` leak, login, IDOR (`403`), RBAC (`403`), deactivation/logout/password-change `tokenVersion` revocation (`401`) | **7** |
| `tests/phase5.test.js` | Department CRUD/soft-delete guard, atomic doctor creation, search/filter/sort, availability slots, schedule overlap `422`, blocked dates, cross-doctor `403`, patient self-profile, IDOR `403`, soft-delete JWT revocation | **4** |
| `tests/phase6.test.js` | Booking-time `MQxxx` tokens, slot-time ordering over booking order, wait time, duplicate/doctor/cross-doctor patient overlaps (`409`), concurrent race condition `[201, 409]`, daily limit (`409`), reschedule history, cancel capacity release, single `consulting` guard, grace period, missed & same-token re-queue | **6** |
| `tests/phase7.test.js` | `Buffer` magic-byte signatures & path traversal blocks, medical record CRUD/RBAC/IDOR, spoofed PDF `415` / `.txt` `415` / oversized `413` with zero orphan files, valid PDF upload (metadata only in MongoDB), streamed download + missing file `404` + delete `204`, CSV `Transform` stream + Writable file stream | **5** |
| `tests/phase8.test.js` | `sanitizeMetadata` redaction, notifications list/unread/IDOR `403`/mark one & all read, Admin-only audit logs, idempotent Mongo→SQLite daily sync, dashboard stats, streamed CSV report export & catalog | **4** |

---

## 2. Postman & Newman End-to-End Verification
- **Files:**
  - `tests/postman/MediQueue.postman_collection.json`
  - `tests/postman/MediQueue_Local.postman_environment.json` (`MediQueue Local`)
- **Latest Verified Newman Run:** **77 / 77 requests executed, 0 failed; 135 / 135 assertions passed, 0 failed** (`16s`, avg `125 ms`).
- **How JWT Chaining Works:** Login/Register test scripts extract `res.data.accessToken` and store role-specific tokens (`adminToken`, `doctorToken`, `patientToken`, `patient2Token`, `token`). Protected requests attach `auth.type: "bearer"` using the corresponding variable.
- **How Dynamic ID Chaining Works:** Folder `01` generates a unique `runId` and future `queueDate` (`+3 days`). Each POST saves its returned ID (`departmentId` from `data._id`, `doctorId` from `data.id`, `patientId`/`patient2Id` from `data.patient.id`, `appointmentId`, `queueId`, `medicalRecordId`, `notificationId`, `slaTempId`) for downstream requests.
- **Expected Error Isolation (Folder 08):** Tests `404 NOT_FOUND`, `400 INVALID_JSON`, `422` role injection, `401` wrong password & missing JWT, `403` RBAC (`/users`, `/reports`), `403` IDOR (Patient 1 → Patient 2), `409` duplicate department, `409 DOCTOR_OVERLAP`.
- **Repeatability & Cleanup (Folder 09):** Cancels active appointment, changes Patient 2 password, soft-deletes synthetic doctor/department/patients, deletes temp SQLite SLA target, and logs out Admin.
- **Interactive UI Note:** Binary file upload (`06b → Upload Medical Document`) requires picking a local PDF/PNG/JPEG file in Postman UI; automated upload/magic-byte/download tests run in `tests/phase7.test.js`.

---

## 3. Frontend Build Verification
- **Command:** `npm --prefix frontend run build` (`vite build`)
- **Latest Verified Result:** **Passed, 0 errors** (`2439` modules transformed). Single-chunk bundle-size advisory (`~948 kB` due to Recharts + Framer Motion) is non-blocking.
