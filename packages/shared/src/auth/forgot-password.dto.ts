import { z } from 'zod';

export const ForgotPasswordDto = z.object({
  email: z.string().email().transform((v) => v.toLowerCase().trim()),
});

export type ForgotPasswordDto = z.infer<typeof ForgotPasswordDto>;
