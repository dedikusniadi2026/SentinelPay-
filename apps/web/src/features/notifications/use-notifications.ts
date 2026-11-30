import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getNotificationPreferences,
  getNotifications,
  getUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
  updateNotificationPreferences,
} from "./notifications-api";
import type { NotificationPreferences } from "../../types/notification";

export const notificationQueryKeys = {
  all: ["notifications"] as const,
  list: () => [...notificationQueryKeys.all, "list"] as const,
  unread: () => [...notificationQueryKeys.all, "unread"] as const,
  preferences: () =>
    [...notificationQueryKeys.all, "preferences"] as const,
};

export function useNotifications() {
  const query = useQuery({
    queryKey: notificationQueryKeys.list(),
    queryFn: getNotifications,
    staleTime: 15_000,
    retry: 1,
    refetchOnWindowFocus: true,
  });

  return {
    notifications: query.data ?? [],
    isLoading: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export function useUnreadCount(enabled = true) {
  const query = useQuery({
    queryKey: notificationQueryKeys.unread(),
    queryFn: getUnreadCount,
    enabled,
    staleTime: 30_000,
    retry: 1,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  return {
    unreadCount: query.data ?? 0,
    isLoading: query.isPending,
  };
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: markNotificationRead,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: notificationQueryKeys.all,
      });
    },
  });
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: notificationQueryKeys.all,
      });
    },
  });
}

export function useNotificationPreferences() {
  const query = useQuery({
    queryKey: notificationQueryKeys.preferences(),
    queryFn: getNotificationPreferences,
    staleTime: 30_000,
    retry: 1,
  });

  return {
    preferences: query.data,
    isLoading: query.isPending,
    isError: query.isError,
    refetch: query.refetch,
  };
}

export function useUpdateNotificationPreferences() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateNotificationPreferences,
    onSuccess: (preferences: NotificationPreferences) => {
      queryClient.setQueryData(
        notificationQueryKeys.preferences(),
        preferences,
      );
    },
  });
}
