import "express-session";

declare module "express-session" {
  interface SessionData {
    userId?: string;
    userSessionId?: string;
    csrfToken?: string;
    authSessionCreatedAt?: number;
    pendingMfaUserId?: string;
    pendingMfaCreatedAt?: number;
    stepUpVerifiedAt?: number;
    deviceId?: string;
  }
}
