import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  AcceptInvitationDto,
  ForgotPasswordDto,
  LoginDto,
  MagicLinkConsumeDto,
  MagicLinkRequestDto,
  RegisterDto,
  ResetPasswordDto,
  VerifyEmailConfirmDto,
} from '@repo/shared';

import { ApiError } from '../../lib/api-error.js';
import {
  acceptInvitation,
  confirmEmailVerification,
  consumeMagicLink,
  fetchMe,
  forgotPassword,
  login,
  logout,
  register,
  requestMagicLink,
  resetPassword,
  type MeResponse,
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
