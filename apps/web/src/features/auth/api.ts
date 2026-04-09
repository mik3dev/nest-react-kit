import type {
  AcceptInvitationDto,
  ChangePasswordDto,
  ConfirmEmailChangeDto,
  CreateApiKeyDto,
  CreateInvitationDto,
  CreateOrganizationDto,
  DeleteAccountDto,
  ForgotPasswordDto,
  LoginDto,
  MagicLinkConsumeDto,
  MagicLinkRequestDto,
  RegisterDto,
  RequestEmailChangeDto,
  ResetPasswordDto,
  SwitchOrganizationDto,
  TransferOwnershipDto,
  UpdateMemberRoleDto,
  UpdateProfileDto,
  VerifyEmailConfirmDto,
} from '@repo/shared';

import { apiFetch } from '../../lib/api-client.js';

export interface MeResponse {
  user: {
    id: string;
    email: string;
    name: string;
    emailVerifiedAt: string | null;
  };
  currentOrganizationId: string;
  memberships: Array<{
    id: string;
    organizationId: string;
    role: 'owner' | 'admin' | 'member';
  }>;
  organizations: Array<{
    id: string;
    name: string;
    slug: string;
    isPersonal: boolean;
  }>;
}

export async function fetchMe(): Promise<MeResponse> {
  return apiFetch<MeResponse>('/me');
}

export async function login(input: LoginDto): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/auth/login', {
    method: 'POST',
    body: input,
  });
}

export async function logout(): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/auth/logout', {
    method: 'POST',
    body: {},
    skipAuthRefresh: true,
  });
}

export async function register(
  input: RegisterDto,
): Promise<{ userId: string; email: string }> {
  return apiFetch<{ userId: string; email: string }>('/auth/register', {
    method: 'POST',
    body: input,
  });
}

export async function forgotPassword(
  input: ForgotPasswordDto,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/auth/forgot-password', {
    method: 'POST',
    body: input,
  });
}

export async function resetPassword(
  input: ResetPasswordDto,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/auth/reset-password', {
    method: 'POST',
    body: input,
  });
}

export async function requestMagicLink(
  input: MagicLinkRequestDto,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/auth/magic-link/request', {
    method: 'POST',
    body: input,
  });
}

export async function confirmEmailVerification(
  input: VerifyEmailConfirmDto,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/auth/verify-email/confirm', {
    method: 'POST',
    body: input,
  });
}

export async function consumeMagicLink(
  input: MagicLinkConsumeDto,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/auth/magic-link/consume', {
    method: 'POST',
    body: input,
  });
}

export async function acceptInvitation(
  input: AcceptInvitationDto,
): Promise<{ ok: true; userId: string; membershipId: string }> {
  return apiFetch<{ ok: true; userId: string; membershipId: string }>(
    '/auth/invitations/accept',
    {
      method: 'POST',
      body: input,
    },
  );
}

export interface SessionListItem {
  id: string;
  currentOrganizationId: string;
  userAgent: string | null;
  ip: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  current: boolean;
}

export interface SessionsResponse {
  sessions: SessionListItem[];
}

export async function updateProfile(
  input: UpdateProfileDto,
): Promise<{ user: { id: string; email: string; name: string } }> {
  return apiFetch<{ user: { id: string; email: string; name: string } }>(
    '/me',
    {
      method: 'PATCH',
      body: input,
    },
  );
}

export async function changePassword(
  input: ChangePasswordDto,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/me/password', {
    method: 'POST',
    body: input,
  });
}

export async function listSessions(): Promise<SessionsResponse> {
  return apiFetch<SessionsResponse>('/me/sessions');
}

export async function deleteSession(
  sessionId: string,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(`/me/sessions/${sessionId}`, {
    method: 'DELETE',
  });
}

export async function logoutAll(): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/me/logout-all', {
    method: 'POST',
    body: {},
  });
}

export async function requestEmailVerificationAuthenticated(): Promise<{
  ok: true;
}> {
  return apiFetch<{ ok: true }>('/me/verify-email/request', {
    method: 'POST',
    body: {},
  });
}

export async function requestEmailChange(
  body: RequestEmailChangeDto,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/me/email/change-request', {
    method: 'POST',
    body,
  });
}

export async function confirmEmailChange(token: string): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/auth/email/confirm-change', {
    method: 'POST',
    body: { token } satisfies ConfirmEmailChangeDto,
  });
}

export async function deleteAccount(
  body: DeleteAccountDto,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>('/me', {
    method: 'DELETE',
    body,
  });
}

export async function switchOrganization(
  input: SwitchOrganizationDto,
): Promise<{ ok: true; currentOrganizationId: string }> {
  return apiFetch<{ ok: true; currentOrganizationId: string }>(
    '/me/switch-organization',
    {
      method: 'POST',
      body: input,
    },
  );
}

// --- Organization / Members / API Keys ---

export interface MemberListItem {
  id: string;
  userId: string;
  email: string;
  name: string;
  role: 'owner' | 'admin' | 'member';
  createdAt: string;
}

export interface MembersResponse {
  members: MemberListItem[];
}

/** @deprecated Use MemberListItem */
export type MembershipListItem = MemberListItem;

export interface ApiKeyListItem {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  ipAllowlist: string[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface ApiKeysResponse {
  apiKeys: ApiKeyListItem[];
}

export interface CreatedApiKey {
  apiKey: Omit<ApiKeyListItem, 'lastUsedAt' | 'revokedAt'>;
  plainKey: string;
}

export interface OrganizationResponse {
  organization: { id: string; name: string; slug: string; isPersonal: boolean };
  membership: MemberListItem;
}

export async function fetchOrganization(id: string): Promise<OrganizationResponse> {
  return apiFetch(`/organizations/${id}`);
}

export async function updateOrganization(
  id: string,
  body: { name: string },
): Promise<{ organization: OrganizationResponse['organization'] }> {
  return apiFetch(`/organizations/${id}`, {
    method: 'PATCH',
    body,
  });
}

export async function listMembers(orgId: string): Promise<MembersResponse> {
  return apiFetch<MembersResponse>(`/organizations/${orgId}/members`);
}

export async function updateMemberRole(
  orgId: string,
  membershipId: string,
  role: UpdateMemberRoleDto['role'],
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(
    `/organizations/${orgId}/members/${membershipId}`,
    {
      method: 'PATCH',
      body: { role },
    },
  );
}

export async function removeMember(
  orgId: string,
  membershipId: string,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(
    `/organizations/${orgId}/members/${membershipId}`,
    {
      method: 'DELETE',
    },
  );
}

export async function inviteMember(
  orgId: string,
  body: CreateInvitationDto,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(`/organizations/${orgId}/invitations`, {
    method: 'POST',
    body,
  });
}

export interface PendingInvitationListItem {
  id: string;
  email: string;
  role: 'owner' | 'admin' | 'member';
  inviterUserId: string;
  expiresAt: string;
  createdAt: string;
}

export interface PendingInvitationsResponse {
  invitations: PendingInvitationListItem[];
}

export async function listPendingInvitations(
  orgId: string,
): Promise<PendingInvitationsResponse> {
  return apiFetch<PendingInvitationsResponse>(
    `/organizations/${orgId}/invitations`,
  );
}

export async function revokeInvitation(
  orgId: string,
  invitationId: string,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(
    `/organizations/${orgId}/invitations/${invitationId}`,
    { method: 'DELETE' },
  );
}

export async function listApiKeys(orgId: string): Promise<ApiKeysResponse> {
  return apiFetch<ApiKeysResponse>(`/organizations/${orgId}/api-keys`);
}

export async function createApiKey(
  orgId: string,
  body: CreateApiKeyDto,
): Promise<CreatedApiKey> {
  return apiFetch<CreatedApiKey>(`/organizations/${orgId}/api-keys`, {
    method: 'POST',
    body,
  });
}

export async function revokeApiKey(
  orgId: string,
  keyId: string,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(
    `/organizations/${orgId}/api-keys/${keyId}`,
    {
      method: 'DELETE',
    },
  );
}

export async function transferOwnership(
  orgId: string,
  body: TransferOwnershipDto,
): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(
    `/organizations/${orgId}/transfer-ownership`,
    {
      method: 'POST',
      body,
    },
  );
}

// --- Create Organization ---

export interface CreatedOrganization {
  organization: { id: string; name: string; slug: string; isPersonal: boolean };
  membership: { id: string; role: 'owner' | 'admin' | 'member' };
}

export async function createOrganization(
  body: CreateOrganizationDto,
): Promise<CreatedOrganization> {
  return apiFetch<CreatedOrganization>('/organizations', {
    method: 'POST',
    body,
  });
}
