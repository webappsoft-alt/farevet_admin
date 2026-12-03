import { useEffect, useMemo, useState } from "react";
import { getStaffSnapshot, refreshStaffDirectory, subscribeStaffDirectory } from "../../api/careNavigatorApi";
import { getCurrentStaff } from "../../lib/adminPermissions";

/** Reload after editing a profile in Sub-Admin so the header / footer update. */
export function invalidateCurrentStaff() {
  refreshStaffDirectory().catch(() => {});
}

/**
 * The logged-in staff identity, using the live `admin` row (profile name, photo,
 * email) from the shared live staff list, so a name / photo change shows in the
 * header and sidebar without logging out (the login response is a snapshot).
 */
export default function useCurrentStaff() {
  const [staff, setStaff] = useState(() => getStaffSnapshot() || []);

  useEffect(() => {
    const unsubscribe = subscribeStaffDirectory((list) => setStaff(list));
    const snapshot = getStaffSnapshot();
    if (snapshot) setStaff(snapshot);
    else refreshStaffDirectory().catch(() => {});
    return unsubscribe;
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
