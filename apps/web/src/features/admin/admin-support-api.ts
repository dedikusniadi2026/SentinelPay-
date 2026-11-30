import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { api } from "../../lib/api";
import type {
  SupportTicketSummary,
  TicketPriority,
  TicketStatus,
} from "../support/support-api";

export interface AdminSupportTicketSummary extends SupportTicketSummary {
  customerEmail: string;
  assigneeEmail: string | null;
  messageCount: number;
}

export interface AdminSupportMessage {
  id: string;
  authorRole: "CUSTOMER" | "STAFF" | "SYSTEM";
  internal: boolean;
  body: string;
  createdAt: string;
  authorEmail: string | null;
}

export interface AdminSupportTicket extends AdminSupportTicketSummary {
  userId: string;
  description: string;
  messages: AdminSupportMessage[];
}

export interface SupportSummary {
  active: number;
  unassigned: number;
  highPriority: number;
  byStatus: Record<TicketStatus, number>;
}

export interface SupportAgent {
  id: string;
  email: string;
  role: string;
}

export interface AdminSupportQuery {
  status?: TicketStatus;
  priority?: TicketPriority;
  q?: string;
  page?: number;
}

export interface AdminSupportUpdateInput {
  status?: TicketStatus;
  priority?: TicketPriority;
  assignedTo?: string | null;
}

const adminSupportQueryKeys = {
  all: ["admin", "support"] as const,
  summary: () => [...adminSupportQueryKeys.all, "summary"] as const,
  tickets: (query: AdminSupportQuery) =>
    [...adminSupportQueryKeys.all, "tickets", query] as const,
  ticket: (ticketId: string) =>
    [...adminSupportQueryKeys.all, "ticket", ticketId] as const,
  agents: () => [...adminSupportQueryKeys.all, "agents"] as const,
};

export async function getAdminSupportSummary(): Promise<SupportSummary> {
  const { data } = await api.get<SupportSummary>("/admin/support/summary");

  return data;
}

export async function getAdminSupportTickets(
  query: AdminSupportQuery,
): Promise<{
  items: AdminSupportTicketSummary[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}> {
  const { data } = await api.get("/admin/support/tickets", {
    params: { ...query, pageSize: 25 },
  });

  return data;
}

export async function getAdminSupportTicket(
  ticketId: string,
): Promise<AdminSupportTicket> {
  const { data } = await api.get<AdminSupportTicket>(
    `/admin/support/tickets/${ticketId}`,
  );

  return data;
}

export async function getSupportAgents(): Promise<SupportAgent[]> {
  const { data } = await api.get<SupportAgent[]>("/admin/support/agents");

  return Array.isArray(data) ? data : [];
}

export async function updateAdminSupportTicket(
  ticketId: string,
  input: AdminSupportUpdateInput,
): Promise<AdminSupportTicket> {
  const { data } = await api.patch<AdminSupportTicket>(
    `/admin/support/tickets/${ticketId}`,
    input,
  );

  return data;
}

export async function replyAdminSupportTicket(
  ticketId: string,
  body: string,
  internal: boolean,
): Promise<AdminSupportTicket> {
  const { data } = await api.post<AdminSupportTicket>(
    `/admin/support/tickets/${ticketId}/messages`,
    { body, internal },
  );

  return data;
}

export function useAdminSupportSummary() {
  const query = useQuery({
    queryKey: adminSupportQueryKeys.summary(),
    queryFn: getAdminSupportSummary,
    staleTime: 15_000,
    retry: 1,
  });

  return {
    summary: query.data,
    isLoading: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export function useAdminSupportTickets(queryInput: AdminSupportQuery) {
  const query = useQuery({
    queryKey: adminSupportQueryKeys.tickets(queryInput),
    queryFn: () => getAdminSupportTickets(queryInput),
    staleTime: 10_000,
    retry: 1,
    placeholderData: keepPreviousData,
  });

  return {
    tickets: query.data?.items ?? [],
    page: query.data?.page ?? 1,
    totalPages: query.data?.totalPages ?? 1,
    total: query.data?.total ?? 0,
    isLoading: query.isPending,
    isFetching: query.isFetching,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export function useAdminSupportTicket(ticketId: string | undefined) {
  const query = useQuery({
    queryKey: adminSupportQueryKeys.ticket(ticketId ?? "missing"),
    queryFn: () => getAdminSupportTicket(ticketId as string),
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

export function useSupportAgents() {
  const query = useQuery({
    queryKey: adminSupportQueryKeys.agents(),
    queryFn: getSupportAgents,
    staleTime: 60_000,
    retry: 1,
  });

  return {
    agents: query.data ?? [],
    isLoading: query.isPending,
  };
}

export function useUpdateAdminSupportTicket(ticketId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: AdminSupportUpdateInput) =>
      updateAdminSupportTicket(ticketId as string, input),
    onSuccess: (ticket) => {
      queryClient.setQueryData(
        adminSupportQueryKeys.ticket(ticket.id),
        ticket,
      );
      void queryClient.invalidateQueries({
        queryKey: [...adminSupportQueryKeys.all, "tickets"],
      });
      void queryClient.invalidateQueries({
        queryKey: adminSupportQueryKeys.summary(),
      });
    },
  });
}

export function useReplyAdminSupportTicket(ticketId: string | undefined) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      body,
      internal,
    }: {
      body: string;
      internal: boolean;
    }) => replyAdminSupportTicket(ticketId as string, body, internal),
    onSuccess: (ticket) => {
      queryClient.setQueryData(
        adminSupportQueryKeys.ticket(ticket.id),
        ticket,
      );
      void queryClient.invalidateQueries({
        queryKey: [...adminSupportQueryKeys.all, "tickets"],
      });
    },
  });
}
