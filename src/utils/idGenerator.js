'use strict';

const crypto = require('crypto');

function generateEntityCode(prefix) {
  const random = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${random}`;
}

function generateAppointmentId(queueDate) {
  const compactDate = queueDate.replace(/-/g, '');
  const random = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `APT-${compactDate}-${random}`;
}

function formatTokenCode(tokenNumber, prefix = 'MQ') {
  return `${prefix}${String(tokenNumber).padStart(3, '0')}`;
}

/**
 * Escapes regex metacharacters so user-supplied search strings cannot cause
 * malformed regex errors or ReDoS attacks in MongoDB $regex queries.
 */
function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = {
  generateEntityCode,
  generateAppointmentId,
  formatTokenCode,
  escapeRegex,
};
