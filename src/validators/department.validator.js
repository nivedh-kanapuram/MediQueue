'use strict';

const { z } = require('zod');
const { objectIdSchema } = require('./auth.validator');

const departmentCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{2,16}$/, 'code must be 2-16 uppercase letters, digits, _ or -');

const createDepartmentSchema = {
  body: z
    .object({
      code: departmentCodeSchema,
      name: z.string().trim().min(2).max(100),
      description: z.string().trim().max(500).optional().default(''),
      floor: z.string().trim().max(30).optional().default(''),
      contactExtension: z.string().trim().max(20).optional().default(''),
      isActive: z.boolean().optional().default(true),
    })
    .strict(),
};

const updateDepartmentSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      code: departmentCodeSchema.optional(),
      name: z.string().trim().min(2).max(100).optional(),
      description: z.string().trim().max(500).optional(),
      floor: z.string().trim().max(30).optional(),
      contactExtension: z.string().trim().max(20).optional(),
      isActive: z.boolean().optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Provide at least one field to update',
    }),
};

const departmentIdParamSchema = {
  params: z.object({ id: objectIdSchema }),
};

const listDepartmentsQuerySchema = {
  query: z.object({
    activeOnly: z
      .enum(['true', 'false'])
      .optional()
      .transform((val) => (val === undefined ? undefined : val === 'true')),
    search: z.string().trim().max(100).optional(),
    sortBy: z.enum(['name', 'code', 'createdAt']).default('name'),
    order: z.enum(['asc', 'desc']).default('asc'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
};

module.exports = {
  createDepartmentSchema,
  updateDepartmentSchema,
  departmentIdParamSchema,
  listDepartmentsQuerySchema,
};
