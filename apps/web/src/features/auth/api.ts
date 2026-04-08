import type {
  ForgotPasswordDto,
  LoginDto,
  MagicLinkRequestDto,
  RegisterDto,
  ResetPasswordDto,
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
