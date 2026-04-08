import { z } from 'zod';

export const SwitchOrganizationDto = z.object({
  organizationId: z.string().min(1),
});

export type SwitchOrganizationDto = z.infer<typeof SwitchOrganizationDto>;
