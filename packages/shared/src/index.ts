import { z } from 'zod';
export * from './civic.js';

export const healthSchema = z.object({
  data: z.object({ status: z.enum(['alive', 'ready']) }),
});

export type HealthResponse = z.infer<typeof healthSchema>;

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: { path: string; message: string }[];
  };
  requestId: string;
}

export const objectIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'Invalid identifier');

export const coordinatesSchema = z.tuple([
  z.number().min(-180).max(180),
  z.number().min(-90).max(90),
]);

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const roleSchema = z.enum(['CITIZEN', 'AUTHORITY', 'ADMIN']);
export type Role = z.infer<typeof roleSchema>;
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(254));
export const passwordSchema = z
  .string()
  .min(12, 'Use at least 12 characters.')
  .max(128, 'Use no more than 128 characters.');
export const registerSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    email: emailSchema,
    password: passwordSchema,
  })
  .strict();
export const loginSchema = z
  .object({ email: emailSchema, password: z.string().min(1).max(128) })
  .strict();
export const forgotPasswordSchema = z.object({ email: emailSchema }).strict();
export const resetPasswordSchema = z
  .object({
    token: z.string().regex(/^[a-f0-9]{64}$/),
    password: passwordSchema,
  })
  .strict();
export const createAuthoritySchema = registerSchema;
export const updateUserSchema = z.object({ isActive: z.boolean() }).strict();
export const userSchema = z.object({
  id: objectIdSchema,
  name: z.string(),
  email: z.string(),
  role: roleSchema,
  isActive: z.boolean(),
  departmentId: objectIdSchema.nullable(),
  wardIds: z.array(objectIdSchema),
});
export type UserDTO = z.infer<typeof userSchema>;
export const sessionResponseSchema = z.object({
  data: z.object({
    user: userSchema,
    csrfToken: z.string(),
    expiresAt: z.iso.datetime(),
  }),
});
export type SessionResponse = z.infer<typeof sessionResponseSchema>;
