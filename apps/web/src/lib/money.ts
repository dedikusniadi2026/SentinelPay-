export function toMinorUnits(amount: string): bigint {
  if (!/^-?\d+(\.\d+)?$/.test(amount)) {
    throw new Error("Invalid monetary amount");
  }

  const negative = amount.startsWith("-");
  const unsigned = negative ? amount.slice(1) : amount;
  const [wholePart, fractionPart = ""] = unsigned.split(".");
  const fraction = fractionPart.padEnd(2, "0").slice(0, 2);
  const minor = BigInt(wholePart || "0") * 100n + BigInt(fraction || "0");

  return negative ? -minor : minor;
}

export function minorUnitsToAmount(minor: bigint): string {
  const negative = minor < 0n;
  const absolute = negative ? -minor : minor;
  const whole = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, "0");

  return `${negative ? "-" : ""}${whole.toString()}.${fraction}`;
}

export function sumMinorUnits(amounts: string[]): bigint {
  return amounts.reduce((total, amount) => total + toMinorUnits(amount), 0n);
}

const WITHDRAWAL_FEE_BPS = 50n;
const MINIMUM_WITHDRAWAL_FEE_MINOR: Record<"IDR" | "USD", bigint> = {
  IDR: 250_000n,
  USD: 100n,
};

export function calculateWithdrawalFee(
  amount: string,
  currency: "IDR" | "USD",
): string {
  const amountMinor = toMinorUnits(amount);
  const raw = (amountMinor * WITHDRAWAL_FEE_BPS + 9_999n) / 10_000n;
  const minimum = MINIMUM_WITHDRAWAL_FEE_MINOR[currency];

  return minorUnitsToAmount(raw > minimum ? raw : minimum);
}

export function formatMoney(
  amount: string,
  currency: string,
  locale = "id-ID",
): string {
  if (!/^-?\d+(\.\d+)?$/.test(amount)) {
    throw new Error("Invalid monetary amount");
  }

  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
  });

  const fractionDigits: number =
    formatter.resolvedOptions().maximumFractionDigits ?? 2;

  const negative = amount.startsWith("-");
  const unsigned = negative ? amount.slice(1) : amount;

  const [wholePart, fractionPart = ""] = unsigned.split(".");

  const whole = BigInt(wholePart || "0");

  const fraction = fractionPart
    .padEnd(fractionDigits, "0")
    .slice(0, fractionDigits);

  // Intl emits decimal and fraction parts for whole numbers too, so drop them
  // before appending the exact fraction parsed from the amount string.
  const parts = formatter
    .formatToParts(negative ? -whole : whole)
    .filter(
      (part) => part.type !== "decimal" && part.type !== "fraction",
    );

  if (fractionDigits === 0) {
    return parts.map((part) => part.value).join("");
  }

  const decimalParts = formatter.formatToParts(1.1);

  const decimalPart = decimalParts.find(
    (part) => part.type === "decimal",
  );

  const decimalSeparator = decimalPart?.value ?? ".";

  const lastIntegerIndex = parts.reduce<number>(
    (last, part, index) =>
      part.type === "integer" ? index : last,
    -1,
  );

  if (lastIntegerIndex === -1) {
    throw new Error("Unable to format monetary amount");
  }

  parts.splice(
    lastIntegerIndex + 1,
    0,
    { type: "decimal", value: decimalSeparator },
    { type: "fraction", value: fraction },
  );

  return parts.map((part) => part.value).join("");
}