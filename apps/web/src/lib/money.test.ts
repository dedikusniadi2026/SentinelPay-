import { describe, expect, it } from "vitest";

import {
  calculateWithdrawalFee,
  formatMoney,
  minorUnitsToAmount,
  sumMinorUnits,
  toMinorUnits,
} from "./money";

describe("toMinorUnits", () => {
  it("converts decimal amounts to integer minor units", () => {
    expect(toMinorUnits("1000.00")).toBe(100000n);
    expect(toMinorUnits("0.05")).toBe(5n);
    expect(toMinorUnits("12.3")).toBe(1230n);
    expect(toMinorUnits("-4.25")).toBe(-425n);
  });

  it("rejects malformed amounts", () => {
    expect(() => toMinorUnits("1,000.00")).toThrow("Invalid monetary amount");
    expect(() => toMinorUnits("abc")).toThrow("Invalid monetary amount");
  });
});

describe("minorUnitsToAmount", () => {
  it("renders minor units with two decimals", () => {
    expect(minorUnitsToAmount(100000n)).toBe("1000.00");
    expect(minorUnitsToAmount(5n)).toBe("0.05");
    expect(minorUnitsToAmount(-425n)).toBe("-4.25");
  });
});

describe("sumMinorUnits", () => {
  it("adds amounts without floating point drift", () => {
    expect(sumMinorUnits(["0.10", "0.20"])).toBe(30n);
    expect(sumMinorUnits(["1000.00", "250.50", "-0.50"])).toBe(125000n);
  });

  it("returns zero for an empty list", () => {
    expect(sumMinorUnits([])).toBe(0n);
  });
});

describe("calculateWithdrawalFee", () => {
  it("charges 0.5% rounded up to the next minor unit", () => {
    expect(calculateWithdrawalFee("1000000.00", "IDR")).toBe("5000.00");
    expect(calculateWithdrawalFee("500001.00", "IDR")).toBe("2500.01");
  });

  it("applies the currency minimum fee", () => {
    expect(calculateWithdrawalFee("10000.00", "IDR")).toBe("2500.00");
    expect(calculateWithdrawalFee("10.00", "USD")).toBe("1.00");
  });

  it("charges the percentage once it exceeds the minimum", () => {
    expect(calculateWithdrawalFee("1000.00", "USD")).toBe("5.00");
  });
});

describe("formatMoney", () => {
  it("formats IDR amounts using the Indonesian locale", () => {
    const formatted = formatMoney("1234567.89", "IDR");

    expect(formatted).toContain("1.234.567");
    expect(formatted).toContain("Rp");
  });

  it("formats USD amounts with two decimals", () => {
    expect(formatMoney("1234.5", "USD", "en-US")).toBe("$1,234.50");
  });

  it("keeps the Indonesian separators for USD in the default locale", () => {
    expect(formatMoney("1234.5", "USD")).toBe("US$1.234,50");
  });

  it("preserves a negative sign", () => {
    expect(formatMoney("-10.00", "USD")).toContain("-");
  });

  it("rejects malformed amounts", () => {
    expect(() => formatMoney("12,00", "USD")).toThrow(
      "Invalid monetary amount",
    );
  });
});
