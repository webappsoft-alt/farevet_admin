import React, { useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { message } from "antd";
import { loadChatMessages, markNotificationRead, useCareNavigatorStore } from "../../api/careNavigatorApi";
import useInboxAlerts, { markCallbacksSeen } from "./useInboxAlerts";
import { getCurrentStaff } from "../../lib/adminPermissions";

/* ---------------------------------------------------------------- */
/* Chime (Web Audio)                                                  */
/* ---------------------------------------------------------------- */

// Browsers only allow audio after a user gesture, so the AudioContext is
// created / resumed on the first click or key press — never before (no console warnings).
let audioCtx = null;

function unlockAudio() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  } catch {
    audioCtx = null;
  }
}

function playChime() {
  try {
    if (!audioCtx || audioCtx.state !== "running") return;
    const now = audioCtx.currentTime;
    [880, 1318.5].forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const start = now + i * 0.12;
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.07, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  } catch {
    // audio is optional
  }
}

/* ---------------------------------------------------------------- */
/* Watcher                                                            */
/* ---------------------------------------------------------------- */

const stripCount = (title) => String(title || "").replace(/^\(\d+\+?\)\s*/, "");

/**
 * Watches the live Care Navigator store (polled every 4 s) and, when a new
 * member message, callback request or assignment appears: shows a toast with
 * an "Open" action, plays a chime and keeps document.title in sync.
 * Renders nothing.
 */
export default function CareNavigatorLiveAlerts() {
  const navigate = useNavigate();
  const { loaded, notifications } = useCareNavigatorStore();
  const { unreadChats, newCallbacks, unreadMessages } = useInboxAlerts();
  const me = getCurrentStaff();
  const seenRef = useRef(null); // Set of alert keys already shown
  const baseTitleRef = useRef(stripCount(typeof document !== "undefined" ? document.title : "FareVet Admin"));

  const alerts = useMemo(() => {
    const list = [];
    unreadChats.forEach((c) =>
      list.push({
        key: `chat:${c.id}:${c.lastMemberMessageId || c.activityAt}`,
        // A session with no member message yet = a brand-new Ask FareVet chat.
        title: !c.lastMemberMessageId
          ? `New Ask FareVet chat from ${c.name}`
          : (c.unreadCount || 1) > 1
            ? `${c.unreadCount} new messages from ${c.name}`
            : `New message from ${c.name}`,
        body: c.lastMessage ? c.lastMessage.slice(0, 120) : `${c.id} · Ask FareVet chat`,
        link: `/ask-farevet-chat?id=${c.id}`,
        chatId: c.id,
      }),
    );
    newCallbacks.forEach((c) =>
      list.push({
        key: `cb:${c.id}`,
        title: `${c.requestType === "details" ? "New details submitted" : "New callback request"} from ${c.name}`,
        body: [c.id, c.date && `${c.date} ${c.time}`, c.reason && c.reason.slice(0, 90)].filter(Boolean).join(" · "),
        link: `/callbacks?id=${c.id}`,
        callbackId: c.id,
      }),
    );
    (notifications || [])
      .filter((n) => String(n.toId) === String(me.id) && !n.read)
      .forEach((n) =>
        list.push({
          key: `asg:${n.id}`,
          title: `${n.kind} ${n.caseId} assigned to you`,
          body: n.name,
          link: n.link || "/my-work",
          notificationId: n.id,
        }),
      );
    return list;
  }, [unreadChats, newCallbacks, notifications, me.id]);

  // Unlock audio on the first user interaction.
  useEffect(() => {
    const once = () => {
      unlockAudio();
      window.removeEventListener("pointerdown", once);
      window.removeEventListener("keydown", once);
    };
    window.addEventListener("pointerdown", once);
    window.addEventListener("keydown", once);
    return () => {
      window.removeEventListener("pointerdown", once);
      window.removeEventListener("keydown", once);
    };
  }, []);

  // New alerts → toast + chime (the first load only records what already exists).
  useEffect(() => {
    if (!loaded) return;
    if (!seenRef.current) {
      seenRef.current = new Set(alerts.map((a) => a.key));
      return;
    }
    const fresh = alerts.filter((a) => !seenRef.current.has(a.key));
    fresh.forEach((a) => seenRef.current.add(a.key));
    if (!fresh.length) return;

    // No toast for the chat the admin already has open — that thread updates by itself.
    const viewing = (a) => a.chatId && window.location.hash.includes(`ask-farevet-chat?id=${a.chatId}`);
    const toToast = fresh.filter((a) => !viewing(a));
    fresh.forEach((a) => a.chatId && loadChatMessages(a.chatId)); // refresh inbox previews now
    if (!toToast.length) return;

    // Same antd `message` toast used across the admin panel, with an inline Open link.
    toToast.slice(0, 3).forEach((a) => {
      message.open({
        key: a.key,
        type: "info",
        duration: 5,
        className: "plusJakara_medium",
        content: (
          <span>
            <strong>{a.title}</strong>
            {a.body ? <span style={{ color: "#6b7084" }}> — {a.body.length > 70 ? `${a.body.slice(0, 70)}…` : a.body}</span> : null}
            <button
              type="button"
              onClick={() => {
                message.destroy(a.key);
                if (a.callbackId) markCallbacksSeen([a.callbackId]);
                if (a.notificationId) markNotificationRead(a.notificationId);
                navigate(a.link);
              }}
              style={{
                marginLeft: 10,
                border: 0,
                background: "none",
                padding: 0,
                color: "#8930f9",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Open
            </button>
          </span>
        ),
      });
    });
    if (toToast.length > 3) {
      message.info({
        key: "cn-more",
        duration: 5,
        content: `${toToast.length - 3} more new update${toToast.length - 3 === 1 ? "" : "s"} — see the bell for the full list.`,
      });
    }
    playChime();
  }, [alerts, loaded, navigate]);

  // Tab title: "(n) FareVet Admin" — same total as the bell badge (unread messages,
  // new callback requests and unread assignments).
  const titleCount =
    unreadMessages + newCallbacks.length + alerts.filter((a) => a.notificationId).length;
  useEffect(() => {
    const base = baseTitleRef.current || "FareVet Admin";
    document.title = titleCount > 0 ? `(${titleCount > 99 ? "99+" : titleCount}) ${base}` : base;
  }, [titleCount]);

  useEffect(() => {
    const base = baseTitleRef.current;
    return () => {
      document.title = base || document.title;
    };
  }, []);

  return null;
}
