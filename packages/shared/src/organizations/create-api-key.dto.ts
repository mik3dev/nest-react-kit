import { z } from 'zod';

export const CreateApiKeyDto = z.object({
  name: z.string().min(1).max(100),
  scopes: z.array(z.string().min(1)).default([]),
  ipAllowlist: z.array(z.string().min(1)).default([]),
  expiresAt: z
    .union([z.string().datetime(), z.null()])
    .transform((v) => (v ? new Date(v) : null))
    .default(null),
});

export type CreateApiKeyDto = z.infer<typeof CreateApiKeyDto>;
