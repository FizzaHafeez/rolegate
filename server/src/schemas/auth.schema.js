import { z } from 'zod';
import { stripTags } from '../lib/sanitize.js';

const email = z.string().trim().toLowerCase().email('Enter a valid email address.').max(254);

const password = z
  .string()
  .min(10, 'Use at least 10 characters.')
  .max(128, 'Keep it under 128 characters.')
  .regex(/[a-z]/, 'Include a lowercase letter.')
  .regex(/[A-Z]/, 'Include an uppercase letter.')
  .regex(/[0-9]/, 'Include a number.');

/**
 * `.strict()` is the point of this file. A registration body containing
 * `role: "ADMIN"` is rejected outright rather than quietly ignored — self
 * elevation at signup is impossible by construction.
 */
export const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter your name.').max(80).transform(stripTags),
    email,
    password,
  })
  .strict('Unexpected field. Roles are assigned by an admin, not at signup.');

export const loginSchema = z
  .object({ email, password: z.string().min(1, 'Enter your password.').max(128) })
  .strict();

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter your name.').max(80).transform(stripTags).optional(),
    email: email.optional(),
  })
  .strict('Unexpected field. You cannot change your own role or status.')
  .refine((data) => Object.keys(data).length > 0, { message: 'Nothing to update.' });

export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1), newPassword: password })
  .strict();
