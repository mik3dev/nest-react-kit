import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  AcceptInvitationDto,
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  MagicLinkConsumeDto,
  MagicLinkRequestDto,
  RegisterDto,
  ResetPasswordDto,
  SwitchOrganizationDto,
  UpdateProfileDto,
  VerifyEmailConfirmDto,
} from '@repo/shared';

import { ApiError } from '../../lib/api-error.js';
import {
  acceptInvitation,
  changePassword,
  confirmEmailVerification,
  consumeMagicLink,
  deleteSession,
  fetchMe,
  forgotPassword,
  listSessions,
  login,
  logout,
  logoutAll,
  register,
  requestEmailVerificationAuthenticated,
  requestMagicLink,
  resetPassword,
  switchOrganization,
  updateProfile,
  type MeResponse,
  type SessionsResponse,
} from './api.js';

export const ME_QUERY_KEY = ['me'] as const;

export function useCurrentUser(): UseQueryResult<MeResponse, ApiError> {
  return useQuery<MeResponse, ApiError>({
    queryKey: ME_QUERY_KEY,
    queryFn: fetchMe,
  });
}

export function useLogin(): UseMutationResult<
  { ok: true },
  ApiError,
  LoginDto
> {
  const qc = useQueryClient();
  return useMutation<{ ok: true }, ApiError, LoginDto>({
    mutationFn: login,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });
}

export function useLogout(): UseMutationResult<{ ok: true }, ApiError, void> {
  const qc = useQueryClient();
  return useMutation<{ ok: true }, ApiError, void>({
    mutationFn: () => logout(),
    onSuccess: () => {
      qc.setQueryData(ME_QUERY_KEY, null);
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });
}

export function useRegister(): UseMutationResult<
  { userId: string; email: string },
  ApiError,
  RegisterDto
> {
  return useMutation<
    { userId: string; email: string },
    ApiError,
    RegisterDto
  >({
    mutationFn: register,
  });
}

export function useForgotPassword(): UseMutationResult<
  { ok: true },
  ApiError,
  ForgotPasswordDto
> {
  return useMutation<{ ok: true }, ApiError, ForgotPasswordDto>({
    mutationFn: forgotPassword,
  });
}

export function useResetPassword(): UseMutationResult<
  { ok: true },
  ApiError,
  ResetPasswordDto
> {
  return useMutation<{ ok: true }, ApiError, ResetPasswordDto>({
    mutationFn: resetPassword,
  });
}

export function useRequestMagicLink(): UseMutationResult<
  { ok: true },
  ApiError,
  MagicLinkRequestDto
> {
  return useMutation<{ ok: true }, ApiError, MagicLinkRequestDto>({
    mutationFn: requestMagicLink,
  });
}

export function useConfirmEmailVerification(): UseMutationResult<
  { ok: true },
  ApiError,
  VerifyEmailConfirmDto
> {
  return useMutation<{ ok: true }, ApiError, VerifyEmailConfirmDto>({
    mutationFn: confirmEmailVerification,
  });
}

export function useConsumeMagicLink(): UseMutationResult<
  { ok: true },
  ApiError,
  MagicLinkConsumeDto
> {
  const qc = useQueryClient();
  return useMutation<{ ok: true }, ApiError, MagicLinkConsumeDto>({
    mutationFn: consumeMagicLink,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });
}

export function useAcceptInvitation(): UseMutationResult<
  { ok: true; userId: string; membershipId: string },
  ApiError,
  AcceptInvitationDto
> {
  return useMutation<
    { ok: true; userId: string; membershipId: string },
    ApiError,
    AcceptInvitationDto
  >({
    mutationFn: acceptInvitation,
  });
}

/**
 * Query-based variant of email verification confirmation.
 *
 * Rationale: the mutation + useEffect pattern previously used in
 * VerifyEmailPage was fragile under React 18 StrictMode — the UI could
 * get stuck in the pending state even after the backend succeeded.
 * `useQuery` is idempotent by design (keyed by token), handles the double
 * render cleanly, and automatically caches the result so that navigating
 * back to the page does not re-trigger the call.
 *
 * The queryFn still hits a POST endpoint — breaking the REST convention
 * that queries should be GET — but that is an acceptable trade-off:
 * from the client's point of view the operation is "given this token,
 * what is the result?" which is query-shaped.
 */
export function useVerifyEmailQuery(
  token: string,
): UseQueryResult<{ ok: true }, ApiError> {
  return useQuery<{ ok: true }, ApiError>({
    queryKey: ['verify-email', token],
    queryFn: () => confirmEmailVerification({ token }),
    enabled: token.length > 0,
    retry: false,
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

/**
 * Query-based variant of magic link consumption. See useVerifyEmailQuery
 * for the rationale.
 *
 * On success, invalidates the `['me']` query so that the subsequent
 * navigation to `/` picks up the new authenticated session.
 */
export function useConsumeMagicLinkQuery(
  token: string,
): UseQueryResult<{ ok: true }, ApiError> {
  const qc = useQueryClient();
  return useQuery<{ ok: true }, ApiError>({
    queryKey: ['consume-magic-link', token],
    queryFn: async () => {
      const result = await consumeMagicLink({ token });
      await qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
      return result;
    },
    enabled: token.length > 0,
    retry: false,
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

export const SESSIONS_QUERY_KEY = ['me', 'sessions'] as const;

export function useSessions(): UseQueryResult<SessionsResponse, ApiError> {
  return useQuery<SessionsResponse, ApiError>({
    queryKey: SESSIONS_QUERY_KEY,
    queryFn: listSessions,
  });
}

export function useUpdateProfile(): UseMutationResult<
  { user: { id: string; email: string; name: string } },
  ApiError,
  UpdateProfileDto
> {
  const qc = useQueryClient();
  return useMutation<
    { user: { id: string; email: string; name: string } },
    ApiError,
    UpdateProfileDto
  >({
    mutationFn: updateProfile,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });
}

export function useChangePassword(): UseMutationResult<
  { ok: true },
  ApiError,
  ChangePasswordDto
> {
  const qc = useQueryClient();
  return useMutation<{ ok: true }, ApiError, ChangePasswordDto>({
    mutationFn: changePassword,
    onSuccess: () => {
      // Backend invalidates all sessions; reflect that client-side too.
      qc.setQueryData(ME_QUERY_KEY, null);
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY });
    },
  });
}

export function useDeleteSession(): UseMutationResult<
  { ok: true },
  ApiError,
  string
> {
  const qc = useQueryClient();
  return useMutation<{ ok: true }, ApiError, string>({
    mutationFn: deleteSession,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY });
    },
  });
}

export function useLogoutAll(): UseMutationResult<{ ok: true }, ApiError, void> {
  const qc = useQueryClient();
  return useMutation<{ ok: true }, ApiError, void>({
    mutationFn: () => logoutAll(),
    onSuccess: () => {
      qc.setQueryData(ME_QUERY_KEY, null);
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
      void qc.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY });
    },
  });
}

export function useRequestEmailVerificationAuthenticated(): UseMutationResult<
  { ok: true },
  ApiError,
  void
> {
  return useMutation<{ ok: true }, ApiError, void>({
    mutationFn: () => requestEmailVerificationAuthenticated(),
  });
}

export function useSwitchOrganization(): UseMutationResult<
  { ok: true; currentOrganizationId: string },
  ApiError,
  SwitchOrganizationDto
> {
  const qc = useQueryClient();
  return useMutation<
    { ok: true; currentOrganizationId: string },
    ApiError,
    SwitchOrganizationDto
  >({
    mutationFn: switchOrganization,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });
}
