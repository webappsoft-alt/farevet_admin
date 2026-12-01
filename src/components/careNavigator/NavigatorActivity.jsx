import React, { useMemo, useState } from "react";
import { useCareNavigatorStore } from "../../api/careNavigatorApi";
import { ADMIN_TIME_ZONE } from "../../lib/careNavigator";
import useStaffDirectory from "./useStaffDirectory";
import StaffAvatar from "./StaffAvatar";
import NavigatorRoleBadge from "./NavigatorRoleBadge";

/** YYYY-MM-DD of a date in Eastern Time (admin panel standard). */
const etDay = (date) => new Date(date).toLocaleDateString("en-CA", { timeZone: ADMIN_TIME_ZONE });

const PRESETS = [
  { value: "all", label: "All time" },
  { value: "today", label: "Today" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "month", label: "This month" },
  { value: "custom", label: "Custom range" },
];

function rangeFor(preset, from, to) {
  const today = etDay(Date.now());
  if (preset === "today") return [today, today];
  if (preset === "7" || preset === "30") {
    const start = new Date(Date.now() - (Number(preset) - 1) * 86400000);
    return [etDay(start), today];
  }
  if (preset === "month") return [`${today.slice(0, 8)}01`, today];
  if (preset === "custom") return [from || "", to || ""];
  return ["", ""];
}

/**
 * Super Admin only: how many chats and calls each navigator handled.
 *  - Chats handled: distinct Ask FareVet chats the navigator replied in (by
 *    message sender_id) within the range.
 *  - Calls handled: callback requests (request_type = callback) assigned to the
 *    navigator, by request date; completed = status "Completed".
 *  - Bookings: booking confirmations the navigator sent from a chat.
 */
export default function NavigatorActivity() {
  const { chats, callbacks, loaded } = useCareNavigatorStore();
  const staff = useStaffDirectory();
  const [preset, setPreset] = useState("30");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const [start, end] = rangeFor(preset, from, to);
  const inRange = (at) => {
    if (!start && !end) return true;
    const day = etDay(at);
    return (!start || day >= start) && (!end || day <= end);
  };

  const rows = useMemo(() => {
    const stats = new Map();
    const row = (id) => {
      const key = String(id ?? "");
      if (!stats.has(key)) {
        stats.set(key, { id: key, chats: new Set(), replies: 0, bookings: 0, openAssigned: 0, calls: 0, callsDone: 0 });
      }
      return stats.get(key);
    };

    chats.forEach((chat) => {
      (chat.messages || []).forEach((m) => {
        if (m.role !== "navigator" || m.senderId === "" || !inRange(m.at)) return;
        const r = row(m.senderId);
        r.chats.add(chat.id);
        r.replies += 1;
        if (m.booking) r.bookings += 1;
      });
      if (chat.assignedTo && chat.status !== "Closed") row(chat.assignedTo).openAssigned += 1;
    });

    callbacks.forEach((cb) => {
      if (cb.requestType !== "callback" || !cb.assignedTo || !inRange(cb.created)) return;
      const r = row(cb.assignedTo);
      r.calls += 1;
      if (cb.status === "Completed") r.callsDone += 1;
    });

    // Every navigator is listed (even with zero activity), plus anyone else who handled work.
    staff.forEach((s) => {
      if (s.navigatorRole) row(s.id);
    });

    return Array.from(stats.values())
      .map((r) => {
        const person = staff.find((s) => String(s.id) === r.id);
        const isMain = r.id === "0";
        return {
          ...r,
          chatsHandled: r.chats.size,
          person: person || { id: r.id, name: isMain ? "Super Admin" : `Removed staff #${r.id}`, email: "" },
          role: person?.navigatorRole || "",
          isMain,
        };
      })
      .sort((a, b) => b.chatsHandled - a.chatsHandled || b.calls - a.calls || a.person.name.localeCompare(b.person.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chats, callbacks, staff, start, end]);

  const totals = rows.reduce(
    (t, r) => ({
      chatsHandled: t.chatsHandled + r.chatsHandled,
      replies: t.replies + r.replies,
      calls: t.calls + r.calls,
      callsDone: t.callsDone + r.callsDone,
      bookings: t.bookings + r.bookings,
      openAssigned: t.openAssigned + r.openAssigned,
    }),
    { chatsHandled: 0, replies: 0, calls: 0, callsDone: 0, bookings: 0, openAssigned: 0 },
  );

  return (
    <section className="cn-activity" aria-labelledby="cn-activity-title">
      <div className="cn-activity-head">
        <div>
          <div className="cn-eyebrow">Super Admin only</div>
          <h3 id="cn-activity-title">Navigator activity</h3>
          <p className="cn-subtext" style={{ margin: 0 }}>
            Chats and calls handled by each Ask FareVet navigator.
          </p>
        </div>
        <div className="cn-activity-filters">
          <select value={preset} onChange={(e) => setPreset(e.target.value)} aria-label="Date range">
            {PRESETS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          {preset === "custom" ? (
            <>
              <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
              <span>–</span>
              <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="To" />
            </>
          ) : null}
        </div>
      </div>

      <div className="cn-activity-scroll">
        <table>
          <thead>
            <tr>
              <th>Navigator</th>
              <th>Role</th>
              <th className="num">Chats handled</th>
              <th className="num">Replies sent</th>
              <th className="num">Calls handled</th>
              <th className="num">Calls completed</th>
              <th className="num">Bookings</th>
              <th className="num" title="Open chats assigned right now (not date-filtered)">
                Open chats now
              </th>
            </tr>
          </thead>
          <tbody>
            {!loaded ? (
              <tr>
                <td colSpan={8}>Loading activity…</td>
              </tr>
            ) : !rows.length ? (
              <tr>
                <td colSpan={8}>No navigators yet. Add one under Sub Admin.</td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <div className="cn-activity-who">
                      <StaffAvatar staff={r.person} size={30} />
                      <div style={{ minWidth: 0 }}>
                        <strong>{r.person.name}</strong>
                        {r.person.email ? <small>{r.person.email}</small> : null}
                      </div>
                    </div>
                  </td>
                  <td>
                    <NavigatorRoleBadge role={r.role} short fallback={r.isMain ? "Super Admin" : "Sub Admin"} />
                  </td>
                  <td className="num">{r.chatsHandled}</td>
                  <td className="num">{r.replies}</td>
                  <td className="num">{r.calls}</td>
                  <td className="num">{r.callsDone}</td>
                  <td className="num">{r.bookings}</td>
                  <td className="num">{r.openAssigned}</td>
                </tr>
              ))
            )}
          </tbody>
          {rows.length ? (
            <tfoot>
              <tr>
                <td colSpan={2}>Total</td>
                <td className="num">{totals.chatsHandled}</td>
                <td className="num">{totals.replies}</td>
                <td className="num">{totals.calls}</td>
                <td className="num">{totals.callsDone}</td>
                <td className="num">{totals.bookings}</td>
                <td className="num">{totals.openAssigned}</td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      <p className="cn-activity-note">
        Chats handled = distinct chats with at least one reply from that navigator in the range. Calls = callback requests assigned
        to them (by request date). Times are Eastern Time.
      </p>
    </section>
  );
}
