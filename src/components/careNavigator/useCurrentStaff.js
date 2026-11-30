import { useEffect, useMemo, useState } from "react";
import { getStaffDirectory } from "../../api/careNavigatorApi";
import { getCurrentStaff } from "../../lib/adminPermissions";

// The full admin list, including the main admin (id 0), which assignee lists leave out.
let cache = null;
let inflight = null;

/** Refetch after editing a profile in Sub-Admin so the header / footer update. */
export function invalidateCurrentStaff() {
  cache = null;
  inflight = null;
}

/**
 * The logged-in staff identity, using the live `admin` row (profile name, photo,
 * email) when it has more than the stored login response.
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
    if (!row) return me;
    const looksLikeFallback = !me.hasProfileName && (!me.email || ["Admin", "Care Navigator", "Sub Admin"].includes(me.name));
    const emailName = String(row.email || "").split("@")[0];
    const name = row.hasProfileName
      ? row.name
      : looksLikeFallback
        ? (row.name && row.name !== "Admin" ? row.name : emailName) || me.name
        : me.name;
    return { ...me, name, email: row.email || me.email, image: row.image || me.image };
  }, [staff]);
}
