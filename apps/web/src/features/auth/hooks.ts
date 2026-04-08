import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { LoginDto, RegisterDto } from '@repo/shared';

import { ApiError } from '../../lib/api-error.js';
import {
  fetchMe,
  login,
  logout,
  register,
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
