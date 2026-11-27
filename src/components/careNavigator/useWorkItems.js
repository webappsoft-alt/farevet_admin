import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchLiveQuotes, useCareNavigatorStore } from "../../api/careNavigatorApi";
import { getAdminRole, getCurrentStaff, isRestrictedRole } from "../../lib/adminPermissions";
import { isQuoteClosed, isQuoteUnassigned, quoteStatusLabel } from "../../lib/careNavigator";

/* Live quotes are shared by every consumer and refreshed at most once a minute. */
let quotesCache = null;
let quotesFetchedAt = 0;
let quotesInflight = null;
const QUOTES_TTL = 60000;
const quoteListeners = new Set();

async function loadQuotes(force = false) {
  if (!force && quotesCache && Date.now() - quotesFetchedAt < QUOTES_TTL) return quotesCache;
  if (quotesInflight) return quotesInflight;
  const role = getAdminRole();
  quotesInflight = fetchLiveQuotes({ isSubAdmin: isRestrictedRole(role), staffId: getCurrentStaff().id })
    .then((rows) => {
      quotesCache = rows;
      quotesFetchedAt = Date.now();
      quoteListeners.forEach((fn) => fn(rows));
      return rows;
    })
    .catch(() => quotesCache || [])
    .finally(() => {
      quotesInflight = null;
    });
  return quotesInflight;
}

/** Call after a quote is edited so My Work / counters pick up the change. */
export function refreshWorkQuotes() {
  return loadQuotes(true);
}

function quoteToWorkItem(q, staffNameFor) {
  const pet = (() => {
    try {
      const p = typeof q.pet === "string" ? JSON.parse(q.pet) : q.pet;
      return p && typeof p === "object" ? [p.name, p.species].filter(Boolean).join(" · ") : "";
    } catch {
      return "";
    }
  })();
  const owner = isQuoteUnassigned(q) ? "" : String(q.sub_admin_id);
  return {
    kind: "Concierge",
    key: `quote-${q.id}`,
    id: `#${q.id}`,
    name: q?.user?.name || "Member",
    pet,
    status: quoteStatusLabel(q.quote_status),
    owner,
    ownerName: owner ? staffNameFor(owner) : "Unassigned",
    flagged: q.quote_status === "need_file",
    closed: isQuoteClosed(q),
    details: q.procedure_of || "Concierge research",
    link: `/quotes?quote=${q.id}`,
  };
}

/**
 * Unified case list across Ask FareVet chats, Concierge quotes and callbacks.
 * @param {{ staff?: Array, includeQuotes?: boolean }} opts
 */
export default function useWorkItems({ staff = [], includeQuotes = true } = {}) {
  const { chats, callbacks } = useCareNavigatorStore();
  const [quotes, setQuotes] = useState(quotesCache || []);
  const [quotesLoading, setQuotesLoading] = useState(includeQuotes && !quotesCache);

  useEffect(() => {
    if (!includeQuotes) return undefined;
    let alive = true;
    const onQuotes = (rows) => alive && setQuotes(rows);
    quoteListeners.add(onQuotes);
    loadQuotes().then((rows) => {
      if (!alive) return;
      setQuotes(rows);
      setQuotesLoading(false);
    });
    return () => {
      alive = false;
      quoteListeners.delete(onQuotes);
    };
  }, [includeQuotes]);

  const staffNameFor = useCallback(
    (id) => staff.find((s) => String(s.id) === String(id))?.name || `Staff #${id}`,
    [staff],
  );

  const items = useMemo(() => {
    const chatItems = (chats || []).map((c) => ({
      kind: "Chat",
      key: `chat-${c.id}`,
      id: c.id,
      name: c.name,
      pet: [c.pet?.name, c.pet?.species].filter(Boolean).join(" · "),
      status: c.status,
      owner: c.assignedTo || "",
      ownerName: c.assignedTo ? c.assignedName || staffNameFor(c.assignedTo) : "Unassigned",
      flagged: Boolean(c.flagged),
      closed: c.status === "Closed",
      details: "Ask FareVet conversation",
      link: `/ask-farevet-chat?id=${c.id}`,
    }));
    const callbackItems = (callbacks || []).map((c) => ({
      kind: "Callback",
      key: `callback-${c.id}`,
      id: c.id,
      name: c.name,
      pet: c.pet,
      status: c.status,
      owner: c.assignedTo || "",
      ownerName: c.assignedTo ? c.assignedName || staffNameFor(c.assignedTo) : "Unassigned",
      flagged: false,
      closed: c.status === "Completed" || c.status === "Cancelled",
      details: c.reason,
      link: `/callbacks?id=${c.id}`,
    }));
    const quoteItems = includeQuotes ? quotes.map((q) => quoteToWorkItem(q, staffNameFor)) : [];
    return [...chatItems, ...quoteItems, ...callbackItems];
  }, [chats, callbacks, quotes, includeQuotes, staffNameFor]);

  return { items, quotes, quotesLoading };
}

/** Number of open cases assigned to the current staff member. */
export function countMine(items, staffId) {
  return items.filter((x) => String(x.owner) === String(staffId) && !x.closed).length;
}
