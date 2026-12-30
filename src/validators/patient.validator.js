'use strict';

const { z } = require('zod');
const { objectIdSchema } = require('./auth.validator');

const profileFields = {
  fullName: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().min(7).max(20).optional(),
  dateOfBirth: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'dateOfBirth must use YYYY-MM-DD format')
    .nullable()
    .optional(),
  gender: z.enum(['male', 'female', 'other', 'prefer_not_to_say']).optional(),
  bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).nullable().optional(),
  allergies: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  emergencyContact: z
    .object({
      name: z.string().trim().max(100).default(''),
      phone: z.string().trim().max(20).default(''),
      relationship: z.string().trim().max(50).default(''),
    })
    .strict()
    .optional(),
  address: z.string().trim().max(300).optional(),
};

const updateMyPatientSchema = {
  body: z
    .object(profileFields)
    .strict()
    .refine((d) => Object.keys(d).length > 0, {
      message: 'Provide at least one field to update',
    }),
};

const updatePatientByAdminSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      ...profileFields,
      isActive: z.boolean().optional(),
    })
    .strict()
    .refine((d) => Object.keys(d).length > 0, {
      message: 'Provide at least one field to update',
    }),
};

const patientIdParamSchema = {
  params: z.object({ id: objectIdSchema }),
};

const listPatientsQuerySchema = {
  query: z.object({
    search: z.string().trim().max(100).optional(),
    bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(10),
  }),
};

module.exports = {
  updateMyPatientSchema,
  updatePatientByAdminSchema,
  patientIdParamSchema,
  listPatientsQuerySchema,
};
