import React, { useMemo } from "react";
import { useCareNavigatorStore } from "../../api/careNavigatorApi";
import useWorkItems from "../careNavigator/useWorkItems";
import NavigatorActivity from "../careNavigator/NavigatorActivity";
import { ROLE_MAIN, getAdminRole } from "../../lib/adminPermissions";
import {
  REPORT_OUTCOMES,
  formatTimestamp,
  money,
  outcomeHasSavings,
  outcomeLabel,
  savingsTotals,
} from "../../lib/careNavigator";
import "../careNavigator/careNavigator.scss";

function StatBoxes({ items }) {
  return (
    <div className="cn-stats">
      {items.map(([label, value, help]) => (
        <div key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
          {help ? <small>{help}</small> : null}
        </div>
      ))}
    </div>
  );
}

export default function ReportsSavings() {
  const { chats, callbacks, quoteReports } = useCareNavigatorStore();
  const { quotes } = useWorkItems({ includeQuotes: true });

  const data = useMemo(() => {
    const quoteLists = quotes.map((q) => quoteReports[String(q.id)] || []);
    // Reports saved against quotes that are not on the fetched pages still count.
    const knownIds = new Set(quotes.map((q) => String(q.id)));
    Object.entries(quoteReports || {}).forEach(([id, list]) => {
      if (!knownIds.has(id)) quoteLists.push(list);
    });
    const chatLists = chats.map((c) => c.guidanceReports || []);
    const completedCallbacks = callbacks.filter((c) => c.status === "Completed");
    const callbackLists = callbacks.map((c) => c.notes || []);

    const concierge = savingsTotals(quoteLists);
    const chat = savingsTotals(chatLists);
    // Callback savings only count once the call is Completed (prototype rule).
    const callbackSavings = savingsTotals(completedCallbacks.map((c) => c.notes || []));
    const callbackReports = callbackLists.reduce((n, l) => n + l.length, 0);

    const all = [
      ...Object.entries(quoteReports || {}).flatMap(([id, list]) =>
        list.map((r) => ({ ...r, source: "Concierge", caseId: `#${id}`, member: quotes.find((q) => String(q.id) === id)?.user?.name || "Member" })),
      ),
      ...chats.flatMap((c) => (c.guidanceReports || []).map((r) => ({ ...r, source: "Chat", caseId: c.id, member: c.name }))),
      ...callbacks.flatMap((c) => (c.notes || []).map((r) => ({ ...r, source: "Callback", caseId: c.id, member: c.name }))),
    ].sort((a, b) => new Date(b.at) - new Date(a.at));

    const outcomeCounts = Object.fromEntries(REPORT_OUTCOMES.map((o) => [o.value, 0]));
    all.forEach((r) => {
      outcomeCounts[r.outcome] = (outcomeCounts[r.outcome] || 0) + 1;
    });

    return {
      concierge,
      chat,
      callbackSavings,
      callbackReports,
      completedCallbacks: completedCallbacks.length,
      all,
      outcomeCounts,
      totals: {
        reports: concierge.reports + chat.reports + callbackReports,
        potential: concierge.potential + chat.potential + callbackSavings.potential,
        confirmed: concierge.confirmed + chat.confirmed + callbackSavings.confirmed,
      },
    };
  }, [chats, callbacks, quoteReports, quotes]);

  const maxOutcome = Math.max(1, ...Object.values(data.outcomeCounts));
  const recentConcierge = data.all.filter((r) => r.source === "Concierge").slice(0, 5);

  return (
    <main className="cn">
      <div className="cn-heading">
        <div className="cn-eyebrow">Requests &amp; support</div>
        <h2 className="cn-title">Reports &amp; Savings</h2>
        <p className="cn-subtext">See completed assistance, potential savings and confirmed savings.</p>
      </div>

      <div className="cn-report-intro">
        <div className="cn-eyebrow">Outcome intelligence</div>
        <h3>Every case creates useful insight.</h3>
        <p className="cn-subtext">
          Track completed callbacks, documented assistance and member savings across Concierge, Ask FareVet Chat and
          Callbacks. Potential savings and confirmed savings remain separate.
        </p>
        <StatBoxes
          items={[
            ["Navigator reports", data.totals.reports, "All sources"],
            ["Potential savings", money(data.totals.potential), "Identified, not yet realized"],
            ["Confirmed savings", money(data.totals.confirmed), "Supported by recorded evidence"],
            ["Calls completed", data.completedCallbacks, "Callback cases closed"],
          ]}
        />
        <table className="cn-source-table">
          <thead>
            <tr>
              <th>Source</th>
              <th>Reports</th>
              <th>Potential</th>
              <th>Confirmed</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>FareVet Concierge</td>
              <td>{data.concierge.reports}</td>
              <td>
                <strong>{money(data.concierge.potential)}</strong>
              </td>
              <td>
                <strong>{money(data.concierge.confirmed)}</strong>
              </td>
            </tr>
            <tr>
              <td>Ask FareVet Chat</td>
              <td>{data.chat.reports}</td>
              <td>
                <strong>{money(data.chat.potential)}</strong>
              </td>
              <td>
                <strong>{money(data.chat.confirmed)}</strong>
              </td>
            </tr>
            <tr>
              <td>Callbacks (completed)</td>
              <td>{data.callbackReports}</td>
              <td>
                <strong>{money(data.callbackSavings.potential)}</strong>
              </td>
              <td>
                <strong>{money(data.callbackSavings.confirmed)}</strong>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="cn-reportbox">
        <h3>FareVet Concierge research outcomes</h3>
        <StatBoxes
          items={[
            ["Concierge submissions", quotes.length],
            ["Private navigator reports", data.concierge.reports],
            ["Potential savings", money(data.concierge.potential)],
            ["Confirmed savings", money(data.concierge.confirmed)],
          ]}
        />
        {recentConcierge.length ? (
          <>
            <strong style={{ fontSize: 13 }}>Recent Concierge research reports</strong>
            {recentConcierge.map((r) => (
              <article className="cn-note" key={r.id || r.at}>
                <div className="cn-note-top">
                  <span>
                    {r.caseId} · {r.service}
                  </span>
                  <time>{formatTimestamp(r.at, { month: "short", day: "numeric" })}</time>
                </div>
                <p>{r.problem}</p>
                <div className="cn-outcome">
                  {outcomeLabel(r.outcome)}
                  {outcomeHasSavings(r.outcome) && r.savings ? ` · ${money(r.savings)}` : ""}
                </div>
              </article>
            ))}
          </>
        ) : (
          <p className="cn-muted">No Concierge navigator reports saved yet.</p>
        )}
      </div>

      <div className="cn-reportbox">
        <h3>Ask FareVet chat outcomes</h3>
        <p className="cn-subtext">
          {data.chat.reports} chat guidance reports · Potential savings recorded: {money(data.chat.potential, { cents: true })} ·
          Confirmed savings recorded: {money(data.chat.confirmed, { cents: true })}. One savings figure is counted per
          conversation (its latest savings report).
        </p>
      </div>

      <div className="cn-reportgrid">
        <div className="cn-reportbox">
          <h3>Case outcomes</h3>
          {REPORT_OUTCOMES.map((o) => {
            const count = data.outcomeCounts[o.value] || 0;
            return (
              <div className="cn-barrow" key={o.value}>
                <div className="cn-barlabel">
                  <span>{o.label}</span>
                  <strong>{count}</strong>
                </div>
                <div className="cn-track">
                  <div className="cn-fill" style={{ width: `${(count / maxOutcome) * 100}%` }} />
                </div>
              </div>
            );
          })}
        </div>
        <div className="cn-reportbox">
          <h3>Recent navigator reports</h3>
          {data.all.length ? (
            data.all.slice(0, 6).map((r) => (
              <div className="cn-note" key={`${r.source}-${r.id || r.at}`}>
                <div className="cn-note-top">
                  <span>
                    {r.member} · {r.source} {r.caseId}
                  </span>
                  <time>{formatTimestamp(r.at, { month: "short", day: "numeric", year: "numeric" })}</time>
                </div>
                <p>{outcomeLabel(r.outcome)}</p>
                <div className="cn-outcome">
                  {r.outcome === "confirmed" && r.savings
                    ? `Confirmed: ${money(r.savings)}`
                    : r.outcome === "potential" && r.savings
                      ? `Potential: ${money(r.savings)}`
                      : "Guidance / other outcome"}
                </div>
              </div>
            ))
          ) : (
            <div className="cn-empty">Reports will appear after navigators save notes on chats, quotes or calls.</div>
          )}
        </div>
      </div>

      {/* Per-navigator chats / calls — Super Admin only (navigators see their own work in My Work). */}
      {getAdminRole() === ROLE_MAIN ? <NavigatorActivity /> : null}

      <div className="cn-smallnote">
        Only count confirmed savings when the original and final comparable costs, and supporting evidence, have been
        recorded. A lower quote alone is a potential saving, not money already saved. All figures come from the
        navigator_reports table.
      </div>
    </main>
  );
}
