/**
 * FareVet Care Navigator service layer.
 *
 * LIVE (existing PHP api.php):
 *   - quotes      → get_list / update_data on table "quotes"
 *   - staff list  → get_list on table "admin"
 *
 * MOCK (new MySQL tables not built yet): Ask FareVet chats, callbacks, internal
 * notes / audit history, savings reports and assignment notifications. These
 * live in an in-memory store persisted to localStorage so the UI can be
 * verified end-to-end. Every function that will hit a new table is marked
 * `// TODO: Connect api.php` with the suggested request type and payload.
 *
 * Components read the store through `useCareNavigatorStore()` so the sidebar
 * counter, the notification bell and every page stay in sync.
 */

import { useSyncExternalStore } from "react";
import { apiRequest } from "./auth_api";
import { getCurrentStaff } from "../lib/adminPermissions";
import { futureDate } from "../lib/careNavigator";

const STORE_KEY = "farevet_care_navigator_store_v1";
const MAX_NOTIFICATIONS = 40;

/* ---------------------------------------------------------------- */
/* Seed data (fictional members)                                     */
/* ---------------------------------------------------------------- */

function seedState() {
  const me = getCurrentStaff();
  const now = Date.now();
  const chats = [
    {
      id: "CH-101",
      name: "Alex Morgan",
      email: "alex@example.com",
      phone: "+1 202 555 0144",
      zip: "10001",
      budget: "850",
      pet: { name: "Milo", species: "Dog", breed: "Mixed Breed", sex: "Male", size: "Medium (21–40 lbs)", neutered: "Yes", dob: "Jun 14, 2021" },
      status: "Researching",
      assignedTo: me.id,
      assignedName: me.name,
      priority: "Normal",
      flagged: false,
      unread: 1,
      internalHistory: [],
      guidanceReports: [],
      messages: [
        { id: "m1", role: "member", text: "Hi, I received a $1,700 dental estimate for Milo. Can someone help me understand the charges and see what options are nearby?", at: new Date(now - 5400000).toISOString() },
        { id: "m2", role: "navigator", text: "Absolutely. We can review the estimate using FareVet pricing data, check what is included and research any relevant local options. Can you share which items are on your estimate?", at: new Date(now - 5100000).toISOString() },
        { id: "m3", role: "member", text: "It includes anesthesia, X-rays and possible extractions. My budget is around $850.", at: new Date(now - 4980000).toISOString() },
      ],
    },
    {
      id: "CH-102",
      name: "Jordan Lee",
      email: "jordan@example.com",
      phone: "+1 202 555 0182",
      zip: "60625",
      budget: "150",
      pet: { name: "Luna", species: "Cat", breed: "Domestic Shorthair", sex: "Female", size: "Small (0–20 lbs)", neutered: "Yes", dob: "Sep 2, 2020" },
      status: "New",
      assignedTo: "",
      assignedName: "Unassigned",
      priority: "Normal",
      flagged: false,
      unread: 1,
      internalHistory: [],
      guidanceReports: [],
      messages: [
        { id: "m1", role: "member", text: "Can someone find out what a wellness exam costs around me? I would prefer to stay under $150.", at: new Date(now - 3600000).toISOString() },
      ],
    },
    {
      id: "CH-103",
      name: "Taylor Rivera",
      email: "taylor@example.com",
      phone: "+1 202 555 0137",
      zip: "90012",
      budget: "",
      pet: { name: "Bailey", species: "Dog", breed: "Golden Retriever", sex: "Female", size: "Large (41–90 lbs)", neutered: "Yes", dob: "Jan 9, 2019" },
      status: "Waiting on Clinic",
      assignedTo: me.id,
      assignedName: me.name,
      priority: "High",
      flagged: false,
      unread: 0,
      internalHistory: [],
      guidanceReports: [],
      messages: [
        { id: "m1", role: "member", text: "I want help checking whether any clinics have a medication price lower than the one I was quoted.", at: new Date(now - 90000000).toISOString() },
        { id: "m2", role: "navigator", text: "We are checking available FareVet medication and local cost information. We will share the options we can verify and questions to discuss with your veterinarian.", at: new Date(now - 89000000).toISOString() },
      ],
    },
    {
      id: "CH-104",
      name: "Sam Parker",
      email: "sam@example.com",
      phone: "+1 202 555 0160",
      zip: "02108",
      budget: "",
      pet: { name: "Coco", species: "Dog", breed: "Poodle Mix", sex: "Female", size: "Small (0–20 lbs)", neutered: "No", dob: "Mar 30, 2022" },
      status: "Closed",
      assignedTo: me.id,
      assignedName: me.name,
      priority: "Normal",
      flagged: false,
      unread: 0,
      internalHistory: [{ action: "Chat closed", note: "Guidance sent, member confirmed.", at: new Date(now - 172800000).toISOString() }],
      guidanceReports: [],
      messages: [
        { id: "m1", role: "member", text: "Could you help me understand a recent exam invoice?", at: new Date(now - 259200000).toISOString() },
        { id: "m2", role: "navigator", text: "We reviewed the charge categories and sent you a breakdown with questions to ask your clinic about the examination fees.", at: new Date(now - 255600000).toISOString() },
      ],
    },
  ];

  const callbacks = [
    { id: "AF-104", chatId: "CH-101", name: "Alex Morgan", email: "alex@example.com", pet: "Milo · Dog", location: "10001", phone: "+1 202 555 0144", date: futureDate(1), time: "10:00", tz: "America/New_York", reason: "I received a dental estimate and want to understand what is included and whether there are savings nearby.", budget: "850", status: "Scheduled", assignedTo: me.id, assignedName: me.name, notes: [], created: now - 3000000 },
    { id: "AF-103", chatId: "CH-102", name: "Jordan Lee", email: "jordan@example.com", pet: "Luna · Cat", location: "60625", phone: "+1 202 555 0182", date: futureDate(2), time: "13:00", tz: "America/Chicago", reason: "Help checking local consultation fees and available exam promotions.", budget: "150", status: "Requested", assignedTo: "", assignedName: "Unassigned", notes: [], created: now - 2400000 },
    { id: "AF-102", chatId: "CH-103", name: "Taylor Rivera", email: "taylor@example.com", pet: "Bailey · Dog", location: "90012", phone: "+1 202 555 0137", date: futureDate(3), time: "11:00", tz: "America/Los_Angeles", reason: "Compare available medication prices and understand the options.", budget: "", status: "In progress", assignedTo: me.id, assignedName: me.name, notes: [], created: now - 1200000 },
    {
      id: "AF-101", chatId: "CH-104", name: "Sam Parker", email: "sam@example.com", pet: "Coco · Dog", location: "02108", phone: "+1 202 555 0160", date: futureDate(-1), time: "14:00", tz: "America/New_York", reason: "Asked for help explaining an examination invoice.", budget: "", status: "Completed", assignedTo: me.id, assignedName: me.name, created: now - 9000000,
      notes: [{ id: "R-seed-1", at: new Date(now - 86400000).toISOString(), service: "Estimate or bill explanation", problem: "Asked for help explaining an examination invoice.", research: "Reviewed sample charge categories and available local benchmarks.", findings: "Member received a cost breakdown and a list of follow-up questions.", outcome: "guidance", original: null, alternative: null, savings: 0, evidence: "", clinic: "" }],
    },
  ];

  return { version: 1, chats, callbacks, quoteReports: {}, notifications: [] };
}

/* ---------------------------------------------------------------- */
/* Store                                                             */
/* ---------------------------------------------------------------- */

function loadState() {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && Array.isArray(parsed.chats) && Array.isArray(parsed.callbacks)) {
      return { quoteReports: {}, notifications: [], ...parsed };
    }
  } catch {
    // corrupt or unavailable storage → reseed
  }
  return seedState();
}

let state = null;
const listeners = new Set();

function getState() {
  if (!state) state = loadState();
  return state;
}

function commit(next) {
  state = next;
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    // storage full / private mode — keep in memory only
  }
  listeners.forEach((fn) => fn());
}

function subscribe(fn) {
  listeners.add(fn);
  const onStorage = (event) => {
    if (event.key === STORE_KEY) {
      state = loadState();
      fn();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

/** React hook: returns the whole Care Navigator store (re-renders on change). */
export function useCareNavigatorStore() {
  return useSyncExternalStore(subscribe, getState);
}

/** Clears local mock data and reseeds (handy while verifying the UI). */
export function resetCareNavigatorDemo() {
  commit(seedState());
}

const wait = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));
const nowIso = () => new Date().toISOString();

function patchChat(chatId, updater) {
  const s = getState();
  commit({ ...s, chats: s.chats.map((c) => (c.id === chatId ? updater(c) : c)) });
}

function patchCallback(id, updater) {
  const s = getState();
  commit({ ...s, callbacks: s.callbacks.map((c) => (c.id === id ? updater(c) : c)) });
}

/* ---------------------------------------------------------------- */
/* Assignment notifications                                          */
/* ---------------------------------------------------------------- */

/**
 * Records an assignment alert for the new owner.
 * TODO: Connect api.php — type=add_data, table_name=navigator_notifications
 *   { staff_id, case_kind, case_id, member_name, from_staff_id, created_at, is_read }.
 *   Then poll with type=get_list&table_name=navigator_notifications&staff_id=<me>.
 */
export function pushAssignmentNotification({ kind, caseId, name, fromName, toId, toName, link }) {
  if (!toId) return;
  const s = getState();
  const alert = {
    id: `N-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind,
    caseId,
    name,
    fromName: fromName || "",
    toId: String(toId),
    toName: toName || "",
    link: link || "",
    at: nowIso(),
    read: false,
  };
  commit({ ...s, notifications: [alert, ...s.notifications].slice(0, MAX_NOTIFICATIONS) });
}

export function markNotificationRead(id) {
  // TODO: Connect api.php — type=update_data, table_name=navigator_notifications, id, is_read=1
  const s = getState();
  commit({ ...s, notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)) });
}

export function markAllNotificationsRead(staffId) {
  // TODO: Connect api.php — type=navigator_notifications_mark_all, staff_id
  const s = getState();
  commit({
    ...s,
    notifications: s.notifications.map((n) => (n.toId === String(staffId) ? { ...n, read: true } : n)),
  });
}

function notifyIfReassigned(kind, record, before, actor, link) {
  if (!record.assignedTo || record.assignedTo === before) return;
  pushAssignmentNotification({
    kind,
    caseId: record.id,
    name: record.name,
    fromName: actor?.name,
    toId: record.assignedTo,
    toName: record.assignedName,
    link,
  });
}

/* ---------------------------------------------------------------- */
/* Staff directory (LIVE: admin table)                               */
/* ---------------------------------------------------------------- */

/**
 * Staff who can own cases: the current user plus every sub-admin / navigator.
 * Uses the existing `get_list` on table `admin`; falls back to the current user.
 */
export async function getStaffDirectory() {
  const me = getCurrentStaff();
  const staff = new Map([[me.id, { id: me.id, name: me.name, email: me.email }]]);
  try {
    const body = new FormData();
    body.append("type", "get_list");
    body.append("table_name", "admin");
    const res = await apiRequest({ body });
    (res?.data || []).forEach((row) => {
      const id = String(row?.id ?? "").trim();
      if (!id) return;
      const name = String(row?.name || "").trim() || String(row?.email || "").split("@")[0] || `Staff #${id}`;
      staff.set(id, { id, name, email: row?.email || "", adminType: row?.admin_type || "" });
    });
  } catch {
    // offline / sub-admin without list access — current user only
  }
  return Array.from(staff.values());
}

/* ---------------------------------------------------------------- */
/* Quotes (LIVE: quotes table)                                       */
/* ---------------------------------------------------------------- */

/**
 * Fetches live Concierge quotes for My Work / Reports. Sub-admins only receive
 * quotes assigned to them (server-side `sub_admin_id` filter, same as quotes.jsx).
 */
export async function fetchLiveQuotes({ isSubAdmin = false, staffId = "", maxPages = 3 } = {}) {
  const rows = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const body = new FormData();
    body.append("type", "get_list");
    body.append("table_name", "quotes");
    body.append("page", page);
    if (isSubAdmin && staffId) body.append("sub_admin_id", staffId);
    // eslint-disable-next-line no-await-in-loop
    const res = await apiRequest({ body });
    const data = Array.isArray(res?.data) ? res.data : [];
    rows.push(...data);
    const total = Number(res?.count) || 0;
    if (!data.length || rows.length >= total) break;
  }
  return rows;
}

/** LIVE: updates status and/or assignee on an existing quote. */
export async function updateQuoteStatusAndAssignee({ quoteId, status, subAdminId }) {
  const body = new FormData();
  body.append("type", "update_data");
  body.append("table_name", "quotes");
  body.append("id", quoteId);
  if (status) body.append("quote_status", status);
  if (subAdminId !== undefined) body.append("sub_admin_id", subAdminId || "0");
  const res = await apiRequest({ body });
  return Boolean(res);
}

/**
 * Private navigator reports attached to a quote.
 * TODO: Connect api.php — type=add_data, table_name=navigator_reports
 *   { source:"quote", source_id:quoteId, service, original_cost, alternative_cost,
 *     savings, outcome, clinic, problem, research, findings, evidence, staff_id }.
 */
export async function addQuoteReport(quoteId, report) {
  await wait();
  const s = getState();
  const key = String(quoteId);
  commit({ ...s, quoteReports: { ...s.quoteReports, [key]: [...(s.quoteReports[key] || []), report] } });
  return { result: true };
}

/* ---------------------------------------------------------------- */
/* Ask FareVet chats (MOCK)                                          */
/* ---------------------------------------------------------------- */

/**
 * TODO: Connect api.php — type=ask_farevet_chat_list (staff view of
 *   ask_farevet_sessions joined with users + pets), optional filters status/assigned.
 */
export async function listAskFareVetChats() {
  await wait(0);
  return getState().chats;
}

export function markChatRead(chatId) {
  // TODO: Connect api.php — type=ask_farevet_mark_seen, session_id
  patchChat(chatId, (c) => ({ ...c, unread: 0 }));
}

/**
 * Sends a Care Navigator reply (and optional files) to the member.
 * TODO: Connect api.php — upload each file with type=upload_data, then
 *   type=ask_farevet_sendmsg { session_id, staff_id, msg, attachments[] , sender:"navigator" }.
 */
export async function sendNavigatorMessage(chatId, { text, attachments = [] }) {
  await wait();
  patchChat(chatId, (c) => ({
    ...c,
    status: c.status === "New" ? "In Review" : c.status,
    messages: [
      ...c.messages,
      { id: `m-${Date.now()}`, role: "navigator", text, attachments, at: nowIso() },
    ],
  }));
  return { result: true };
}

/**
 * Updates status / owner / priority / flag and appends an internal audit entry.
 * TODO: Connect api.php — type=update_data, table_name=ask_farevet_sessions
 *   { id, status, assigned_admin_id, priority, flagged } and
 *   type=add_data, table_name=navigator_case_history { source:"chat", source_id, action, note, staff_id }.
 */
export async function updateChatCase(chatId, patch, { action, note = "", actor } = {}) {
  await wait();
  const before = getState().chats.find((c) => c.id === chatId);
  if (!before) return { result: false };
  const next = {
    ...before,
    ...patch,
    internalHistory: [{ action, note, at: nowIso(), by: actor?.name || "" }, ...(before.internalHistory || [])],
  };
  patchChat(chatId, () => next);
  notifyIfReassigned("Chat", next, before.assignedTo, actor, `/ask-farevet-chat?id=${chatId}`);
  return { result: true };
}

/** TODO: Connect api.php — table_name=navigator_reports, source:"chat". */
export async function addChatReport(chatId, report, actor) {
  await wait();
  patchChat(chatId, (c) => ({
    ...c,
    status: c.status === "New" ? "In Review" : c.status,
    guidanceReports: [...(c.guidanceReports || []), report],
    internalHistory: [
      {
        action: `Guidance report: ${report.service}${report.savings ? ` · ${report.outcome === "confirmed" ? "Confirmed" : "Potential"} $${report.savings}` : ""}`,
        note: report.findings,
        at: nowIso(),
        by: actor?.name || "",
      },
      ...(c.internalHistory || []),
    ],
  }));
  return { result: true };
}

/* ---------------------------------------------------------------- */
/* Callbacks (MOCK)                                                  */
/* ---------------------------------------------------------------- */

/** TODO: Connect api.php — type=get_list, table_name=ask_farevet_callbacks. */
export async function listCallbacks() {
  await wait(0);
  return getState().callbacks;
}

function nextCallbackId() {
  const max = getState().callbacks.reduce((m, c) => Math.max(m, Number(String(c.id).split("-")[1]) || 0), 100);
  return `AF-${max + 1}`;
}

/**
 * Creates a callback request (from a chat or by staff).
 * TODO: Connect api.php — type=add_data, table_name=ask_farevet_callbacks
 *   { session_id, user_id, pet_id, phone, preferred_date, preferred_time, timezone, reason, status }.
 */
export async function createCallback(data, actor) {
  await wait();
  const id = nextCallbackId();
  const record = {
    id,
    status: "Requested",
    assignedTo: "",
    assignedName: "Unassigned",
    notes: [],
    created: Date.now(),
    ...data,
  };
  const s = getState();
  let chats = s.chats;
  if (record.chatId) {
    chats = chats.map((c) =>
      c.id === record.chatId
        ? {
            ...c,
            phone: record.phone || c.phone,
            messages: [
              ...c.messages,
              {
                id: `m-${Date.now()}`,
                role: "navigator",
                text: `Callback request logged for ${record.date} at ${record.time} (${String(record.tz).replace("America/", "")}). The team will confirm availability.`,
                at: nowIso(),
              },
            ],
            internalHistory: [
              { action: `Callback ${id} requested`, note: record.reason, at: nowIso(), by: actor?.name || "" },
              ...(c.internalHistory || []),
            ],
          }
        : c,
    );
  }
  commit({ ...s, chats, callbacks: [record, ...s.callbacks] });
  return { result: true, id };
}

/** TODO: Connect api.php — type=update_data, table_name=ask_farevet_callbacks { id, status, assigned_admin_id }. */
export async function updateCallback(id, patch, actor) {
  await wait();
  const before = getState().callbacks.find((c) => c.id === id);
  if (!before) return { result: false };
  const next = { ...before, ...patch };
  patchCallback(id, () => next);
  notifyIfReassigned("Callback", next, before.assignedTo, actor, `/callbacks?id=${id}`);
  return { result: true };
}

/** TODO: Connect api.php — table_name=navigator_reports, source:"callback". */
export async function addCallbackReport(id, report) {
  await wait();
  patchCallback(id, (c) => ({ ...c, notes: [...(c.notes || []), report] }));
  return { result: true };
}
