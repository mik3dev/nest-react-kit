import { z } from 'zod';

export const MembershipRoleSchema = z.enum(['owner', 'admin', 'member']);
export type MembershipRole = z.infer<typeof MembershipRoleSchema>;

export const UpdateMemberRoleDto = z.object({
  role: MembershipRoleSchema,
});

export type UpdateMemberRoleDto = z.infer<typeof UpdateMemberRoleDto>;
