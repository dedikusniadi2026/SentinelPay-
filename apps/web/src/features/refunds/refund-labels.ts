import type { RefundStatus } from "./refund-api";

export const REFUND_STATUS_LABELS: Record<RefundStatus, string> = {
  REQUESTED: "Awaiting approval",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  PROCESSING: "Processing",
  PROCESSED: "Processed",
  CANCELLED: "Cancelled",
};

export const REFUND_STATUS_TONE: Record<RefundStatus, string> = {
  REQUESTED: "neutral",
  APPROVED: "positive",
  REJECTED: "negative",
  PROCESSING: "neutral",
  PROCESSED: "positive",
  CANCELLED: "neutral",
};
