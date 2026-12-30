'use strict';

const { z } = require('zod');
const { objectIdSchema } = require('./auth.validator');
const { QUEUE_STATUS } = require('../config/constants');

const dateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format');

const doctorQueueSchema = {
  params: z.object({ doctorId: objectIdSchema }),
  query: z.object({
    date: dateSchema.optional(),
  }),
};

const myQueueStatusSchema = {
  params: z.object({ appointmentId: objectIdSchema }),
};

const callNextSchema = {
  params: z.object({ doctorId: objectIdSchema }),
  body: z
    .object({
      date: dateSchema.optional(),
    })
    .strict()
    .optional()
    .default({}),
};

const updateQueueStatusSchema = {
  params: z.object({ queueId: objectIdSchema }),
  body: z
    .object({
      status: z.enum(Object.values(QUEUE_STATUS)),
      notes: z.string().trim().max(300).optional().default(''),
      bypassGracePeriod: z.boolean().optional().default(false),
    })
    .strict(),
};

const requeueSchema = {
  params: z.object({ queueId: objectIdSchema }),
  body: z
    .object({
      notes: z.string().trim().max(300).optional().default(''),
    })
    .strict()
    .optional()
    .default({ notes: '' }),
};

module.exports = {
  doctorQueueSchema,
  myQueueStatusSchema,
  callNextSchema,
  updateQueueStatusSchema,
  requeueSchema,
};
