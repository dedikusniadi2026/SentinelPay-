import { useState } from "react";
import { Link } from "react-router";
import {
  AlertCircle,
  CheckCircle2,
  Inbox,
  LifeBuoy,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldAlert,
  UserX,
} from "lucide-react";

import {
  useAdminSupportSummary,
  useAdminSupportTickets,
  type AdminSupportQuery,
} from "./admin-support-api";
import {
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITY_LABELS,
  TICKET_PRIORITY_TONE,
  TICKET_STATUS_LABELS,
  TICKET_STATUS_TONE,
} from "../support/support-labels";
import type { TicketPriority, TicketStatus } from "../support/support-api";
import "../shared/pages.css";

const timeFormatter = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function AdminSupportPage() {
  const [status, setStatus] = useState<TicketStatus | "">("");
  const [priority, setPriority] = useState<TicketPriority | "">("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState<AdminSupportQuery>({ page: 1 });

  const { summary, isLoading: summaryLoading } = useAdminSupportSummary();
  const {
    tickets,
    page,
    totalPages,
    total,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useAdminSupportTickets(query);

  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setQuery({
      status: status || undefined,
      priority: priority || undefined,
      q: search.trim() || undefined,
      page: 1,
    });
  }

  function resetFilters() {
    setStatus("");
    setPriority("");
    setSearch("");
    setQuery({ page: 1 });
  }

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">ADMINISTRATION</p>
          <h1 className="sp-page-title">Support management</h1>
          <p className="sp-page-description">
            Triage customer tickets, reply from the staff queue and track
            resolution status.
          </p>
        </div>
      </section>

      <section className="pg-stat-grid">
        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--blue">
            <MessageSquare size={16} strokeWidth={2} />
          </span>
          <span className="pg-stat-label">Active tickets</span>
          <span className="pg-stat-value">
            {summaryLoading ? "—" : (summary?.active ?? 0)}
          </span>
        </article>

        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--amber">
            <UserX size={16} strokeWidth={2} />
          </span>
          <span className="pg-stat-label">Unassigned</span>
          <span className="pg-stat-value">
            {summaryLoading ? "—" : (summary?.unassigned ?? 0)}
          </span>
        </article>

        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--red">
            <ShieldAlert size={16} strokeWidth={2} />
          </span>
          <span className="pg-stat-label">High priority</span>
          <span className="pg-stat-value">
            {summaryLoading ? "—" : (summary?.highPriority ?? 0)}
          </span>
        </article>

        <article className="pg-stat-card">
          <span className="pg-stat-icon pg-stat-icon--green">
            <CheckCircle2 size={16} strokeWidth={2} />
          </span>
          <span className="pg-stat-label">Resolved</span>
          <span className="pg-stat-value">
            {summaryLoading ? "—" : (summary?.byStatus.RESOLVED ?? 0)}
          </span>
        </article>
      </section>

      <section className="pg-panel">
        <div className="pg-panel-head">
          <h2 className="pg-panel-title">Support queue</h2>
          <LifeBuoy size={17} strokeWidth={1.9} />
        </div>

        <form className="pg-form--inline pg-form" onSubmit={applyFilters}>
          <label className="pg-field">
            <span className="pg-label">Status</span>
            <select
              className="pg-select"
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as TicketStatus | "")
              }
            >
              <option value="">All statuses</option>
              {(Object.keys(TICKET_STATUS_LABELS) as TicketStatus[]).map(
                (value) => (
                  <option key={value} value={value}>
                    {TICKET_STATUS_LABELS[value]}
                  </option>
                ),
              )}
            </select>
          </label>

          <label className="pg-field">
            <span className="pg-label">Priority</span>
            <select
              className="pg-select"
              value={priority}
              onChange={(event) =>
                setPriority(event.target.value as TicketPriority | "")
              }
            >
              <option value="">All priorities</option>
              {(Object.keys(TICKET_PRIORITY_LABELS) as TicketPriority[]).map(
                (value) => (
                  <option key={value} value={value}>
                    {TICKET_PRIORITY_LABELS[value]}
                  </option>
                ),
              )}
            </select>
          </label>

          <label className="pg-field">
            <span className="pg-label">Search</span>
            <input
              className="pg-input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Reference, subject, or customer email"
              maxLength={140}
            />
          </label>

          <button type="submit" className="sp-button sp-button--primary">
            <Search size={14} />
            Apply
          </button>
          <button type="button" className="sp-button" onClick={resetFilters}>
            Reset
          </button>
        </form>

        <p className="pg-helper">
          {total} ticket{total === 1 ? "" : "s"} match the current filters.
          {isFetching && !isLoading ? " Refreshing…" : ""}
        </p>

        {isLoading && (
          <div className="pg-empty pg-empty--compact">
            <RefreshCw size={18} className="sp-loading-icon" />
            <span>Loading support tickets…</span>
          </div>
        )}

        {!isLoading && isError && (
          <div className="pg-empty pg-empty--compact">
            <AlertCircle size={20} strokeWidth={1.8} />
            <span>Unable to load the support queue.</span>
            <button
              type="button"
              className="sp-button"
              onClick={() => void refetch()}
            >
              Try again
            </button>
          </div>
        )}

        {!isLoading && !isError && tickets.length === 0 && (
          <div className="pg-empty pg-empty--compact">
            <Inbox size={20} strokeWidth={1.8} />
            <span>No tickets match the current filters.</span>
          </div>
        )}

        {!isLoading && !isError && tickets.length > 0 && (
          <div className="pg-ticket-list">
            {tickets.map((ticket) => (
              <Link
                key={ticket.id}
                to={`/admin/support/${ticket.id}`}
                className="pg-ticket-row"
              >
                <span className="pg-ticket-main">
                  <span className="pg-ticket-title">{ticket.subject}</span>
                  <span className="pg-ticket-meta">
                    {ticket.reference} · {ticket.customerEmail} ·{" "}
                    {TICKET_CATEGORY_LABELS[ticket.category]} ·{" "}
                    {timeFormatter.format(new Date(ticket.updatedAt))}
                  </span>
                  <span className="pg-ticket-meta">
                    {ticket.assigneeEmail
                      ? `Assigned to ${ticket.assigneeEmail}`
                      : "Unassigned"}
                    {typeof ticket.messageCount === "number"
                      ? ` · ${ticket.messageCount} message${
                          ticket.messageCount === 1 ? "" : "s"
                        }`
                      : ""}
                  </span>
                </span>
                <span className="pg-ticket-badges">
                  <span
                    className={`pg-badge pg-badge--${
                      TICKET_PRIORITY_TONE[ticket.priority]
                    }`}
                  >
                    {TICKET_PRIORITY_LABELS[ticket.priority]}
                  </span>
                  <span
                    className={`pg-badge pg-badge--${
                      TICKET_STATUS_TONE[ticket.status]
                    }`}
                  >
                    {TICKET_STATUS_LABELS[ticket.status]}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <div className="pg-panel-actions">
            <button
              type="button"
              className="sp-button"
              disabled={page <= 1}
              onClick={() =>
                setQuery((current) => ({
                  ...current,
                  page: Math.max(1, (current.page ?? 1) - 1),
                }))
              }
            >
              Previous
            </button>
            <span className="pg-helper">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              className="sp-button"
              disabled={page >= totalPages}
              onClick={() =>
                setQuery((current) => ({
                  ...current,
                  page: Math.min(totalPages, (current.page ?? 1) + 1),
                }))
              }
            >
              Next
            </button>
          </div>
        )}
      </section>
    </>
  );
}
