/**
 * FareVet Care Navigator service layer — LIVE api.php.
 *
 * Generic api.php actions only (same as the rest of the admin panel):
 *   get_list    { table_name, page, limit, ...filters } -> { data: [], count }
 *   get_data    { table_name, id }                      -> { data: [row] }
 *   add_data    { table_name, ...columns }              -> { result, message }   (no id returned)
 *   update_data { table_name, id, ...columns }          -> { result }
 *   upload_data { file }                                -> { file_name }
 *
 * Live schema (verified against api.php):
 *   ask_farevet_sessions    id, user_id, pet_id, zip_code, budget, status, priority, flagged,
 *                           assigned_to, unread_admin, created_at, updated_at
 *   ask_farevet_messages    id, session_id, sender_role, sender_id, message, attachments, created_at
 *   ask_farevet_callbacks   id, session_id, user_id, pet_id, request_type, name, email, phone,
 *                           zip_code, budget, preferred_date, preferred_time, timezone, reason,
 *                           service, clinic, quoted_amount, attachments, status, assigned_to,
 *                           created_at, updated_at
 *   navigator_reports       id, case_type, case_id, navigator_id, service, original_cost,
 *                           alternative_cost, savings_amount, outcome, clinic_source, problem,
 *                           research, findings, evidence, created_at
 *   navigator_case_history  id, case_type, case_id, action, note, actor_name, created_at
 *   navigator_notifications id, recipient_admin_id, case_type, case_id, member_name, is_read, created_at
 *
 * Not stored server-side, derived here: member name/email/phone (users), pet details (pets),
 * owner / author names (admin list), inbox preview + last activity (messages), notification links.
 * Filters are re-applied on the client because api.php ignores some of them.
 * `assigned_to = 0` means unassigned (so the main admin, whose admin.id is 0, cannot own cases).
 */

import { useEffect, useSyncExternalStore } from "react";
import { apiRequest } from "./auth_api";
import { adminImageUrl, getCurrentStaff, getNavigatorRole } from "../lib/adminPermissions";
import { parseAdminProfile } from "../lib/adminSession";

export const UPLOAD_BASE_URL = "https://danishgoheer.com/farevet_app/upload";

export const TABLES = {
  sessions: "ask_farevet_sessions",
  messages: "ask_farevet_messages",
  callbacks: "ask_farevet_callbacks",
  reports: "navigator_reports",
  history: "navigator_case_history",
  notifications: "navigator_notifications",
};

/** Global background poll (bell, sidebar counters, My Work, inboxes). */
const LIST_POLL_MS = 10000;
/** Every Nth poll also reloads reports, history and messages (~50 s at a 10 s poll). */
const FULL_EVERY = 5;

/**
 * Session ids whose thread is open and polled by useChatThreadPolling (id → mount
 * count). The light poll skips them so the open chat is not fetched twice per tick.
 */
const openThreadSessions = new Map();
const PAGE_LIMIT = 200;

/* ---------------------------------------------------------------- */
/* Transport helpers                                                 */
/* ---------------------------------------------------------------- */

async function post(fields) {
  const body = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    if (value instanceof Blob) body.append(key, value);
    else if (typeof value === "object") body.append(key, JSON.stringify(value));
    else body.append(key, value);
  });
  return apiRequest({ body });
}

const rowsOf = (res) => {
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.data?.data)) return res.data.data;
  if (Array.isArray(res)) return res;
  return [];
};

const isOk = (res) => Boolean(res) && typeof res === "object" && res.result !== false;

async function fetchAll(tableName, filters = {}, maxPages = 10) {
  const rows = [];
  for (let page = 1; page <= maxPages; page += 1) {
    // eslint-disable-next-line no-await-in-loop
    const res = await post({ type: "get_list", table_name: tableName, page, limit: PAGE_LIMIT, ...filters });
    const data = rowsOf(res);
    rows.push(...data);
    const total = Number(res?.count) || 0;
    if (!data.length || !total || rows.length >= total) break;
  }
  return rows.map(unescapeRow);
}

/**
 * add_data does not return the new id, so re-read and take the newest row that
 * matches `match` (a few key columns of what was just inserted).
 */
async function addRow(tableName, columns, match) {
  const res = await post({ type: "add_data", table_name: tableName, ...columns });
  if (!isOk(res)) return { ok: false, id: null };
  let id = res?.id ?? res?.data?.id ?? null;
  if (!id && match) {
    const rows = await fetchAll(tableName, match).catch(() => []);
    const hit = rows
      .filter((r) => Object.entries(match).every(([k, v]) => String(r[k] ?? "") === String(v ?? "")))
      .sort((a, b) => Number(b.id) - Number(a.id))[0];
    id = hit?.id ?? null;
  }
  return { ok: true, id: id != null ? String(id) : null };
}

async function updateRow(tableName, id, columns) {
  return isOk(await post({ type: "update_data", table_name: tableName, id, ...columns }));
}

export async function uploadFile(file) {
  const body = new FormData();
  body.append("type", "upload_data");
  body.append("file", new Blob([file], { type: file.type }), file.name);
  const res = await apiRequest({ body });
  const fileName = res?.file_name || res?.data?.file_name || "";
  if (!fileName) throw new Error("upload_data did not return file_name");
  return fileName;
}

export const fileUrl = (fileName) => (fileName ? `${UPLOAD_BASE_URL}/${fileName}` : "");

/** MySQL DATETIME ("YYYY-MM-DD HH:MM:SS") / unix seconds → ISO string. */
function toIso(value) {
  if (!value) return new Date().toISOString();
  if (/^\d{9,10}$/.test(String(value))) return new Date(Number(value) * 1000).toISOString();
  // api.php writes DATETIME values in UTC ("2026-11-30 05:43:55"), so parse them as UTC.
  const str = String(value).trim();
  const isoLike = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(str) ? `${str.replace(" ", "T")}Z` : str;
  const d = new Date(isoLike);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

/**
 * api.php escapes quotes / backslashes in every text value it saves (PHP
 * addslashes), so `don't` comes back as `don\'t` and JSON as `[{\"a\":1}]`.
 *
 * Undoes api.php's escaping. Text can come back escaped more than once (a
 * line break stored as backslash + n, an apostrophe behind three backslashes), so
 * peel up to 4 layers: backslash-n / -t become a real newline / tab and
 * backslash-x becomes x. Stops as soon as a pass changes nothing.
 */
export const stripSlashes = (value) => {
  if (typeof value !== "string" || !value.includes("\\")) return value;
  let out = value;
  for (let i = 0; i < 4 && out.includes("\\"); i += 1) {
    const next = out.replace(/\\([\s\S])/g, (_, c) => (c === "n" ? "\n" : c === "t" ? "\t" : c === "r" ? "" : c));
    if (next === out) break;
    out = next;
  }
  return out;
};

/** Unescapes every text column of a row read from the Ask FareVet / navigator tables. */
const unescapeRow = (row) =>
  row && typeof row === "object"
    ? Object.fromEntries(Object.entries(row).map(([k, v]) => [k, stripSlashes(v)]))
    : row;

function parseJson(value, fallback) {
  if (value == null || value === "") return fallback;
  if (typeof value === "object") return value;
  let text = String(value);
  // Try as-is, then peel off any extra escaping levels left by repeated saves.
  for (let i = 0; i < 4; i += 1) {
    try {
      const parsed = JSON.parse(text);
      return typeof parsed === "string" ? parseJson(parsed, fallback) : parsed ?? fallback;
    } catch {
      const next = stripSlashes(text);
      if (next === text) break;
      text = next;
    }
  }
  return fallback;
}

const truthy = (v) => v === true || v === 1 || v === "1" || v === "true";
const idOf = (displayId) => String(displayId || "").replace(/^[A-Z]+-/, "").replace(/^#/, "");
const sameId = (a, b) => String(a ?? "") === String(b ?? "");
const ownerId = (v) => (v != null && v !== "" && String(v) !== "0" ? String(v) : "");

/* ---------------------------------------------------------------- */
/* Lookups (users, pets, staff) — cached                             */
/* ---------------------------------------------------------------- */

const userCache = new Map();
const petCache = new Map();
let staffCache = null;

async function lookup(cache, table, id) {
  const key = String(id || "");
  if (!key || key === "0") return null;
  if (cache.has(key)) return cache.get(key);
  const promise = post({ type: "get_data", table_name: table, id: key })
    .then((res) => rowsOf(res).find((r) => sameId(r.id, key)) || null)
    .catch(() => null);
  cache.set(key, promise);
  return promise;
}

const staffName = (id) => {
  const key = String(id ?? "");
  if (key === "0") return "Admin";
  return (staffCache || []).find((s) => sameId(s.id, key))?.name || (key ? `Staff #${key}` : "");
};

/* ---------------------------------------------------------------- */
/* Row mapping                                                       */
/* ---------------------------------------------------------------- */

/**
 * The replying navigator's profile for the member's chat. Prefers the live admin
 * row (profile name / email name + photo) over the stored login data, which may
 * have no name (it would otherwise fall back to the role, "Care Navigator").
 */
/** Name from the live staff directory (duplicate-email rows merged), or "". */
function liveStaffName(id) {
  const row = (staffCache || []).find((s) => sameId(s.id, id));
  return row && row.hasProfileName ? row.name : "";
}

/** Photo URL from the live staff directory, or "". */
function liveStaffImage(id) {
  return (staffCache || []).find((s) => sameId(s.id, id))?.image || "";
}

function senderProfile(staff) {
  const row = (staffCache || []).find((s) => sameId(s.id, staff?.id));
  // Only a display name set in Sub-Admin is shown to members. Without one, never
  // fall back to the email prefix (e.g. "brand.mustard"): use the generic title.
  const name = staff?.hasProfileName ? staff.name : row?.hasProfileName ? row.name : "Care Navigator";
  return { kind: "sender", name, image: staff?.image || row?.image || "" };
}

const GENERIC_NAMES = ["", "Admin", "Care Navigator", "Sub Admin", "FareVet Care Navigator"];

/** Real navigator name: the stored one unless it is a generic role label. */
function navigatorName(storedName, senderId) {
  const stored = String(storedName || "").trim();
  if (!GENERIC_NAMES.includes(stored)) return stored;
  return staffName(senderId) || stored || "Care Navigator";
}

/** Sender profile stored with a navigator message: { kind: "sender", name, image }. */
function senderMeta(value) {
  return parseJson(value, []).find((a) => a && typeof a === "object" && a.kind === "sender") || null;
}

/** Booking card posted by "Create booking" ({ kind: "booking", ... }), or null. */
function bookingMeta(value) {
  return parseJson(value, []).find((a) => a && typeof a === "object" && a.kind === "booking") || null;
}

function mapAttachments(value) {
  return parseJson(value, [])
    .filter((a) => a && !(typeof a === "object" && a.kind))
    .map((a, i) => {
      const fileName = typeof a === "string" ? a : a.file_name || "";
      return {
        id: `${fileName || "file"}-${i}`,
        name: (typeof a === "object" && a.name) || fileName,
        size: Number(a?.size) || 0,
        type: a?.type || "",
        fileName,
        url: fileUrl(fileName),
      };
    });
}

const numOrNull = (v) => (v === "" || v == null || Number(v) === 0 ? null : Number(v));

function mapReport(row) {
  const outcome = row.outcome || "guidance";
  const hasSavings = outcome === "potential" || outcome === "confirmed";
  return {
    id: String(row.id),
    at: toIso(row.created_at),
    caseType: row.case_type,
    caseId: String(row.case_id ?? ""),
    service: row.service || "",
    // Empty costs are stored as 0.00, so 0 reads back as "not provided".
    original: hasSavings ? Number(row.original_cost) || 0 : numOrNull(row.original_cost),
    alternative: hasSavings ? Number(row.alternative_cost) || 0 : numOrNull(row.alternative_cost),
    savings: Number(row.savings_amount) || 0,
    outcome,
    clinic: row.clinic_source || "",
    problem: row.problem || "",
    research: row.research || "",
    findings: row.findings || "",
    evidence: row.evidence || "",
    author: row.navigator_id != null ? staffName(row.navigator_id) : "",
  };
}

function mapHistory(row) {
  return {
    action: row.action || "",
    note: row.note || "",
    at: toIso(row.created_at),
    by: row.actor_name || "",
    caseType: row.case_type,
    caseId: String(row.case_id ?? ""),
  };
}

function mapMessage(row) {
  const role = row.sender_role === "navigator" ? "navigator" : row.sender_role === "guide" ? "guide" : "member";
  return {
    id: String(row.id),
    sessionId: String(row.session_id ?? ""),
    role,
    // Live profile first (api.php resolves the current admin / users row on every
    // read); the snapshot stored on the message is only a last resort.
    senderName:
      role === "navigator"
        ? Number(row.sender_has_profile) === 1
          ? String(row.sender_name)
          : liveStaffName(row.sender_id) || navigatorName(senderMeta(row.attachments)?.name, row.sender_id)
        : role === "member"
          ? String(row.sender_name || "")
          : "",
    senderId: String(row.sender_id ?? ""),
    senderImage:
      role === "navigator"
        ? String(row.sender_image || "") || liveStaffImage(row.sender_id) || senderMeta(row.attachments)?.image || ""
        : role === "member"
          ? String(row.sender_image || "")
          : "",
    senderRoleLabel: role === "navigator" ? String(row.sender_role_label || "") : "",
    text: row.message || "",
    attachments: mapAttachments(row.attachments),
    booking: bookingMeta(row.attachments),
    at: toIso(row.created_at),
  };
}

function petInfo(pet) {
  return {
    id: pet?.id || "",
    name: pet?.name || "",
    species: pet?.species || "",
    breed: pet?.breed || "",
    sex: pet?.gender || "",
    size: pet?.weight || "",
    neutered: pet?.spayed || "",
    dob: pet?.dob || "",
  };
}

/** Member messages after the last Care Navigator reply (min 1 for an unread session). */
function countSinceLastReply(messages) {
  const lastReply = messages.map((m) => m.role).lastIndexOf("navigator");
  const count = messages.slice(lastReply + 1).filter((m) => m.role === "member").length;
  return Math.max(1, count);
}

const petLabel = (pet) => [pet?.name, pet?.species].filter(Boolean).join(" · ");

function mapSession(row, { user, pet, messages, history, reports }) {
  const dbId = String(row.id);
  const last = messages[messages.length - 1];
  return {
    id: `CH-${dbId}`,
    dbId,
    userId: String(row.user_id || ""),
    // Live member profile: api.php's member_name / row.user (joined on every read), then the lookup.
    name: String(row.member_name || "").trim() || user?.name || user?.email || `Member #${row.user_id || dbId}`,
    memberImage: String(row.member_image || "") || (user?.image ? adminImageUrl(user.image) : ""),
    email: user?.email || "",
    phone: user?.phone || "",
    zip: row.zip_code || "",
    budget: row.budget || "",
    pet: { ...petInfo(pet), id: row.pet_id || pet?.id || "" },
    status: row.status || "New",
    assignedTo: ownerId(row.assigned_to),
    assignedName: ownerId(row.assigned_to) ? liveStaffName(row.assigned_to) || String(row.assigned_name || "") || staffName(row.assigned_to) : "Unassigned",
    assignedImage: ownerId(row.assigned_to) ? liveStaffImage(row.assigned_to) || String(row.assigned_image || "") : "",
    priority: row.priority || "Normal",
    flagged: truthy(row.flagged),
    unread: truthy(row.unread_admin) ? 1 : 0,
    // Unread member messages = member messages since the last Care Navigator reply
    // (at least 1 while the session is flagged unread).
    unreadCount: truthy(row.unread_admin) ? countSinceLastReply(messages) : 0,
    lastMessage: last ? last.text || (last.attachments[0] ? `📎 ${last.attachments[0].name}` : "") : "",
    lastMessageAt: last ? last.at : toIso(row.updated_at || row.created_at),
    // Id of the newest member message — the alert key, so every new member message
    // produces a new alert (updated_at does not change when unread_admin is already 1).
    lastMemberMessageId: [...messages].reverse().find((m) => m.role === "member")?.id || "",
    activityAt: String(row.updated_at || row.created_at || ""),
    messages,
    internalHistory: history,
    guidanceReports: reports,
  };
}

const formatAmount = (v) => {
  const n = Number(v);
  return v === "" || v == null || !Number.isFinite(n) || n === 0
    ? ""
    : `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
};

function mapCallback(row, { pet, notes }) {
  const dbId = String(row.id);
  const quoted = formatAmount(row.quoted_amount); // DECIMAL: 0.00 means not provided
  const hasDetails = row.service || row.clinic || quoted;
  return {
    id: `AF-${dbId}`,
    dbId,
    requestType: row.request_type || "callback",
    chatId: ownerId(row.session_id) ? `CH-${row.session_id}` : "",
    sessionId: ownerId(row.session_id),
    userId: ownerId(row.user_id),
    name: row.name || "Member",
    email: row.email || "",
    phone: row.phone || "",
    pet: petLabel(pet),
    location: row.zip_code || "",
    date: row.preferred_date && !String(row.preferred_date).startsWith("0000") ? row.preferred_date : "",
    time: String(row.preferred_time || "").slice(0, 5),
    tz: row.timezone || "",
    reason: row.reason || "",
    budget: row.budget || "",
    details: hasDetails ? { service: row.service || "", clinic_name: row.clinic || "", quoted_amount: quoted } : null,
    attachments: mapAttachments(row.attachments),
    status: row.status || "Requested",
    assignedTo: ownerId(row.assigned_to),
    assignedName: ownerId(row.assigned_to) ? liveStaffName(row.assigned_to) || String(row.assigned_name || "") || staffName(row.assigned_to) : "Unassigned",
    assignedImage: ownerId(row.assigned_to) ? liveStaffImage(row.assigned_to) || String(row.assigned_image || "") : "",
    notes,
    created: new Date(toIso(row.created_at)).getTime(),
  };
}

const KIND = { chat: "Chat", quote: "Concierge", callback: "Callback" };
const caseDisplayId = (type, id) => (type === "chat" ? `CH-${id}` : type === "callback" ? `AF-${id}` : `#${id}`);
const caseLink = (type, id) =>
  type === "chat" ? `/ask-farevet-chat?id=CH-${id}` : type === "callback" ? `/callbacks?id=AF-${id}` : `/quotes?quote=${id}`;

function mapNotification(row) {
  return {
    id: String(row.id),
    kind: KIND[row.case_type] || "Case",
    caseId: caseDisplayId(row.case_type, row.case_id),
    name: row.member_name || "",
    fromName: "",
    toId: String(row.recipient_admin_id ?? ""),
    link: caseLink(row.case_type, row.case_id),
    at: toIso(row.created_at),
    read: truthy(row.is_read),
  };
}

/* ---------------------------------------------------------------- */
/* Store                                                             */
/* ---------------------------------------------------------------- */

let state = {
  loaded: false,
  loading: false,
  error: "",
  chats: [],
  callbacks: [],
  quoteReports: {},
  notifications: [],
};
let raw = { sessions: [], callbacks: [], reports: [], history: [], messages: [] };
let lookups = { users: new Map(), pets: new Map() };
const listeners = new Set();
let pollTimer = null;
let inflight = null;

function emit() {
  listeners.forEach((fn) => fn());
}

function rebuild() {
  const reportsFor = (type, id) =>
    raw.reports.filter((r) => r.caseType === type && sameId(r.caseId, id)).sort((a, b) => new Date(a.at) - new Date(b.at));
  const historyFor = (type, id) =>
    raw.history.filter((h) => h.caseType === type && sameId(h.caseId, id)).sort((a, b) => new Date(b.at) - new Date(a.at));
  const messagesFor = (id) =>
    raw.messages.filter((m) => sameId(m.sessionId, id)).sort((a, b) => new Date(a.at) - new Date(b.at) || Number(a.id) - Number(b.id));

  const chats = raw.sessions
    .map((row) =>
      mapSession(row, {
        // row.user is joined live by api.php on every read; the lookup cache is only a fallback.
        user: row.user && typeof row.user === "object" ? row.user : lookups.users.get(String(row.user_id)),
        pet: lookups.pets.get(String(row.pet_id)),
        messages: messagesFor(row.id),
        history: historyFor("chat", row.id),
        reports: reportsFor("chat", row.id),
      }),
    )
    .sort((a, b) => new Date(b.lastMessageAt) - new Date(a.lastMessageAt));

  const callbacks = raw.callbacks
    .map((row) => mapCallback(row, { pet: lookups.pets.get(String(row.pet_id)), notes: reportsFor("callback", row.id) }))
    .sort((a, b) => b.created - a.created);

  const quoteReports = {};
  raw.reports
    .filter((r) => r.caseType === "quote")
    .sort((a, b) => new Date(a.at) - new Date(b.at))
    .forEach((r) => {
      (quoteReports[r.caseId] = quoteReports[r.caseId] || []).push(r);
    });

  state = { ...state, chats, callbacks, quoteReports };
  emit();
}

async function resolveLookups(sessions, callbacks) {
  const userIds = new Set(sessions.map((s) => String(s.user_id || "")).filter((v) => v && v !== "0"));
  const petIds = new Set([...sessions, ...callbacks].map((s) => String(s.pet_id || "")).filter((v) => v && v !== "0"));
  const users = new Map();
  const pets = new Map();
  await Promise.all([
    ...[...userIds].map(async (id) => users.set(id, await lookup(userCache, "users", id))),
    ...[...petIds].map(async (id) => pets.set(id, await lookup(petCache, "pets", id))),
  ]);
  lookups = { users, pets };
}

/**
 * Reloads the Care Navigator tables.
 *  - light (every few seconds): sessions, callbacks, notifications — everything the
 *    bell / sidebar counters / inbox lists need to react to new activity.
 *  - full: also reports, case history and all messages (previews, audit, savings).
 * Requests are POSTs, which browsers / axios never cache, so each poll is fresh.
 */
export async function refreshCareNavigator({ light = false } = {}) {
  if (inflight) return inflight;
  const me = getCurrentStaff();
  const full = !light || !state.loaded;
  state = { ...state, loading: true };
  inflight = Promise.all([
    fetchAll(TABLES.sessions).catch(() => raw.sessions),
    fetchAll(TABLES.callbacks).catch(() => raw.callbacks),
    full ? fetchAll(TABLES.reports).catch(() => null) : Promise.resolve(null),
    full ? fetchAll(TABLES.history).catch(() => null) : Promise.resolve(null),
    fetchAll(TABLES.notifications, { recipient_admin_id: me.id }).catch(() => null),
    full ? fetchAll(TABLES.messages).catch(() => null) : Promise.resolve(null),
    // Live profiles: re-read the admin table on every full refresh (~50 s).
    full || !staffCache ? getStaffDirectory({ includeMain: true }).catch(() => staffCache) : Promise.resolve(staffCache),
  ])
    .then(async ([sessions, callbacks, reports, history, notifications, messages, staff]) => {
      setStaffCache(staff);
      await resolveLookups(sessions, callbacks);
      let nextMessages = messages ? messages.map(mapMessage) : raw.messages;
      if (!messages) {
        // Light poll: refresh threads with unread member messages so previews and
        // alert keys (latest member message id) are current without loading everything.
        // The open thread is already polled by useChatThreadPolling — skip it here.
        const unreadIds = sessions
          .filter((s) => truthy(s.unread_admin))
          .map((s) => String(s.id))
          .filter((id) => !openThreadSessions.has(id));
        if (unreadIds.length) {
          const fresh = await Promise.all(
            unreadIds.map((id) =>
              fetchAll(TABLES.messages, { session_id: id })
                .then((r) => r.filter((m) => sameId(m.session_id, id)).map(mapMessage))
                .catch(() => null),
            ),
          );
          const refreshed = new Set(unreadIds.filter((_, i) => fresh[i]));
          nextMessages = [...nextMessages.filter((m) => !refreshed.has(m.sessionId)), ...fresh.filter(Boolean).flat()];
        }
      }
      raw = {
        sessions,
        callbacks,
        reports: reports ? reports.map(mapReport) : raw.reports,
        history: history ? history.map(mapHistory) : raw.history,
        messages: nextMessages,
      };
      if (!notifications) notifications = [];
      state = {
        ...state,
        loaded: true,
        loading: false,
        error: "",
        notifications: notifications
          .map(mapNotification)
          .filter((n) => sameId(n.toId, me.id))
          .sort((a, b) => new Date(b.at) - new Date(a.at)),
      };
      rebuild();
    })
    .catch(() => {
      state = { ...state, loaded: true, loading: false, error: "Could not load Care Navigator data." };
      emit();
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

let pollTick = 0;

function pollOnce() {
  // Hidden tab: skip (the focus / visibility handler refreshes on return), so
  // background admin tabs don't keep api.php busy every 10 seconds.
  if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
  pollTick += 1;
  // Light poll every tick; full refresh every FULL_EVERY ticks (~50 s).
  refreshCareNavigator({ light: pollTick % FULL_EVERY !== 0 });
}

/** Refresh immediately when the admin comes back to this tab / window. */
function onWake() {
  if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
  refreshCareNavigator({ light: true });
}

function startPolling() {
  if (pollTimer) return;
  pollTimer = setInterval(pollOnce, LIST_POLL_MS);
  window.addEventListener("focus", onWake);
  document.addEventListener("visibilitychange", onWake);
}

function stopPolling() {
  if (!pollTimer) return;
  clearInterval(pollTimer);
  pollTimer = null;
  window.removeEventListener("focus", onWake);
  document.removeEventListener("visibilitychange", onWake);
}

function subscribe(fn) {
  listeners.add(fn);
  if (!state.loaded && !inflight) refreshCareNavigator();
  startPolling();
  return () => {
    listeners.delete(fn);
    if (!listeners.size) stopPolling();
  };
}

const getSnapshot = () => state;

/** React hook: { loaded, loading, error, chats, callbacks, quoteReports, notifications }. */
export function useCareNavigatorStore() {
  return useSyncExternalStore(subscribe, getSnapshot);
}

/* ---------------------------------------------------------------- */
/* Shared writes                                                     */
/* ---------------------------------------------------------------- */

async function addHistory(caseType, caseId, action, note, actor) {
  const staff = actor || getCurrentStaff();
  await addRow(TABLES.history, { case_type: caseType, case_id: caseId, action, note: note || "", actor_name: staff.name });
}

async function addReport(caseType, caseId, report) {
  const staff = getCurrentStaff();
  const { ok } = await addRow(TABLES.reports, {
    case_type: caseType,
    case_id: caseId,
    navigator_id: staff.id,
    service: report.service,
    original_cost: report.original ?? 0,
    alternative_cost: report.alternative ?? 0,
    savings_amount: report.savings || 0,
    outcome: report.outcome,
    clinic_source: report.clinic || "",
    problem: report.problem,
    research: report.research,
    findings: report.findings,
    evidence: report.evidence || "",
  });
  return ok;
}

/* ---------------------------------------------------------------- */
/* Assignment notifications                                          */
/* ---------------------------------------------------------------- */

const KIND_TO_TYPE = { Chat: "chat", Concierge: "quote", Callback: "callback" };

export async function pushAssignmentNotification({ kind, caseId, name, toId }) {
  if (!ownerId(toId)) return;
  await addRow(TABLES.notifications, {
    recipient_admin_id: toId,
    case_type: KIND_TO_TYPE[kind] || "chat",
    case_id: idOf(caseId),
    member_name: name || "",
    is_read: 0,
  });
  refreshCareNavigator();
}

export async function markNotificationRead(id) {
  state = { ...state, notifications: state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)) };
  emit();
  await updateRow(TABLES.notifications, id, { is_read: 1 });
}

export async function markAllNotificationsRead(staffId) {
  const unread = state.notifications.filter((n) => sameId(n.toId, staffId) && !n.read);
  state = { ...state, notifications: state.notifications.map((n) => (sameId(n.toId, staffId) ? { ...n, read: true } : n)) };
  emit();
  await Promise.all(unread.map((n) => updateRow(TABLES.notifications, n.id, { is_read: 1 })));
}

/** True when `afterId` is a real navigator and differs from the previous owner. */
const isNewAssignment = (beforeId, afterId) => Boolean(ownerId(afterId)) && !sameId(afterId, beforeId);

function notifyIfReassigned(kind, displayId, memberName, beforeId, afterId) {
  if (!isNewAssignment(beforeId, afterId)) return;
  pushAssignmentNotification({ kind, caseId: displayId, name: memberName, toId: afterId });
}

/* ---------------------------------------------------------------- */
/* Assignment email (api.php: action = send_navigator_assignment_email) */
/* ---------------------------------------------------------------- */

/**
 * Admin panel base for deep links: REACT_APP_ADMIN_URL when set, otherwise the
 * URL this panel is running on (HashRouter, so routes go after "#").
 */
function adminBaseUrl() {
  const fromEnv = String(process.env.REACT_APP_ADMIN_URL || "").trim().replace(/\/+$/, "");
  if (fromEnv) return fromEnv;
  if (typeof window === "undefined" || !window.location) return "";
  return `${window.location.origin}${window.location.pathname}`.replace(/\/+$/, "");
}

const adminLink = (route) => `${adminBaseUrl()}/#${route}`;
const clip = (text, max = 300) => {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

/**
 * Fire-and-forget email to the navigator who was just given a chat or request.
 * Never awaited and never throws: the assignment itself is already saved, and a
 * failed / missing api.php handler must not block or break the admin UI.
 */
function sendNavigatorAssignmentEmail(payload, { dryRun = false } = {}) {
  const navigator = (staffCache || []).find((s) => sameId(s.id, payload.navigator_id)) || {};
  const body = {
    action: "send_navigator_assignment_email",
    navigator_id: String(payload.navigator_id || ""),
    navigator_email: navigator.email || "",
    navigator_name: navigator.name || "",
    assignment_type: payload.assignment_type,
    reference_id: payload.reference_id,
    member_name: payload.member_name || "",
    member_email: payload.member_email || "",
    service_or_topic: clip(payload.service_or_topic, 200),
    notes: clip(payload.notes, 1000),
    attachment_url: payload.attachment_url || "",
    admin_direct_link: payload.admin_direct_link,
  };
  if (dryRun) return body;
  try {
    Promise.resolve(post(body)).catch(() => null);
  } catch {
    // ignore: email is best-effort
  }
  return body;
}

/** Email payload for an Ask FareVet chat assignment (CH-n). */
function chatAssignmentEmail(chat, navigatorId, note, options) {
  const memberMessages = (chat.messages || []).filter((m) => m.role === "member");
  const firstQuestion = memberMessages.find((m) => m.text)?.text || "";
  const lastFile = [...memberMessages].reverse().flatMap((m) => [...(m.attachments || [])].reverse()).find((a) => a.url);
  const pet = [chat.pet?.name, chat.pet?.species].filter(Boolean).join(", ");
  return sendNavigatorAssignmentEmail({
    navigator_id: navigatorId,
    assignment_type: "chat",
    reference_id: chat.id,
    member_name: chat.name,
    member_email: chat.email,
    service_or_topic: firstQuestion || (pet ? `Ask FareVet chat about ${pet}` : "Ask FareVet chat"),
    notes: [note, pet ? `Pet: ${pet}` : "", chat.zip ? `ZIP: ${chat.zip}` : "", chat.priority && chat.priority !== "Normal" ? `Priority: ${chat.priority}` : ""]
      .filter(Boolean)
      .join(" · "),
    attachment_url: lastFile?.url || "",
    admin_direct_link: adminLink(`/ask-farevet-chat?id=${chat.id}`),
  }, options);
}

/** Email payload for a callback / "Send your details" request assignment (AF-n). */
function requestAssignmentEmail(cb, navigatorId, options) {
  const isDetails = cb.requestType === "details";
  const when = [cb.date, cb.time, cb.tz].filter(Boolean).join(" ");
  const details = cb.details
    ? [cb.details.clinic_name ? `Clinic: ${cb.details.clinic_name}` : "", cb.details.quoted_amount ? `Quoted: ${cb.details.quoted_amount}` : ""]
    : [];
  return sendNavigatorAssignmentEmail({
    navigator_id: navigatorId,
    assignment_type: "request",
    reference_id: cb.id,
    member_name: cb.name,
    member_email: cb.email,
    service_or_topic: isDetails ? cb.details?.service || clip(cb.reason, 120) || "Details request" : `Callback request${when ? ` · ${when}` : ""}`,
    notes: [cb.reason, ...details, cb.phone ? `Phone: ${cb.phone}` : "", cb.pet ? `Pet: ${cb.pet}` : "", cb.chatId ? `From chat ${cb.chatId}` : ""]
      .filter(Boolean)
      .join(" · "),
    attachment_url: (cb.attachments || []).find((a) => a.url)?.url || "",
    admin_direct_link: adminLink(`/callbacks?id=${cb.id}`),
  }, options);
}

/* ---------------------------------------------------------------- */
/* Staff directory (admin table)                                     */
/* ---------------------------------------------------------------- */

/**
 * Staff who can own cases. The main admin row has id 0, which the new tables
 * use for "unassigned", so it is excluded from assignee lists by default.
 */
export async function getStaffDirectory({ includeMain = false } = {}) {
  const me = getCurrentStaff();
  const staff = new Map();
  if (includeMain || ownerId(me.id)) {
    staff.set(me.id, { id: me.id, name: me.name, email: me.email, image: me.image || "", navigatorRole: me.navigatorRole || "" });
  }
  try {
    const res = await post({ type: "get_list", table_name: "admin" });
    rowsOf(res).forEach((row) => {
      const id = String(row?.id ?? "").trim();
      if (id === "" || (!includeMain && id === "0")) return;
      const profile = parseAdminProfile(row?.pages);
      const name =
        profile.name ||
        String(row?.name || "").trim() ||
        (id === "0" ? "Admin" : String(row?.email || "").split("@")[0]) ||
        `Staff #${id}`;
      staff.set(id, {
        id,
        name,
        hasProfileName: Boolean(profile.name),
        email: row?.email || "",
        image: adminImageUrl(profile.image || row?.image || ""),
        adminType: row?.admin_type || "",
        navigatorRole: id === "0" ? "" : getNavigatorRole(row),
      });
    });
  } catch {
    // keep what we have
  }
  return mergeDuplicateEmailProfiles(Array.from(staff.values()));
}

/**
 * Several admin rows can share one email (e.g. an old account with no profile
 * and a newer one with name + photo). A row missing its name / photo borrows it
 * from the most complete row with the same email — name first, then photo, then
 * newest id — the same rule api.php uses for members, so every screen shows one
 * profile per person. `duplicateOf` marks the incomplete row (Sub-Admin shows it).
 */
function mergeDuplicateEmailProfiles(list) {
  const byEmail = new Map();
  list.forEach((s) => {
    const key = String(s.email || "").trim().toLowerCase();
    if (!key) return;
    if (!byEmail.has(key)) byEmail.set(key, []);
    byEmail.get(key).push(s);
  });
  return list.map((s) => {
    const key = String(s.email || "").trim().toLowerCase();
    const siblings = (byEmail.get(key) || []).filter((o) => o.id !== s.id);
    if (!siblings.length || (s.hasProfileName && s.image)) return s;
    const best = [...siblings].sort(
      (a, b) =>
        Number(Boolean(b.hasProfileName)) - Number(Boolean(a.hasProfileName)) ||
        Number(Boolean(b.image)) - Number(Boolean(a.image)) ||
        Number(b.id) - Number(a.id),
    )[0];
    if (!best || (!best.hasProfileName && !best.image)) return s;
    return {
      ...s,
      name: s.hasProfileName ? s.name : best.hasProfileName ? best.name : s.name,
      hasProfileName: s.hasProfileName || Boolean(best.hasProfileName),
      image: s.image || best.image || "",
      navigatorRole: s.navigatorRole || best.navigatorRole || "",
      duplicateOf: !s.hasProfileName && best.hasProfileName ? best.id : s.duplicateOf || "",
    };
  });
}

/* Live staff list shared by every screen (assignee dropdowns, chips, chat). */
const staffListeners = new Set();
let staffSignature = "";

/** Current staff list (main admin included), or null before the first load. */
export const getStaffSnapshot = () => staffCache;

/** Subscribe to staff list changes (name / photo / role edits). Returns unsubscribe. */
export function subscribeStaffDirectory(fn) {
  staffListeners.add(fn);
  return () => staffListeners.delete(fn);
}

function setStaffCache(list) {
  if (!Array.isArray(list)) return;
  staffCache = list;
  const signature = list.map((s) => `${s.id}|${s.name}|${s.image}|${s.navigatorRole}|${s.email}`).join("~");
  if (signature === staffSignature) return;
  staffSignature = signature;
  staffListeners.forEach((fn) => fn(list));
}

/** Reload the live staff list now (e.g. right after a Sub-Admin edit). Concurrent calls share one request. */
let staffInflight = null;
export function refreshStaffDirectory() {
  staffInflight =
    staffInflight ||
    getStaffDirectory({ includeMain: true })
      .then((list) => {
        setStaffCache(list);
        return list;
      })
      .finally(() => {
        staffInflight = null;
      });
  return staffInflight;
}

/* ---------------------------------------------------------------- */
/* Quotes (existing quotes table)                                    */
/* ---------------------------------------------------------------- */

export async function fetchLiveQuotes({ isSubAdmin = false, staffId = "", maxPages = 3 } = {}) {
  const rows = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const fields = { type: "get_list", table_name: "quotes", page };
    if (isSubAdmin && staffId) fields.sub_admin_id = staffId;
    // eslint-disable-next-line no-await-in-loop
    const res = await post(fields);
    const data = rowsOf(res);
    rows.push(...data);
    const total = Number(res?.count) || 0;
    if (!data.length || rows.length >= total) break;
  }
  return rows;
}

export async function updateQuoteStatusAndAssignee({ quoteId, status, subAdminId }) {
  const fields = {};
  if (status) fields.quote_status = status;
  if (subAdminId !== undefined) fields.sub_admin_id = subAdminId || "0";
  return updateRow("quotes", quoteId, fields);
}

export async function addQuoteReport(quoteId, report) {
  const ok = await addReport("quote", quoteId, report);
  await refreshCareNavigator();
  return { result: ok };
}

/* ---------------------------------------------------------------- */
/* Ask FareVet chats                                                 */
/* ---------------------------------------------------------------- */

const findChat = (displayId) => state.chats.find((c) => c.id === displayId || c.dbId === idOf(displayId));

/** Refreshes one thread's messages (the open chat polls this). */
export async function loadChatMessages(displayId) {
  const sessionId = idOf(displayId);
  if (!sessionId) return [];
  const rows = await fetchAll(TABLES.messages, { session_id: sessionId }).catch(() => []);
  const fresh = rows.filter((r) => sameId(r.session_id, sessionId)).map(mapMessage);
  const others = raw.messages.filter((m) => !sameId(m.sessionId, sessionId));
  const prev = raw.messages.filter((m) => sameId(m.sessionId, sessionId));
  raw.messages = [...others, ...fresh];
  const changed = prev.length !== fresh.length || prev.some((m, i) => m.id !== fresh[i]?.id);
  if (changed) rebuild();
  return fresh;
}

export function useChatThreadPolling(displayId, intervalMs = 4000) {
  useEffect(() => {
    if (!displayId) return undefined;
    const sessionId = idOf(displayId);
    if (sessionId) openThreadSessions.set(sessionId, (openThreadSessions.get(sessionId) || 0) + 1);
    const tick = () => loadChatMessages(displayId);
    // Hidden tab: skip (same rule as the global poll); onWake refreshes on return.
    const pollTick = () => {
      if (document.visibilityState === "visible") tick();
    };
    const onWake = () => {
      if (document.visibilityState !== "hidden") tick();
    };
    tick();
    const t = setInterval(pollTick, intervalMs);
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);
    return () => {
      if (sessionId) {
        const left = (openThreadSessions.get(sessionId) || 1) - 1;
        if (left > 0) openThreadSessions.set(sessionId, left);
        else openThreadSessions.delete(sessionId);
      }
      clearInterval(t);
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
  }, [displayId, intervalMs]);
}

export async function markChatRead(displayId) {
  const chat = findChat(displayId);
  if (!chat || !chat.unread) return;
  raw.sessions = raw.sessions.map((s) => (sameId(s.id, chat.dbId) ? { ...s, unread_admin: 0 } : s));
  rebuild();
  await updateRow(TABLES.sessions, chat.dbId, { unread_admin: 0 });
}

export async function sendNavigatorMessage(displayId, { text = "", files = [], extra = [] }) {
  const chat = findChat(displayId);
  if (!chat) return { result: false };
  const me = getCurrentStaff();
  const attachments = [];
  for (const file of files) {
    // eslint-disable-next-line no-await-in-loop
    const fileName = await uploadFile(file);
    attachments.push({ file_name: fileName, name: file.name, size: file.size, type: file.type || "" });
  }
  // First entry carries the replying navigator's name + photo for the member's chat.
  const sender = senderProfile(me);
  const { ok } = await addRow(TABLES.messages, {
    session_id: chat.dbId,
    sender_role: "navigator",
    sender_id: me.id,
    message: text,
    attachments: [sender, ...extra, ...attachments],
  });
  if (!ok) return { result: false };
  if (chat.status === "New") await updateRow(TABLES.sessions, chat.dbId, { status: "In Review" });
  await loadChatMessages(displayId);
  refreshCareNavigator();
  return { result: true };
}

export async function updateChatCase(displayId, patch, { action, note = "", actor } = {}) {
  const chat = findChat(displayId);
  if (!chat) return { result: false };
  const columns = {};
  if (patch.status !== undefined) columns.status = patch.status;
  if (patch.assignedTo !== undefined) columns.assigned_to = ownerId(patch.assignedTo) || 0;
  if (patch.priority !== undefined) columns.priority = patch.priority;
  if (patch.flagged !== undefined) columns.flagged = patch.flagged ? 1 : 0;
  const ok = await updateRow(TABLES.sessions, chat.dbId, columns);
  if (!ok) return { result: false };
  await addHistory("chat", chat.dbId, action, note, actor);
  if (patch.assignedTo !== undefined) {
    notifyIfReassigned("Chat", chat.id, chat.name, chat.assignedTo, patch.assignedTo);
    if (isNewAssignment(chat.assignedTo, patch.assignedTo)) chatAssignmentEmail(chat, patch.assignedTo, note);
  }
  await refreshCareNavigator();
  return { result: true };
}

export async function addChatReport(displayId, report, actor) {
  const chat = findChat(displayId);
  if (!chat) return { result: false };
  const ok = await addReport("chat", chat.dbId, report);
  await addHistory(
    "chat",
    chat.dbId,
    `Guidance report: ${report.service}${report.savings ? ` · ${report.outcome === "confirmed" ? "Confirmed" : "Potential"} $${report.savings}` : ""}`,
    report.findings,
    actor,
  );
  if (chat.status === "New") await updateRow(TABLES.sessions, chat.dbId, { status: "In Review" });
  await refreshCareNavigator();
  return { result: ok };
}

/* ---------------------------------------------------------------- */
/* Callbacks                                                         */
/* ---------------------------------------------------------------- */

export async function createCallback(data, actor) {
  const staff = actor || getCurrentStaff();
  const chat = data.chatId ? findChat(data.chatId) : null;
  const columns = {
    session_id: chat?.dbId || 0,
    user_id: chat?.userId || 0,
    pet_id: chat?.pet?.id || 0,
    request_type: "callback",
    name: data.name || chat?.name || "",
    email: data.email || chat?.email || "",
    phone: data.phone || "",
    zip_code: data.location || chat?.zip || "",
    budget: data.budget || "",
    preferred_date: data.date || "",
    preferred_time: data.time || "",
    timezone: data.tz || "",
    reason: [data.reason, !chat && data.pet ? `Pet: ${data.pet}` : ""].filter(Boolean).join("\n"),
    attachments: [],
    status: "Requested",
    assigned_to: 0,
  };
  const { ok, id } = await addRow(TABLES.callbacks, columns, {
    name: columns.name,
    phone: columns.phone,
    session_id: columns.session_id,
  });
  if (!ok) return { result: false };
  if (chat) {
    const text = `Callback request logged for ${data.date} at ${data.time} (${String(data.tz).replace("America/", "")}). The team will confirm availability.`;
    await addRow(TABLES.messages, {
      session_id: chat.dbId,
      sender_role: "navigator",
      sender_id: staff.id,
      message: text,
      attachments: [senderProfile(staff)],
    });
    await addHistory("chat", chat.dbId, `Callback ${id ? `AF-${id}` : ""} requested`.replace("  ", " "), data.reason, staff);
    loadChatMessages(chat.id);
  }
  await refreshCareNavigator();
  return { result: true, id: id ? `AF-${id}` : "" };
}

export async function updateCallback(displayId, patch, actor) {
  const cb = state.callbacks.find((c) => c.id === displayId);
  if (!cb) return { result: false };
  const columns = {};
  if (patch.status !== undefined) columns.status = patch.status;
  if (patch.assignedTo !== undefined) columns.assigned_to = ownerId(patch.assignedTo) || 0;
  const ok = await updateRow(TABLES.callbacks, cb.dbId, columns);
  if (ok && patch.assignedTo !== undefined) {
    notifyIfReassigned("Callback", cb.id, cb.name, cb.assignedTo, patch.assignedTo);
    if (isNewAssignment(cb.assignedTo, patch.assignedTo)) requestAssignmentEmail(cb, patch.assignedTo);
  }
  if (ok && patch.status !== undefined && patch.status !== cb.status) {
    await addHistory("callback", cb.dbId, `Status: ${patch.status}`, "", actor);
  }
  await refreshCareNavigator();
  return { result: ok };
}

export async function addCallbackReport(displayId, report) {
  const cb = state.callbacks.find((c) => c.id === displayId);
  if (!cb) return { result: false };
  const ok = await addReport("callback", cb.dbId, report);
  await refreshCareNavigator();
  return { result: ok };
}

/* ---------------------------------------------------------------- */
/* Bookings — reuses the website's `orders` booking (no new tables)  */
/* ---------------------------------------------------------------- */
//
// Same row the member's own website booking writes (BookingPageView → add_data
// orders), so the booking shows in the member's Bookings page and in admin
// Appointments, and whatever confirmation api.php sends for orders applies.
// Differences: the navigator picks one confirmed slot (booking_date /
// booking_time_12hour, as admins do when they approve), and `admin_note`
// records who booked it from which chat.

const claimFlag = (v) => ["1", "yes", "true"].includes(String(v ?? "").trim().toLowerCase()) || v === true || v === 1;

/** Same rule as the website: claimed clinics receive the order, others go to Admin ("0"). */
const isClinicManaged = (b) =>
  claimFlag(b?.claim_business) || (!(b?.claim_business === 0 || b?.claim_business === "0") && claimFlag(b?.claim_business_status));

function mapClinic(b) {
  return {
    id: String(b.id),
    name: b.name || b.title || `Clinic #${b.id}`,
    address: [b.address, b.address2].filter(Boolean).join(", "),
    phone: b.phone || "",
    email: b.email || "",
    lat: b.lat || "0",
    lng: b.lng || "0",
    type: b.cat_name || b.business_type || "",
    managed: isClinicManaged(b),
  };
}

/** Clinic search over the existing `businesses` table (same as admin Business search). */
export async function searchClinics(query) {
  const q = String(query || "").trim();
  if (q.length < 2) return [];
  const res = await post({
    type: "get_list",
    table_name: "businesses",
    search: q,
    page: 1,
    navigator_clinic_search: 1,
  });
  return rowsOf(res).map(unescapeRow).map(mapClinic);
}

/** The clinic's listed services (`services`.business_id), as the website booking uses. */
export async function getClinicServices(businessId) {
  if (!businessId) return [];
  const res = await post({ type: "get_list", table_name: "services", business_id: businessId });
  return rowsOf(res)
    .map(unescapeRow)
    .filter((r) => sameId(r.business_id, businessId))
    .map((r) => ({
      id: String(r.id),
      name: r.service_name || r.service?.name || r.additional_service_name || "Service",
      amount: Number(r.amount) || 0,
      petType: r.pet_type || "",
    }));
}

/** A member's pets (`pets`.user_id). */
export async function getMemberPets(userId) {
  if (!ownerId(userId)) return [];
  const res = await post({ type: "get_list", table_name: "pets", user_id: userId });
  return rowsOf(res)
    .map(unescapeRow)
    .filter((r) => sameId(r.user_id, userId))
    .map((r) => ({ id: String(r.id), name: r.name || "Pet", species: r.species || "" }));
}

/** "13:30" → "01:30 PM" (the format `orders.booking_time_12hour` uses). */
export function to12Hour(hhmm) {
  const [h, m] = String(hhmm || "").split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return "";
  const suffix = h >= 12 ? "PM" : "AM";
  const hour = h % 12 || 12;
  return `${String(hour).padStart(2, "0")}:${String(m).padStart(2, "0")} ${suffix}`;
}

export const BOOKING_STATUSES = [
  { value: "processing", label: "Confirmed with clinic", help: "Shows to the member as an upcoming, confirmed appointment." },
  { value: "pending", label: "Pending clinic confirmation", help: "Clinic / FareVet still has to approve the slot." },
];

/**
 * Creates the booking with the existing `orders` add_data and, when `chatId`
 * is given, posts a confirmation card into that Ask FareVet chat (the member
 * sees it on the next 4-second refresh).
 *   member  { userId, name, email, phone, address }
 *   clinic  mapClinic() row      service  getClinicServices() row
 *   pet     { id, name, species } date "YYYY-MM-DD"  time "HH:MM"
 */
export async function createBooking({ member, clinic, service, pet, date, time, note = "", status = "processing", chatId = "" }) {
  const me = getCurrentStaff();
  const time12 = to12Hour(time);
  const chat = chatId ? findChat(chatId) : null;
  const columns = {
    name: member?.name || "",
    email: member?.email || "",
    phone: member?.phone || "",
    address: member?.address || "",
    lat: clinic.lat || "0",
    lng: clinic.lng || "0",
    pet_type: pet?.species || "Pet",
    schedule: [{ date, time: time12 }],
    booking_date: date,
    booking_time: `${time}:00`,
    booking_time_12hour: time12,
    user_id: member.userId,
    store_id: clinic.id,
    status,
    note,
    admin_note: `Booked by ${me.name}${chat ? ` from Ask FareVet chat ${chat.id}` : ""}`,
    to_id: clinic.managed ? clinic.id : "0",
    pet_id: pet?.id || 0,
    order_type: "service",
    // "Other": no listed service; the typed name goes in custom_service_name.
    service_id: service.custom ? [] : [String(service.id)],
    amount: service.amount || 0,
  };
  // Keys only the updated api.php understands (it drops them if the columns are missing).
  const extras = { booked_by_navigator_id: me.id };
  if (service.custom) extras.custom_service_name = service.name;
  // Older api.php (fails on unknown keys): same booking without them; the custom
  // service name is kept as the note's first line, the convention api.php uses too.
  const legacyColumns = service.custom
    ? { ...columns, note: `Service: ${service.name}${columns.note ? `\n${columns.note}` : ""}` }
    : columns;
  // The member's orders (get_data + own, like the website Bookings page).
  const memberOrders = async () => {
    try {
      const list = await post({ type: "get_data", table_name: "orders", user_id: member.userId, own: 1 });
      return (Array.isArray(list?.data) ? list.data : rowsOf(list)).map(unescapeRow);
    } catch {
      return null;
    }
  };
  const before = new Set(((await memberOrders()) || []).map((r) => String(r.id)));
  // The order this call created: new since `before`, same clinic + date.
  const findCreated = async () =>
    ((await memberOrders()) || [])
      .filter((r) => !before.has(String(r.id)) && sameId(r.store_id, clinic.id) && String(r.booking_date) === date)
      .sort((a, b) => Number(b.id) - Number(a.id))[0] || null;

  // booked_by_navigator_id: the updated api.php saves it (if the column exists)
  // and emails the member a confirmation. An older api.php inserts every key as
  // a column and fails on it, so retry once without it — but only after checking
  // the first attempt really created nothing (a PHP warning can garble a
  // successful response), so a booking is never duplicated.
  let res = await post({ type: "add_data", table_name: "orders", ...columns, ...extras });
  let order = null;
  if (!isOk(res)) {
    order = await findCreated();
    if (!order) {
      res = await post({ type: "add_data", table_name: "orders", ...legacyColumns });
      if (!isOk(res)) {
        order = await findCreated();
        if (!order) return { result: false, message: res?.message || "Booking could not be created." };
      }
    }
  }

  // Same follow-up the website booking does after a successful order.
  await post({ type: "update_data", table_name: "users", id: member.userId, consultation: "1" }).catch(() => null);

  // Updated api.php returns the new id; otherwise find it among the member's orders.
  if (!order) {
    const rows = (await memberOrders()) || [];
    order =
      (res?.id && rows.find((r) => sameId(r.id, res.id))) ||
      rows
        .filter((r) => !before.has(String(r.id)) && sameId(r.store_id, clinic.id) && String(r.booking_date) === date)
        .sort((a, b) => Number(b.id) - Number(a.id))[0] ||
      null;
  }
  const orderId = order?.id ? String(order.id) : "";
  const orderNo = order?.order_no ? String(order.order_no) : "";

  if (chat) {
    const when = new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
    const card = {
      kind: "booking",
      order_id: orderId,
      order_no: orderNo,
      status,
      clinic: clinic.name,
      clinic_address: clinic.address,
      clinic_phone: clinic.phone,
      service: service.name,
      amount: service.amount || 0,
      date,
      time: time12,
      pet: pet?.name || "",
      note,
    };
    const headline = status === "processing" ? "Your appointment is booked" : "Appointment request sent";
    const text = [
      `${headline}: ${service.name} at ${clinic.name} on ${when} at ${time12}.`,
      orderNo ? `Booking #${orderNo}. You can also see it under Bookings in your account.` : "You can also see it under Bookings in your account.",
    ].join(" ");
    await sendNavigatorMessage(chat.id, { text, extra: [card] });
    await addHistory("chat", chat.dbId, "Booking created", `${orderNo ? `#${orderNo} · ` : ""}${service.name} at ${clinic.name}, ${date} ${time12}`, me);
    await refreshCareNavigator();
  }
  // member_email_sent: 1 / 0 from the updated api.php; undefined on an older api.php.
  const memberEmailSent = res && res.member_email_sent !== undefined ? Boolean(Number(res.member_email_sent)) : null;
  return { result: true, orderId, orderNo, memberEmailSent };
}

/** Test hook: the exact payload an assignment would send, built without posting it. */
export function previewAssignmentEmail(kind, displayId, navigatorId, note = "") {
  if (kind === "chat") {
    const chat = findChat(displayId);
    return chat ? chatAssignmentEmail(chat, navigatorId, note, { dryRun: true }) : null;
  }
  const cb = state.callbacks.find((c) => c.id === displayId);
  return cb ? requestAssignmentEmail(cb, navigatorId, { dryRun: true }) : null;
}
