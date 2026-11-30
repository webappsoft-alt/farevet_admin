import React, { useState } from "react";
import { initials } from "../../lib/careNavigator";

const PALETTE = ["#8c2aff", "#2f6fdf", "#0a8f6a", "#c2410c", "#b0287a", "#4f46e5", "#0e7490"];

function colorFor(seed) {
  let h = 0;
  for (const ch of String(seed || "?")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

/** Circular photo, or initials on a colour derived from the person. */
export default function StaffAvatar({ staff, size = 28, style }) {
  const [broken, setBroken] = useState(false);
  const name = staff?.name || staff?.email || "?";
  const base = {
    width: size,
    height: size,
    minWidth: size,
    borderRadius: "50%",
    display: "inline-grid",
    placeItems: "center",
    overflow: "hidden",
    ...style,
  };
  if (staff?.image && !broken) {
    return (
      <span style={base}>
        <img
          src={staff.image}
          alt=""
          onError={() => setBroken(true)}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      style={{
        ...base,
        background: colorFor(staff?.email || name),
        color: "#fff",
        fontSize: Math.max(9, Math.round(size * 0.38)),
        fontWeight: 800,
        letterSpacing: ".02em",
      }}
    >
      {initials(name)}
    </span>
  );
}

/** Avatar + name + email, e.g. for "Assigned to" badges and owner columns. */
export function StaffChip({ staff, size = 24, unassignedLabel = "Unassigned" }) {
  if (!staff) {
    return <span style={{ color: "#8a8c9b", fontWeight: 700 }}>{unassignedLabel}</span>;
  }
  const name = staff.name || staff.email || `Staff #${staff.id}`;
  const showEmail = staff.email && staff.email.split("@")[0] !== name && staff.email !== name;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
      <StaffAvatar staff={staff} size={size} />
      <span style={{ minWidth: 0, lineHeight: 1.2 }}>
        <span style={{ display: "block", fontWeight: 750, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {name}
        </span>
        {showEmail ? (
          <span style={{ display: "block", fontSize: 10, color: "#8a8c9b", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {staff.email}
          </span>
        ) : null}
      </span>
    </span>
  );
}
