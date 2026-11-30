import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createTransport, type Transporter } from "nodemailer";

type MailMode = "smtp" | "log";

const DEFAULT_FROM = "SentinelPay <no-reply@sentinelpay.local>";

function maskEmail(address: string): string {
  const [local, domain] = address.split("@");

  if (!domain) {
    return "***";
  }

  const visible = local.slice(0, 1);
  return `${visible}***@${domain}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isTruthy(value: string | undefined): boolean {
  return value === "true" || value === "1";
}

interface MailContent {
  subject: string;
  text: string;
  html: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null;
  private readonly from: string;
  private readonly appBaseUrl: string;

  constructor(config: ConfigService) {
    const production = config.get<string>("NODE_ENV") === "production";
    const smtpUrl = config.get<string>("SMTP_URL")?.trim();
    const smtpHost = config.get<string>("SMTP_HOST")?.trim();
    const hasSmtp = Boolean(smtpUrl || smtpHost);

    const requestedMode = config
      .get<string>("MAIL_TRANSPORT")
      ?.trim()
      .toLowerCase();
    const mode: MailMode =
      requestedMode === "smtp" || requestedMode === "log"
        ? requestedMode
        : hasSmtp
          ? "smtp"
          : "log";

    if (mode === "smtp" && !hasSmtp) {
      throw new Error(
        "MAIL_TRANSPORT=smtp requires SMTP_URL or SMTP_HOST to be configured",
      );
    }

    if (production && mode !== "smtp") {
      throw new Error(
        "Transactional email is not configured. Set SMTP_URL or SMTP_HOST in production.",
      );
    }

    const configuredFrom = config.get<string>("MAIL_FROM")?.trim();

    if (mode === "smtp" && !configuredFrom) {
      throw new Error("MAIL_FROM is required when SMTP is enabled");
    }

    this.from = configuredFrom || DEFAULT_FROM;

    const configuredAppUrl =
      config.get<string>("PUBLIC_APP_URL")?.trim() ||
      config.get<string>("WEB_ORIGIN")?.split(",")[0]?.trim() ||
      "http://localhost:5173";

    this.appBaseUrl = configuredAppUrl.replace(/\/+$/, "");

    if (mode === "log") {
      this.transporter = null;

      if (!production) {
        this.logger.warn(
          "SMTP is not configured; transactional email uses the log transport",
        );
      }
    } else {
      const user = config.get<string>("SMTP_USER")?.trim();
      const pass = config.get<string>("SMTP_PASSWORD");

      let host = smtpHost;
      let port = Number(config.get<string>("SMTP_PORT") ?? "587");
      let secure = isTruthy(config.get<string>("SMTP_SECURE"));
      let auth = user && pass ? { user, pass } : undefined;

      if (smtpUrl) {
        const parsed = new URL(smtpUrl);
        host = parsed.hostname;
        secure =
          parsed.protocol === "smtps:" ||
          isTruthy(parsed.searchParams.get("secure") ?? undefined);
        port = Number(parsed.port || (secure ? "465" : "587"));

        if (parsed.username) {
          auth = {
            user: decodeURIComponent(parsed.username),
            pass: decodeURIComponent(parsed.password),
          };
        }
      }

      this.transporter = createTransport({
        host,
        port,
        secure,
        pool: true,
        maxConnections: 3,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
        disableFileAccess: true,
        disableUrlAccess: true,
        ...(auth ? { auth } : {}),
      });
    }
  }

  verificationUrl(token: string): string {
    return `${this.appBaseUrl}/verify-email?token=${encodeURIComponent(token)}`;
  }

  passwordResetUrl(token: string): string {
    return `${this.appBaseUrl}/reset-password?token=${encodeURIComponent(token)}`;
  }

  async sendEmailVerification(to: string, token: string): Promise<void> {
    const url = this.verificationUrl(token);

    await this.send(to, {
      subject: "Verify your SentinelPay email address",
      text: [
        "Confirm your email address to finish setting up your SentinelPay account.",
        "",
        `Verify your email: ${url}`,
        "",
        "This link expires in 24 hours. If you did not create this account, you can ignore this message.",
      ].join("\n"),
      html: this.layout(
        "Verify your email address",
        `<p>Confirm your email address to finish setting up your SentinelPay account.</p>
         <p><a href="${escapeHtml(url)}">Verify your email</a></p>
         <p class="muted">This link expires in 24 hours. If you did not create this account, you can ignore this message.</p>`,
      ),
    });
  }

  async sendPasswordReset(to: string, token: string): Promise<void> {
    const url = this.passwordResetUrl(token);

    await this.send(to, {
      subject: "Reset your SentinelPay password",
      text: [
        "We received a request to reset your SentinelPay password.",
        "",
        `Choose a new password: ${url}`,
        "",
        "This link expires in 30 minutes. If you did not request this, no action is needed and your password is unchanged.",
      ].join("\n"),
      html: this.layout(
        "Reset your password",
        `<p>We received a request to reset your SentinelPay password.</p>
         <p><a href="${escapeHtml(url)}">Choose a new password</a></p>
         <p class="muted">This link expires in 30 minutes. If you did not request this, no action is needed and your password is unchanged.</p>`,
      ),
    });
  }

  async sendEmailChangedNotice(
    previousAddress: string,
    newAddress: string,
  ): Promise<void> {
    await this.send(previousAddress, {
      subject: "Your SentinelPay email address was changed",
      text: [
        `The email address on your SentinelPay account was changed to ${newAddress}.`,
        "",
        "If you made this change, no action is needed. Verify the new address from the email we sent to it.",
        "",
        "If you did not make this change, reset your password immediately and contact support.",
      ].join("\n"),
      html: this.layout(
        "Your email address was changed",
        `<p>The email address on your SentinelPay account was changed to <strong>${escapeHtml(newAddress)}</strong>.</p>
         <p>If you made this change, no action is needed. Verify the new address from the email we sent to it.</p>
         <p class="muted">If you did not make this change, reset your password immediately and contact support.</p>`,
      ),
    });
  }

  private layout(heading: string, body: string): string {
    return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#101012;font-family:'Inter',Arial,sans-serif;color:#f4f5f7;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" style="max-width:520px;background:#151517;border:1px solid rgba(255,255,255,.12);border-radius:12px;">
            <tr>
              <td style="padding:28px;">
                <p style="margin:0 0 20px;font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#c6a56b;">SentinelPay</p>
                <h1 style="margin:0 0 16px;font-size:20px;line-height:1.35;color:#f4f5f7;">${escapeHtml(heading)}</h1>
                <div style="font-size:14px;line-height:1.6;color:#c2c4cc;">${body}</div>
                <p style="margin:28px 0 0;font-size:12px;line-height:1.5;color:#8b8d97;">This is an automated security message from SentinelPay. Never share this link or your credentials with anyone.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
  }

  private async send(to: string, content: MailContent): Promise<void> {
    if (!this.transporter) {
      this.logger.log(
        `Mail log transport: "${content.subject}" -> ${maskEmail(to)}`,
      );
      return;
    }

    try {
      await this.transporter.sendMail({
        from: this.from,
        to,
        subject: content.subject,
        text: content.text,
        html: content.html,
      });
    } catch (error) {
      this.logger.error(
        `Failed to send "${content.subject}" to ${maskEmail(to)}: ${
          error instanceof Error ? error.message : "unknown error"
        }`,
      );
    }
  }
}
