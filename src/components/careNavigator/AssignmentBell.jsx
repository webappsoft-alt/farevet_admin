import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell } from "lucide-react";
import {
  markAllNotificationsRead,
  markNotificationRead,
  useCareNavigatorStore,
} from "../../api/careNavigatorApi";
import { getCurrentStaff } from "../../lib/adminPermissions";
import { formatTimestamp } from "../../lib/careNavigator";
import "./careNavigator.scss";

/** Top-bar bell: assignment alerts for the logged-in staff member. */
export default function AssignmentBell() {
  const navigate = useNavigate();
  const { notifications } = useCareNavigatorStore();
  const me = getCurrentStaff();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  const mine = useMemo(
    () => (notifications || []).filter((n) => n.toId === String(me.id)).slice(0, 12),
    [notifications, me.id],
  );
  const unread = mine.filter((n) => !n.read).length;

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => {
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const openNotification = (n) => {
    markNotificationRead(n.id);
    setOpen(false);
    navigate(n.link || "/my-work");
  };

  return (
    <div className="cn-bell" ref={wrapRef}>
      <button
        type="button"
        className="cn-bell-btn"
        title="Assignment notifications"
        aria-label={`Assignment notifications${unread ? `, ${unread} new` : ""}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Bell />
        {unread ? <span className="cn-bell-count">{unread > 99 ? "99+" : unread}</span> : null}
      </button>
      {open ? (
        <div className="cn-bell-panel" role="menu">
          <div className="cn-bell-title">
            Assignment notifications
            {unread ? (
              <button type="button" onClick={() => markAllNotificationsRead(me.id)}>
                Mark all read
              </button>
            ) : (
              <span>0 new</span>
            )}
          </div>
          {mine.length ? (
            mine.map((n) => (
              <button
                key={n.id}
                type="button"
                role="menuitem"
                className={`cn-bell-item ${n.read ? "" : "unread"}`}
                onClick={() => openNotification(n)}
              >
                <strong>
                  {n.kind} {n.caseId}
                </strong>{" "}
                assigned to you
                {!n.read ? <span className="cn-bell-new">● New</span> : null}
                <small>
                  {n.name}
                  {n.fromName ? ` · by ${n.fromName}` : ""} · {formatTimestamp(n.at)}
                </small>
              </button>
            ))
          ) : (
            <p className="cn-bell-empty">No assignments yet. Cases assigned to you will appear here.</p>
          )}
          <button
            type="button"
            className="cn-bell-item"
            style={{ textAlign: "center", fontWeight: 800, color: "#7a2ed0" }}
            onClick={() => {
              setOpen(false);
              navigate("/my-work");
            }}
          >
            Open My Work →
          </button>
        </div>
      ) : null}
    </div>
  );
}
