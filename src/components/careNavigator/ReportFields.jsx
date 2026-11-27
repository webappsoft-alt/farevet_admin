import React from "react";
import {
  CALL_PROBLEM_CATEGORIES,
  REPORT_OUTCOMES,
  calcSavings,
  money,
  outcomeHasSavings,
} from "../../lib/careNavigator";

const DEFAULT_LABELS = {
  service: "Service or reason for request *",
  original: "Member's original quoted cost ($)",
  alternative: "Comparable alternative quote ($)",
  outcome: "Outcome *",
  clinic: "Clinic / price source",
  problem: "Member's question or concern *",
  research: "FareVet research and calls *",
  findings: "What we found and next steps *",
  evidence: "Evidence or confirmation",
};

const PLACEHOLDERS = {
  service: "e.g. X-ray, dental cleaning, medication",
  original: "200.00",
  alternative: "100.00",
  clinic: "Clinic name and date checked",
  problem: "Member received a $200 X-ray quote and asked us to identify a lower-cost option.",
  research: "FareVet cost records checked, clinics contacted, prices and inclusions verified.",
  findings: "Comparable X-ray quote identified for $100; member should confirm availability and included services.",
  evidence: "Clinic quote / dated source. For confirmed savings, proof of payment or member confirmation.",
};

/**
 * The savings & findings fields shared by the chat, quote and callback reports.
 * `serviceAsCategory` swaps the free-text service for the callback problem categories.
 */
export default function ReportFields({ form, setForm, labels = {}, serviceAsCategory = false, idPrefix = "report" }) {
  const l = { ...DEFAULT_LABELS, ...labels };
  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));
  const id = (key) => `${idPrefix}-${key}`;
  const calc = calcSavings(form.original, form.alternative);
  const hasSavings = outcomeHasSavings(form.outcome);

  return (
    <>
      <div className="cn-report-grid">
        <div className="cn-field full">
          <label htmlFor={id("service")}>{l.service}</label>
          {serviceAsCategory ? (
            <select id={id("service")} value={form.service} onChange={set("service")} required>
              {CALL_PROBLEM_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          ) : (
            <input id={id("service")} required value={form.service} onChange={set("service")} placeholder={PLACEHOLDERS.service} />
          )}
        </div>
        <div className="cn-field">
          <label htmlFor={id("original")}>{l.original}</label>
          <input id={id("original")} type="number" step="0.01" min="0" value={form.original} onChange={set("original")} placeholder={PLACEHOLDERS.original} />
        </div>
        <div className="cn-field">
          <label htmlFor={id("alternative")}>{l.alternative}</label>
          <input id={id("alternative")} type="number" step="0.01" min="0" value={form.alternative} onChange={set("alternative")} placeholder={PLACEHOLDERS.alternative} />
        </div>
        <div className="cn-field">
          <label htmlFor={id("outcome")}>{l.outcome}</label>
          <select id={id("outcome")} value={form.outcome} onChange={set("outcome")}>
            {REPORT_OUTCOMES.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="cn-field">
          <label htmlFor={id("clinic")}>{l.clinic}</label>
          <input id={id("clinic")} value={form.clinic} onChange={set("clinic")} placeholder={PLACEHOLDERS.clinic} />
        </div>
        {["problem", "research", "findings", "evidence"].map((key) => (
          <div className="cn-field full" key={key}>
            <label htmlFor={id(key)}>{l[key]}</label>
            <textarea
              id={id(key)}
              required={key !== "evidence"}
              value={form[key]}
              onChange={set(key)}
              placeholder={PLACEHOLDERS[key]}
            />
          </div>
        ))}
      </div>

      <div className="cn-save-preview" aria-live="polite">
        <div>
          <strong>{hasSavings && calc ? money(calc.savings, { cents: true }) : "$0.00"}</strong>
          <small>
            {hasSavings
              ? "Difference between comparable original and alternative quoted prices."
              : "This type of report does not record a savings amount."}
          </small>
        </div>
        <span className="cn-pill">
          {form.outcome === "confirmed" ? "CONFIRMED" : form.outcome === "potential" ? "POTENTIAL" : "GUIDANCE"}
        </span>
      </div>
    </>
  );
}
