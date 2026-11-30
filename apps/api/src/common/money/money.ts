export type Currency = "IDR" | "USD";

const AMOUNT_PATTERN = /^(?:0|[1-9]\d{0,17})(?:\.\d{1,2})?$/;
const MINOR_UNITS = 100n;

export function parseMinorUnits(value: string): bigint {
  if (!AMOUNT_PATTERN.test(value)) {
    throw new Error("Amount must be a positive decimal with up to 2 decimals");
  }

  const [whole, fraction = ""] = value.split(".");

  return BigInt(whole) * MINOR_UNITS + BigInt(fraction.padEnd(2, "0"));
}

export function formatMinorUnits(minor: bigint): string {
  const negative = minor < 0n;
  const absolute = negative ? -minor : minor;
  const whole = absolute / MINOR_UNITS;
  const fraction = (absolute % MINOR_UNITS).toString().padStart(2, "0");

  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

export function addMinor(a: bigint, b: bigint): bigint {
  return a + b;
}

export function subtractMinor(a: bigint, b: bigint): bigint {
  return a - b;
}

export function negateMinor(value: bigint): bigint {
  return -value;
}

export function isPositiveMinor(value: bigint): boolean {
  return value > 0n;
}

/** Fee is charged in basis points, rounded up to the next minor unit. */
export function calculateFeeMinor(
  amountMinor: bigint,
  basisPoints: number,
  minimumMinor: bigint,
): bigint {
  const bps = BigInt(basisPoints);
  const raw = (amountMinor * bps + 9_999n) / 10_000n;

  return raw > minimumMinor ? raw : minimumMinor;
}

export function normalizeAmountString(value: string): string {
  return formatMinorUnits(parseMinorUnits(value));
}

export function addAmountStrings(a: string, b: string): string {
  return formatMinorUnits(parseMinorUnits(a) + parseMinorUnits(b));
}

export function maxAmountString(a: string, b: string): string {
  return parseMinorUnits(a) >= parseMinorUnits(b) ? a : b;
}

export function compareAmountStrings(a: string, b: string): number {
  const left = parseMinorUnits(a);
  const right = parseMinorUnits(b);

  if (left === right) return 0;
  return left > right ? 1 : -1;
}
