'use strict';

const { AuditLog } = require('../models');

const SENSITIVE_KEY_PATTERN = /(password|token|secret|authorization|cookie|credential)/i;

/**
 * Recursively strips sensitive keys so secrets never get stored in AuditLogs.
 */
function sanitizeMetadata(value, depth = 0) {
  if (depth > 4 || value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeMetadata(item, depth + 1));
  }
  if (typeof value === 'object' && !(value instanceof Date)) {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        clean[k] = '[REDACTED]';
      } else {
        clean[k] = sanitizeMetadata(v, depth + 1);
      }
    }
    return clean;
  }
  return value;
}

/**
 * Shared audit log writer (fails safely so audit logging never breaks core flows).
 */
async function writeAuditLog({
  actorUserId = null,
  actorRole = 'anonymous',
  action,
  resourceType,
  resourceId = null,
  requestId = null,
  ipAddress = null,
  metadata = {},
  session = null,
}) {
  try {
    const doc = {
      actorUserId,
      actorRole,
      action,
      resourceType,
      resourceId: resourceId ? String(resourceId) : null,
      requestId,
      ipAddress,
      metadata: sanitizeMetadata(metadata),
    };
    if (session) {
      await AuditLog.create([doc], { session });
    } else {
      await AuditLog.create(doc);
    }
  } catch {
    // Non-fatal: operational action should not abort due to audit write hiccup
  }
}

module.exports = {
  writeAuditLog,
  sanitizeMetadata,
};
