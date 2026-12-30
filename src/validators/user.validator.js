import { z } from 'zod';

export const updateProfileSchema = z.object({
  body: z
    .object({
      fullName: z
        .string()
        .trim()
        .min(2, 'Full name must be at least 2 characters')
        .max(80, 'Full name must be at most 80 characters')
        .optional(),
      removeAvatar: z
        .union([z.boolean(), z.enum(['true', 'false'])])
        .optional()
        .transform((val) => val === true || val === 'true'),
    })
    .refine((data) => data.fullName !== undefined || data.removeAvatar !== undefined, {
      message: 'At least one profile field must be provided',
    }),
});
