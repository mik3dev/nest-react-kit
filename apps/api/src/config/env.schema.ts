import { z } from 'zod';

const booleanFromString = z
  .union([z.literal('true'), z.literal('false')])
  .transform((v) => v === 'true');

const commaSeparated = z
  .string()
  .transform((raw) =>
    raw
      .split(',')
      .map((piece) => piece.trim())
      .filter((piece) => piece.length > 0),
  );

const baseSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  API_PORT: z.coerce.number().int().positive().default(3000),
  API_URL: z.string().url(),
  APP_URL: z.string().url(),
  CORS_ORIGINS: commaSeparated,

  DB_DRIVER: z.enum(['prisma', 'mongoose']),
  DB_PROVIDER: z.enum(['sqlite', 'postgresql', 'mysql']).optional(),
  DATABASE_URL: z.string().optional(),
  MONGO_URL: z.string().optional(),

  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive(),
  SESSION_REFRESH_TTL_DAYS: z.coerce.number().int().positive(),

  PASSWORD_MIN_LENGTH: z.coerce.number().int().positive(),
  MAX_FAILED_LOGIN_ATTEMPTS: z.coerce.number().int().positive(),
  LOCKOUT_MINUTES: z.coerce.number().int().positive(),
  MAGIC_LINK_TTL_MINUTES: z.coerce.number().int().positive(),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive(),
  EMAIL_VERIFICATION_TTL_HOURS: z.coerce.number().int().positive(),
  EMAIL_CHANGE_TTL_MINUTES: z.coerce.number().int().positive().default(60),
  INVITATION_TTL_DAYS: z.coerce.number().int().positive(),

  EMAIL_DRIVER: z.enum(['console', 'smtp', 'file']),
  EMAIL_FROM: z.string().min(1),
  EMAIL_APP_NAME: z.string().min(1),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_SECURE: booleanFromString.optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  EMAIL_FILE_DIR: z.string().optional(),
});

export const envSchema = baseSchema.superRefine((env, ctx) => {
  if (env.DB_DRIVER === 'prisma' && !env.DATABASE_URL) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['DATABASE_URL'],
      message: 'DATABASE_URL is required when DB_DRIVER=prisma',
    });
  }
  if (env.DB_DRIVER === 'mongoose' && !env.MONGO_URL) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['MONGO_URL'],
      message: 'MONGO_URL is required when DB_DRIVER=mongoose',
    });
  }
  if (env.EMAIL_DRIVER === 'smtp' && !env.SMTP_HOST) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['SMTP_HOST'],
      message: 'SMTP_HOST is required when EMAIL_DRIVER=smtp',
    });
  }
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(raw: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const lines = result.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${lines}`);
  }
  return result.data;
}
