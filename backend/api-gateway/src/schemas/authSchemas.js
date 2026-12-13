import { z } from 'zod';

const PASSWORD_COMPLEXITY_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).{8,72}$/;

export const EmailSchema = z
  .string({ required_error: 'Email is required' })
  .trim()
  .toLowerCase()
  .email('Must be a valid email address')
  .max(254, 'Email must not exceed 254 characters');

export const PasswordSchema = z
  .string({ required_error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters long')
  .max(72, 'Password must not exceed 72 characters')
  .refine((val) => PASSWORD_COMPLEXITY_REGEX.test(val), {
    message:
      'Password must include at least one uppercase letter, lowercase letter, number, and special character'
  });

export const registerBodySchema = z.object({
  name: z
    .string({ required_error: 'Name is required' })
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(120, 'Name must not exceed 120 characters'),
  email: EmailSchema,
  password: PasswordSchema,
  // Accept temporarily so AuthService can explicitly reject role self-assignment with 403
  role: z.unknown().optional()
});

export const loginBodySchema = z.object({
  email: EmailSchema,
  password: z
    .string({ required_error: 'Password is required' })
    .min(1, 'Password is required')
    .max(72, 'Password must not exceed 72 characters')
});

export const googleAuthBodySchema = z.object({
  idToken: z
    .string({ required_error: 'Google ID token is required' })
    .trim()
    .min(20, 'Invalid Google ID token format')
});

export const refreshTokenBodySchema = z.object({
  refreshToken: z.string().trim().min(20).optional()
});
