import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  LifeBuoy,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  X,
} from "lucide-react";

import {
  useCloseSupportTicket,
  useCreateSupportTicket,
  useReplySupportTicket,
  useSupportTicket,
  useSupportTickets,
  type SupportTicketSummary,
  type TicketCategory,
  type TicketPriority,
  type TicketStatus,
} from "./support-api";
import { useConfirm } from "../../components/ui/confirm-dialog";
import { getApiErrorMessage } from "../../lib/errors";
import {
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
  TICKET_STATUS_TONE,
} from "./support-labels";
import "../shared/pages.css";

const statusLabels: Record<TicketStatus, string> = {
  ...TICKET_STATUS_LABELS,
  WAITING_CUSTOMER: "Waiting for you",
};

const timeFormatter = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
});

type Feedback = { tone: "success" | "error"; message: string } | null;

function TicketRow({
  ticket,
  active,
  onSelect,
}: {
  ticket: SupportTicketSummary;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={`pg-ticket-row ${active ? "is-active" : ""}`}
      onClick={onSelect}
    >
      <span className="pg-ticket-main">
        <span className="pg-ticket-title">{ticket.subject}</span>
        <span className="pg-ticket-meta">
          {ticket.reference} · {TICKET_CATEGORY_LABELS[ticket.category]} ·{" "}
          {timeFormatter.format(new Date(ticket.updatedAt))}
        </span>
      </span>
      <span className={`pg-badge pg-badge--${TICKET_STATUS_TONE[ticket.status]}`}>
        {statusLabels[ticket.status]}
      </span>
    </button>
  );
}

export function SupportPage() {
  const [status, setStatus] = useState<TicketStatus | "">("");
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [showForm, setShowForm] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const [category, setCategory] = useState<TicketCategory>("GENERAL");
  const [priority, setPriority] = useState<TicketPriority>("NORMAL");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [reply, setReply] = useState("");
  const confirm = useConfirm();

  const { tickets, isLoading, isError, refetch } = useSupportTickets(
    status || undefined,
  );
  const activeId = selectedId ?? tickets[0]?.id;
  const ticketQuery = useSupportTicket(activeId);
  const ticket = ticketQuery.ticket;

  const createTicket = useCreateSupportTicket();
  const replyTicket = useReplySupportTicket(activeId);
  const closeTicket = useCloseSupportTicket(activeId);

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    if (subject.trim().length < 5) {
      setFeedback({
        tone: "error",
        message: "Add a subject of at least 5 characters.",
      });
      return;
    }

    if (description.trim().length < 10) {
      setFeedback({
        tone: "error",
        message: "Describe the issue with at least 10 characters.",
      });
      return;
    }

    createTicket.mutate(
      {
        category,
        priority,
        subject: subject.trim(),
        description: description.trim(),
      },
      {
        onSuccess: (created) => {
          setSelectedId(created.id);
          setShowForm(false);
          setSubject("");
          setDescription("");
          setCategory("GENERAL");
          setPriority("NORMAL");
          setFeedback({
            tone: "success",
            message: `Ticket ${created.reference} was created.`,
          });
        },
        onError: (error) => {
          setFeedback({
            tone: "error",
            message: getApiErrorMessage(error, "Unable to open a ticket."),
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

    replyTicket.mutate(reply.trim(), {
      onSuccess: () => {
        setReply("");
        setFeedback({
          tone: "success",
          message: "Your reply was added.",
        });
      },
      onError: (error) => {
        setFeedback({
          tone: "error",
          message: getApiErrorMessage(error, "Unable to send your reply."),
        });
      },
    });
  }

  async function handleClose() {
    const approved = await confirm({
      title: "Close this ticket?",
      description:
        "You will not be able to reply after closing. Open a new ticket if you need further help.",
      confirmLabel: "Close ticket",
      tone: "danger",
    });

    if (!approved) {
      return;
    }

    setFeedback(null);

    closeTicket.mutate(undefined, {
      onSuccess: () => {
        setFeedback({ tone: "success", message: "Ticket closed." });
      },
      onError: (error) => {
        setFeedback({
          tone: "error",
          message: getApiErrorMessage(error, "Unable to close the ticket."),
        });
      },
    });
  }

  const isClosed = ticket?.status === "CLOSED";

  return (
    <>
      <section className="pg-page-header">
        <div>
          <p className="sp-eyebrow">SUPPORT</p>
          <h1 className="sp-page-title">Support Center</h1>
          <p className="sp-page-description">
            Open a ticket, report a problem, or submit a complaint. Every
            conversation is tracked here.
          </p>
        </div>

        <button
          type="button"
          className="sp-button sp-button--primary"
          onClick={() => setShowForm((current) => !current)}
        >
          {showForm ? <X size={15} /> : <Plus size={15} />}
          {showForm ? "Cancel" : "Open a ticket"}
        </button>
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

      {showForm && (
        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">New ticket or complaint</h2>
            <LifeBuoy size={17} strokeWidth={1.9} />
          </div>

          <form className="pg-form" onSubmit={handleCreate}>
            <div className="pg-form-row">
              <label className="pg-field">
                <span className="pg-label">Category</span>
                <select
                  className="pg-select"
                  value={category}
                  onChange={(event) =>
                    setCategory(event.target.value as TicketCategory)
                  }
                >
                  {(Object.keys(TICKET_CATEGORY_LABELS) as TicketCategory[]).map(
                    (value) => (
                      <option key={value} value={value}>
                        {TICKET_CATEGORY_LABELS[value]}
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
                    setPriority(event.target.value as TicketPriority)
                  }
                >
                  {(Object.keys(TICKET_PRIORITY_LABELS) as TicketPriority[]).map(
                    (value) => (
                      <option key={value} value={value}>
                        {TICKET_PRIORITY_LABELS[value]}
                      </option>
                    ),
                  )}
                </select>
              </label>
            </div>

            <label className="pg-field">
              <span className="pg-label">Subject</span>
              <input
                className="pg-input"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                maxLength={140}
                minLength={5}
                placeholder="Short summary of the issue"
                required
              />
            </label>

            <label className="pg-field">
              <span className="pg-label">Description</span>
              <textarea
                className="pg-textarea"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={5000}
                minLength={10}
                rows={5}
                placeholder="Explain what happened, including any transaction reference."
                required
              />
              <span className="pg-helper">
                Complaints are automatically marked as high priority.
              </span>
            </label>

            <button
              type="submit"
              className="sp-button sp-button--primary"
              disabled={createTicket.isPending}
            >
              {createTicket.isPending ? "Submitting…" : "Submit ticket"}
            </button>
          </form>
        </section>
      )}

      <div className="pg-grid-2">
        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">Your tickets</h2>
            <MessageSquare size={17} strokeWidth={1.9} />
          </div>

          <label className="pg-field">
            <span className="pg-label">Filter by status</span>
            <select
              className="pg-select"
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as TicketStatus | "")
              }
            >
              <option value="">All statuses</option>
              {(Object.keys(statusLabels) as TicketStatus[]).map((value) => (
                <option key={value} value={value}>
                  {statusLabels[value]}
                </option>
              ))}
            </select>
          </label>

          {isLoading && (
            <div className="pg-empty pg-empty--compact">
              <RefreshCw size={18} className="sp-loading-icon" />
              <span>Loading tickets…</span>
            </div>
          )}

          {!isLoading && isError && (
            <div className="pg-empty pg-empty--compact">
              <AlertCircle size={20} strokeWidth={1.8} />
              <span>Unable to load your tickets.</span>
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
              <LifeBuoy size={20} strokeWidth={1.8} />
              <span>No tickets yet. Open one if you need help.</span>
            </div>
          )}

          {!isLoading && !isError && tickets.length > 0 && (
            <div className="pg-ticket-list">
              {tickets.map((item) => (
                <TicketRow
                  key={item.id}
                  ticket={item}
                  active={item.id === activeId}
                  onSelect={() => {
                    setSelectedId(item.id);
                    setFeedback(null);
                  }}
                />
              ))}
            </div>
          )}
        </section>

        <section className="pg-panel">
          <div className="pg-panel-head">
            <h2 className="pg-panel-title">Conversation</h2>
            {ticket && (
              <span className="pg-ticket-ref">{ticket.reference}</span>
            )}
          </div>

          {!activeId && (
            <div className="pg-empty pg-empty--compact">
              <MessageSquare size={20} strokeWidth={1.8} />
              <span>Select a ticket to read the conversation.</span>
            </div>
          )}

          {activeId && ticketQuery.isLoading && (
            <div className="pg-empty pg-empty--compact">
              <RefreshCw size={18} className="sp-loading-icon" />
              <span>Loading conversation…</span>
            </div>
          )}

          {activeId && ticketQuery.isError && (
            <div className="pg-empty pg-empty--compact">
              <AlertCircle size={20} strokeWidth={1.8} />
              <span>Unable to load this ticket.</span>
              <button
                type="button"
                className="sp-button"
                onClick={() => void ticketQuery.refetch()}
              >
                Try again
              </button>
            </div>
          )}

          {ticket && (
            <>
              <div className="pg-ticket-summary">
                <strong>{ticket.subject}</strong>
                <span className="pg-ticket-meta">
                  {TICKET_CATEGORY_LABELS[ticket.category]} ·{" "}
                  {TICKET_PRIORITY_LABELS[ticket.priority]} priority
                </span>
                <span
                  className={`pg-badge pg-badge--${TICKET_STATUS_TONE[ticket.status]}`}
                >
                  {statusLabels[ticket.status]}
                </span>
              </div>

              <div className="pg-thread">
                {ticket.messages.map((message) => (
                  <article
                    key={message.id}
                    className={`pg-thread-message ${
                      message.authorRole === "STAFF"
                        ? "pg-thread-message--staff"
                        : ""
                    }`}
                  >
                    <div className="pg-thread-head">
                      <span>
                        {message.authorRole === "STAFF"
                          ? "SentinelPay support"
                          : "You"}
                      </span>
                      <span>
                        {timeFormatter.format(new Date(message.createdAt))}
                      </span>
                    </div>
                    <p>{message.body}</p>
                  </article>
                ))}
              </div>

              {isClosed ? (
                <p className="pg-note">
                  This ticket is closed. Open a new ticket if you need
                  further help.
                </p>
              ) : (
                <form className="pg-thread-form" onSubmit={handleReply}>
                  <label className="pg-field">
                    <span className="pg-label">Reply</span>
                    <textarea
                      className="pg-textarea"
                      value={reply}
                      onChange={(event) => setReply(event.target.value)}
                      maxLength={5000}
                      rows={4}
                      placeholder="Add more details for the support team."
                      required
                    />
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
                      {replyTicket.isPending ? "Sending…" : "Send reply"}
                    </button>
                    <button
                      type="button"
                      className="sp-button"
                      onClick={handleClose}
                      disabled={closeTicket.isPending}
                    >
                      {closeTicket.isPending ? "Closing…" : "Close ticket"}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}
