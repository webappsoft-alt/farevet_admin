// Shared constants and pure helpers for the FareVet Care Navigator workflow
// (Ask FareVet Chat, Concierge quotes, Callbacks, My Work, Reports & Savings).

export const CHAT_STATUSES = [
  "New",
  "In Review",
  "Researching",
  "Waiting on Member",
  "Waiting on Clinic",
  "Escalated",
  "Resolved",
  "Closed",
];

export const CHAT_PRIORITIES = ["Normal", "High", "Urgent review"];

export const CALLBACK_STATUSES = [
  "Requested",
  "Scheduled",
  "In progress",
  "Waiting",
  "Completed",
  "Cancelled",
];

export const CALLBACK_TIMES = [
  { value: "09:00", label: "9:00 AM" },
  { value: "10:00", label: "10:00 AM" },
  { value: "11:00", label: "11:00 AM" },
  { value: "13:00", label: "1:00 PM" },
  { value: "14:00", label: "2:00 PM" },
  { value: "15:00", label: "3:00 PM" },
];

/** First entry is the default: the admin panel works in US Eastern Time. */
export const CALLBACK_TIMEZONES = [
  { value: "America/New_York", label: "America/New_York (Eastern Time)" },
  { value: "America/Chicago", label: "America/Chicago (Central Time)" },
  { value: "America/Denver", label: "America/Denver (Mountain Time)" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles (Pacific Time)" },
  { value: "America/Toronto", label: "America/Toronto (Toronto / Montreal)" },
];

export const CALL_PROBLEM_CATEGORIES = [
  "Vet cost research",
  "Estimate or bill explanation",
  "Clinic availability or wait times",
  "Medication cost savings",
  "Dental / wellness planning",
  "Deals or discounts",
  "Other",
];

/** Report outcomes. `value` is stored; `label` is shown. */
export const REPORT_OUTCOMES = [
  { value: "potential", label: "Potential savings identified", short: "Potential" },
  { value: "confirmed", label: "Confirmed savings achieved", short: "Confirmed" },
  { value: "guidance", label: "Guidance provided", short: "Guidance" },
  { value: "no-option", label: "No lower-cost option found", short: "No lower option" },
  { value: "followup", label: "Follow-up needed", short: "Follow-up" },
];

export const outcomeLabel = (value) =>
  REPORT_OUTCOMES.find((o) => o.value === value)?.label || value || "";

export const outcomeHasSavings = (value) => value === "potential" || value === "confirmed";

/** Existing live quote_status values (quotes table). */
export const QUOTE_STATUSES = [
  { value: "un_assign", label: "Unassigned", color: "#9ba3af" },
  { value: "in_review", label: "In Review", color: "#ffba00" },
  { value: "need_file", label: "Needs File", color: "#dc3545" },
  { value: "completed", label: "Completed", color: "#16a34a" },
];

export const quoteStatusLabel = (value) =>
  QUOTE_STATUSES.find((s) => s.value === value)?.label || "Unassigned";

export const isQuoteClosed = (quote) => quote?.quote_status === "completed";

export const isQuoteUnassigned = (quote) => {
  const id = String(quote?.sub_admin_id ?? "").trim();
  return !id || id === "0";
};

export const UNASSIGNED = { id: "", name: "Unassigned" };

/* ---------------------------------------------------------------- */
/* Formatting                                                        */
/* ---------------------------------------------------------------- */

export function money(value, { cents = false } = {}) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  }).format(Number(value) || 0);
}

export function formatDate(isoDate) {
  if (!isoDate) return "";
  const [y, m, d] = String(isoDate).split("-").map(Number);
  if (!y || !m || !d) return String(isoDate);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatClock(hhmm) {
  if (!hhmm) return "";
  const [h, m] = String(hhmm).split(":").map(Number);
  if (!Number.isFinite(h)) return String(hhmm);
  return `${h % 12 || 12}:${String(m || 0).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}

/** The admin panel shows every time in US Eastern (ET / EST / EDT). */
export const ADMIN_TIME_ZONE = "America/New_York";

/** Formats an ISO timestamp in Eastern Time; adds " ET" whenever a clock time is shown. */
export function formatTimestamp(iso, opts = { dateStyle: "medium", timeStyle: "short" }) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  const text = date.toLocaleString("en-US", { ...opts, timeZone: ADMIN_TIME_ZONE });
  const hasTime = Boolean(opts.timeStyle || opts.hour || opts.minute);
  return hasTime ? `${text} ET` : text;
}

/** "3:42 PM ET" today, otherwise "Nov 27" — in Eastern Time. */
export function formatShortTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso || "");
  const day = (d) => d.toLocaleDateString("en-US", { timeZone: ADMIN_TIME_ZONE });
  return day(date) === day(new Date())
    ? `${date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: ADMIN_TIME_ZONE })} ET`
    : date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: ADMIN_TIME_ZONE });
}

/** "[JD] Jane Doe (jane@farevet.com)" — used in assignee dropdowns. */
export function staffLabel(staff) {
  if (!staff) return "Unassigned";
  const name = String(staff.name || "").trim();
  const email = String(staff.email || "").trim();
  const display = name || email || `Staff #${staff.id}`;
  const showEmail = Boolean(name) && email && email.split("@")[0] !== name && email !== name;
  return `[${initials(display)}] ${display}${showEmail ? ` (${email})` : ""}`;
}

export function formatTimeZone(tz) {
  return String(tz || "").replace("America/", "").replace(/_/g, " ");
}

export function futureDate(days) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function initials(name) {
  return String(name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function formatFileSize(bytes) {
  const n = Number(bytes) || 0;
  return n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

/* ---------------------------------------------------------------- */
/* Savings                                                           */
/* ---------------------------------------------------------------- */

/** Returns { original, alternative, savings } or null when not comparable. */
export function calcSavings(originalRaw, alternativeRaw) {
  if (originalRaw === "" || originalRaw == null || alternativeRaw === "" || alternativeRaw == null) {
    return null;
  }
  const original = Number(originalRaw);
  const alternative = Number(alternativeRaw);
  if (!Number.isFinite(original) || !Number.isFinite(alternative) || original < 0 || alternative < 0) {
    return null;
  }
  return {
    original,
    alternative,
    savings: Math.max(0, Math.round((original - alternative) * 100) / 100),
  };
}

export const EMPTY_REPORT_FORM = {
  service: "",
  original: "",
  alternative: "",
  outcome: "potential",
  clinic: "",
  problem: "",
  research: "",
  findings: "",
  evidence: "",
};

export const EXAMPLE_REPORT_FORM = {
  service: "X-ray",
  original: "200",
  alternative: "100",
  outcome: "potential",
  clinic: "Local veterinary clinic (example)",
  problem: "Member received a $200 X-ray quote and wants help finding a lower-priced option.",
  research:
    "Reviewed FareVet price data and researched local clinic prices. A comparable X-ray service was identified for $100, subject to confirmation of included fees.",
  findings:
    "Found a possible X-ray option for $100. Potential savings are $100 if the services are equivalent and the member actually uses that option. Confirm details, availability, and any additional fees with the clinic.",
  evidence: "Example only: clinic pricing should be documented and dated.",
};

/**
 * Validates a savings / findings report and builds the stored record.
 * Returns { error } or { report }.
 */
export function buildReport(form, { requireCompleted = false, isCompleted = true, author } = {}) {
  const trimmed = Object.fromEntries(
    Object.entries(form).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]),
  );
  const { service, problem, research, findings, evidence, outcome } = trimmed;
  if (!service || !problem || !research || !findings) {
    return { error: "Complete the service, member question, research and findings fields." };
  }
  const hasSavings = outcomeHasSavings(outcome);
  const calc = calcSavings(trimmed.original, trimmed.alternative);
  if (hasSavings && (!calc || calc.savings <= 0)) {
    return { error: "Enter two valid comparable prices with a positive difference to record savings." };
  }
  if (outcome === "confirmed" && !evidence) {
    return {
      error: "Confirmed savings need supporting evidence that the member used and paid for the lower-cost option.",
    };
  }
  if (outcome === "confirmed" && requireCompleted && !isCompleted) {
    return { error: "Confirmed savings require evidence and a Completed case status." };
  }
  return {
    report: {
      id: `R-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      at: new Date().toISOString(),
      service,
      original: calc?.original ?? null,
      alternative: calc?.alternative ?? null,
      savings: hasSavings ? calc.savings : 0,
      outcome,
      clinic: trimmed.clinic || "",
      problem,
      research,
      findings,
      evidence: evidence || "",
      author: author || "",
    },
  };
}

/** Latest report with a savings amount (avoids double counting repeat reports). */
export function latestSavingsReport(reports) {
  return (
    (reports || [])
      .slice()
      .reverse()
      .find((r) => outcomeHasSavings(r.outcome) && Number(r.savings) > 0) || null
  );
}

/** Totals across cases, using one (latest) savings report per case. */
export function savingsTotals(reportLists) {
  let potential = 0;
  let confirmed = 0;
  let reports = 0;
  (reportLists || []).forEach((list) => {
    reports += (list || []).length;
    const last = latestSavingsReport(list);
    if (!last) return;
    if (last.outcome === "confirmed") confirmed += Number(last.savings) || 0;
    if (last.outcome === "potential") potential += Number(last.savings) || 0;
  });
  return { potential, confirmed, reports };
}
