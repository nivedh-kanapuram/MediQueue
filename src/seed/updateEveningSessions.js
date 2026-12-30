'use strict';

/**
 * Safely adds the default Evening session (04:00 PM – 10:30 PM) to active doctors
 * whose enabled weekdays still contain ONLY the default Morning session (09:00 AM – 01:00 PM).
 *
 * Safety guarantees:
 * - Idempotent: running multiple times makes no duplicate windows.
 * - Preserves disabled weekdays (days with no windows stay disabled).
 * - Preserves existing slotDurationMinutes.
 * - Never overwrites customized schedules; customized days without an evening window
 *   are reported for manual review instead.
 *
 * Usage:
 *   node src/seed/updateEveningSessions.js
 */

require('dotenv').config();
const { connectMongo, closeMongo } = require('../db/mongo');
const { DEFAULT_CONSULTATION_SESSIONS } = require('../config/constants');
const { Doctor } = require('../models');

const morning = DEFAULT_CONSULTATION_SESSIONS.find((s) => s.startTime < '13:00');
const evening = DEFAULT_CONSULTATION_SESSIONS.find((s) => s.startTime >= '13:00');

async function updateEveningSessions() {
  await connectMongo();

  try {
    const doctors = await Doctor.find({ isActive: true, deletedAt: null }).populate('userId', 'fullName email');
    const summary = {
      inspected: doctors.length,
      updated: [],
      alreadyConfigured: [],
      manualReview: [],
    };

    for (const doctor of doctors) {
      const byDay = new Map();
      for (const slot of doctor.weeklySchedule || []) {
        if (!byDay.has(slot.dayOfWeek)) {
          byDay.set(slot.dayOfWeek, []);
        }
        byDay.get(slot.dayOfWeek).push({
          dayOfWeek: slot.dayOfWeek,
          startTime: slot.startTime,
          endTime: slot.endTime,
          slotDurationMinutes: slot.slotDurationMinutes || doctor.avgConsultationMinutes || 15,
        });
      }

      let modified = false;
      const skippedCustomDays = [];
      const updatedDays = [];

      for (const [dayOfWeek, windows] of byDay.entries()) {
        const hasEvening = windows.some((w) => w.startTime >= '13:00');
        if (hasEvening) {
          continue;
        }

        const isDefaultMorningOnly =
          windows.length === 1 &&
          windows[0].startTime === morning.startTime &&
          windows[0].endTime === morning.endTime;

        if (!isDefaultMorningOnly) {
          skippedCustomDays.push(dayOfWeek);
          continue;
        }

        windows.push({
          dayOfWeek,
          startTime: evening.startTime,
          endTime: evening.endTime,
          slotDurationMinutes: windows[0].slotDurationMinutes,
        });
        updatedDays.push(dayOfWeek);
        modified = true;
      }

      if (modified) {
        const rebuilt = [];
        for (const dayOfWeek of [...byDay.keys()].sort((a, b) => a - b)) {
          const dayWindows = byDay.get(dayOfWeek).sort((a, b) => a.startTime.localeCompare(b.startTime));
          rebuilt.push(...dayWindows);
        }
        doctor.weeklySchedule = rebuilt;
        await doctor.save();
        summary.updated.push({
          doctorCode: doctor.doctorCode,
          name: doctor.userId ? doctor.userId.fullName : null,
          updatedDays,
        });
      } else if (skippedCustomDays.length > 0) {
        summary.manualReview.push({
          doctorCode: doctor.doctorCode,
          name: doctor.userId ? doctor.userId.fullName : null,
          skippedCustomDays,
        });
      } else {
        summary.alreadyConfigured.push({
          doctorCode: doctor.doctorCode,
          name: doctor.userId ? doctor.userId.fullName : null,
        });
      }
    }

    console.log(JSON.stringify(summary, null, 2));
    return summary;
  } finally {
    await closeMongo();
  }
}

if (require.main === module) {
  updateEveningSessions().catch((err) => {
    console.error('Failed to update evening sessions:', err);
    process.exit(1);
  });
}

module.exports = { updateEveningSessions };
