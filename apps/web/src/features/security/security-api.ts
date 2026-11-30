import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "../../lib/api";

export interface SecurityEvent {
  id: string;
  eventType: string;
  ipAddress: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface SecurityEventPage {
  items: SecurityEvent[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface SecurityOverview {
  email: string;
  mfaEnabled: boolean;
  transactionPinSet: boolean;
  recoveryCodesRemaining: number;
  activeDevices: number;
  stepUpMaxAgeSeconds: number;
}

export interface MfaSetupStart {
  secret: string;
  otpauthUri: string;
}

export interface TrustedDevice {
  id: string;
  label: string | null;
  userAgent: string | null;
  ipAddress: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  revokedAt: string | null;
  current: boolean;
}

export const securityEventsQueryKey = (page: number) =>
  ["security", "events", page] as const;

export const securityOverviewQueryKey = ["security", "overview"] as const;
export const securityDevicesQueryKey = ["security", "devices"] as const;

export async function getSecurityEvents(
  page: number,
): Promise<SecurityEventPage> {
  const { data } = await api.get<SecurityEventPage>(
    "/auth/security-events",
    { params: { page, pageSize: 25 } },
  );

  if (!Array.isArray(data.items)) {
    throw new Error("Invalid response from API");
  }

  return data;
}

export function useSecurityEvents(page: number) {
  const query = useQuery({
    queryKey: securityEventsQueryKey(page),
    queryFn: () => getSecurityEvents(page),
    staleTime: 15_000,
    retry: 1,
  });

  return {
    history: query.data,
    isLoading: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export async function getSecurityOverview(): Promise<SecurityOverview> {
  const { data } = await api.get<SecurityOverview>("/auth/security");
  return data;
}

export function useSecurityOverview() {
  const query = useQuery({
    queryKey: securityOverviewQueryKey,
    queryFn: getSecurityOverview,
    staleTime: 30_000,
    retry: 1,
  });

  return {
    overview: query.data,
    isLoading: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export async function startMfaSetup(password: string): Promise<MfaSetupStart> {
  const { data } = await api.post<MfaSetupStart>("/auth/mfa/setup", {
    password,
  });

  return data;
}

export async function confirmMfaSetup(code: string): Promise<string[]> {
  const { data } = await api.post<{ recoveryCodes: string[] }>(
    "/auth/mfa/setup/confirm",
    { code },
  );

  return data.recoveryCodes;
}

export async function disableMfa(
  password: string,
  code: string,
): Promise<void> {
  await api.post("/auth/mfa/disable", { password, code });
}

export async function regenerateRecoveryCodes(
  password: string,
): Promise<string[]> {
  const { data } = await api.post<{ recoveryCodes: string[] }>(
    "/auth/mfa/recovery-codes",
    { password },
  );

  return data.recoveryCodes;
}

export async function setTransactionPin(
  password: string,
  pin: string,
): Promise<void> {
  await api.post("/auth/transaction-pin", { password, pin });
}

export async function removeTransactionPin(password: string): Promise<void> {
  await api.delete("/auth/transaction-pin", { data: { password } });
}

export async function getDevices(): Promise<TrustedDevice[]> {
  const { data } = await api.get<TrustedDevice[]>("/auth/devices");

  if (!Array.isArray(data)) {
    throw new Error("Invalid response from API");
  }

  return data;
}

export function useDevices() {
  const query = useQuery({
    queryKey: securityDevicesQueryKey,
    queryFn: getDevices,
    staleTime: 15_000,
    retry: 1,
  });

  return {
    devices: query.data ?? [],
    isLoading: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export async function revokeDevice(deviceId: string): Promise<void> {
  await api.delete(`/auth/devices/${deviceId}`);
}

export function useSecurityMutations() {
  const queryClient = useQueryClient();

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ["security"] });
    void queryClient.invalidateQueries({ queryKey: ["auth"] });
  }

  return {
    startMfa: useMutation({ mutationFn: startMfaSetup }),
    confirmMfa: useMutation({
      mutationFn: confirmMfaSetup,
      onSuccess: invalidate,
    }),
    disableMfa: useMutation({
      mutationFn: (input: { password: string; code: string }) =>
        disableMfa(input.password, input.code),
      onSuccess: invalidate,
    }),
    regenerateCodes: useMutation({
      mutationFn: regenerateRecoveryCodes,
      onSuccess: invalidate,
    }),
    setPin: useMutation({
      mutationFn: (input: { password: string; pin: string }) =>
        setTransactionPin(input.password, input.pin),
      onSuccess: invalidate,
    }),
    removePin: useMutation({
      mutationFn: removeTransactionPin,
      onSuccess: invalidate,
    }),
    revokeDevice: useMutation({
      mutationFn: revokeDevice,
      onSuccess: invalidate,
    }),
  };
}
