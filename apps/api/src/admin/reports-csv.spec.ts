import { describe, expect, it } from "vitest";

import { escapeCsvCell, toCsv } from "../common/csv/csv.js";
import {
  customersCsv,
  financialCsv,
  reportFileName,
  transactionsCsv,
  walletsCsv,
} from "./reports-csv.js";

describe("CSV reports", () => {
  it("leaves plain values untouched", () => {
    expect(escapeCsvCell("IDR")).toBe("IDR");
    expect(escapeCsvCell(42)).toBe("42");
    expect(escapeCsvCell("-12.50")).toBe("-12.50");
    expect(escapeCsvCell(null)).toBe("");
  });

  it("quotes separators, quotes and newlines", () => {
    expect(escapeCsvCell('a,b')).toBe('"a,b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell("line\nbreak")).toBe('"line\nbreak"');
  });

  it("neutralizes spreadsheet formula injection", () => {
    expect(escapeCsvCell("=HYPERLINK(\"http://x\")")).toBe(
      '"\'=HYPERLINK(""http://x"")"',
    );
    expect(escapeCsvCell("+1")).toBe("'+1");
    expect(escapeCsvCell("@cmd")).toBe("'@cmd");
    expect(escapeCsvCell("-2+3")).toBe("'-2+3");
    expect(escapeCsvCell("\tcmd")).toBe("'\tcmd");
  });

  it("joins headers and rows with CRLF", () => {
    expect(toCsv(["a", "b"], [[1, 2]])).toBe("a,b\r\n1,2\r\n");
  });

  it("builds financial, transaction, customer and wallet exports", () => {
    const range = {
      from: "2026-10-01T00:00:00.000Z",
      to: "2026-11-01T00:00:00.000Z",
    };

    const financial = financialCsv({
      range,
      transactionCount: 3,
      completedCount: 2,
      failedCount: 1,
      pendingCount: 0,
      reversedCount: 0,
      currencies: [
        {
          currency: "IDR",
          completedCount: 2,
          failedCount: 1,
          pendingCount: 0,
          reversedCount: 0,
          volume: "30000.00",
          fees: "2500.00",
          deposits: "20000.00",
          withdrawals: "10000.00",
          transfers: "0.00",
          reversals: "0.00",
          successRate: 66.67,
        },
      ],
    });
    expect(financial.split("\r\n")[0]).toContain("Currency");
    expect(financial).toContain("IDR,2,1,0,0,66.67");

    const transactions = transactionsCsv({
      range,
      rows: [
        {
          type: "TRANSFER",
          status: "COMPLETED",
          currency: "USD",
          count: 4,
          volume: "40.00",
          fees: "0.00",
        },
      ],
    });
    expect(transactions).toContain("TRANSFER,COMPLETED,USD,4,40.00,0.00");

    const customers = customersCsv({
      range,
      summary: {
        total: 10,
        newInRange: 2,
        verified: 6,
        active: 9,
        suspended: 1,
        closed: 0,
      },
      roles: [{ role: "SUPPORT", count: 1 }],
    });
    expect(customers).toContain("Customers,Total,10");
    expect(customers).toContain("Users by role,SUPPORT,1");

    const wallets = walletsCsv({
      range,
      currencies: [
        {
          currency: "IDR",
          total: 5,
          active: 4,
          frozen: 1,
          closed: 0,
          balance: "150000.00",
          createdInRange: 2,
        },
      ],
    });
    expect(wallets).toContain("IDR,5,4,1,0,150000.00,2");
  });

  it("names exports with the report kind and date window", () => {
    expect(
      reportFileName("wallets", {
        from: "2026-10-01T00:00:00.000Z",
        to: "2026-11-01T00:00:00.000Z",
      }),
    ).toBe("sentinelpay-wallets_2026-10-01_2026-11-01.csv");
  });
});