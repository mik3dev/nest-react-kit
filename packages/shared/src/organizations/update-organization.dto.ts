import { z } from 'zod';

export const UpdateOrganizationDto = z.object({
  name: z.string().min(2).max(100).trim(),
});

export type UpdateOrganizationDto = z.infer<typeof UpdateOrganizationDto>;
