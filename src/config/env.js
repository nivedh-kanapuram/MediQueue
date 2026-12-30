'use strict';

const dotenv = require('dotenv');
const { z } = require('zod');
const { DEFAULT_GRACE_PERIOD_MINUTES, DEFAULT_TIMEZONE } = require('./constants');
const { isValidTimezone } = require('../utils/timezone');

// Load variables from .env into process.env (if present)
dotenv.config();

/**
 * Zod schema for environment variables.
 * Validates configuration once on startup so the server fails fast
 * instead of crashing mysteriously later during a user request.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  API_PREFIX: z
    .string()
    .trim()
    .min(1)
    .refine((val) => val.startsWith('/'), {
      message: 'API_PREFIX must start with "/" (e.g., /api/v1)',
    })
    .default('/api/v1'),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000,http://localhost:5173')
    .transform((val) =>
      val
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean)
    ),
  DEFAULT_TIMEZONE: z
    .string()
    .trim()
    .default(DEFAULT_TIMEZONE)
    .refine(isValidTimezone, {
      message: 'DEFAULT_TIMEZONE must be a valid IANA timezone (e.g., Asia/Kolkata)',
    }),
  QUEUE_GRACE_PERIOD_MINUTES: z.coerce
    .number()
    .int()
    .min(0)
    .max(120)
    .default(DEFAULT_GRACE_PERIOD_MINUTES),
  SQLITE_DB_PATH: z.string().trim().min(1).default('./database/mediqueue_reports.sqlite'),

  // Optional placeholders until Phases 3 & 4 are activated
  MONGO_URI: z.string().trim().optional(),
  JWT_SECRET: z.string().min(16).optional(),
  JWT_EXPIRES_IN: z.string().trim().default('1d'),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(8).max(14).default(10),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().int().min(1).max(25).default(5),
});

function parseEnv(rawEnv = process.env) {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return Object.freeze(result.data);
}

const env = parseEnv();

module.exports = {
  env,
  parseEnv,
  envSchema,
};
