# JavaScript Concepts Used in MediQueue

Every concept below is **verified in actual MediQueue source files** — no invented examples.

---

### 1. `const` and `let`
- **Simple meaning:** `const` creates a binding you cannot reassign; `let` is for values that change (like counters or loop state).
- **In MediQueue:** `src/server.js` (`const app = createApp(); let isShuttingDown = false;`).
- **Why useful:** Prevents accidental reassignment bugs across async handlers.
- **Viva Q:** *Can you mutate an object declared with `const`?* — Yes; `const` prevents reassigning the variable, not changing its properties. Use `Object.freeze(...)` (like `ROLES` in `src/config/constants.js`).

### 2. Objects, Arrays & `Object.freeze`
- **Simple meaning:** Objects store named key-value pairs; arrays store ordered lists. `Object.freeze` prevents accidental edits.
- **In MediQueue:** `src/config/constants.js` (`ROLES`, `ALLOWED_QUEUE_TRANSITIONS`, `ERROR_CODES`).
- **Viva Q:** *Why freeze `ALLOWED_QUEUE_TRANSITIONS`?* — So runtime code cannot accidentally alter valid queue state transitions.

### 3. Functions, Arrow Functions & Regular `this` Binding
- **Simple meaning:** Arrow functions (`=>`) are concise and inherit outer `this`; regular `function` expressions get their own `this`.
- **In MediQueue:** `src/db/sqlite.js` uses `function onRunComplete(err)` inside `db.run(...)` so `this.lastID` and `this.changes` are preserved!
- **Viva Q:** *What breaks if you turn `onRunComplete` into an arrow function?* — `this.lastID` becomes `undefined`.

### 4. Callbacks, Promises & `async/await`
- **Simple meaning:** Callbacks run later when I/O finishes; Promises represent future completion/failure; `async/await` makes Promise chains read top-to-bottom.
- **In MediQueue:** `sqlite3` callback → wrapped in `new Promise(...)` in `src/db/sqlite.js` → consumed with `async/await` in `src/repositories/reporting.repository.js` and `src/services/reporting.service.js`.
- **Viva Q:** *What is the advantage of `Promise.all`?* — Runs independent async DB queries concurrently (e.g., `Promise.all([pingSqlite(), pingMongo()])` in `health.controller.js`).

### 5. Higher-Order Functions & Closures
- **Simple meaning:** Functions that take or return another function, remembering variables from the outer scope.
- **In MediQueue:**
  - `authorizeRoles(...allowedRoles)` (`src/middleware/auth.middleware.js`) returns a middleware remembering `allowedRoles`.
  - `validate(schemas)` (`src/middleware/validate.middleware.js`) returns a middleware remembering `schemas`.
  - `asyncHandler(fn)` (`src/utils/asyncHandler.js`) wraps async controllers to forward rejected Promises to `next(err)`.

### 6. Array Methods (`map`, `filter`, `reduce`, `sort`, `some`, `every`)
- **In MediQueue:**
  - `sort()` in `src/services/queue.service.js` (`sortWaitingEntries`).
  - `map()` to format DB rows (`formatDoctor`, `formatPatient`, `formatAppointment`) and CSV lines.
  - `filter()` to separate queue states (`waiting`, `completed`, `missed`, `cancelled`).
  - `some()` to check blocked dates (`doctor.blockedDates.some(...)`).

### 7. Destructuring, Spread (`...`) & Rest (`...`)
- **In MediQueue:**
  - Destructuring: `const { connectMongo, closeMongo } = require('./db/mongo');`
  - Spread: `[...entries].sort(...)` (avoids mutating caller's array!).
  - Rest: `function authorizeRoles(...allowedRoles)`.

### 8. Template Literals
- **In MediQueue:** `` `Booked ${apptCode} for ${payload.queueDate}` ``, `` `${prefix}${String(tokenNumber).padStart(3, '0')}` `` (`MQ001`).

### 9. Modules: CommonJS vs ES Modules
- **CommonJS (Backend `package.json`: `"type": "commonjs"`):** Uses `require()` and `module.exports`.
- **ES Modules (Frontend `frontend/package.json`: `"type": "module"`):** Uses `import` / `export default`.

### 10. `try / catch / finally` & Error Propagation
- **In MediQueue:** `try { ... } finally { await session.endSession(); }` in `appointment.service.js` and `finally { if (handle) await handle.close(); }` in `fileHelper.js` guarantee resources never leak even when errors are thrown.

### 11. Event Loop & Non-Blocking I/O
- **Simple meaning:** Node runs JS on one main thread; I/O (MongoDB, SQLite, filesystem, streams) runs asynchronously without blocking other users' HTTP requests.
- **In MediQueue:** `fs.promises`, `sqlite3`, Mongoose, and streams keep request handling non-blocking. (`fs.mkdirSync` is used only once at startup in `upload.middleware.js`.)

### 12. JSON Processing
- **In MediQueue:** `express.json({ limit: '1mb' })` parses incoming JSON; malformed JSON raises a `SyntaxError` caught by `errorHandler` (`400 INVALID_JSON`); `toJSON.transform` strips `passwordHash` and `__v`.

### 13. `Buffer` & Streams
- **In MediQueue:** `Buffer.alloc(12)` + `subarray()` checks real PDF/PNG/JPEG magic bytes in `src/utils/fileHelper.js`. `Readable.from`, `fs.createReadStream`, `fs.createWriteStream`, `class CsvTransformStream extends Transform`, and `pipeline()` live in `src/streams/csvTransform.js`.

### 14. Object-Oriented Concepts (Classes & Inheritance)
- **In MediQueue:**
  - `class AppError extends Error` (`src/utils/AppError.js`) adds `statusCode`, `code`, `details`, `isOperational`.
  - `class CsvTransformStream extends Transform` (`src/streams/csvTransform.js`) overrides `_transform` and `_flush`.
