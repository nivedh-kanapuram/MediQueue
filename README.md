# MediQueue — Smart Hospital Appointment & Queue Management System

MediQueue is a full-stack, backend-driven hospital operations platform designed to simplify appointment scheduling, eliminate waiting-room uncertainty with immutable digital queue tokens (`MQ001`, `MQ002`, ...), protect clinical records, and deliver SLA-based departmental reporting.

---

## Tech Stack

- **Backend:** Node.js (`v24`), Express.js (`^5.3.0`), CommonJS
- **Primary Database:** MongoDB Atlas via **Mongoose** (`^9.13.6`) — single connection exposing the native MongoDB driver for diagnostics
- **Reporting Database:** **SQLite** (`sqlite3` `^6.0.1`) with a Promise-based wrapper (`PRAGMA foreign_keys = ON`, `WAL` mode)
- **Authentication & Security:** JWT (`jsonwebtoken`), `bcrypt`, RBAC, IDOR ownership checks, `helmet`, `cors`, `express-rate-limit`, `zod` validation
- **Files & Streams:** `multer`, `fs/promises`, 12-byte `Buffer` magic-byte checks, Readable/Writable streams, custom `CsvTransformStream`, `stream/promises` `pipeline`
- **Frontend:** React 18, Vite 6, Tailwind CSS 3, React Router DOM 6, Axios, Recharts, Lucide React, Framer Motion
- **Testing:** Node.js built-in test runner (`node --test`), Postman & Newman

---

## User Roles

| Role | Key Capabilities |
| :--- | :--- |
| **Admin** | Manage departments, doctors, patients, users/roles; monitor live queues; view audit logs; sync MongoDB→SQLite metrics; manage SLA targets; export CSV reports |
| **Doctor** | Manage own profile, weekly consultation schedule & blocked dates; view assigned patients; operate live queue (`Call Next`, `Complete`, `Mark Missed`, `Re-queue`); author medical records & upload documents |
| **Patient** | Self-register & manage profile; search doctors & live slots; book/reschedule/cancel appointments; track live queue token (`MQxxx`), position & wait time; view/download medical records & CSV history |

---

## Architecture Overview

```text
Client (React/Vite UI or Postman)
        │
        ▼
Express App (src/app.js)
  ├─ requestId → helmet → cors → morgan → express.json → express.urlencoded
  ├─ /api/v1 Modular Routers (src/routes/index.js)
  │    └─ rateLimit / authenticate (JWT + tokenVersion) / authorizeRoles / validate (Zod) / Multer
  ├─ Controllers (thin HTTP handlers)
  ├─ Services (business rules, transactions, overlap guards, queue state machine)
  │    ├─ MongoDB Atlas (10 collections via single Mongoose connection + native Db)
  │    ├─ SQLite Reporting DB (3 constrained tables via Promise-wrapped sqlite3)
  │    └─ File & Stream Layer (fs/promises, Buffer checks, CsvTransformStream)
  └─ Centralized 4-arg Error Handler (src/middleware/errorHandler.middleware.js)
```

---

## Folder Structure

```text
MediQueue/
├── src/                        # Backend (Modular Layered Monolith)
│   ├── server.js               # Native http.createServer bootstrap & graceful shutdown
│   ├── app.js                  # Express middleware pipeline & route mounting
│   ├── config/                 # env.js (Zod startup validation), constants.js (queue state machine)
│   ├── db/                     # mongo.js, sqlite.js, migrations/001_init_reporting.sql
│   ├── models/                 # 10 Mongoose models + index.js barrel
│   ├── repositories/           # SQLite parameterized SQL & JOIN queries
│   ├── validators/             # 10 Zod request validation modules
│   ├── middleware/             # auth, validate, upload (Multer), rateLimit, requestId, errorHandler
│   ├── controllers/            # Thin HTTP controllers
│   ├── services/               # Core business logic & transaction orchestration
│   ├── routes/                 # 13 modular Express routers + index.js
│   ├── streams/                # csvTransform.js (Readable, Writable, CSV Transform, pipeline)
│   ├── utils/                  # AppError, asyncHandler, apiResponse, timezone, fileHelper, jwt, audit, notify, idGenerator
│   └── seed/                   # Idempotent seed.js (Admin, 3 depts, 2 doctors, 1 demo patient)
├── frontend/                   # React + Vite + Tailwind CSS client (port 5173)
│   └── src/                    # layouts/, context/, services/, components/, pages/ (auth, admin, doctor, patient, shared, errors)
├── database/                   # Local SQLite database file (gitignored)
├── storage/                    # Private uploads/, exports/, logs/ (gitignored)
├── tests/
│   ├── phase1.test.js ... phase8.test.js   # Automated backend test suite
│   └── postman/                # Authoritative Postman collection & MediQueue Local environment
├── documentation/              # Syllabus mapping, JS codebook, workflows, viva Q&As & 6-member plan
├── .env.example                # Documented environment variable template
├── .gitignore
├── package.json
└── README.md
```

---

## Environment Configuration

Copy `.env.example` to `.env` and set the required values (never commit `.env`):

| Variable | Purpose |
| :--- | :--- |
| `NODE_ENV` | `development`, `test`, or `production` |
| `PORT` | Backend HTTP port (default `5000`) |
| `API_PREFIX` | Versioned route prefix (default `/api/v1`) |
| `CORS_ORIGINS` | Allowed browser origins (e.g. `http://localhost:3000,http://localhost:5173`) |
| `DEFAULT_TIMEZONE` | IANA hospital timezone (default `Asia/Kolkata`) |
| `QUEUE_GRACE_PERIOD_MINUTES` | Grace period before marking absent patient `missed` (default `15`) |
| `SQLITE_DB_PATH` | SQLite file path (default `./database/mediqueue_reports.sqlite`) |
| `MONGO_URI` | MongoDB Atlas connection string |
| `JWT_SECRET` | Random secret string (16+ chars) |
| `JWT_EXPIRES_IN` | Token expiry (default `1d`) |
| `BCRYPT_SALT_ROUNDS` | Bcrypt cost factor (default `10`) |
| `MAX_UPLOAD_SIZE_MB` | Max medical attachment size (default `5`) |

Frontend optional variable (`frontend/.env.example`): `VITE_API_BASE_URL=http://localhost:5000/api/v1`.

---

## How to Run

### 1. Backend (Port 5000)
```powershell
npm install
node src/seed/seed.js   # Optional, idempotent demo data
npm run dev             # Development (nodemon)
npm start               # Production
```

### 2. Frontend (Port 5173)
```powershell
cd frontend
npm install
npm run dev
```

### 3. Tests & Verification
```powershell
# Backend automated regression suite (Phases 1–8)
npm test

# Frontend production build
cd frontend
npm run build
```

For API testing, import both files from `tests/postman/` into Postman, select the **`MediQueue Local`** environment, and run the collection.

---

## Seeded Demo Accounts *(created by `node src/seed/seed.js`)*
- **Admin:** `admin@mediqueue.local` / `AdminPass123`
- **Doctor:** `dr.sharma@mediqueue.local` / `DemoPass123` *(also `dr.iyer@mediqueue.local`)*
- **Patient:** `patient.demo@mediqueue.local` / `DemoPass123` *(or register new patients on `/register`)*

---

## Documentation Directory (`documentation/`)

| Category | File |
| :--- | :--- |
| **Syllabus Mapping** | `documentation/PRESENTATION_SYLLABUS_MAPPING.md` |
| **Technical Architecture & Workflows** | `documentation/MEDIQUEUE_SYSTEM_WORKFLOW.md` |
| **JavaScript Codebook** | `documentation/PRESENTATION_MAIN.js` |
| **JavaScript Concepts Guide** | `documentation/JAVASCRIPT_CONCEPTS_FOR_MEDIQUEUE.md` |
| **Presentation Planning** | `documentation/SIX_MEMBER_PRESENTATION_PLAN.md` |
| **Presentation Flow** | `documentation/FINAL_PRESENTATION_FLOW.md` |
| **Viva Preparation (64 Q&As)** | `documentation/MEDIQUEUE_VIVA_QUESTIONS.md` |
| **MongoDB Examiner Quick Guide** | `documentation/MONGODB_PRESENTATION_QUICK_GUIDE.md` |
| **Testing & Verification** | `documentation/PROJECT_VERIFICATION.md` |
