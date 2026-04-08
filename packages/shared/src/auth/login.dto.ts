import { z } from 'zod';

export const LoginDto = z.object({
  email: z.string().email().transform((v) => v.toLowerCase().trim()),
  password: z.string().min(1).max(128),
});

export type LoginDto = z.infer<typeof LoginDto>;
