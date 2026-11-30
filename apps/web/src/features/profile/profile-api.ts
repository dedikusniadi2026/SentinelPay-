import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "../../lib/api";
import { authQueryKey } from "../auth/auth-context";
import {
  requestEmailVerification,
  type EmailVerificationRequest,
} from "../auth/auth-api";
import type { AuthUser } from "../../types/auth";

export interface UpdateProfileInput {
  email?: string;
  currentPassword?: string;
  newPassword?: string;
}

export async function updateProfile(
  input: UpdateProfileInput,
): Promise<AuthUser> {
  const { data } = await api.patch<{ user: AuthUser }>("/users/me", input);

  return data.user;
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateProfile,
    onSuccess: (user) => {
      queryClient.setQueryData(authQueryKey, user);
    },
  });
}

export function useRequestEmailVerification() {
  return useMutation<EmailVerificationRequest, Error, void>({
    mutationFn: requestEmailVerification,
  });
}

export interface UserSession {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  revokedAt: string | null;
  current: boolean;
}

export const sessionQueryKey = ["auth", "sessions"] as const;

export async function getSessions(): Promise<UserSession[]> {
  const { data } = await api.get<UserSession[]>("/auth/sessions");

  if (!Array.isArray(data)) {
    throw new Error("Invalid response from API");
  }

  return data;
}

export async function revokeSession(sessionId: string): Promise<void> {
  await api.delete(`/auth/sessions/${sessionId}`);
}

export async function revokeOtherSessions(): Promise<number> {
  const { data } = await api.post<{ updated: number }>(
    "/auth/sessions/revoke-others",
  );

  return data.updated;
}

export function useSessions() {
  const query = useQuery({
    queryKey: sessionQueryKey,
    queryFn: getSessions,
    staleTime: 15_000,
    retry: 1,
  });

  return {
    sessions: query.data ?? [],
    isLoading: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export function useRevokeSession() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: revokeSession,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: sessionQueryKey });
    },
  });
}

export function useRevokeOtherSessions() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: revokeOtherSessions,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: sessionQueryKey });
    },
  });
}
