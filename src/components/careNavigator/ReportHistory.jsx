import React from "react";
import { formatTimestamp, money, outcomeHasSavings, outcomeLabel } from "../../lib/careNavigator";

/** Previous savings / findings reports, newest first. */
export default function ReportHistory({ reports, empty = "No reports for this case yet." }) {
  const list = (reports || []).slice().reverse();
  if (!list.length) {
    return <div style={{ fontSize: 12, color: "#756e82" }}>{empty}</div>;
  }
  return list.map((r) => (
    <div className="cn-past-report" key={r.id || r.at}>
      <strong>{r.service}</strong> · {outcomeLabel(r.outcome)}
      {outcomeHasSavings(r.outcome) && r.savings ? (
        <>
          {" "}
          · <strong>{money(r.savings, { cents: true })}</strong>
        </>
      ) : null}
      <br />
      <span>
        {formatTimestamp(r.at)}
        {r.author ? ` · ${r.author}` : ""}
      </span>
      {r.problem ? (
        <p>
          <b>Notes:</b> {r.problem}
        </p>
      ) : null}
      {r.research ? (
        <p>
          <b>Research:</b> {r.research}
        </p>
      ) : null}
      <p>
        <b>Next steps:</b> {r.findings}
      </p>
      {r.evidence ? (
        <p>
          <b>Evidence:</b> {r.evidence}
        </p>
      ) : null}
    </div>
  ));
}
