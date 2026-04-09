import { z } from 'zod';

export const RequestEmailChangeDto = z.object({
  newEmail: z.string().email().transform((v) => v.toLowerCase().trim()),
  currentPassword: z.string().min(1),
});
export type RequestEmailChangeDto = z.infer<typeof RequestEmailChangeDto>;

export const ConfirmEmailChangeDto = z.object({
  token: z.string().min(1),
});
export type ConfirmEmailChangeDto = z.infer<typeof ConfirmEmailChangeDto>;
