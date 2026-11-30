export type PiiClassification = "PUBLIC" | "INTERNAL" | "PII" | "SENSITIVE";

/**
 * Classification of the fields the API handles. It is documentation that is
 * also importable by tooling; it never contains field values.
 */
export const PII_CLASSIFICATION: Record<string, Record<string, PiiClassification>> = {
  users: {
    id: "INTERNAL",
    email: "PII",
    password_hash: "SENSITIVE",
    status: "INTERNAL",
    role: "INTERNAL",
    mfa_secret_encrypted: "SENSITIVE",
    transaction_pin_hash: "SENSITIVE",
    last_login_at: "INTERNAL",
  },
  kyc_profiles: {
    legal_name: "PII",
    date_of_birth: "PII",
    country: "PII",
    document_type: "SENSITIVE",
    document_last4: "SENSITIVE",
  },
  payment_methods: {
    label: "PII",
    account_last4: "SENSITIVE",
  },
  transactions: {
    amount: "INTERNAL",
    reference: "INTERNAL",
    description: "INTERNAL",
  },
  security_events: {
    identifier: "PII",
    ip_address: "PII",
    user_agent: "PII",
  },
  audit_logs: {
    ip_address: "PII",
    user_agent: "PII",
    metadata: "INTERNAL",
  },
};

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");

  if (!local || !domain) {
    return "***";
  }

  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${"*".repeat(Math.max(3, local.length - visible.length))}@${domain}`;
}

export function maskName(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) =>
      part.length <= 1
        ? "*"
        : `${part[0]}${"*".repeat(Math.min(6, part.length - 1))}`,
    )
    .join(" ");
}

export function maskAccount(last4: string): string {
  return `****${last4.slice(-4)}`;
}

export function maskIp(address: string | null | undefined): string | null {
  if (!address) {
    return null;
  }

  if (address.includes(":")) {
    const groups = address.split(":");
    return `${groups.slice(0, 3).join(":")}:****`;
  }

  const octets = address.split(".");
  return octets.length === 4
    ? `${octets[0]}.${octets[1]}.${octets[2]}.***`
    : "***";
}

const REDACTED_KEYS =
  /password|secret|token|pin|authorization|cookie|card|account_number/i;

export function redactForLog(
  value: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => {
      if (REDACTED_KEYS.test(key)) {
        return [key, "[REDACTED]"];
      }

      if (typeof entry === "string" && entry.includes("@")) {
        return [key, maskEmail(entry)];
      }

      return [key, entry];
    }),
  );
}
