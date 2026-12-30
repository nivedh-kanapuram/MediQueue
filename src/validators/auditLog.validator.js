'use strict';

const { z } = require('zod');
const { objectIdSchema } = require('./auth.validator');

const dateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format');

const listAuditLogsQuerySchema = {
  query: z.object({
    action: z.string().trim().max(100).optional(),
    resourceType: z.string().trim().max(60).optional(),
    actorUserId: objectIdSchema.optional(),
    actorRole: z.string().trim().max(30).optional(),
    search: z.string().trim().max(100).optional(),
    dateFrom: dateSchema.optional(),
    dateTo: dateSchema.optional(),
    order: z.enum(['asc', 'desc']).default('desc'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
};

const auditLogIdParamSchema = {
  params: z.object({ id: objectIdSchema }),
};

module.exports = {
  listAuditLogsQuerySchema,
  auditLogIdParamSchema,
};
