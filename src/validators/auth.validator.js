'use strict';

const { z } = require('zod');
const { ROLES } = require('../config/constants');

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid ID format');

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password cannot exceed 72 characters')
  .regex(/[A-Za-z]/, 'Password must contain at least one letter')
  .regex(/\d/, 'Password must contain at least one number');

// Strict schema: role is intentionally ABSENT so public callers cannot self-assign admin/doctor
const registerSchema = {
  body: z
    .object({
      fullName: z.string().trim().min(2).max(100),
      email: z.string().trim().toLowerCase().email().max(150),
      phone: z.string().trim().min(7).max(20).optional(),
      password: passwordSchema,
    })
    .strict(),
};

const loginSchema = {
  body: z
    .object({
      email: z.string().trim().toLowerCase().email(),
      password: z.string().min(1, 'Password is required'),
    })
    .strict(),
};

const changePasswordSchema = {
  body: z
    .object({
      currentPassword: z.string().min(1, 'Current password is required'),
      newPassword: passwordSchema,
    })
    .strict(),
};

const userIdParamSchema = {
  params: z.object({
    id: objectIdSchema,
  }),
};

const listUsersQuerySchema = {
  query: z.object({
    role: z.enum(Object.values(ROLES)).optional(),
    isActive: z
      .enum(['true', 'false'])
      .optional()
      .transform((val) => (val === undefined ? undefined : val === 'true')),
    search: z.string().trim().max(100).optional(),
    sortBy: z.enum(['fullName', 'email', 'role', 'createdAt']).default('createdAt'),
    order: z.enum(['asc', 'desc']).default('desc'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(10),
  }),
};

const updateUserStatusSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z.object({ isActive: z.boolean() }).strict(),
};

const updateUserRoleSchema = {
  params: z.object({ id: objectIdSchema }),
  body: z.object({ role: z.enum(Object.values(ROLES)) }).strict(),
};

module.exports = {
  objectIdSchema,
  registerSchema,
  loginSchema,
  changePasswordSchema,
  userIdParamSchema,
  listUsersQuerySchema,
  updateUserStatusSchema,
  updateUserRoleSchema,
};
