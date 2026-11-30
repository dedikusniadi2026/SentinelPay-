import { api } from "../../lib/api";
import { clearCsrfToken, refreshCsrfToken } from "../../lib/csrf";
import type {
  AuthCredentials,
  AuthMeResponse,
  AuthUser,
} from "../../types/auth";

export async function register(
  credentials: AuthCredentials,
): Promise<void> {
  await api.post("/auth/register", credentials);
}

export type LoginOutcome =
  | { mfaRequired: true }
  | { mfaRequired: false; user: AuthUser };

export async function login(
  credentials: AuthCredentials,
): Promise<LoginOutcome> {
  const { data } = await api.post<{ mfaRequired?: boolean }>(
    "/auth/login",
    credentials,
  );

  // Backend merotasi CSRF token setelah login.
  await refreshCsrfToken();

  if (data.mfaRequired) {
    return { mfaRequired: true };
  }

  return { mfaRequired: false, user: await getCurrentUser() };
}

export async function verifyMfaCode(code: string): Promise<AuthUser> {
  await api.post("/auth/mfa/verify", { code });
  await refreshCsrfToken();

  return getCurrentUser();
}

export async function getCurrentUser(): Promise<AuthUser> {
  const { data } = await api.get<AuthMeResponse>("/auth/me");

  return data.user;
}

export async function logout(): Promise<void> {
  await api.post("/auth/logout");
  clearCsrfToken();
}

export interface PasswordResetRequest {
  message: string;
  resetToken?: string;
}

export async function requestPasswordReset(
  email: string,
): Promise<PasswordResetRequest> {
  const { data } = await api.post<PasswordResetRequest>(
    "/auth/forgot-password",
    { email },
  );

  return data;
}

export async function resetPassword(
  token: string,
  password: string,
): Promise<void> {
  await api.post("/auth/reset-password", { token, password });
}

export async function verifyEmail(token: string): Promise<void> {
  await api.post("/auth/verify-email", { token });
}

export interface EmailVerificationRequest {
  message?: string;
  alreadyVerified?: boolean;
  verificationToken?: string;
}

export async function requestEmailVerification(): Promise<EmailVerificationRequest> {
  const { data } = await api.post<EmailVerificationRequest>(
    "/auth/email-verification",
  );

  return data;
}
