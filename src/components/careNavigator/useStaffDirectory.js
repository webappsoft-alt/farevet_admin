import { useEffect, useState } from "react";
import { getStaffSnapshot, refreshStaffDirectory, subscribeStaffDirectory } from "../../api/careNavigatorApi";
import { getCurrentStaff } from "../../lib/adminPermissions";

// Assignee lists leave out the main admin (admin.id 0 means "unassigned" in the case tables).
const assignable = (list) => (list || []).filter((s) => String(s.id) !== "0");

/** Reload the live staff list now (e.g. right after a navigator's name / photo changes). */
export function invalidateStaffDirectory() {
  refreshStaffDirectory().catch(() => {});
}

/**
 * Staff who can own cases, from the live `admin` table. One shared list for the
 * whole panel: it is re-read on every full Care Navigator refresh (~20 s) and
 * after Sub-Admin edits, and every component using this hook re-renders when a
 * name, photo or role changes — no per-page stale copies.
 */
export default function useStaffDirectory() {
  const [staff, setStaff] = useState(() => {
    const snapshot = getStaffSnapshot();
    return snapshot ? assignable(snapshot) : [getCurrentStaff()];
  });

  useEffect(() => {
    const unsubscribe = subscribeStaffDirectory((list) => setStaff(assignable(list)));
    const snapshot = getStaffSnapshot();
    if (snapshot) setStaff(assignable(snapshot));
    else refreshStaffDirectory().catch(() => {});
    return unsubscribe;
  }, []);

  return staff;
}

export function staffName(staff, id) {
  if (!id) return "Unassigned";
  return staff.find((s) => String(s.id) === String(id))?.name || `Staff #${id}`;
}
