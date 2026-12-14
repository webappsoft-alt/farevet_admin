import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Image, Modal } from "antd";
import { Calendar, CalendarCheck, FileText, Info, Paperclip, Phone, Send, X } from "lucide-react";
import {
  addChatReport,
  createCallback,
  markChatRead,
  sendNavigatorMessage,
  updateChatCase,
  useCareNavigatorStore,
  useChatThreadPolling,
} from "../../api/careNavigatorApi";
import SavingsReportModal from "../careNavigator/SavingsReportModal";
import BookingModal from "../careNavigator/BookingModal";
import StaffAvatar, { StaffChip } from "../careNavigator/StaffAvatar";
import farevetGuideAvatar from "../assets/png/farevet-guide.jpeg";
import useStaffDirectory, { staffName } from "../careNavigator/useStaffDirectory";
import { getCurrentStaff, navigatorRoleInfo } from "../../lib/adminPermissions";
import {
  CALLBACK_TIMES,
  CALLBACK_TIMEZONES,
  CHAT_PRIORITIES,
  CHAT_STATUSES,
  formatFileSize,
  formatShortTime,
  formatTimestamp,
  futureDate,
  initials,
  latestSavingsReport,
  money,
  staffLabel,
} from "../../lib/careNavigator";
import "../careNavigator/careNavigator.scss";

const INBOX_FILTERS = ["All", "Active", "Flagged", "Closed", "Assigned"];
const MAX_FILES = 3;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_FILE = /\.(pdf|png|jpe?g|webp|txt|docx?|xlsx?|csv)$/i;
const FILE_ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.txt,.doc,.docx,.xls,.xlsx,.csv";


/** Message / inbox times in Eastern Time (admin panel standard). */
const messageTime = (at) => formatShortTime(at);

/* ---------------------------------------------------------------- */
/* Member details card                                               */
/* ---------------------------------------------------------------- */

function MemberCard({ chat }) {
  const pet = chat.pet || {};
  return (
    <article className="cn-member-card" aria-label="Chat member information">
      <div className="cn-qtop">
        <strong>CHAT ID: {chat.id}</strong>
        <span>{chat.status}</span>
      </div>
      <div className="cn-qidentity">
        <div style={{ minWidth: 0 }}>
          <div className="cn-qname">{chat.name}</div>
          <div className="cn-qemail">{chat.email || "No email on file"}</div>
          {chat.phone ? (
            <div className="cn-qphone">
              <Phone size={11} style={{ verticalAlign: -1 }} /> {chat.phone}
            </div>
          ) : null}
        </div>
        <span className="cn-qstatus">{chat.status}</span>
      </div>
      <div className="cn-qrule" />
      <span className="cn-qsection">CAREGIVER INFORMATION</span>
      <div className="cn-qanswer">
        <div className="cn-qquestion">ZIP / Postal</div>
        <div className="cn-qanswer-value">{chat.zip || "Not provided"}</div>
      </div>
      <div className="cn-qanswer">
        <div className="cn-qquestion">Budget</div>
        <div className="cn-qanswer-value">{chat.budget ? money(chat.budget) : "Not provided"}</div>
      </div>
      <span className="cn-qsection">PET INFORMATION</span>
      <div className="cn-qpet">
        <span className="cn-qavatar" aria-hidden>
          🐾
        </span>
        <div className="cn-qpet-info">
          <strong>{pet.name || "Pet"}</strong>
          <div className="cn-qtags">
            {[
              pet.species,
              pet.breed,
              pet.sex,
              pet.size ? `Weight: ${pet.size}` : null,
              `Spayed/Neutered: ${pet.neutered || "N/A"}`,
            ]
              .filter(Boolean)
              .map((tag) => (
                <span className="cn-qchip" key={tag}>
                  {tag}
                </span>
              ))}
          </div>
          {pet.dob ? <div className="cn-qdob">DOB: {pet.dob}</div> : null}
        </div>
      </div>
    </article>
  );
}

/* ---------------------------------------------------------------- */
/* Attachments (chat bubbles + member requests)                       */
/* ---------------------------------------------------------------- */

const isImageAttachment = (a) => /^image\//.test(a?.type || "") || /\.(png|jpe?g|gif|webp)$/i.test(a?.name || a?.fileName || "");

/** Image → thumbnail with antd full-size preview; other files → download card. */
function ChatAttachment({ attachment: a, width = 220 }) {
  const url = a.url;
  if (isImageAttachment(a) && url) {
    return (
      <div style={{ marginTop: 7 }}>
        <Image
          src={url}
          alt={a.name}
          width={width}
          style={{ maxHeight: width, objectFit: "cover", borderRadius: 12, border: "1px solid #ddcaef" }}
          preview={{ zIndex: 2000, mask: "Click to view" }}
        />
      </div>
    );
  }
  return (
    <div className="cn-attachment">
      <span className="cn-attachment-icon">
        <Paperclip />
      </span>
      <div>
        <strong>{a.name}</strong>
        <small>{formatFileSize(a.size)}</small>
        <div>
          {url ? (
            <a href={url} target="_blank" rel="noopener noreferrer" download={a.name}>
              Download file
            </a>
          ) : (
            <span className="cn-expired">File unavailable</span>
          )}
        </div>
      </div>
    </div>
  );
}

/** Confirmation card posted by "Create booking" (an `orders` row). */
function BookingCard({ booking: b }) {
  const when = b.date
    ? `${new Date(`${b.date}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}${b.time ? ` · ${b.time}` : ""}`
    : b.time || "";
  return (
    <div className="cn-booking-card">
      <div className="cn-booking-card-head">
        <CalendarCheck aria-hidden />
        {b.status === "pending" ? "Appointment requested" : "Appointment booked"}
        {b.order_no ? <span>#{b.order_no}</span> : null}
      </div>
      <dl>
        <dt>Clinic</dt>
        <dd>{b.clinic}</dd>
        <dt>Service</dt>
        <dd>{b.service}</dd>
        <dt>When</dt>
        <dd>{when}</dd>
        {b.pet ? (
          <>
            <dt>Pet</dt>
            <dd>{b.pet}</dd>
          </>
        ) : null}
        {b.clinic_phone ? (
          <>
            <dt>Phone</dt>
            <dd>{b.clinic_phone}</dd>
          </>
        ) : null}
      </dl>
      {b.order_id ? <a href={`#/appointments/${b.order_id}`}>Open in Appointments →</a> : null}
    </div>
  );
}

/**
 * "Send your details" / "Request a call" submissions for this chat, including
 * the estimate or bill the member attached on the website form.
 */
function MemberRequests({ requests }) {
  if (!requests.length) return null;
  return (
    <article className="cn-member-requests" aria-label="Member requests and files">
      <h4>Requests &amp; files</h4>
      {requests.map((r) => (
        <div className="cn-request-item" key={r.id}>
          <div className="cn-request-head">
            <span className={`cn-request-type ${r.requestType}`}>
              {r.requestType === "details" ? "Details sent" : "Callback requested"}
            </span>
            <span className="cn-request-time">{formatShortTime(new Date(r.created).toISOString())}</span>
          </div>
          {r.details ? (
            <dl className="cn-request-fields">
              {r.details.service ? (
                <>
                  <dt>Service</dt>
                  <dd>{r.details.service}</dd>
                </>
              ) : null}
              {r.details.clinic_name ? (
                <>
                  <dt>Clinic</dt>
                  <dd>{r.details.clinic_name}</dd>
                </>
              ) : null}
              {r.details.quoted_amount ? (
                <>
                  <dt>Quoted</dt>
                  <dd>{r.details.quoted_amount}</dd>
                </>
              ) : null}
            </dl>
          ) : null}
          {r.requestType !== "details" && (r.date || r.time) ? (
            <div className="cn-request-note">Preferred: {[r.date, r.time, r.tz].filter(Boolean).join(" · ")}</div>
          ) : null}
          {r.reason ? <p className="cn-request-note">{r.reason}</p> : null}
          {r.attachments.length ? (
            <div className="cn-request-files">
              {r.attachments.map((a) => (
                <ChatAttachment key={a.id} attachment={a} width={120} />
              ))}
            </div>
          ) : r.requestType === "details" ? (
            <div className="cn-request-note muted">No file attached</div>
          ) : null}
          <a className="cn-request-link" href={`#/callbacks?id=${r.id}`}>
            Open {r.id} in Callbacks →
          </a>
        </div>
      ))}
    </article>
  );
}

/* ---------------------------------------------------------------- */
/* Manage conversation                                               */
/* ---------------------------------------------------------------- */

function ManageConversation({ chat, staff, me }) {
  const [status, setStatus] = useState(chat.status);
  const [assignedTo, setAssignedTo] = useState(chat.assignedTo || "");
  const [priority, setPriority] = useState(chat.priority || "Normal");
  const [note, setNote] = useState("");
  const [escalating, setEscalating] = useState(false);
  const [escalateTo, setEscalateTo] = useState("");
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setStatus(chat.status);
    setAssignedTo(chat.assignedTo || "");
    setPriority(chat.priority || "Normal");
    setNote("");
    setEscalating(false);
    setReason("");
    setNotice("");
  }, [chat.id, chat.status, chat.assignedTo, chat.priority]);

  const closed = chat.status === "Closed";

  const save = async (patch, action, noteText) => {
    const res = await updateChatCase(chat.id, patch, { action, note: noteText, actor: me });
    setNotice(res?.result ? `${action} — saved.` : "Could not save changes.");
  };

  const confirmClose = (onOk) =>
    Modal.confirm({
      title: "Close this chat?",
      content: "The conversation will be retained and can be reopened.",
      okText: "Close chat",
      onOk,
    });

  const handleSave = () => {
    const doSave = () =>
      save(
        {
          status,
          assignedTo,
          assignedName: staffName(staff, assignedTo),
          priority,
          flagged: status === "Escalated" ? true : status === "Closed" ? false : chat.flagged,
        },
        `Status updated: ${status} · Assigned: ${staffName(staff, assignedTo)}${priority === "Normal" ? "" : ` · Priority: ${priority}`}`,
        note.trim(),
      );
    if (status === "Closed" && !closed) confirmClose(doSave);
    else doSave();
  };

  const handleCloseToggle = () => {
    const next = closed ? "In Review" : "Closed";
    const run = () =>
      save({ status: next, flagged: next === "Closed" ? false : chat.flagged }, closed ? "Chat reopened" : "Chat closed", note.trim());
    if (next === "Closed") confirmClose(run);
    else run();
  };

  const handleEscalate = () => {
    if (!reason.trim()) {
      setNotice("Please enter a reason before flagging this chat.");
      return;
    }
    const target = escalateTo || assignedTo;
    save(
      { flagged: true, status: "Escalated", priority: "High", assignedTo: target, assignedName: staffName(staff, target) },
      `Flagged for ${staffName(staff, target)}`,
      reason.trim(),
    );
  };

  return (
    <div className="cn-manage" aria-label="Chat case management">
      <h4>Manage conversation</h4>
      <p>Update status, assign an owner or escalate a case. Internal notes never appear in the member chat.</p>
      <div style={{ marginBottom: 10, fontSize: 12 }}>
        <span className="cn-muted" style={{ display: "block", marginBottom: 4 }}>Currently assigned to</span>
        <StaffChip staff={chat.assignedTo ? staff.find((s) => String(s.id) === String(chat.assignedTo)) || { id: chat.assignedTo, name: chat.assignedName } : null} />
      </div>
      <div className="cn-manage-grid">
        <div className="cn-field">
          <label htmlFor="cn-chat-status">Conversation status</label>
          <select id="cn-chat-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            {CHAT_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="cn-field">
          <label htmlFor="cn-chat-assigned">Assigned to</label>
          <select id="cn-chat-assigned" value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)}>
            <option value="">Unassigned</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {staffLabel(s)}
                {String(s.id) === String(me.id) ? " — me" : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="cn-field">
          <label htmlFor="cn-chat-priority">Priority</label>
          <select id="cn-chat-priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
            {CHAT_PRIORITIES.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </div>
        <div className="cn-field">
          <label htmlFor="cn-chat-note">Private case note</label>
          <textarea
            id="cn-chat-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Research findings, handoff details, or what needs follow-up. Not visible to members."
          />
        </div>
      </div>
      <div className="cn-manage-actions">
        <button type="button" className="cn-btn primary" onClick={handleSave}>
          Save changes
        </button>
        <button type="button" className="cn-btn escalate" onClick={() => setEscalating((v) => !v)}>
          Flag / Escalate
        </button>
        <button type="button" className={`cn-btn ${closed ? "reopen" : "close"}`} onClick={handleCloseToggle}>
          {closed ? "Reopen chat" : "Close chat"}
        </button>
      </div>

      {escalating ? (
        <div className="cn-escalation">
          <strong>Escalate internally</strong>
          <div className="cn-field">
            <label htmlFor="cn-escalate-to">Send to</label>
            <select id="cn-escalate-to" value={escalateTo} onChange={(e) => setEscalateTo(e.target.value)}>
              <option value="">Keep current owner</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {staffLabel(s)}
                </option>
              ))}
            </select>
          </div>
          <div className="cn-field">
            <label htmlFor="cn-escalate-reason">Reason for escalation *</label>
            <textarea
              id="cn-escalate-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why does this need review? What has already been done?"
            />
          </div>
          <div className="cn-escalation-actions">
            <button type="button" className="cn-btn primary" onClick={handleEscalate}>
              Flag for review
            </button>
            <button type="button" className="cn-btn outline" onClick={() => setEscalating(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      <div className="cn-audit">
        <div className="cn-audit-title">Internal case history</div>
        {(chat.internalHistory || []).length ? (
          chat.internalHistory.map((e, i) => (
            <div className="cn-audit-row" key={`${e.at}-${i}`}>
              <strong>{e.action}</strong>
              {e.note ? <div>{e.note}</div> : null}
              <time>
                {formatTimestamp(e.at)}
                {e.by ? ` · ${e.by}` : ""}
              </time>
            </div>
          ))
        ) : (
          <div className="cn-muted">No internal updates yet.</div>
        )}
      </div>
      <div className="cn-manage-notice" aria-live="polite">
        {notice}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Inline callback form                                              */
/* ---------------------------------------------------------------- */

function QuickCallback({ chat, me, onDone, onCancel }) {
  const firstUserMessage = (chat.messages || []).find((m) => m.role === "member")?.text || "Cost guidance";
  const [form, setForm] = useState({
    phone: chat.phone || "",
    date: futureDate(1),
    time: "",
    tz: CALLBACK_TIMEZONES[0].value,
    reason: firstUserMessage.slice(0, 95),
  });
  const [error, setError] = useState("");
  const set = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (form.date < futureDate(1)) {
      setError("Please select a future date.");
      return;
    }
    const res = await createCallback(
      {
        chatId: chat.id,
        name: chat.name,
        email: chat.email,
        pet: [chat.pet?.name, chat.pet?.species].filter(Boolean).join(" · "),
        location: chat.zip,
        budget: chat.budget || "",
        phone: form.phone.trim(),
        date: form.date,
        time: form.time,
        tz: form.tz,
        reason: form.reason.trim(),
      },
      me,
    );
    onDone?.(res?.id);
  };

  return (
    <div className="cn-callback-inline">
      <h4>Schedule a call</h4>
      <form onSubmit={submit}>
        <div className="cn-field">
          <label htmlFor="cn-quick-phone">Phone number *</label>
          <input id="cn-quick-phone" type="tel" required value={form.phone} onChange={set("phone")} />
        </div>
        <div className="cn-field">
          <label htmlFor="cn-quick-date">Preferred date *</label>
          <input id="cn-quick-date" type="date" required min={futureDate(1)} value={form.date} onChange={set("date")} />
        </div>
        <div className="cn-field">
          <label htmlFor="cn-quick-time">Preferred time *</label>
          <select id="cn-quick-time" required value={form.time} onChange={set("time")}>
            <option value="">Choose time</option>
            {CALLBACK_TIMES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div className="cn-field">
          <label htmlFor="cn-quick-tz">Time zone *</label>
          <select id="cn-quick-tz" value={form.tz} onChange={set("tz")}>
            {CALLBACK_TIMEZONES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div className="cn-field">
          <label htmlFor="cn-quick-reason">Reason for call *</label>
          <input id="cn-quick-reason" required value={form.reason} onChange={set("reason")} />
        </div>
        {error ? <div className="cn-alert error">{error}</div> : null}
        <div className="cn-callback-actions">
          <button type="submit" className="cn-btn primary">
            Add to callback inbox
          </button>
          <button type="button" className="cn-btn outline" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Page                                                              */
/* ---------------------------------------------------------------- */

export default function AskFareVetChat() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { chats, callbacks, loaded } = useCareNavigatorStore();
  const staff = useStaffDirectory();
  const me = getCurrentStaff();

  const [search, setSearch] = useState("");
  const [inboxFilter, setInboxFilter] = useState("All");
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState([]);
  const [attachAlert, setAttachAlert] = useState("");
  const [dropping, setDropping] = useState(false);
  const [showCallback, setShowCallback] = useState(false);
  const [actionAlert, setActionAlert] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [bookingOpen, setBookingOpen] = useState(false);
  const messagesRef = useRef(null);
  const fileRef = useRef(null);
  const composerRef = useRef(null);

  const activeId = params.get("id") || chats[0]?.id || "";
  const chat = chats.find((c) => c.id === activeId) || chats[0] || null;
  const [sending, setSending] = useState(false);
  useChatThreadPolling(chat?.id);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chats.filter((t) => {
      const hay = `${t.name} ${t.pet?.name || ""} ${t.pet?.species || ""} ${t.zip} ${t.id}`.toLowerCase();
      if (q && !hay.includes(q)) return false;
      if (inboxFilter === "Active") return t.status !== "Closed";
      if (inboxFilter === "Closed") return t.status === "Closed";
      if (inboxFilter === "Flagged") return t.flagged;
      // Only chats assigned to the logged-in staff member (unassigned = "").
      if (inboxFilter === "Assigned") return Boolean(t.assignedTo) && String(t.assignedTo) === String(me.id);
      return true;
    });
  }, [chats, search, inboxFilter, me.id]);

  useEffect(() => {
    if (chat?.unread) markChatRead(chat.id);
  }, [chat?.id, chat?.unread]);

  useEffect(() => {
    const el = messagesRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat?.id, chat?.messages?.length]);

  const selectThread = (id) => {
    const next = new URLSearchParams(params);
    next.set("id", id);
    setParams(next, { replace: true });
    setShowCallback(false);
    setActionAlert("");
    setPending([]);
    setAttachAlert("");
  };

  const addFiles = (fileList) => {
    setAttachAlert("");
    const next = [...pending];
    for (const file of Array.from(fileList || [])) {
      if (!ALLOWED_FILE.test(file.name)) {
        setAttachAlert("Supported files: PDF, images, Word, Excel, CSV and TXT.");
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        setAttachAlert("File too large. Maximum 10 MB per file.");
        continue;
      }
      if (next.length >= MAX_FILES) {
        setAttachAlert("Attach up to three files per message.");
        break;
      }
      next.push({ id: `att-${Date.now()}-${Math.random().toString(36).slice(2)}`, file });
    }
    setPending(next);
  };

  const closed = chat?.status === "Closed";

  const handleSend = async (e) => {
    e?.preventDefault();
    if (!chat) return;
    if (closed) {
      setAttachAlert("Reopen this chat before sending.");
      return;
    }
    const text = draft.trim();
    if (!text && !pending.length) {
      setAttachAlert("Write a message or attach a file.");
      return;
    }
    if (sending) return;
    setSending(true);
    try {
      const res = await sendNavigatorMessage(chat.id, { text, files: pending.map((p) => p.file) });
      if (!res?.result) throw new Error("not sent");
      setDraft("");
      setPending([]);
      if (composerRef.current) composerRef.current.style.height = "auto";
      setAttachAlert("");
    } catch {
      setAttachAlert("The message could not be sent. Please try again.");
    } finally {
      setSending(false);
    }
  };

  if (!chat) {
    if (!loaded) {
      return (
        <main className="cn">
          <div className="cn-empty">
            <h3>Loading conversations…</h3>
          </div>
        </main>
      );
    }
    return (
      <main className="cn">
        <div className="cn-empty">
          <h3>No Ask FareVet conversations yet</h3>
          <p>Member conversations will appear here once they start an Ask FareVet chat.</p>
        </div>
      </main>
    );
  }

  const lastReport = (chat.guidanceReports || []).at(-1);
  const chatRequests = (callbacks || []).filter((c) => c.chatId === chat.id).sort((a, b) => b.created - a.created);
  const lastSavings = latestSavingsReport(chat.guidanceReports);

  return (
    <main className="cn">
      <div className="cn-heading">
        <div className="cn-eyebrow">Requests &amp; support</div>
        <h2 className="cn-title">Ask FareVet Chat</h2>
        <p className="cn-subtext">Reply to members, research cost questions, and schedule callbacks.</p>
      </div>
      <div className="cn-banner">
        <Info aria-hidden />
        <span>
          <strong>Ask FareVet member inbox.</strong> Separate from clinic/vet chat in{" "}
          <a href="#/chat">Chat</a>. Messages, files and case updates are saved to api.php.
        </span>
      </div>

      <div className="cn-chat-layout" aria-label="Ask FareVet member chat">
        {/* Inbox */}
        <section className="cn-inbox">
          <div className="cn-inbox-head">
            <h3>
              Conversations <span className="cn-pill">{chats.length}</span>
            </h3>
            <p>Member messages and ongoing cost questions</p>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search member or pet..."
              aria-label="Search member chats"
            />
            <div className="cn-inbox-filters">
              {INBOX_FILTERS.map((f) => (
                <button key={f} type="button" className={inboxFilter === f ? "active" : ""} onClick={() => setInboxFilter(f)}>
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div className="cn-thread-list">
            {visible.length ? (
              visible.map((t) => {
                const last = t.messages[t.messages.length - 1] || { text: t.lastMessage, at: t.lastMessageAt };
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => selectThread(t.id)}
                    className={`cn-thread ${t.id === chat.id ? "on" : ""} ${t.status === "Closed" ? "closed" : ""} ${t.flagged ? "flagged" : ""}`}
                  >
                    <span className="cn-thread-avatar">{initials(t.name)}</span>
                    <span className="cn-thread-body">
                      <span className="cn-thread-name">
                        {t.name} <small>{last.at ? messageTime(last.at) : ""}</small>
                      </span>
                      <span className="cn-thread-pet">
                        {[t.pet?.name, t.pet?.species].filter(Boolean).join(" · ")} · {t.zip}
                      </span>
                      <span className="cn-thread-preview">
                        {last.text || (last.attachments?.length ? "📎 Attachment" : "No messages")}
                      </span>
                      <span className="cn-thread-status">
                        {t.status} · {t.assignedTo ? t.assignedName || staffName(staff, t.assignedTo) : "Unassigned"}
                        {t.flagged ? " · ⚑ Escalated" : ""}
                      </span>
                    </span>
                    {t.unread ? <span className="cn-thread-unread">{t.unreadCount || 1}</span> : null}
                  </button>
                );
              })
            ) : (
              <div className="cn-empty">No conversations found.</div>
            )}
          </div>
        </section>

        {/* Conversation */}
        <section className="cn-conversation">
          <div className="cn-convo-top">
            <div>
              <strong>{chat.name}</strong>
              <small>
                {[chat.pet?.name, chat.pet?.species].filter(Boolean).join(" · ")} · {chat.zip} · FareVet Cost Navigation
              </small>
            </div>
            <div className="cn-convo-statusbar">
              <span className={`cn-smallstatus ${closed ? "closed" : chat.flagged ? "flagged" : ""}`}>
                {chat.flagged ? `⚑ ${chat.status}` : chat.status}
              </span>
              <button className="cn-btn outline tiny" type="button" onClick={() => setShowCallback((v) => !v)}>
                <Calendar /> Schedule call
              </button>
            </div>
          </div>

          <div className="cn-messages" ref={messagesRef} role="log" aria-live="polite">
            <div className="cn-chat-date">MEMBER CONVERSATION</div>
            {chat.messages.map((m) => (
              <div key={m.id} className={`cn-bubble-wrap ${m.role === "member" ? "member" : "navigator"}`}>
                <div>
                  {m.text ? <div className="cn-bubble">{m.text}</div> : null}
                  {m.booking ? <BookingCard booking={m.booking} /> : null}
                  {(m.attachments || []).map((a) => (
                    <ChatAttachment key={a.id} attachment={a} />
                  ))}
                  <div className="cn-bubble-meta">
                    {m.role === "navigator" ? (
                      (() => {
                        // Photo + role from the sender's Sub-Admin profile (falls back to the
                        // photo stored on the message when the profile isn't loaded).
                        const sender = staff.find((s) => String(s.id) === String(m.senderId));
                        const name = m.senderName || sender?.name || "Care Navigator";
                        return (
                          <>
                            <StaffAvatar staff={{ name, image: sender?.image || m.senderImage || "" }} size={20} />
                            <strong className="cn-meta-name">{String(m.senderId) === String(me.id) ? "You" : name}</strong>
                            <span className="cn-meta-role navigator">
                              {navigatorRoleInfo(sender?.navigatorRole)?.short || (String(m.senderId) === "0" ? "Admin" : "Care Navigator")}
                            </span>
                          </>
                        );
                      })()
                    ) : m.role === "guide" ? (
                      <>
                        <StaffAvatar staff={{ name: "FareVet Guide", image: farevetGuideAvatar }} size={20} />
                        <strong className="cn-meta-name">FareVet Guide</strong>
                        <span className="cn-meta-role">Automated</span>
                      </>
                    ) : (
                      <>
                        <strong className="cn-meta-name">{chat.name}</strong>
                        <span className="cn-meta-role member">Member</span>
                      </>
                    )}
                    <span className="cn-meta-time">{messageTime(m.at)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <form
            className={`cn-compose ${dropping ? "dropping" : ""}`}
            onSubmit={handleSend}
            onDragOver={(e) => {
              e.preventDefault();
              if (!closed) setDropping(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setDropping(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDropping(false);
              if (!closed) addFiles(e.dataTransfer?.files);
            }}
          >
            <div className={`cn-composer-box ${closed ? "is-disabled" : ""}`}>
              {pending.length ? (
                <div className="cn-pending-files" aria-live="polite">
                  {pending.map(({ id, file }) => (
                    <div className="cn-pending-file" key={id}>
                      <Paperclip aria-hidden />
                      <strong title={file.name}>{file.name}</strong>
                      <small>{formatFileSize(file.size)}</small>
                      <button
                        type="button"
                        aria-label={`Remove ${file.name}`}
                        title="Remove"
                        onClick={() => setPending((p) => p.filter((x) => x.id !== id))}
                      >
                        <X aria-hidden />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
              <textarea
                ref={composerRef}
                aria-label="Navigator message"
                rows={1}
                value={draft}
                disabled={closed}
                onChange={(e) => {
                  setDraft(e.target.value);
                  e.target.style.height = "auto";
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder={closed ? "This chat is closed. Reopen it to send a reply." : "Write a reply as FareVet Care Navigator…"}
              />
              <div className="cn-composer-toolbar">
                <button
                  type="button"
                  className="cn-composer-icon"
                  title="Attach files (PDF, images, Office, text — up to 3 × 10 MB)"
                  aria-label="Attach files"
                  disabled={closed}
                  onClick={() => fileRef.current?.click()}
                >
                  <Paperclip aria-hidden />
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  multiple
                  hidden
                  accept={FILE_ACCEPT}
                  onChange={(e) => {
                    addFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                <span className="cn-composer-hint">
                  <kbd>Enter</kbd> to send · <kbd>Shift</kbd> + <kbd>Enter</kbd> new line · drop files here
                </span>
                <button className="cn-composer-send" type="submit" disabled={closed || sending || (!draft.trim() && !pending.length)}>
                  <Send aria-hidden />
                  <span>{sending ? "Sending…" : "Send"}</span>
                </button>
              </div>
            </div>
            {attachAlert ? (
              <div className="cn-attachment-alert" role="status">
                {attachAlert}
              </div>
            ) : null}
          </form>
        </section>

        {/* Right panel */}
        <section className="cn-member-panel">
          <h3>Member details</h3>
          <MemberCard chat={chat} />
          <MemberRequests requests={chatRequests} />

          <div>
            <div className="cn-savings-entry">
              <h4>Cost guidance &amp; savings</h4>
              <p>Record what you found for this member, your notes and potential or confirmed savings.</p>
              <button type="button" className="cn-btn primary block" onClick={() => setReportOpen(true)}>
                <FileText /> Record Savings &amp; Findings
              </button>
              <div className="cn-savings-last">
                {lastReport ? (
                  <>
                    <span className="cn-evidence-tag">
                      {lastReport.outcome === "confirmed" ? "Confirmed" : lastReport.outcome === "potential" ? "Potential" : "Guidance recorded"}
                    </span>
                    <div>
                      <strong>{lastReport.service}</strong>
                    </div>
                    {lastSavings ? (
                      <div>
                        {lastSavings.outcome === "confirmed" ? "Confirmed" : "Potential"} savings:{" "}
                        <strong>{money(lastSavings.savings, { cents: true })}</strong>
                      </div>
                    ) : null}
                    <div>Saved {formatTimestamp(lastReport.at, { month: "short", day: "numeric" })}</div>
                  </>
                ) : (
                  "No outcome report recorded for this chat yet."
                )}
              </div>
            </div>

            <ManageConversation chat={chat} staff={staff} me={me} />

            <span className="cn-chat-flag">
              {chat.flagged ? `⚑ Flagged for ${chat.assignedName || "review"}` : chat.status}
            </span>
            <button
              className="cn-btn primary block"
              type="button"
              style={{ marginBottom: 8 }}
              onClick={() => setBookingOpen(true)}
              disabled={!chat.userId || chat.userId === "0"}
              title="Book an appointment at a FareVet clinic and send the confirmation in this chat"
            >
              <CalendarCheck /> Create booking &amp; send confirmation
            </button>
            <div className="cn-side-actions">
              <button className="cn-btn outline" type="button" onClick={() => setShowCallback((v) => !v)}>
                <Calendar /> Schedule callback
              </button>
              <button className="cn-btn subtle" type="button" onClick={() => navigate("/callbacks")}>
                <Phone /> View callback list
              </button>
            </div>
            {showCallback ? (
              <QuickCallback
                key={chat.id}
                chat={chat}
                me={me}
                onCancel={() => setShowCallback(false)}
                onDone={(id) => {
                  setShowCallback(false);
                  setActionAlert(`Callback ${id} added to the callback inbox.`);
                }}
              />
            ) : null}
            <div className="cn-chat-alert" aria-live="polite">
              {actionAlert}
            </div>
          </div>
        </section>
      </div>

      <BookingModal
        open={bookingOpen}
        chat={chat}
        onClose={() => setBookingOpen(false)}
        onBooked={(res) => setActionAlert(`Booking ${res.orderNo ? `#${res.orderNo} ` : ""}created and confirmation sent to ${chat.name}.`)}
      />

      <SavingsReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        intro={`${chat.name} · ${[chat.pet?.name, chat.pet?.species].filter(Boolean).join(" · ")} · ZIP/postal ${chat.zip}. Record findings for the selected chat. Only your team can view these internal notes.`}
        history={chat.guidanceReports}
        onSave={(report) => addChatReport(chat.id, report, me)}
      />
    </main>
  );
}
