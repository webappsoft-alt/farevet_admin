import { useEffect, useState } from "react";
import { getStaffDirectory } from "../../api/careNavigatorApi";
import { getCurrentStaff } from "../../lib/adminPermissions";

let cache = null;
let inflight = null;

/** Refetch on next use (e.g. after a navigator's name / photo changes). */
export function invalidateStaffDirectory() {
  cache = null;
  inflight = null;
}

/** Staff who can own cases (live `admin` table), cached for the session. */
export default function useStaffDirectory() {
  const [staff, setStaff] = useState(() => cache || [getCurrentStaff()]);

  useEffect(() => {
    let alive = true;
    if (cache) return undefined;
    inflight = inflight || getStaffDirectory();
    inflight.then((list) => {
      cache = list;
      if (alive) setStaff(list);
    });
    return () => {
      alive = false;
    };
  }, []);

  return staff;
}

export function staffName(staff, id) {
  if (!id) return "Unassigned";
  return staff.find((s) => String(s.id) === String(id))?.name || `Staff #${id}`;
}
