import { useEffect, useMemo, useState } from "react";
import { getStaffDirectory } from "../../api/careNavigatorApi";
import { getCurrentStaff } from "../../lib/adminPermissions";

// The full admin list, including the main admin (id 0), which assignee lists leave out.
let cache = null;
let inflight = null;

/**
 * The logged-in staff identity, filling in the real name (or email name) from the
 * live `admin` table when the stored login response doesn't include one.
 */
export default function useCurrentStaff() {
  const [staff, setStaff] = useState(cache || []);

  useEffect(() => {
    let alive = true;
    if (cache) return undefined;
    inflight = inflight || getStaffDirectory({ includeMain: true });
    inflight.then((list) => {
      cache = list;
      if (alive) setStaff(list);
    });
    return () => {
      alive = false;
    };
  }, []);

  return useMemo(() => {
    const me = getCurrentStaff();
    const row = staff.find((s) => String(s.id) === String(me.id));
    const looksLikeFallback = !me.email && ["Admin", "Care Navigator", "Sub Admin"].includes(me.name);
    if (!row || !looksLikeFallback) return me;
    const emailName = String(row.email || "").split("@")[0];
    const name = row.name && row.name !== "Admin" ? row.name : emailName || me.name;
    return { ...me, name, email: row.email || me.email };
  }, [staff]);
}
