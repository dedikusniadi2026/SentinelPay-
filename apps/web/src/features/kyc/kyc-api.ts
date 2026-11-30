import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "../../lib/api";

export type KycStatus =
  | "NOT_STARTED"
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "EXPIRED";

export type KycDocumentType =
  | "NATIONAL_ID"
  | "PASSPORT"
  | "DRIVERS_LICENSE";

export interface KycProfile {
  userId: string;
  status: KycStatus;
  legalName: string | null;
  dateOfBirth: string | null;
  country: string | null;
  documentType: KycDocumentType | null;
  documentLast4: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
}

export interface SubmitKycInput {
  legalName: string;
  dateOfBirth: string;
  country: string;
  documentType: KycDocumentType;
  documentLast4: string;
}

export const kycQueryKey = ["kyc", "me"] as const;

export async function getKyc(): Promise<KycProfile> {
  const { data } = await api.get<KycProfile>("/kyc");

  return data;
}

export async function submitKyc(
  input: SubmitKycInput,
): Promise<KycProfile> {
  const { data } = await api.post<KycProfile>("/kyc", input);

  return data;
}

export function useKyc() {
  const query = useQuery({
    queryKey: kycQueryKey,
    queryFn: getKyc,
    staleTime: 30_000,
    retry: 1,
  });

  return {
    profile: query.data,
    isLoading: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export function useSubmitKyc() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: submitKyc,
    onSuccess: (profile) => {
      queryClient.setQueryData(kycQueryKey, profile);
    },
  });
}
