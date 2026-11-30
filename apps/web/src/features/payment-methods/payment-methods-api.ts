import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "../../lib/api";

export type PaymentMethodKind = "BANK_ACCOUNT" | "CARD";
export type PaymentMethodCurrency = "IDR" | "USD";

export interface PaymentMethod {
  id: string;
  kind: PaymentMethodKind;
  label: string;
  institution: string;
  accountLast4: string;
  currency: PaymentMethodCurrency;
  status: "ACTIVE" | "REMOVED";
  isFavorite: boolean;
  createdAt: string;
}

export interface CreatePaymentMethodInput {
  kind: PaymentMethodKind;
  label: string;
  institution: string;
  accountLast4: string;
  currency: PaymentMethodCurrency;
}

export const paymentMethodQueryKeys = {
  all: ["payment-methods"] as const,
  list: () => [...paymentMethodQueryKeys.all, "list"] as const,
};

export async function getPaymentMethods(): Promise<PaymentMethod[]> {
  const { data } = await api.get<PaymentMethod[]>("/payment-methods");

  if (!Array.isArray(data)) {
    throw new Error("Invalid response from API");
  }

  return data;
}

export async function createPaymentMethod(
  input: CreatePaymentMethodInput,
): Promise<PaymentMethod> {
  const { data } = await api.post<PaymentMethod>(
    "/payment-methods",
    input,
  );

  return data;
}

export async function removePaymentMethod(
  methodId: string,
): Promise<void> {
  await api.delete(`/payment-methods/${methodId}`);
}

export async function setPaymentMethodFavorite(
  methodId: string,
  favorite: boolean,
): Promise<PaymentMethod> {
  const { data } = await api.patch<PaymentMethod>(
    `/payment-methods/${methodId}/favorite`,
    { favorite },
  );

  return data;
}

export function usePaymentMethods() {
  const result = useQuery({
    queryKey: paymentMethodQueryKeys.list(),
    queryFn: getPaymentMethods,
    staleTime: 15_000,
    retry: 1,
  });

  return {
    methods: result.data ?? [],
    isLoading: result.isPending,
    isError: result.isError,
    refetch: result.refetch,
  };
}

export function useCreatePaymentMethod() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createPaymentMethod,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: paymentMethodQueryKeys.all,
      });
    },
  });
}

export function useRemovePaymentMethod() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: removePaymentMethod,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: paymentMethodQueryKeys.all,
      });
    },
  });
}

export function useSetPaymentMethodFavorite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { methodId: string; favorite: boolean }) =>
      setPaymentMethodFavorite(input.methodId, input.favorite),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: paymentMethodQueryKeys.all,
      });
    },
  });
}
