import { z } from 'zod';

import { MembershipRoleSchema } from './update-member-role.dto.js';

export const CreateInvitationDto = z.object({
  email: z.string().email().transform((v) => v.toLowerCase().trim()),
  role: MembershipRoleSchema,
});

export type CreateInvitationDto = z.infer<typeof CreateInvitationDto>;
