import { z } from 'zod';

export const VerifyEmailConfirmDto = z.object({
  token: z.string().min(1),
});

export type VerifyEmailConfirmDto = z.infer<typeof VerifyEmailConfirmDto>;
