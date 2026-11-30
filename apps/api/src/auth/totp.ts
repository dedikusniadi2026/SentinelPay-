import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const DEFAULT_PERIOD_SECONDS = 30;
const DEFAULT_DIGITS = 6;

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;

    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

export function base32Decode(input: string): Buffer {
  const normalized = input
    .toUpperCase()
    .replace(/[\s=]/g, "");

  if (normalized.length === 0) {
    throw new Error("Base32 input is empty");
  }

  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const character of normalized) {
    const index = BASE32_ALPHABET.indexOf(character);

    if (index === -1) {
      throw new Error("Invalid base32 input");
    }

    value = (value << 5) | index;
    bits += 5;

    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

function counterBuffer(counter: number): Buffer {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(counter));
  return buffer;
}

export function generateTotp(
  secret: string,
  timestampMs = Date.now(),
  periodSeconds = DEFAULT_PERIOD_SECONDS,
  digits = DEFAULT_DIGITS,
): string {
  const counter = Math.floor(timestampMs / 1000 / periodSeconds);
  const digest = createHmac("sha1", base32Decode(secret))
    .update(counterBuffer(counter))
    .digest();

  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);

  return (binary % 10 ** digits)
    .toString()
    .padStart(digits, "0");
}

export function verifyTotp(
  token: string,
  secret: string,
  options: {
    window?: number;
    timestampMs?: number;
    periodSeconds?: number;
    digits?: number;
  } = {},
): boolean {
  const normalized = token.replace(/\s/g, "");

  if (!/^\d{6}$/.test(normalized)) {
    return false;
  }

  const window = options.window ?? 1;
  const timestampMs = options.timestampMs ?? Date.now();
  const periodSeconds = options.periodSeconds ?? DEFAULT_PERIOD_SECONDS;
  const digits = options.digits ?? DEFAULT_DIGITS;
  const candidate = Buffer.from(normalized);

  for (let offset = -window; offset <= window; offset += 1) {
    const expected = Buffer.from(
      generateTotp(
        secret,
        timestampMs + offset * periodSeconds * 1000,
        periodSeconds,
        digits,
      ),
    );

    if (
      candidate.length === expected.length &&
      timingSafeEqual(candidate, expected)
    ) {
      return true;
    }
  }

  return false;
}

export function buildOtpauthUri(
  secret: string,
  accountName: string,
  issuer = "SentinelPay",
): string {
  const label = encodeURIComponent(`${issuer}:${accountName}`);
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: String(DEFAULT_DIGITS),
    period: String(DEFAULT_PERIOD_SECONDS),
  });

  return `otpauth://totp/${label}?${params.toString()}`;
}
