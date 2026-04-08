import { z } from 'zod';

const existingUserSchema = z.object({
  tokenPlain: z.string().min(1),
  mode: z.literal('existing-user'),
});

const registerSchema = z.object({
  tokenPlain: z.string().min(1),
  mode: z.literal('register'),
  name: z.string().min(1).max(100),
  password: z.string().min(8).max(128),
});

export const AcceptInvitationDto = z.discriminatedUnion('mode', [
  existingUserSchema,
  registerSchema,
]);

export type AcceptInvitationDto = z.infer<typeof AcceptInvitationDto>;
