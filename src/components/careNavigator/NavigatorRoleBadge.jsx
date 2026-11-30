import React from "react";
import { navigatorRoleInfo } from "../../lib/adminPermissions";

const TONES = {
  purple: { color: "#7222cf", background: "#efe3ff" },
  blue: { color: "#1f5fbf", background: "#e3efff" },
  green: { color: "#137a4b", background: "#dcf5e8" },
};

/** Pill for one of the 3 Ask FareVet navigator roles ("Sub Admin" / "Admin" otherwise). */
export default function NavigatorRoleBadge({ role, short = false, fallback = "Sub Admin" }) {
  const info = navigatorRoleInfo(role);
  if (!info) {
    return (
      <span className="plusJakara_medium" style={{ color: "#5c6377", fontSize: 12 }}>
        {fallback}
      </span>
    );
  }
  return (
    <span
      className="plusJakara_semibold"
      title={info.label}
      style={{ ...TONES[info.tone], borderRadius: 20, padding: "2px 9px", fontSize: 12, whiteSpace: "nowrap" }}
    >
      {short ? info.short : info.label}
    </span>
  );
}
