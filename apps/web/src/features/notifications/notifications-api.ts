import { api } from "../../lib/api";
import type {
  AppNotification,
  NotificationListResponse,
  NotificationPreferences,
  UnreadCountResponse,
} from "../../types/notification";

export async function getNotifications(): Promise<NotificationListResponse> {
  const { data } = await api.get<NotificationListResponse>("/notifications");

  if (!Array.isArray(data)) {
    throw new Error("Invalid response from API");
  }

  return data;
}

export async function getUnreadCount(): Promise<number> {
  const { data } = await api.get<UnreadCountResponse>(
    "/notifications/unread-count",
  );

  return typeof data.count === "number" ? data.count : 0;
}

export async function markNotificationRead(
  notificationId: string,
): Promise<AppNotification> {
  const { data } = await api.patch<AppNotification>(
    `/notifications/${notificationId}/read`,
  );

  return data;
}

export async function markAllNotificationsRead(): Promise<number> {
  const { data } = await api.post<{ updated: number }>(
    "/notifications/read-all",
  );

  return data.updated;
}

export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  const { data } = await api.get<NotificationPreferences>(
    "/notifications/preferences",
  );

  return data;
}

export async function updateNotificationPreferences(
  input: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
  const { data } = await api.patch<NotificationPreferences>(
    "/notifications/preferences",
    input,
  );

  return data;
}
