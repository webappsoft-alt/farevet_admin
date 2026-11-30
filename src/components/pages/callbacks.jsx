import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Calendar, Check, ClipboardList, FileText, MessageCircle, Plus, Search, X } from "lucide-react";
import {
  addCallbackReport,
  createCallback,
  updateCallback,
  useCareNavigatorStore,
} from "../../api/careNavigatorApi";
import ReportFields from "../careNavigator/ReportFields";
import { StaffChip } from "../careNavigator/StaffAvatar";
import { markCallbacksSeen } from "../careNavigator/useInboxAlerts";
import useStaffDirectory, { staffName } from "../careNavigator/useStaffDirectory";
import { getCurrentStaff } from "../../lib/adminPermissions";
import {
  CALLBACK_STATUSES,
  CALLBACK_TIMES,
  CALLBACK_TIMEZONES,
  CALL_PROBLEM_CATEGORIES,
  EMPTY_REPORT_FORM,
  buildReport,
  formatClock,
  formatDate,
  formatTimeZone,
  formatTimestamp,
  futureDate,
  money,
  outcomeHasSavings,
  outcomeLabel,
  savingsTotals,
  staffLabel,
} from "../../lib/careNavigator";
import "../careNavigator/careNavigator.scss";

const LIST_FILTERS = ["All", "Requested", "Scheduled", "In progress", "Waiting", "Completed"];

const statusClass = (s) => String(s || "").toLowerCase().replace(/ /g, "-");
const StatusChip = ({ status }) => <span className={`cn-status ${statusClass(status)}`}>{status}</span>;

const CALL_REPORT_LABELS = {
  service: "Problem category *",
  original: "Original quote (USD)",
  alternative: "Comparable lower cost (USD)",
  outcome: "Outcome *",
  clinic: "Clinic / price source",
  problem: "Call notes / member's problem *",
  research: "What did we research? *",
  findings: "Findings and practical next steps *",
  evidence: "Verification / evidence",
};

const emptyCallReport = () => ({ ...EMPTY_REPORT_FORM, service: CALL_PROBLEM_CATEGORIES[0], outcome: "guidance" });

/* ---------------------------------------------------------------- */
/* New callback request (staff-created)                              */
/* ---------------------------------------------------------------- */

function NewCallbackModal({ open, onClose, onCreated, me }) {
  const blank = {
    name: "",
    pet: "",
    location: "",
    phone: "",
    date: futureDate(1),
    time: "",
    tz: CALLBACK_TIMEZONES[0].value,
    budget: "",
    reason: "",
  };
  const [form, setForm] = useState(blank);
  const [error, setError] = useState("");
  useEffect(() => {
    if (open) {
      setForm(blank);
      setError("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!open) return null;
  const set = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (form.date < futureDate(1)) {
      setError("Select a future date.");
      return;
    }
    const res = await createCallback({ ...form, name: form.name.trim(), reason: form.reason.trim() }, me);
    if (!res?.result) {
      setError("The callback could not be saved. Please try again.");
      return;
    }
    onCreated?.(res?.id);
    onClose();
  };

  return createPortal(
    <div className="cn-modal" role="dialog" aria-modal="true" aria-labelledby="cn-new-cb" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cn-modal-card">
        <button type="button" className="cn-close-x" aria-label="Close" onClick={onClose}>
          <X />
        </button>
        <div className="cn-eyebrow">Ask FareVet · Callback inbox</div>
        <h2 id="cn-new-cb">New callback request</h2>
        <p className="cn-intro">Log a call request on behalf of a member. It appears in the callback inbox as Requested.</p>
        <form onSubmit={submit}>
          <div className="cn-report-grid">
            <div className="cn-field">
              <label htmlFor="cb-name">Member name *</label>
              <input id="cb-name" required value={form.name} onChange={set("name")} />
            </div>
            <div className="cn-field">
              <label htmlFor="cb-pet">Pet *</label>
              <input id="cb-pet" required placeholder="e.g. Milo · Dog" value={form.pet} onChange={set("pet")} />
            </div>
            <div className="cn-field">
              <label htmlFor="cb-zip">ZIP / postal code *</label>
              <input id="cb-zip" required value={form.location} onChange={set("location")} />
            </div>
            <div className="cn-field">
              <label htmlFor="cb-phone">Phone number *</label>
              <input id="cb-phone" type="tel" required value={form.phone} onChange={set("phone")} />
            </div>
            <div className="cn-field">
              <label htmlFor="cb-date">Preferred date *</label>
              <input id="cb-date" type="date" required min={futureDate(1)} value={form.date} onChange={set("date")} />
            </div>
            <div className="cn-field">
              <label htmlFor="cb-time">Preferred time *</label>
              <select id="cb-time" required value={form.time} onChange={set("time")}>
                <option value="">Choose a time</option>
                {CALLBACK_TIMES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="cn-field">
              <label htmlFor="cb-tz">Time zone *</label>
              <select id="cb-tz" value={form.tz} onChange={set("tz")}>
                {CALLBACK_TIMEZONES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="cn-field">
              <label htmlFor="cb-budget">Budget (optional)</label>
              <input id="cb-budget" type="number" min="0" value={form.budget} onChange={set("budget")} />
            </div>
            <div className="cn-field full">
              <label htmlFor="cb-reason">What does the member need help with? *</label>
              <textarea id="cb-reason" required value={form.reason} onChange={set("reason")} />
            </div>
          </div>
          <div className="cn-form-error">{error}</div>
          <div className="cn-modal-actions">
            <button type="button" className="cn-btn outline" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="cn-btn primary">
              <Calendar /> Add callback request
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

/* ---------------------------------------------------------------- */
/* Callback detail                                                   */
/* ---------------------------------------------------------------- */

function CallbackDetail({ callback, staff, me, onOpenChat }) {
  const [status, setStatus] = useState(callback.status);
  const [assignedTo, setAssignedTo] = useState(callback.assignedTo || "");
  const [report, setReport] = useState(emptyCallReport);
  const [alert, setAlert] = useState(null);

  useEffect(() => {
    setStatus(callback.status);
    setAssignedTo(callback.assignedTo || "");
    setReport(emptyCallReport());
    setAlert(null);
  }, [callback.id, callback.status, callback.assignedTo]);

  const persist = async (withReport) => {
    let built = null;
    if (withReport) {
      const { error, report: r } = buildReport(report, {
        requireCompleted: true,
        isCompleted: status === "Completed",
        author: me.name,
      });
      if (error) {
        setAlert({ type: "error", text: error });
        return;
      }
      built = r;
    }
    const updated = await updateCallback(callback.id, { status, assignedTo, assignedName: staffName(staff, assignedTo) }, me);
    const saved = built ? await addCallbackReport(callback.id, built) : { result: true };
    if (!updated?.result || !saved?.result) {
      setAlert({ type: "error", text: "Could not save to the server. Please try again." });
      return;
    }
    setReport(emptyCallReport());
    setAlert({ type: "success", text: withReport ? "Call report saved." : "Callback status updated." });
  };

  const notes = (callback.notes || []).slice().reverse();

  return (
    <div className="cn-details">
      <div className="cn-details-top">
        <div>
          <div className="cn-detail-id">
            {callback.requestType === "details" ? "MEMBER DETAILS" : "CALLBACK"} {callback.id}
          </div>
          <h2>{callback.name}</h2>
          <p className="cn-detail-intro">
            {callback.pet} · {callback.location}
          </p>
          <div style={{ fontSize: 12, marginTop: -10, marginBottom: 14 }}>
            <StaffChip staff={callback.assignedTo ? staff.find((s) => String(s.id) === String(callback.assignedTo)) || { id: callback.assignedTo, name: callback.assignedName } : null} />
          </div>
        </div>
        <StatusChip status={callback.status} />
      </div>

      <div className="cn-details-stats">
        <div className="cn-statbox">
          <div className="cn-key">Date</div>
          <div className="cn-value">{formatDate(callback.date)}</div>
        </div>
        <div className="cn-statbox">
          <div className="cn-key">Requested time</div>
          <div className="cn-value">{formatClock(callback.time)}</div>
        </div>
        <div className="cn-statbox">
          <div className="cn-key">Time zone</div>
          <div className="cn-value">{formatTimeZone(callback.tz)}</div>
        </div>
      </div>

      <div className="cn-section-label">
        <ClipboardList /> Member request
      </div>
      <div className="cn-info-grid">
        <div className="cn-info">
          <div className="cn-k">Phone number</div>
          <div className="cn-v">{callback.phone || "Not provided"}</div>
        </div>
        <div className="cn-info">
          <div className="cn-k">Budget</div>
          <div className="cn-v">{callback.budget ? money(callback.budget) : "Not provided"}</div>
        </div>
        <div className="cn-info">
          <div className="cn-k">Pet</div>
          <div className="cn-v">{callback.pet || "Not provided"}</div>
        </div>
        <div className="cn-info">
          <div className="cn-k">ZIP / postal</div>
          <div className="cn-v">{callback.location || "Not provided"}</div>
        </div>
        <div className="cn-info wide">
          <div className="cn-k">What the member needs</div>
          <div className="cn-v">{callback.reason}</div>
        </div>
        {callback.details
          ? [
              ["Service / procedure", callback.details.service],
              ["Clinic", callback.details.clinic_name],
              ["Quoted / billed amount", callback.details.quoted_amount],
            ]
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div className="cn-info" key={k}>
                  <div className="cn-k">{k}</div>
                  <div className="cn-v">{v}</div>
                </div>
              ))
          : null}
        {callback.attachments?.length ? (
          <div className="cn-info wide">
            <div className="cn-k">Attachments</div>
            <div className="cn-v">
              {callback.attachments.map((a) => (
                <div key={a.id}>
                  <a href={a.url} target="_blank" rel="noopener noreferrer">
                    {a.name}
                  </a>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
      {callback.chatId ? (
        <button className="cn-btn outline" type="button" style={{ marginTop: 12 }} onClick={() => onOpenChat(callback.chatId)}>
          <MessageCircle /> Open member conversation
        </button>
      ) : null}

      <div className="cn-section-label">
        <Calendar /> Manage callback
      </div>
      <div className="cn-formgrid">
        <div className="cn-field">
          <label htmlFor="cb-status">Call status</label>
          <select id="cb-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            {CALLBACK_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="cn-field">
          <label htmlFor="cb-assignee">Assigned to</label>
          <select id="cb-assignee" value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)}>
            <option value="">Unassigned</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {staffLabel(s)}
                {String(s.id) === String(me.id) ? " — me" : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="cn-divider" />
      <div className="cn-section-label">
        <FileText /> Care Navigator call report
      </div>
      <p className="cn-muted" style={{ margin: "-6px 0 14px" }}>
        Record the member&apos;s problem, what FareVet researched and the outcome of the assistance. Savings are optional;
        confirmed savings require evidence and a Completed status.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          persist(true);
        }}
      >
        <ReportFields form={report} setForm={setReport} labels={CALL_REPORT_LABELS} serviceAsCategory idPrefix="cb-report" />
        <div className="cn-actionrow">
          <button className="cn-btn outline" type="button" onClick={() => persist(false)}>
            Save status only
          </button>
          <button className="cn-btn primary" type="submit">
            <Check /> Save call report
          </button>
        </div>
        {alert ? <div className={`cn-alert ${alert.type}`}>{alert.text}</div> : null}
      </form>

      <div className="cn-divider" />
      <div className="cn-section-label">
        <ClipboardList /> Previous reports ({notes.length})
      </div>
      {notes.length ? (
        notes.map((n) => (
          <article className="cn-note" key={n.id || n.at}>
            <div className="cn-note-top">
              <span>{n.service}</span>
              <time>{formatTimestamp(n.at, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time>
            </div>
            <p>{n.problem}</p>
            <p>
              <strong>Research:</strong> {n.research}
            </p>
            <p>
              <strong>Next steps:</strong> {n.findings}
            </p>
            <div className="cn-outcome">
              {outcomeLabel(n.outcome)}
              {outcomeHasSavings(n.outcome) && n.savings ? ` · ${n.outcome === "confirmed" ? "Confirmed" : "Potential"} ${money(n.savings)}` : ""}
            </div>
          </article>
        ))
      ) : (
        <div className="cn-muted">No reports saved yet. After a call, record what was discussed and what the navigator found.</div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Page                                                              */
/* ---------------------------------------------------------------- */

export default function Callbacks() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { callbacks, loaded } = useCareNavigatorStore();
  const staff = useStaffDirectory();
  const me = getCurrentStaff();
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [newOpen, setNewOpen] = useState(false);

  const selectedId = params.get("id") || callbacks[0]?.id || "";
  const selected = callbacks.find((c) => c.id === selectedId) || null;

  // Opening a request clears its "new callback request" alert for this staff member.
  useEffect(() => {
    if (selected?.id) markCallbacksSeen([selected.id]);
  }, [selected?.id]);

  const select = (id) => {
    const next = new URLSearchParams(params);
    next.set("id", id);
    setParams(next, { replace: true });
  };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return callbacks.filter(
      (c) =>
        (filter === "All" || c.status === filter) &&
        (!q || `${c.name} ${c.pet} ${c.reason} ${c.id}`.toLowerCase().includes(q)),
    );
  }, [callbacks, filter, search]);

  const metrics = useMemo(() => {
    const completed = callbacks.filter((c) => c.status === "Completed");
    const t = savingsTotals(completed.map((c) => c.notes));
    return [
      ["Scheduled / requested", callbacks.filter((c) => ["Scheduled", "Requested"].includes(c.status)).length, "Upcoming member calls"],
      ["Calls completed", completed.length, "Cases closed"],
      ["Confirmed savings", money(t.confirmed), "Supported by recorded evidence"],
      ["Potential savings", money(t.potential), "Identified, not yet realized"],
    ];
  }, [callbacks]);

  return (
    <main className="cn">
      <div className="cn-heading" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 16, flexWrap: "wrap" }}>
        <div>
          <div className="cn-eyebrow">Requests &amp; support</div>
          <h2 className="cn-title">Callbacks</h2>
          <p className="cn-subtext">Scheduled calls, research notes and member savings.</p>
        </div>
        <button className="cn-btn outline" type="button" onClick={() => setNewOpen(true)}>
          <Plus /> New callback request
        </button>
      </div>

      <div className="cn-stats" aria-label="Callback metrics">
        {metrics.map(([label, value, help]) => (
          <div key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{help}</small>
          </div>
        ))}
      </div>

      <section className="cn-workgrid">
        <div className="cn-panel">
          <div className="cn-panel-head">
            <h3>Scheduled calls &amp; requests</h3>
            <p>Choose a case to review or record a call.</p>
          </div>
          <div className="cn-list-search">
            <Search aria-hidden />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search member, pet or request..." aria-label="Search callbacks" />
          </div>
          <div className="cn-filterwrap">
            {LIST_FILTERS.map((f) => (
              <button key={f} type="button" className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
                {f}
              </button>
            ))}
          </div>
          <div className="cn-case-list">
            {visible.length ? (
              visible.map((c) => (
                <button key={c.id} type="button" className={`cn-case ${selected?.id === c.id ? "selected" : ""}`} onClick={() => select(c.id)} aria-label={`Open callback ${c.id}`}>
                  <div className="cn-case-head">
                    <strong>
                      {c.name}
                      {c.requestType === "details" ? <span className="cn-pill" style={{ marginLeft: 6 }}>Details</span> : null}
                    </strong>
                    <time>{formatDate(c.date)}</time>
                  </div>
                  <div className="cn-case-summary">{c.reason}</div>
                  <div className="cn-case-bottom">
                    <StatusChip status={c.status} />
                    <span>
                      {c.pet} · {formatClock(c.time)}
                    </span>
                  </div>
                </button>
              ))
            ) : (
              <div className="cn-empty">{loaded ? "No callbacks match this filter." : "Loading callbacks…"}</div>
            )}
          </div>
        </div>

        <div className="cn-panel">
          {selected ? (
            <CallbackDetail
              key={selected.id}
              callback={selected}
              staff={staff}
              me={me}
              onOpenChat={(chatId) => navigate(`/ask-farevet-chat?id=${chatId}`)}
            />
          ) : (
            <div className="cn-empty">
              <h3>Choose a callback</h3>
              <p>Member details and reports appear here.</p>
            </div>
          )}
        </div>
      </section>

      <NewCallbackModal open={newOpen} onClose={() => setNewOpen(false)} onCreated={(id) => id && select(id)} me={me} />
    </main>
  );
}
