import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as argon2 from "argon2";
import { randomBytes, randomUUID } from "node:crypto";

import { DatabaseService } from "../common/database/database.service.js";
import { MailService } from "../mail/mail.service.js";
import { NotificationsService } from "../notifications/notifications.service.js";
import { SecurityService } from "../security/security.service.js";
import { decryptSecret, encryptSecret } from "./mfa-crypto.js";
import {
  buildOtpauthUri,
  generateTotpSecret,
  verifyTotp,
} from "./totp.js";
import type { RegisterDto } from "./dto/register.dto.js";
import type { UpdateProfileDto } from "./dto/update-profile.dto.js";
import type { UserRole, UserStatus } from "./authenticated-user.js";

export interface PublicUser {
  id: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  email_verified_at: Date | null;
  created_at: Date;
}

interface UserRow extends PublicUser {
  password_hash?: string;
  mfa_secret_encrypted?: string | null;
  mfa_enabled_at?: Date | null;
  transaction_pin_hash?: string | null;
  failed_login_count?: number;
  locked_until?: Date | null;
}

export interface CredentialResult {
  user: PublicUser;
  mfaRequired: boolean;
}

const ARGON_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

const PASSWORD_RESET_TTL_MINUTES = 30;
const EMAIL_VERIFICATION_TTL_HOURS = 24;
const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MINUTES = 15;
const MFA_RECOVERY_CODE_COUNT = 8;
const STEP_UP_MAX_AGE_MS = 5 * 60_000;

function normalizePin(pin: string): string {
  return pin.replace(/\s/g, "");
}

function generateRecoveryCode(): string {
  const raw = randomBytes(5).toString("hex").toUpperCase();
  return `${raw.slice(0, 5)}-${raw.slice(5)}`;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

@Injectable()
export class AuthService {
  private readonly exposeDebugTokens: boolean;
  private readonly mfaEncryptionSecret: string;

  constructor(
    private readonly db: DatabaseService,
    private readonly security: SecurityService,
    private readonly notifications: NotificationsService,
    private readonly mail: MailService,
    config: ConfigService,
  ) {
    this.exposeDebugTokens =
      config.get<string>("NODE_ENV") !== "production" &&
      config.get<string>("AUTH_DEBUG_TOKENS") === "true";

    this.mfaEncryptionSecret =
      config.get<string>("MFA_ENCRYPTION_KEY") ??
      config.getOrThrow<string>("SESSION_SECRET");

    if (Buffer.byteLength(this.mfaEncryptionSecret) < 32) {
      throw new Error(
        "MFA_ENCRYPTION_KEY (or SESSION_SECRET fallback) must contain at least 32 bytes",
      );
    }
  }

  stepUpMaxAgeMs(): number {
    return STEP_UP_MAX_AGE_MS;
  }

  private debugToken(token: string): string | undefined {
    return this.exposeDebugTokens ? token : undefined;
  }

  async register(dto: RegisterDto) {
    const email = dto.email.trim().toLowerCase();

    const passwordHash = await argon2.hash(dto.password, ARGON_OPTIONS);
    const verificationToken = randomBytes(32).toString("hex");

    try {
      const user = await this.db.transaction(async (client) => {
        const result = await client.query<UserRow>(
          `INSERT INTO users (id, email, password_hash)
           VALUES ($1, $2, $3)
           RETURNING
             id,
             email,
             role,
             status,
             email_verified_at,
             created_at`,
          [randomUUID(), email, passwordHash],
        );

        const created = result.rows[0];

        await client.query(
          `INSERT INTO notifications (user_id, type, title, body)
           VALUES ($1, 'WELCOME', $2, $3)`,
          [
            created.id,
            "Welcome to SentinelPay",
            "Your account is ready. Create a wallet to start moving funds securely.",
          ],
        );

        await client.query(
          `INSERT INTO notification_preferences (user_id)
           VALUES ($1)
           ON CONFLICT (user_id) DO NOTHING`,
          [created.id],
        );

        await client.query(
          `INSERT INTO email_verification_tokens (
             user_id, token_hash, expires_at
           )
           VALUES (
             $1,
             $2,
             NOW() + ($3 || ' hours')::INTERVAL
           )`,
          [
            created.id,
            this.security.hashToken(verificationToken),
            EMAIL_VERIFICATION_TTL_HOURS,
          ],
        );

        return created;
      });

      await this.mail.sendEmailVerification(email, verificationToken);

      return {
        ...user,
        verificationToken: this.debugToken(verificationToken),
      };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          "Unable to register with this email",
        );
      }

      throw error;
    }
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
    currentSessionDbId?: string,
  ): Promise<PublicUser> {
    const currentResult = await this.db.query<UserRow>(
      `SELECT id, email, password_hash, role, status,
              email_verified_at, created_at
       FROM users
       WHERE id = $1
       LIMIT 1`,
      [userId],
    );

    const current = currentResult.rows[0];

    if (!current) {
      throw new UnauthorizedException("Authentication required");
    }

    const email = dto.email?.trim().toLowerCase() ?? current.email;
    const emailChanged = email !== current.email.trim().toLowerCase();

    let passwordHash: string | null = null;

    if (dto.newPassword || emailChanged) {
      if (!dto.currentPassword) {
        throw new UnauthorizedException(
          "Current password is required",
        );
      }

      const valid = await argon2.verify(
        current.password_hash ?? "",
        dto.currentPassword,
      );

      if (!valid) {
        throw new UnauthorizedException(
          "Current password is incorrect",
        );
      }

      if (dto.newPassword) {
        passwordHash = await argon2.hash(dto.newPassword, ARGON_OPTIONS);
      }
    }

    const verificationToken = emailChanged
      ? randomBytes(32).toString("hex")
      : null;

    try {
      const result = await this.db.transaction(async (client) => {
        const updated = await client.query<UserRow>(
          `UPDATE users
           SET
             email = $1,
             password_hash = COALESCE($2, password_hash),
             email_verified_at = CASE
               WHEN $4 THEN NULL
               ELSE email_verified_at
             END,
             updated_at = NOW()
           WHERE id = $3
           RETURNING
             id,
             email,
             role,
             status,
             email_verified_at,
             created_at`,
          [email, passwordHash, userId, emailChanged],
        );

        if (emailChanged) {
          await client.query(
            `INSERT INTO email_verification_tokens (
               user_id, token_hash, expires_at
             )
             VALUES (
               $1,
               $2,
               NOW() + ($3 || ' hours')::INTERVAL
             )`,
            [
              userId,
              this.security.hashToken(verificationToken ?? ""),
              EMAIL_VERIFICATION_TTL_HOURS,
            ],
          );
        }

        return updated;
      });

      if (passwordHash || emailChanged) {
        await this.security.revokeAllSessions(
          userId,
          currentSessionDbId,
        );
      }

      if (passwordHash) {
        await this.security.recordEvent({
          userId,
          eventType: "PASSWORD_CHANGED",
        });
        await this.notifications.notify(
          userId,
          "SECURITY",
          "Password changed",
          "Your password was changed. Other sessions were signed out.",
        );
      }

      if (emailChanged) {
        await this.security.recordEvent({
          userId,
          identifier: email,
          eventType: "EMAIL_CHANGED",
          metadata: { previousEmail: current.email },
        });
        await this.notifications.notify(
          userId,
          "SECURITY",
          "Email address changed",
          `Your sign-in email is now ${email}. Verify the new address from the email we sent. If this was not you, reset your password and contact support.`,
        );

        if (verificationToken) {
          await this.mail.sendEmailVerification(
            email,
            verificationToken,
          );
          await this.mail.sendEmailChangedNotice(
            current.email,
            email,
          );
        }
      }

      return result.rows[0];
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          "This email address is already in use",
        );
      }

      throw error;
    }
  }

  async verifyCredentials(
    emailInput: string,
    password: string,
  ): Promise<CredentialResult> {
    const email = emailInput.trim().toLowerCase();

    const result = await this.db.query<UserRow>(
      `SELECT id, email, password_hash, role, status,
              email_verified_at, created_at, mfa_secret_encrypted,
              mfa_enabled_at, failed_login_count, locked_until
       FROM users
       WHERE email = $1
       LIMIT 1`,
      [email],
    );

    const user = result.rows[0];

    if (!user) {
      throw new UnauthorizedException("Invalid email or password");
    }

    if (user.locked_until && user.locked_until.getTime() > Date.now()) {
      throw new ForbiddenException(
        "Account is temporarily locked after repeated failed sign-ins",
      );
    }

    const valid = await argon2.verify(
      user.password_hash ?? "",
      password,
    );

    if (!valid) {
      const failedCount = (user.failed_login_count ?? 0) + 1;
      const lockUntil =
        failedCount >= MAX_FAILED_LOGINS
          ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000)
          : null;

      await this.db.query(
        `UPDATE users
         SET failed_login_count = $1,
             last_failed_login_at = NOW(),
             locked_until = COALESCE($2, locked_until)
         WHERE id = $3`,
        [lockUntil ? 0 : failedCount, lockUntil, user.id],
      );

      if (lockUntil) {
        await this.security.recordEvent({
          userId: user.id,
          identifier: email,
          eventType: "ACCOUNT_LOCKED",
          metadata: { failedAttempts: MAX_FAILED_LOGINS },
        });
        await this.notifications.notify(
          user.id,
          "SECURITY",
          "Account temporarily locked",
          `After ${MAX_FAILED_LOGINS} failed sign-in attempts the account is locked for ${LOCKOUT_MINUTES} minutes.`,
        );
      }

      throw new UnauthorizedException("Invalid email or password");
    }

    if (user.status !== "ACTIVE") {
      throw new ForbiddenException("Account is suspended or closed");
    }

    if ((user.failed_login_count ?? 0) > 0 || user.locked_until) {
      await this.db.query(
        `UPDATE users
         SET failed_login_count = 0, locked_until = NULL
         WHERE id = $1`,
        [user.id],
      );
    }

    const publicUser: PublicUser = {
      id: user.id,
      email: user.email,
      role: user.role,
      status: user.status,
      email_verified_at: user.email_verified_at,
      created_at: user.created_at,
    };

    return {
      user: publicUser,
      mfaRequired: Boolean(
        user.mfa_enabled_at && user.mfa_secret_encrypted,
      ),
    };
  }

  async touchLastLogin(userId: string): Promise<void> {
    await this.db.query(
      `UPDATE users SET last_login_at = NOW() WHERE id = $1`,
      [userId],
    );
  }

  private async assertPassword(
    userId: string,
    password: string,
  ): Promise<UserRow> {
    const result = await this.db.query<UserRow>(
      `SELECT id, email, password_hash, role, status,
              email_verified_at, created_at, mfa_secret_encrypted,
              mfa_enabled_at, transaction_pin_hash
       FROM users
       WHERE id = $1
       LIMIT 1`,
      [userId],
    );

    const user = result.rows[0];

    if (!user) {
      throw new UnauthorizedException("Authentication required");
    }

    const valid = await argon2.verify(
      user.password_hash ?? "",
      password,
    );

    if (!valid) {
      throw new UnauthorizedException("Current password is incorrect");
    }

    return user;
  }

  private async loadMfaSecret(
    userId: string,
  ): Promise<{ secret: string; enabled: boolean }> {
    const result = await this.db.query<{
      mfa_secret_encrypted: string | null;
      mfa_enabled_at: Date | null;
    }>(
      `SELECT mfa_secret_encrypted, mfa_enabled_at
       FROM users
       WHERE id = $1
       LIMIT 1`,
      [userId],
    );

    const row = result.rows[0];

    if (!row) {
      throw new UnauthorizedException("Authentication required");
    }

    return {
      secret: row.mfa_secret_encrypted
        ? decryptSecret(row.mfa_secret_encrypted, this.mfaEncryptionSecret)
        : "",
      enabled: Boolean(row.mfa_enabled_at && row.mfa_secret_encrypted),
    };
  }

  private async issueRecoveryCodes(
    userId: string,
    replaceExisting: boolean,
  ): Promise<string[]> {
    const codes = Array.from(
      { length: MFA_RECOVERY_CODE_COUNT },
      () => generateRecoveryCode(),
    );

    await this.db.transaction(async (client) => {
      if (replaceExisting) {
        await client.query(
          `DELETE FROM mfa_recovery_codes WHERE user_id = $1`,
          [userId],
        );
      }

      for (const code of codes) {
        await client.query(
          `INSERT INTO mfa_recovery_codes (user_id, code_hash)
           VALUES ($1, $2)`,
          [userId, this.security.hashToken(code)],
        );
      }
    });

    return codes;
  }

  async securityOverview(userId: string) {
    const result = await this.db.query<{
      email: string;
      mfa_enabled_at: Date | null;
      transaction_pin_set_at: Date | null;
      recovery_codes_remaining: string;
      device_count: string;
    }>(
      `SELECT
         u.email,
         u.mfa_enabled_at,
         u.transaction_pin_set_at,
         (
           SELECT COUNT(*)::TEXT
           FROM mfa_recovery_codes c
           WHERE c.user_id = u.id AND c.used_at IS NULL
         ) AS recovery_codes_remaining,
         (
           SELECT COUNT(*)::TEXT
           FROM user_devices d
           WHERE d.user_id = u.id AND d.revoked_at IS NULL
         ) AS device_count
       FROM users u
       WHERE u.id = $1`,
      [userId],
    );

    const row = result.rows[0];

    if (!row) {
      throw new UnauthorizedException("Authentication required");
    }

    return {
      email: row.email,
      mfaEnabled: Boolean(row.mfa_enabled_at),
      transactionPinSet: Boolean(row.transaction_pin_set_at),
      recoveryCodesRemaining: Number(row.recovery_codes_remaining),
      activeDevices: Number(row.device_count),
      stepUpMaxAgeSeconds: Math.floor(STEP_UP_MAX_AGE_MS / 1000),
    };
  }

  async startMfaSetup(userId: string, password: string) {
    const user = await this.assertPassword(userId, password);
    const current = await this.loadMfaSecret(userId);

    if (current.enabled) {
      throw new ConflictException(
        "MFA is already enabled; disable it before setting up a new authenticator",
      );
    }

    const secret = generateTotpSecret();
    const encrypted = encryptSecret(secret, this.mfaEncryptionSecret);

    await this.db.query(
      `UPDATE users
       SET mfa_secret_encrypted = $1,
           mfa_enabled_at = NULL,
           updated_at = NOW()
       WHERE id = $2`,
      [encrypted, userId],
    );

    await this.security.recordEvent({
      userId,
      identifier: user.email,
      eventType: "MFA_SETUP_STARTED",
    });

    return {
      secret,
      otpauthUri: buildOtpauthUri(secret, user.email),
    };
  }

  async confirmMfaSetup(userId: string, code: string) {
    const current = await this.loadMfaSecret(userId);

    if (current.enabled) {
      throw new ConflictException("MFA is already enabled");
    }

    if (!current.secret || !verifyTotp(code, current.secret)) {
      throw new UnauthorizedException("Invalid authenticator code");
    }

    await this.db.query(
      `UPDATE users
       SET mfa_enabled_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [userId],
    );

    const recoveryCodes = await this.issueRecoveryCodes(userId, true);

    await this.security.recordEvent({
      userId,
      eventType: "MFA_ENABLED",
    });
    await this.notifications.notify(
      userId,
      "SECURITY",
      "Two-factor authentication enabled",
      "Store the recovery codes somewhere safe. Each code can be used once.",
    );

    return { recoveryCodes };
  }

  async disableMfa(
    userId: string,
    password: string,
    code: string,
  ) {
    const user = await this.assertPassword(userId, password);
    const current = await this.loadMfaSecret(userId);

    if (!current.enabled) {
      throw new BadRequestException("MFA is not enabled");
    }

    const valid =
      verifyTotp(code, current.secret) ||
      (await this.consumeRecoveryCode(userId, code));

    if (!valid) {
      throw new UnauthorizedException(
        "Invalid authenticator or recovery code",
      );
    }

    await this.db.query(
      `UPDATE users
       SET mfa_secret_encrypted = NULL,
           mfa_enabled_at = NULL,
           updated_at = NOW()
       WHERE id = $1`,
      [userId],
    );
    await this.db.query(
      `DELETE FROM mfa_recovery_codes WHERE user_id = $1`,
      [userId],
    );

    await this.security.recordEvent({
      userId,
      identifier: user.email,
      eventType: "MFA_DISABLED",
    });
    await this.notifications.notify(
      userId,
      "SECURITY",
      "Two-factor authentication disabled",
      "Sign-in now requires only your password.",
    );

    return { message: "MFA disabled" };
  }

  async regenerateRecoveryCodes(userId: string, password: string) {
    await this.assertPassword(userId, password);
    const current = await this.loadMfaSecret(userId);

    if (!current.enabled) {
      throw new BadRequestException("MFA is not enabled");
    }

    const recoveryCodes = await this.issueRecoveryCodes(userId, true);

    await this.security.recordEvent({
      userId,
      eventType: "MFA_RECOVERY_CODES_REGENERATED",
    });

    return { recoveryCodes };
  }

  private async consumeRecoveryCode(
    userId: string,
    code: string,
  ): Promise<boolean> {
    const normalized = code.trim().toUpperCase();
    const result = await this.db.query(
      `UPDATE mfa_recovery_codes
       SET used_at = NOW()
       WHERE user_id = $1
         AND code_hash = $2
         AND used_at IS NULL
       RETURNING id`,
      [userId, this.security.hashToken(normalized)],
    );

    return (result.rowCount ?? 0) > 0;
  }

  async verifyMfaChallenge(userId: string, code: string): Promise<void> {
    const current = await this.loadMfaSecret(userId);

    if (!current.enabled) {
      throw new BadRequestException("MFA is not enabled");
    }

    if (verifyTotp(code, current.secret)) {
      return;
    }

    if (await this.consumeRecoveryCode(userId, code)) {
      await this.security.recordEvent({
        userId,
        eventType: "MFA_RECOVERY_CODE_USED",
      });
      return;
    }

    throw new UnauthorizedException("Invalid authenticator code");
  }

  async setTransactionPin(
    userId: string,
    password: string,
    pin: string,
  ) {
    const normalized = normalizePin(pin);

    if (!/^\d{6}$/.test(normalized)) {
      throw new BadRequestException("Transaction PIN must be six digits");
    }

    await this.assertPassword(userId, password);
    const pinHash = await argon2.hash(normalized, ARGON_OPTIONS);

    await this.db.query(
      `UPDATE users
       SET transaction_pin_hash = $1,
           transaction_pin_set_at = NOW(),
           updated_at = NOW()
       WHERE id = $2`,
      [pinHash, userId],
    );

    await this.security.recordEvent({
      userId,
      eventType: "TRANSACTION_PIN_SET",
    });
    await this.notifications.notify(
      userId,
      "SECURITY",
      "Transaction PIN updated",
      "Sensitive money movements now require this PIN.",
    );

    return { message: "Transaction PIN set" };
  }

  async removeTransactionPin(userId: string, password: string) {
    await this.assertPassword(userId, password);

    await this.db.query(
      `UPDATE users
       SET transaction_pin_hash = NULL,
           transaction_pin_set_at = NULL,
           updated_at = NOW()
       WHERE id = $1`,
      [userId],
    );

    await this.security.recordEvent({
      userId,
      eventType: "TRANSACTION_PIN_REMOVED",
    });

    return { message: "Transaction PIN removed" };
  }

  async hasStepUpConfigured(userId: string): Promise<boolean> {
    const result = await this.db.query<{
      mfa_enabled_at: Date | null;
      transaction_pin_set_at: Date | null;
    }>(
      `SELECT mfa_enabled_at, transaction_pin_set_at
       FROM users
       WHERE id = $1
       LIMIT 1`,
      [userId],
    );

    const row = result.rows[0];
    return Boolean(row?.mfa_enabled_at || row?.transaction_pin_set_at);
  }

  async verifyStepUp(
    userId: string,
    method: "PIN" | "TOTP",
    credential: string,
  ): Promise<void> {
    const result = await this.db.query<{
      mfa_secret_encrypted: string | null;
      mfa_enabled_at: Date | null;
      transaction_pin_hash: string | null;
      transaction_pin_set_at: Date | null;
    }>(
      `SELECT mfa_secret_encrypted, mfa_enabled_at,
              transaction_pin_hash, transaction_pin_set_at
       FROM users
       WHERE id = $1
       LIMIT 1`,
      [userId],
    );

    const row = result.rows[0];

    if (!row) {
      throw new UnauthorizedException("Authentication required");
    }

    let valid = false;

    if (method === "TOTP" && row.mfa_enabled_at && row.mfa_secret_encrypted) {
      const secret = decryptSecret(
        row.mfa_secret_encrypted,
        this.mfaEncryptionSecret,
      );
      valid = verifyTotp(credential, secret);
    }

    if (
      method === "PIN" &&
      row.transaction_pin_hash &&
      row.transaction_pin_set_at
    ) {
      valid = await argon2.verify(
        row.transaction_pin_hash,
        normalizePin(credential),
      );
    }

    if (!valid) {
      await this.security.recordEvent({
        userId,
        eventType: "STEP_UP_FAILED",
        metadata: { method },
      });
      throw new UnauthorizedException("Step-up verification failed");
    }

    await this.security.recordEvent({
      userId,
      eventType: "STEP_UP_VERIFIED",
      metadata: { method },
    });
  }

  async findPublicUser(id: string): Promise<PublicUser | null> {
    const result = await this.db.query<UserRow>(
      `SELECT id, email, role, status, email_verified_at, created_at
       FROM users
       WHERE id = $1
       LIMIT 1`,
      [id],
    );

    return result.rows[0] ?? null;
  }

  async requestPasswordReset(emailInput: string) {
    const email = emailInput.trim().toLowerCase();
    const token = randomBytes(32).toString("hex");

    const result = await this.db.query<{ id: string }>(
      `SELECT id FROM users WHERE email = $1 LIMIT 1`,
      [email],
    );

    const user = result.rows[0];

    if (user) {
      await this.db.query(
        `INSERT INTO password_reset_tokens (
           user_id, token_hash, expires_at
         )
         VALUES (
           $1,
           $2,
           NOW() + ($3 || ' minutes')::INTERVAL
         )`,
        [
          user.id,
          this.security.hashToken(token),
          PASSWORD_RESET_TTL_MINUTES,
        ],
      );

      await this.security.recordEvent({
        userId: user.id,
        identifier: email,
        eventType: "PASSWORD_RESET_REQUESTED",
      });

      await this.notifications.notify(
        user.id,
        "SECURITY",
        "Password reset requested",
        "If this was not you, review your account security immediately.",
      );

      await this.mail.sendPasswordReset(email, token);
    }

    return {
      message:
        "If the email is registered, a password reset link has been sent.",
      resetToken: user ? this.debugToken(token) : undefined,
    };
  }

  async resetPassword(token: string, newPassword: string) {
    const passwordHash = await argon2.hash(
      newPassword,
      ARGON_OPTIONS,
    );

    const userId = await this.db.transaction(async (client) => {
      const tokenResult = await client.query<{
        id: string;
        user_id: string;
      }>(
        `SELECT id, user_id
         FROM password_reset_tokens
         WHERE token_hash = $1
           AND used_at IS NULL
           AND expires_at > NOW()
         LIMIT 1
         FOR UPDATE`,
        [this.security.hashToken(token)],
      );

      const resetToken = tokenResult.rows[0];

      if (!resetToken) {
        throw new BadRequestException(
          "Invalid or expired password reset token",
        );
      }

      await client.query(
        `UPDATE users
         SET password_hash = $1, updated_at = NOW()
         WHERE id = $2`,
        [passwordHash, resetToken.user_id],
      );

      await client.query(
        `UPDATE password_reset_tokens
         SET used_at = NOW()
         WHERE id = $1`,
        [resetToken.id],
      );

      return resetToken.user_id;
    });

    await this.security.revokeAllSessions(userId);
    await this.security.recordEvent({
      userId,
      eventType: "PASSWORD_RESET_COMPLETED",
    });
    await this.notifications.notify(
      userId,
      "SECURITY",
      "Password reset completed",
      "All active sessions were signed out after the password reset.",
    );

    return { message: "Password has been reset" };
  }

  async requestEmailVerification(userId: string) {
    const user = await this.findPublicUser(userId);

    if (!user) {
      throw new UnauthorizedException("Authentication required");
    }

    if (user.email_verified_at) {
      return { alreadyVerified: true };
    }

    const token = randomBytes(32).toString("hex");

    await this.db.query(
      `INSERT INTO email_verification_tokens (
         user_id, token_hash, expires_at
       )
       VALUES (
         $1,
         $2,
         NOW() + ($3 || ' hours')::INTERVAL
       )`,
      [
        userId,
        this.security.hashToken(token),
        EMAIL_VERIFICATION_TTL_HOURS,
      ],
    );

    await this.security.recordEvent({
      userId,
      identifier: user.email,
      eventType: "EMAIL_VERIFICATION_REQUESTED",
    });

    await this.mail.sendEmailVerification(user.email, token);

    return {
      message: "Verification email queued",
      verificationToken: this.debugToken(token),
    };
  }

  async verifyEmail(token: string) {
    const userId = await this.db.transaction(async (client) => {
      const tokenResult = await client.query<{
        id: string;
        user_id: string;
      }>(
        `SELECT id, user_id
         FROM email_verification_tokens
         WHERE token_hash = $1
           AND used_at IS NULL
           AND expires_at > NOW()
         LIMIT 1
         FOR UPDATE`,
        [this.security.hashToken(token)],
      );

      const verification = tokenResult.rows[0];

      if (!verification) {
        throw new BadRequestException(
          "Invalid or expired verification token",
        );
      }

      await client.query(
        `UPDATE users
         SET email_verified_at = COALESCE(email_verified_at, NOW()),
             updated_at = NOW()
         WHERE id = $1`,
        [verification.user_id],
      );

      await client.query(
        `UPDATE email_verification_tokens
         SET used_at = NOW()
         WHERE id = $1`,
        [verification.id],
      );

      return verification.user_id;
    });

    await this.security.recordEvent({
      userId,
      eventType: "EMAIL_VERIFIED",
    });

    return { message: "Email verified" };
  }

  async onUserDeleted(userId: string): Promise<void> {
    await this.security.revokeAllSessions(userId);
  }
}
