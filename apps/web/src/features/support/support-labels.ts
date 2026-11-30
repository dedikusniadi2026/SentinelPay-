import type {
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from "./support-api";

export const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  GENERAL: "General question",
  TRANSACTION: "Transaction issue",
  ACCOUNT: "Account & access",
  PAYMENT: "Payment problem",
  SECURITY: "Security concern",
  COMPLAINT: "Complaint",
};

export const TICKET_PRIORITY_LABELS: Record<TicketPriority, string> = {
  LOW: "Low",
  NORMAL: "Normal",
  HIGH: "High",
  URGENT: "Urgent",
};

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  WAITING_CUSTOMER: "Waiting for customer",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};

export const TICKET_STATUS_TONE: Record<TicketStatus, string> = {
  OPEN: "neutral",
  IN_PROGRESS: "positive",
  WAITING_CUSTOMER: "positive",
  RESOLVED: "neutral",
  CLOSED: "neutral",
};

export const TICKET_PRIORITY_TONE: Record<TicketPriority, string> = {
  LOW: "neutral",
  NORMAL: "neutral",
  HIGH: "negative",
  URGENT: "negative",
};
