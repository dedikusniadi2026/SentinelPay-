import { render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";

import { MoneyFlowChart } from "./money-flow-chart";
import { I18nProvider } from "../../lib/i18n";
import type { Transfer } from "../../types/transfer";

function buildTransfer(overrides: Partial<Transfer> = {}): Transfer {
  return {
    id: "6f1e4c5a-8b6f-4a4a-9a52-0e6a2f3a8f10",
    type: "TRANSFER",
    fromWalletId: "0f1e4c5a-8b6f-4a4a-9a52-0e6a2f3a8f10",
    toWalletId: "1f1e4c5a-8b6f-4a4a-9a52-0e6a2f3a8f10",
    fromWalletName: "Main Wallet",
    toWalletName: "Savings",
    amount: "100.00",
    feeAmount: "0.00",
    reference: "TRF-6F1E4C5A",
    description: null,
    originalTransactionId: null,
    reviewStatus: "UNREVIEWED",
    currency: "IDR",
    status: "COMPLETED",
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function renderChart(ui: ReactElement) {
  return render(ui, { wrapper: I18nProvider });
}

describe("MoneyFlowChart", () => {
  it("renders an accessible chart when transfers exist", () => {
    renderChart(<MoneyFlowChart transfers={[buildTransfer()]} />);

    expect(
      screen.getByRole("img", {
        name: /transfer volume over the last 14 days/i,
      }),
    ).toBeInTheDocument();
  });

  it("renders an empty state when there is no activity", () => {
    renderChart(<MoneyFlowChart transfers={[]} />);

    expect(screen.getByText("No transfer activity yet")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("charts the IDR series when transfers mix currencies", () => {
    renderChart(
      <MoneyFlowChart
        transfers={[
          buildTransfer(),
          buildTransfer({
            id: "8f1e4c5a-8b6f-4a4a-9a52-0e6a2f3a8f10",
            currency: "USD",
            amount: "50.00",
          }),
        ]}
      />,
    );

    expect(
      screen.getByRole("img", { name: /in IDR$/ }),
    ).toBeInTheDocument();
  });

  it("falls back to USD when there are no IDR transfers", () => {
    renderChart(
      <MoneyFlowChart
        transfers={[buildTransfer({ currency: "USD", amount: "50.00" })]}
      />,
    );

    expect(
      screen.getByRole("img", { name: /in USD$/ }),
    ).toBeInTheDocument();
  });
});
