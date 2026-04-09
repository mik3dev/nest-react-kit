import { z } from 'zod';

export const TransferOwnershipDto = z.object({
  membershipId: z.string().min(1),
});

export type TransferOwnershipDto = z.infer<typeof TransferOwnershipDto>;
