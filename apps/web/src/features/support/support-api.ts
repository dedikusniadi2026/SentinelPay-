import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "../../lib/api";

export type TicketCategory =
  | "GENERAL"
  | "TRANSACTION"
  | "ACCOUNT"
  | "PAYMENT"
  | "SECURITY"
  | "COMPLAINT";

export type TicketPriority = "LOW" | "NORMAL" | "HIGH" | "URGENT";

export type TicketStatus =
  | "OPEN"
  | "IN_PROGRESS"
  | "WAITING_CUSTOMER"
  | "RESOLVED"
  | "CLOSED";

export interface SupportTicketSummary {
  id: string;
  reference: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  subject: string;
  preview?: string;
  messageCount?: number;
  assignedTo: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupportMessage {
  id: string;
  authorRole: "CUSTOMER" | "STAFF" | "SYSTEM";
  body: string;
  createdAt: string;
}

export interface SupportTicket extends SupportTicketSummary {
  description: string;
  messages: SupportMessage[];
}

export interface SupportTicketPage {
  items: SupportTicketSummary[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export const supportQueryKeys = {
  all: ["support"] as const,
  list: (status: TicketStatus | undefined) =>
    [...supportQueryKeys.all, "list", status ?? "ALL"] as const,
  ticket: (ticketId: string) =>
    [...supportQueryKeys.all, "ticket", ticketId] as const,
};

export async function getSupportTickets(
  status?: TicketStatus,
): Promise<SupportTicketPage> {
  const { data } = await api.get<SupportTicketPage>("/support/tickets", {
    params: { status, pageSize: 50 },
  });

  if (!Array.isArray(data.items)) {
    throw new Error("Invalid response from API");
  }

  return data;
}

export async function getSupportTicket(
  ticketId: string,
): Promise<SupportTicket> {
  const { data } = await api.get<SupportTicket>(
    `/support/tickets/${ticketId}`,
  );

  return data;
}

export interface CreateSupportTicketInput {
  category: TicketCategory;
  priority?: TicketPriority;
  subject: string;
  description: string;
}

export async function createSupportTicket(
  input: CreateSupportTicketInput,
): Promise<SupportTicket> {
  const { data } = await api.post<SupportTicket>("/support/tickets", input);

  return data;
}

export async function replySupportTicket(
  ticketId: string,
  body: string,
): Promise<SupportTicket> {
  const { data } = await api.post<SupportTicket>(
    `/support/tickets/${ticketId}/messages`,
    { body },
  );

  return data;
}

export async function closeSupportTicket(
  ticketId: string,
): Promise<SupportTicket> {
  const { data } = await api.post<SupportTicket>(
    `/support/tickets/${ticketId}/close`,
  );

  return data;
}

export function useSupportTickets(status?: TicketStatus) {
  const query = useQuery({
    queryKey: supportQueryKeys.list(status),
    queryFn: () => getSupportTickets(status),
    staleTime: 15_000,
    retry: 1,
  });

  return {
    tickets: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    isLoading: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export function useSupportTicket(ticketId: string | undefined) {
  const query = useQuery({
    queryKey: supportQueryKeys.ticket(ticketId ?? "missing"),
    queryFn: () => getSupportTicket(ticketId as string),
    enabled: Boolean(ticketId),
    staleTime: 10_000,
    retry: 1,
  });

  return {
    ticket: query.data,
    isLoading: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export function useCreateSupportTicket() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createSupportTicket,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: supportQueryKeys.all });
    },
  });
}

export function useReplySupportTicket(ticketId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: string) =>
      replySupportTicket(ticketId as string, body),
    onSuccess: (ticket) => {
      queryClient.setQueryData(supportQueryKeys.ticket(ticket.id), ticket);
      void queryClient.invalidateQueries({
        queryKey: [...supportQueryKeys.all, "list"],
      });
    },
  });
}

export function useCloseSupportTicket(ticketId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => closeSupportTicket(ticketId as string),
    onSuccess: (ticket) => {
      queryClient.setQueryData(supportQueryKeys.ticket(ticket.id), ticket);
      void queryClient.invalidateQueries({
        queryKey: [...supportQueryKeys.all, "list"],
      });
    },
  });
}
