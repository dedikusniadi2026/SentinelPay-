import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  LifeBuoy,
  Lock,
  RefreshCw,
  Send,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { Link, useParams } from "react-router";

import { useAuth } from "../auth/auth-context";
import { can } from "../../lib/permissions";
import { getApiErrorMessage } from "../../lib/errors";
import {
  useAdminSupportTicket,
  useReplyAdminSupportTicket,
  useSupportAgents,
  useUpdateAdminSupportTicket,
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

type Feedback = { tone: "success" | "error"; message: string } | null;

const timeFormatter = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatDate(value: string | null | undefined): string {
  return value ? timeFormatter.format(new Date(value)) : "—";
}

export function AdminSupportDetailPage() {
  const { ticketId } = useParams<{ ticketId: string }>();
  const { user } = useAuth();
  const canManage = can(user, "support:manage");

  const { ticket, isLoading, isError, refetch } =
    useAdminSupportTicket(ticketId);
  const { agents } = useSupportAgents();
  const updateTicket = useUpdateAdminSupportTicket(ticketId);
  const replyTicket = useReplyAdminSupportTicket(ticketId);

  const [statusDraft, setStatusDraft] = useState<TicketStatus | null>(null);
  const [priorityDraft, setPriorityDraft] = useState<TicketPriority | null>(
    null,
  );
  const [assigneeDraft, setAssigneeDraft] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [internal, setInternal] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const status = statusDraft ?? ticket?.status ?? "OPEN";
  const priority = priorityDraft ?? ticket?.priority ?? "NORMAL";
  const assignee =
    assigneeDraft === null ? (ticket?.assignedTo ?? "") : assigneeDraft;

  function handleSave() {
    if (!ticketId) {
      return;
    }

    setFeedback(null);

    updateTicket.mutate(
      {
        status,
        priority,
        assignedTo: assignee || null,
      },
      {
        onSuccess: () => {
          setStatusDraft(null);
          setPriorityDraft(null);
          setAssigneeDraft(null);
          setFeedback({
            tone: "success",
            message: "Ticket updated and recorded in the audit log.",
          });
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(error, "Unable to update the ticket."),
          });
        },
      },
    );
  }

  function handleReply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    if (reply.trim().length === 0) {
      return;
    }

    replyTicket.mutate(
      { body: reply.trim(), internal },
      {
        onSuccess: () => {
          setReply("");
          setInternal(false);
          setFeedback({
            tone: "success",
            message: internal
              ? "Internal note added. The customer cannot see it."
              : "Reply sent to the customer.",
          });
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(error, "Unable to add the message."),
          });
        },
      },
    );
  }

  if (!ticketId) {
    return (
      <div className="pg-empty">
        <AlertCircle size={22} strokeWidth={1.7} />
        <strong>Ticket not found</strong>
        <Link to="/admin/support" className="sp-button">
          Back to support queue
        </Link>
      </div>
    );
  }

  return (
    <>
      <Link to="/admin/support" className="pg-back">
        <ArrowLeft size={15} strokeWidth={2} />
        Back to support queue
      </Link>

      {isLoading && (
        <div className="pg-empty">
          <RefreshCw size={20} className="sp-loading-icon" />
          <span>Loading ticket…</span>
        </div>
      )}

      {!isLoading && isError && (
        <div className="pg-empty">
          <AlertCircle size={22} strokeWidth={1.7} />
          <strong>Unable to load this ticket</strong>
          <button
            type="button"
            className="sp-button"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && ticket && (
        <>
          <section className="pg-page-header">
            <div>
              <p className="sp-eyebrow">SUPPORT TICKET · {ticket.reference}</p>
              <h1 className="sp-page-title">{ticket.subject}</h1>
              <p className="sp-page-description">
                {TICKET_CATEGORY_LABELS[ticket.category]} ·{" "}
                {ticket.customerEmail}
              </p>
            </div>

            <div className="pg-header-actions">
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
            </div>
          </section>

          {feedback && (
            <div className={`pg-feedback pg-feedback--${feedback.tone}`}>
              {feedback.tone === "success" ? (
                <CheckCircle2 size={16} strokeWidth={2} />
              ) : (
                <AlertCircle size={16} strokeWidth={2} />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          <div className="pg-grid-2 pg-grid-2--wide">
            <section className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">Conversation</h2>
                <LifeBuoy size={17} strokeWidth={1.9} />
              </div>

              <div className="pg-thread">
                {ticket.messages.map((message) => (
                  <article
                    key={message.id}
                    className={`pg-thread-message ${
                      message.authorRole === "STAFF"
                        ? "pg-thread-message--staff"
                        : ""
                    } ${message.internal ? "pg-thread-message--internal" : ""}`}
                  >
                    <div className="pg-thread-head">
                      <span>
                        {message.authorRole === "CUSTOMER"
                          ? (message.authorEmail ?? ticket.customerEmail)
                          : message.authorRole === "STAFF"
                            ? (message.authorEmail ?? "SentinelPay support")
                            : "System"}
                        {message.internal ? (
                          <>
                            {" "}
                            <Lock size={11} strokeWidth={2} /> Internal note
                          </>
                        ) : null}
                      </span>
                      <span>{formatDate(message.createdAt)}</span>
                    </div>
                    <p>{message.body}</p>
                  </article>
                ))}
              </div>

              {canManage ? (
                ticket.status === "CLOSED" ? (
                  <p className="pg-note">
                    This ticket is closed. Set its status back to Open or In
                    progress before replying to the customer.
                  </p>
                ) : (
                  <form className="pg-thread-form" onSubmit={handleReply}>
                    <label className="pg-field">
                      <span className="pg-label">Message</span>
                      <textarea
                        className="pg-textarea"
                        value={reply}
                        onChange={(event) => setReply(event.target.value)}
                        maxLength={5000}
                        rows={4}
                        placeholder="Reply to the customer or leave an internal note."
                        required
                      />
                    </label>

                    <label className="pg-check-row">
                      <input
                        type="checkbox"
                        checked={internal}
                        onChange={(event) => setInternal(event.target.checked)}
                      />
                      <span>
                        Internal note — visible only to staff, never sent to
                        the customer.
                      </span>
                    </label>

                    <div className="pg-panel-actions">
                      <button
                        type="submit"
                        className="sp-button sp-button--primary"
                        disabled={
                          replyTicket.isPending || reply.trim().length === 0
                        }
                      >
                        <Send size={14} />
                        {replyTicket.isPending
                          ? "Sending…"
                          : internal
                            ? "Add internal note"
                            : "Send reply"}
                      </button>
                    </div>
                  </form>
                )
              ) : (
                <p className="pg-note">
                  Your role can read this ticket but cannot reply or change it.
                </p>
              )}
            </section>

            <aside className="pg-panel">
              <div className="pg-panel-head">
                <h2 className="pg-panel-title">Ticket controls</h2>
                <ShieldCheck size={16} strokeWidth={1.9} />
              </div>

              {canManage ? (
                <div className="pg-form">
                  <label className="pg-field">
                    <span className="pg-label">Status</span>
                    <select
                      className="pg-select"
                      value={status}
                      onChange={(event) =>
                        setStatusDraft(event.target.value as TicketStatus)
                      }
                    >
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
                        setPriorityDraft(event.target.value as TicketPriority)
                      }
                    >
                      {(
                        Object.keys(TICKET_PRIORITY_LABELS) as TicketPriority[]
                      ).map((value) => (
                        <option key={value} value={value}>
                          {TICKET_PRIORITY_LABELS[value]}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="pg-field">
                    <span className="pg-label">Assignee</span>
                    <select
                      className="pg-select"
                      value={assignee}
                      onChange={(event) =>
                        setAssigneeDraft(event.target.value)
                      }
                    >
                      <option value="">Unassigned</option>
                      {agents.map((agent) => (
                        <option key={agent.id} value={agent.id}>
                          {agent.email}
                        </option>
                      ))}
                    </select>
                  </label>

                  <button
                    type="button"
                    className="sp-button sp-button--primary"
                    onClick={handleSave}
                    disabled={updateTicket.isPending}
                  >
                    {updateTicket.isPending ? "Saving…" : "Save changes"}
                  </button>

                  <p className="pg-note">
                    Status changes notify the customer and are recorded in the
                    audit log.
                  </p>
                </div>
              ) : (
                <p className="pg-note">
                  Read-only access: changing status, priority or assignee
                  requires the support manager permission.
                </p>
              )}

              <div className="pg-panel-head pg-panel-head--spaced">
                <h2 className="pg-panel-title">Ticket details</h2>
                <UserRound size={16} strokeWidth={1.9} />
              </div>

              <dl className="pg-detail-list">
                <div className="pg-detail-row">
                  <dt>Customer</dt>
                  <dd>
                    <Link
                      to={`/admin/users/${ticket.userId}`}
                      className="sp-text-link"
                    >
                      {ticket.customerEmail}
                    </Link>
                  </dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Reference</dt>
                  <dd className="pg-detail-mono">{ticket.reference}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Category</dt>
                  <dd>{TICKET_CATEGORY_LABELS[ticket.category]}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Opened</dt>
                  <dd>{formatDate(ticket.createdAt)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Last update</dt>
                  <dd>{formatDate(ticket.updatedAt)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Resolved</dt>
                  <dd>{formatDate(ticket.resolvedAt)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Closed</dt>
                  <dd>{formatDate(ticket.closedAt)}</dd>
                </div>
                <div className="pg-detail-row">
                  <dt>Assignee</dt>
                  <dd>{ticket.assigneeEmail ?? "Unassigned"}</dd>
                </div>
              </dl>
            </aside>
          </div>
        </>
      )}
    </>
  );
}
