import { api } from "../../lib/api";
import type {
  TransactionListResponse,
  TransactionQuery,
  Transfer,
  TransferListResponse,
} from "../../types/transfer";

export async function getTransfers(): Promise<TransferListResponse> {
  const { data } = await api.get<TransferListResponse>("/transfers");

  if (!Array.isArray(data)) {
    throw new Error("Invalid response from API");
  }

  return data;
}

export async function getTransaction(
  transactionId: string,
): Promise<Transfer> {
  const { data } = await api.get<Transfer>(
    `/transactions/${transactionId}`,
  );

  if (!data || typeof data.id !== "string") {
    throw new Error("Invalid response from API");
  }

  return data;
}

export async function getTransactions(
  query: TransactionQuery = {},
): Promise<TransactionListResponse> {
  const { data } = await api.get<TransactionListResponse>(
    "/transactions",
    { params: query },
  );

  return data;
}

export interface FundingInput {
  walletId: string;
  amount: string;
  idempotencyKey: string;
}

export async function createDeposit(
  input: FundingInput,
): Promise<Transfer> {
  const { data } = await api.post<Transfer>(
    "/transactions/deposits",
    input,
  );

  return data;
}

export async function createWithdrawal(
  input: FundingInput,
): Promise<Transfer> {
  const { data } = await api.post<Transfer>(
    "/transactions/withdrawals",
    input,
  );

  return data;
}

export interface StatementInput {
  dateFrom?: string;
  dateTo?: string;
}

export async function downloadStatement(
  input: StatementInput = {},
): Promise<string> {
  const response = await api.get<Blob>("/transactions/statement", {
    params: input,
    responseType: "blob",
    headers: { Accept: "text/csv" },
    validateStatus: () => true,
  });

  if (response.status >= 400) {
    const text =
      response.data instanceof Blob ? await response.data.text() : "";
    let message: string | undefined;

    try {
      const payload = JSON.parse(text) as { message?: unknown };

      if (Array.isArray(payload.message)) {
        message = payload.message.join(", ");
      } else if (typeof payload.message === "string") {
        message = payload.message;
      }
    } catch {
      // Non-JSON error body.
    }

    throw new Error(message ?? "Unable to download the statement.");
  }

  const contentDisposition = response.headers["content-disposition"];
  const match =
    typeof contentDisposition === "string"
      ? /filename="([^"]+)"/.exec(contentDisposition)
      : null;
  const fileName = match?.[1] ?? "sentinelpay-statement.csv";

  const url = URL.createObjectURL(response.data);
  const link = document.createElement("a");

  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    link.remove();
    URL.revokeObjectURL(url);
  }, 60_000);

  return fileName;
}
