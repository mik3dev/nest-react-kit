import { z } from 'zod';

export const DeleteAccountDto = z.object({
  currentPassword: z.string().min(1),
});
export type DeleteAccountDto = z.infer<typeof DeleteAccountDto>;
