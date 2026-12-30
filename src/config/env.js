import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const booleanString = z
  .enum(['true', 'false'])
  .optional()
  .transform((val) => val === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  CLIENT_URL: z
    .string()
    .min(1, 'CLIENT_URL is required')
    .default('http://localhost:5173'),
  JWT_SECRET: z
    .string()
    .min(16, 'JWT_SECRET must be at least 16 characters long'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  COOKIE_SECURE: booleanString.default('false'),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
  CLOUDINARY_API_KEY: z.string().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().optional().default(''),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  // eslint-disable-next-line no-console
  console.error(`Invalid environment configuration:\n${details}`);
  process.exit(1);
}

const raw = parsed.data;

if (raw.NODE_ENV === 'production' && raw.COOKIE_SAME_SITE === 'none' && !raw.COOKIE_SECURE) {
  // eslint-disable-next-line no-console
  console.error('Invalid environment configuration: COOKIE_SECURE must be true when COOKIE_SAME_SITE=none');
  process.exit(1);
}

export const env = Object.freeze({
  ...raw,
  isProduction: raw.NODE_ENV === 'production',
  isDevelopment: raw.NODE_ENV === 'development',
  isTest: raw.NODE_ENV === 'test',
  allowedOrigins: raw.CLIENT_URL.split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean),
  isCloudinaryConfigured: Boolean(
    raw.CLOUDINARY_CLOUD_NAME &&
      raw.CLOUDINARY_API_KEY &&
      raw.CLOUDINARY_API_SECRET &&
      !raw.CLOUDINARY_CLOUD_NAME.startsWith('your_') &&
      !raw.CLOUDINARY_API_KEY.startsWith('your_') &&
      !raw.CLOUDINARY_API_SECRET.startsWith('your_')
  ),
});
