import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "../../lib/api";

export interface TransferTemplate {
  id: string;
  name: string;
  fromWalletId: string;
  fromWalletName: string;
  toWalletId: string;
  toWalletName: string;
  currency: "IDR" | "USD";
  amount: string | null;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTransferTemplateInput {
  name: string;
  fromWalletId: string;
  toWalletId: string;
  amount?: string;
  description?: string;
}

export const transferTemplateQueryKeys = {
  all: ["transfer-templates"] as const,
};

export async function getTransferTemplates(): Promise<TransferTemplate[]> {
  const { data } = await api.get<TransferTemplate[]>(
    "/transfer-templates",
  );

  if (!Array.isArray(data)) {
    throw new Error("Invalid response from API");
  }

  return data;
}

export async function createTransferTemplate(
  input: CreateTransferTemplateInput,
): Promise<TransferTemplate> {
  const { data } = await api.post<TransferTemplate>(
    "/transfer-templates",
    input,
  );

  return data;
}

export async function deleteTransferTemplate(
  templateId: string,
): Promise<void> {
  await api.delete(`/transfer-templates/${templateId}`);
}

export function useTransferTemplates() {
  const query = useQuery({
    queryKey: transferTemplateQueryKeys.all,
    queryFn: getTransferTemplates,
    staleTime: 15_000,
    retry: 1,
  });

  return {
    templates: query.data ?? [],
    isLoading: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export function useCreateTransferTemplate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createTransferTemplate,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: transferTemplateQueryKeys.all,
      });
    },
  });
}

export function useDeleteTransferTemplate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteTransferTemplate,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: transferTemplateQueryKeys.all,
      });
    },
  });
}
