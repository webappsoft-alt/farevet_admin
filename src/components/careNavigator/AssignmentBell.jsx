import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell } from "lucide-react";
import {
  markAllNotificationsRead,
  markChatRead,
  markNotificationRead,
  useCareNavigatorStore,
} from "../../api/careNavigatorApi";
import useInboxAlerts, { markCallbacksSeen } from "./useInboxAlerts";
import { getCurrentStaff } from "../../lib/adminPermissions";
import { formatTimestamp } from "../../lib/careNavigator";
import "./careNavigator.scss";

/**
 * Top-bar bell: live inbox alerts (new member messages, new callback requests)
 * plus assignment notifications for the logged-in staff member.
 */
export default function AssignmentBell() {
  const navigate = useNavigate();
  const { notifications } = useCareNavigatorStore();
  const { unreadChats, newCallbacks, unreadMessages } = useInboxAlerts();
  const me = getCurrentStaff();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  const assignments = useMemo(
    () => (notifications || []).filter((n) => String(n.toId) === String(me.id)).slice(0, 12),
    [notifications, me.id],
  );
  const unreadAssignments = assignments.filter((n) => !n.read).length;
  const unread = unreadAssignments + unreadMessages + newCallbacks.length;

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

  const go = (link) => {
    setOpen(false);
    navigate(link);
  };

  const markEverythingRead = () => {
    markAllNotificationsRead(me.id);
    markCallbacksSeen(newCallbacks.map((c) => c.id));
    unreadChats.forEach((c) => markChatRead(c.id));
  };

  const empty = !assignments.length && !unreadChats.length && !newCallbacks.length;

  return (
    <div className="cn-bell" ref={wrapRef}>
      <button
        type="button"
        className="cn-bell-btn"
        title="Notifications"
        aria-label={`Notifications${unread ? `, ${unread} new` : ""}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Bell />
        {unread ? <span className="cn-bell-count">{unread > 99 ? "99+" : unread}</span> : null}
      </button>
      {open ? (
        <div className="cn-bell-panel" role="menu">
          <div className="cn-bell-title">
            Notifications
            {unread ? (
              <button type="button" onClick={markEverythingRead}>
                Mark all read
              </button>
            ) : (
              <span>0 new</span>
            )}
          </div>

          {unreadChats.map((c) => (
            <button key={`chat-${c.id}`} type="button" role="menuitem" className="cn-bell-item unread" onClick={() => go(`/ask-farevet-chat?id=${c.id}`)}>
              <strong>
                {!c.lastMemberMessageId
                  ? "New Ask FareVet chat"
                  : (c.unreadCount || 1) > 1
                    ? `${c.unreadCount} new messages`
                    : "New message"}
              </strong>{" "}
              from {c.name}
              <span className="cn-bell-new">● {c.assignedTo ? "Yours" : "Unassigned"}</span>
              <small>
                {c.id} · {c.lastMessage ? `“${c.lastMessage.slice(0, 60)}${c.lastMessage.length > 60 ? "…" : ""}” · ` : ""}
                {formatTimestamp(c.lastMessageAt)}
              </small>
            </button>
          ))}

          {newCallbacks.map((c) => (
            <button
              key={`cb-${c.id}`}
              type="button"
              role="menuitem"
              className="cn-bell-item unread"
              onClick={() => {
                markCallbacksSeen([c.id]);
                go(`/callbacks?id=${c.id}`);
              }}
            >
              <strong>{c.requestType === "details" ? "New details submitted" : "New callback request"}</strong> from {c.name}
              <span className="cn-bell-new">● New</span>
              <small>
                {c.id}
                {c.date ? ` · ${c.date} ${c.time}` : ""} · {formatTimestamp(new Date(c.created).toISOString())}
              </small>
            </button>
          ))}

          {assignments.map((n) => (
            <button
              key={n.id}
              type="button"
              role="menuitem"
              className={`cn-bell-item ${n.read ? "" : "unread"}`}
              onClick={() => {
                markNotificationRead(n.id);
                go(n.link || "/my-work");
              }}
            >
              <strong>
                {n.kind} {n.caseId}
              </strong>{" "}
              assigned to you
              {!n.read ? <span className="cn-bell-new">● New</span> : null}
              <small>
                {n.name} · {formatTimestamp(n.at)}
              </small>
            </button>
          ))}

          {empty ? (
            <p className="cn-bell-empty">
              You&apos;re all caught up. New member messages, callback requests and cases assigned to you will appear here.
            </p>
          ) : null}
          <button
            type="button"
            className="cn-bell-item"
            style={{ textAlign: "center", fontWeight: 800, color: "#7a2ed0" }}
            onClick={() => go("/my-work")}
          >
            Open My Work →
          </button>
        </div>
      ) : null}
    </div>
  );
}
