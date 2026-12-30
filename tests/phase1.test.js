'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { z } = require('zod');

// Ensure quiet test logs
process.env.NODE_ENV = 'test';

const createApp = require('../src/app');
const { parseEnv } = require('../src/config/env');
const validate = require('../src/middleware/validate.middleware');
const {
  isValidTimezone,
  getLocalDateString,
  formatLocalTime,
  localDateTimeToUtc,
} = require('../src/utils/timezone');

describe('Phase 1 — Timezone Utility (Asia/Kolkata & Future Zones)', () => {
  it('validates real IANA timezones and rejects invalid strings', () => {
    assert.equal(isValidTimezone('Asia/Kolkata'), true);
    assert.equal(isValidTimezone('UTC'), true);
    assert.equal(isValidTimezone('America/New_York'), true);
    assert.equal(isValidTimezone('Mars/Olympus_Mons'), false);
    assert.equal(isValidTimezone(''), false);
  });

  it('converts IST midnight-boundary slot accurately to UTC and back', () => {
    // 2026-12-23 00:15 IST (+05:30) === 2026-12-22 18:45 UTC
    const utcDate = localDateTimeToUtc('2026-12-23', '00:15', 'Asia/Kolkata');
    assert.equal(utcDate.toISOString(), '2026-12-22T18:45:00.000Z');
    assert.equal(getLocalDateString(utcDate, 'Asia/Kolkata'), '2026-12-23');
    assert.equal(formatLocalTime(utcDate, 'Asia/Kolkata'), '00:15');
  });

  it('handles DST timezone accurately for future multi-timezone support', () => {
    // Summer EDT (-04:00) vs Winter EST (-05:00)
    const summer = localDateTimeToUtc('2026-07-15', '09:00', 'America/New_York');
    const winter = localDateTimeToUtc('2026-12-15', '09:00', 'America/New_York');
    assert.equal(summer.toISOString(), '2026-07-15T13:00:00.000Z');
    assert.equal(winter.toISOString(), '2026-12-15T14:00:00.000Z');
  });

  it('rejects impossible calendar dates', () => {
    assert.throws(() => localDateTimeToUtc('2026-02-31', '10:00', 'Asia/Kolkata'));
  });
});

describe('Phase 1 — Environment Config Validation (Zod)', () => {
  it('parses valid config with defaults', () => {
    const parsed = parseEnv({});
    assert.equal(parsed.PORT, 5000);
    assert.equal(parsed.API_PREFIX, '/api/v1');
    assert.equal(parsed.DEFAULT_TIMEZONE, 'Asia/Kolkata');
    assert.equal(parsed.QUEUE_GRACE_PERIOD_MINUTES, 15);
  });

  it('fails fast on invalid DEFAULT_TIMEZONE', () => {
    assert.throws(
      () => parseEnv({ DEFAULT_TIMEZONE: 'Invalid/Zone' }),
      /DEFAULT_TIMEZONE/
    );
  });

  it('fails fast on API_PREFIX missing leading slash', () => {
    assert.throws(() => parseEnv({ API_PREFIX: 'api/v1' }), /API_PREFIX/);
  });
});

describe('Phase 1 — Express App, Health, Middleware & Error Handling', () => {
  let server;
  let baseUrl;

  before(async () => {
    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('GET /api/v1/health returns 200 with envelope, timezone, X-Request-Id, and Helmet headers', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`);
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data.timezone, 'Asia/Kolkata');
    assert.match(body.data.localDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(body.data.localTime, /^\d{2}:\d{2}$/);
    assert.ok(res.headers.get('x-request-id'));
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  });

  it('echoes caller-supplied X-Request-Id header', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`, {
      headers: { 'X-Request-Id': 'postman-check-001' },
    });
    assert.equal(res.headers.get('x-request-id'), 'postman-check-001');
  });

  it('returns 404 JSON envelope for unknown routes', async () => {
    const res = await fetch(`${baseUrl}/api/v1/does-not-exist`);
    const body = await res.json();

    assert.equal(res.status, 404);
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'NOT_FOUND');
    assert.ok(body.requestId);
  });

  it('returns 400 INVALID_JSON for malformed JSON bodies', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad json',
    });
    const body = await res.json();

    assert.equal(res.status, 400);
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'INVALID_JSON');
  });

  it('rejects disallowed browser Origin with 403 FORBIDDEN', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    const body = await res.json();

    assert.equal(res.status, 403);
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'FORBIDDEN');
  });

  it('validate middleware rejects invalid payload with 422 and passes valid data on req.validated', async () => {
    const schema = {
      query: z.object({
        limit: z.coerce.number().int().min(1).max(50).default(10),
      }),
      body: z
        .object({
          name: z.string().min(2),
        })
        .strict(),
    };

    const runMiddleware = (req) =>
      new Promise((resolve) => {
        validate(schema)(req, {}, (err) => resolve(err || null));
      });

    // Invalid case (name too short + unknown field role)
    const badReq = { query: { limit: '999' }, body: { name: 'A', role: 'admin' }, params: {} };
    const err = await runMiddleware(badReq);
    assert.ok(err);
    assert.equal(err.statusCode, 422);
    assert.equal(err.code, 'VALIDATION_ERROR');
    assert.equal(err.details.length, 3);

    // Valid case (Express 5 safe — stores parsed query on req.validated)
    const goodReq = { query: { limit: '25' }, body: { name: 'Dr. Sharma' }, params: {} };
    const okErr = await runMiddleware(goodReq);
    assert.equal(okErr, null);
    assert.equal(goodReq.validated.query.limit, 25);
    assert.equal(goodReq.validated.body.name, 'Dr. Sharma');
  });
});
