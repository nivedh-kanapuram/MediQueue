'use strict';

const { z } = require('zod');

const departmentCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{2,16}$/, 'departmentCode must be 2-16 uppercase letters, digits, _ or -');

const dateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format');

const createSlaTargetSchema = {
  body: z
    .object({
      departmentCode: departmentCodeSchema,
      departmentName: z.string().trim().min(2).max(100),
      maxWaitMinutes: z.number().int().min(5).max(240),
      maxDailyLoad: z.number().int().min(1).max(500),
      escalationNoShowRatePct: z.number().min(0).max(100).default(20),
      isActive: z.boolean().default(true),
    })
    .strict(),
};

const updateSlaTargetSchema = {
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
  body: z
    .object({
      departmentCode: departmentCodeSchema.optional(),
      departmentName: z.string().trim().min(2).max(100).optional(),
      maxWaitMinutes: z.number().int().min(5).max(240).optional(),
      maxDailyLoad: z.number().int().min(1).max(500).optional(),
      escalationNoShowRatePct: z.number().min(0).max(100).optional(),
      isActive: z.boolean().optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Provide at least one field to update',
    }),
};

const slaTargetIdParamSchema = {
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
};

const listSlaTargetsQuerySchema = {
  query: z.object({
    activeOnly: z
      .enum(['true', 'false'])
      .optional()
      .transform((val) => (val === undefined ? undefined : val === 'true')),
    search: z.string().trim().max(100).optional(),
    sortBy: z
      .enum(['departmentCode', 'departmentName', 'maxWaitMinutes', 'maxDailyLoad', 'createdAt'])
      .default('departmentName'),
    order: z.enum(['asc', 'desc']).default('asc'),
  }),
};

const upsertDailyMetricSchema = {
  body: z
    .object({
      departmentCode: departmentCodeSchema,
      metricDate: dateStringSchema,
      totalBooked: z.number().int().min(0),
      completedCount: z.number().int().min(0),
      cancelledCount: z.number().int().min(0),
      missedCount: z.number().int().min(0),
      avgWaitMinutes: z.number().min(0).max(600),
      avgConsultMinutes: z.number().min(0).max(240),
    })
    .strict()
    .refine(
      (d) => d.completedCount + d.cancelledCount + d.missedCount <= d.totalBooked,
      {
        message: 'completedCount + cancelledCount + missedCount cannot exceed totalBooked',
      }
    ),
};

const performanceReportQuerySchema = {
  query: z
    .object({
      departmentCode: departmentCodeSchema.optional(),
      dateFrom: dateStringSchema.optional(),
      dateTo: dateStringSchema.optional(),
      breachOnly: z
        .enum(['true', 'false'])
        .optional()
        .transform((val) => val === 'true'),
    })
    .refine((q) => !(q.dateFrom && q.dateTo) || q.dateTo >= q.dateFrom, {
      message: 'dateTo must be greater than or equal to dateFrom',
    }),
};

const syncDailyMetricsSchema = {
  body: z
    .object({
      date: dateStringSchema.optional(),
    })
    .strict()
    .optional()
    .default({}),
};

const listReportExportsQuerySchema = {
  query: z.object({
    reportType: z.enum(['department_performance', 'sla_breaches', 'daily_summary']).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
};

module.exports = {
  createSlaTargetSchema,
  updateSlaTargetSchema,
  slaTargetIdParamSchema,
  listSlaTargetsQuerySchema,
  upsertDailyMetricSchema,
  performanceReportQuerySchema,
  syncDailyMetricsSchema,
  listReportExportsQuerySchema,
};
