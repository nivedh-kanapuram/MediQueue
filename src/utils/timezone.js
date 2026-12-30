'use strict';

/**
 * Timezone helper built entirely on Node.js's built-in Intl.DateTimeFormat API.
 * Zero external packages needed.
 *
 * Strategy:
 *  - Hospital local calendar dates (queueDate) use IANA timezone (default: Asia/Kolkata).
 *  - Exact instants (startAt, endAt, calledAt, etc.) are always stored as UTC Date objects.
 */

function isValidTimezone(timeZone) {
  if (typeof timeZone !== 'string' || !timeZone.trim()) {
    return false;
  }
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Extracts numeric date/time parts of a UTC timestamp as seen in `timeZone`.
 */
function getZonedParts(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      parts[part.type] = Number(part.value);
    }
  }
  // Guard rare ICU quirk where midnight can format as 24
  if (parts.hour === 24) {
    parts.hour = 0;
  }
  return parts;
}

/**
 * Returns timezone offset in milliseconds (local - UTC) at a given instant.
 * Example: Asia/Kolkata returns +19800000 (+05:30).
 */
function getTimezoneOffsetMs(utcMs, timeZone) {
  const parts = getZonedParts(new Date(utcMs), timeZone);
  const zonedAsUtcMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
    0
  );
  return zonedAsUtcMs - utcMs;
}

/**
 * Formats a Date into local "YYYY-MM-DD" in the given IANA timezone.
 * Never use date.toISOString().slice(0, 10) for clinic dates!
 */
function getLocalDateString(date, timeZone) {
  const { year, month, day } = getZonedParts(date, timeZone);
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

/**
 * Formats a Date into local "HH:mm" (24-hour clock) in the given IANA timezone.
 */
function formatLocalTime(date, timeZone) {
  const { hour, minute } = getZonedParts(date, timeZone);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * Converts a local date ("YYYY-MM-DD") and time ("HH:mm") in `timeZone`
 * into an exact UTC Date object. Uses two-pass offset resolution so it stays
 * accurate even for future DST-observing timezones.
 */
function localDateTimeToUtc(dateStr, timeStr, timeZone) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error(`Invalid local date format "${dateStr}". Expected YYYY-MM-DD.`);
  }
  if (!/^\d{2}:\d{2}$/.test(timeStr)) {
    throw new Error(`Invalid local time format "${timeStr}". Expected HH:mm.`);
  }
  if (!isValidTimezone(timeZone)) {
    throw new Error(`Invalid IANA timezone "${timeZone}".`);
  }

  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, minute] = timeStr.split(':').map(Number);

  const guessMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const offset1 = getTimezoneOffsetMs(guessMs, timeZone);
  const firstCandidateMs = guessMs - offset1;
  const offset2 = getTimezoneOffsetMs(firstCandidateMs, timeZone);
  const finalUtcMs = guessMs - offset2;

  const result = new Date(finalUtcMs);

  // Guard against impossible calendar dates (e.g., 2026-02-31)
  if (getLocalDateString(result, timeZone) !== dateStr || formatLocalTime(result, timeZone) !== timeStr) {
    throw new Error(`Invalid local date/time "${dateStr} ${timeStr}" in timezone "${timeZone}".`);
  }

  return result;
}

/**
 * Formats a 24-hour "HH:mm" string into unambiguous 12-hour "hh:mm AM/PM".
 * Correctly handles midnight ("00:00" -> "12:00 AM") and noon ("12:00" -> "12:00 PM").
 */
function formatTime12Hour(hhmm) {
  if (typeof hhmm !== 'string' || !/^\d{2}:\d{2}$/.test(hhmm)) {
    return hhmm || '';
  }
  const [rawHour, rawMinute] = hhmm.split(':').map(Number);
  const period = rawHour >= 12 ? 'PM' : 'AM';
  const hour12 = rawHour % 12 === 0 ? 12 : rawHour % 12;
  return `${String(hour12).padStart(2, '0')}:${String(rawMinute).padStart(2, '0')} ${period}`;
}

module.exports = {
  isValidTimezone,
  getLocalDateString,
  formatLocalTime,
  formatTime12Hour,
  localDateTimeToUtc,
};
