export type AppNotificationType =
  | "WELCOME"
  | "TRANSFER"
  | "DEPOSIT"
  | "WITHDRAWAL"
  | "SECURITY"
  | "LOGIN"
  | "SYSTEM"
  | "SUPPORT"
  | "REFUND";

export interface AppNotification {
  id: string;
  type: AppNotificationType;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export type NotificationListResponse = AppNotification[];

export interface NotificationPreferences {
  transferInApp: boolean;
  securityInApp: boolean;
  loginAlerts: boolean;
}

export interface UnreadCountResponse {
  count: number;
}
