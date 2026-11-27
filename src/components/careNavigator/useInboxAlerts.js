import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useCareNavigatorStore } from "../../api/careNavigatorApi";
import { getAdminRole, getCurrentStaff, ROLE_MAIN } from "../../lib/adminPermissions";

/*
 * Live inbox alerts derived from the Care Navigator tables (no extra backend table):
 *  - chats with unread member messages (ask_farevet_sessions.unread_admin = 1)
 *  - new callback / details requests (status "Requested") this staff member hasn't opened yet
 * A navigator sees cases assigned to them or still unassigned; the main admin sees everything.
 */

const seenKey = (staffId) => `farevet_cn_seen_callbacks_${staffId}`;
const seenListeners = new Set();

function readSeen(staffId) {
  try {
    return JSON.parse(window.localStorage.getItem(seenKey(staffId)) || "[]");
  } catch {
    return [];
  }
}

let seenSnapshot = { key: "", ids: [] };
function getSeenSnapshot(staffId) {
  const key = seenKey(staffId);
  if (seenSnapshot.key !== key) seenSnapshot = { key, ids: readSeen(staffId) };
  return seenSnapshot;
}

/** Remembers that the current staff member has opened these callback requests. */
export function markCallbacksSeen(ids) {
  const staffId = getCurrentStaff().id;
  const next = Array.from(new Set([...readSeen(staffId), ...ids.map(String)])).slice(-500);
  try {
    window.localStorage.setItem(seenKey(staffId), JSON.stringify(next));
  } catch {
    // storage unavailable: alerts just reappear after reload
  }
  seenSnapshot = { key: seenKey(staffId), ids: next };
  seenListeners.forEach((fn) => fn());
}

function subscribeSeen(fn) {
  seenListeners.add(fn);
  return () => seenListeners.delete(fn);
}

export default function useInboxAlerts() {
  const { chats, callbacks } = useCareNavigatorStore();
  const me = getCurrentStaff();
  const isMain = getAdminRole() === ROLE_MAIN;
  const getSeen = useCallback(() => getSeenSnapshot(me.id), [me.id]);
  const seen = useSyncExternalStore(subscribeSeen, getSeen);

  return useMemo(() => {
    const visible = (c) => isMain || !c.assignedTo || String(c.assignedTo) === String(me.id);
    const unreadChats = (chats || []).filter((c) => c.unread && c.status !== "Closed" && visible(c));
    const seenIds = new Set(seen.ids);
    const newCallbacks = (callbacks || []).filter((c) => c.status === "Requested" && visible(c) && !seenIds.has(c.id));
    const unreadMessages = unreadChats.reduce((n, c) => n + (c.unreadCount || 1), 0);
    return {
      unreadChats,
      newCallbacks,
      unreadMessages,
      total: unreadMessages + newCallbacks.length,
    };
  }, [chats, callbacks, seen, isMain, me.id]);
}
