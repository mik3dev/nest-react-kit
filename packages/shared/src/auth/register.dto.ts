import { z } from 'zod';

export const RegisterDto = z.object({
  email: z.string().email().transform((v) => v.toLowerCase().trim()),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(100),
});

export type RegisterDto = z.infer<typeof RegisterDto>;
