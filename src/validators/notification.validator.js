'use strict';

const { z } = require('zod');
const { objectIdSchema } = require('./auth.validator');

const NOTIFICATION_TYPES = [
  'APPOINTMENT_BOOKED',
  'APPOINTMENT_RESCHEDULED',
  'APPOINTMENT_CANCELLED',
  'QUEUE_CALLED',
  'QUEUE_MISSED',
  'QUEUE_REQUEUED',
  'CONSULTATION_COMPLETED',
  'SYSTEM',
];

const listMyNotificationsQuerySchema = {
  query: z.object({
    isRead: z
      .enum(['true', 'false'])
      .optional()
      .transform((val) => (val === undefined ? undefined : val === 'true')),
    type: z.enum(NOTIFICATION_TYPES).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
};

const notificationIdParamSchema = {
  params: z.object({
    id: objectIdSchema,
  }),
};

module.exports = {
  listMyNotificationsQuerySchema,
  notificationIdParamSchema,
};
