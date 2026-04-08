import { z } from 'zod';

export const MagicLinkRequestDto = z.object({
  email: z.string().email().transform((v) => v.toLowerCase().trim()),
});

export type MagicLinkRequestDto = z.infer<typeof MagicLinkRequestDto>;

export const MagicLinkConsumeDto = z.object({
  token: z.string().min(1),
});

export type MagicLinkConsumeDto = z.infer<typeof MagicLinkConsumeDto>;
