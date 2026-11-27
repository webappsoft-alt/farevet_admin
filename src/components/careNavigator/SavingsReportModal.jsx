import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import ReportFields from "./ReportFields";
import ReportHistory from "./ReportHistory";
import { EMPTY_REPORT_FORM, EXAMPLE_REPORT_FORM, buildReport } from "../../lib/careNavigator";
import { getCurrentStaff } from "../../lib/adminPermissions";
import "./careNavigator.scss";

/**
 * "Record Savings & Findings" (chat) / "Record Savings & Navigator Notes" (quote).
 * Builds a validated report and hands it to `onSave(report)`; the caller persists it.
 */
export default function SavingsReportModal({
  open,
  onClose,
  onSave,
  eyebrow = "ASK FAREVET · INTERNAL CASE RECORD",
  title = "Record Savings & Findings",
  intro,
  history = [],
  historyTitle = "Previous reports for this member",
  initialService = "",
  labels,
  saveLabel = "Save private case report",
}) {
  const [form, setForm] = useState(EMPTY_REPORT_FORM);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const firstRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    setForm({ ...EMPTY_REPORT_FORM, service: initialService || "" });
    setError("");
    const t = setTimeout(() => firstRef.current?.querySelector("input,select,textarea")?.focus(), 50);
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset when opened
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const { error: err, report } = buildReport(form, { author: getCurrentStaff().name });
    if (err) {
      setError(err);
      return;
    }
    setSaving(true);
    try {
      const res = await onSave?.(report);
      if (res && res.result === false) throw new Error("not saved");
      onClose?.();
    } catch {
      setError("The report could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="cn-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cn-report-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="cn-modal-card">
        <button type="button" className="cn-close-x" aria-label="Close report" onClick={onClose}>
          <X />
        </button>
        <div className="cn-eyebrow">{eyebrow}</div>
        <h2 id="cn-report-title">{title}</h2>
        {intro ? <p className="cn-intro">{intro}</p> : null}

        <form onSubmit={handleSubmit} ref={firstRef}>
          <ReportFields form={form} setForm={setForm} labels={labels} idPrefix="cn-modal-report" />
          <div className="cn-helper-note">
            Savings are only comparable if the services and included fees are equivalent. A lower quote is
            potential savings until the member uses the option and the paid amount is verified. If the original
            bill was already paid, a later lower quote is not a realized saving for that completed visit.
          </div>
          <div className="cn-form-error" aria-live="polite">
            {error}
          </div>
          <div className="cn-modal-actions">
            <button type="button" className="cn-btn outline" onClick={() => setForm({ ...EXAMPLE_REPORT_FORM })}>
              Fill $200 → $100 example
            </button>
            <button type="button" className="cn-btn outline" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="cn-btn primary" disabled={saving}>
              {saving ? "Saving…" : saveLabel}
            </button>
          </div>
        </form>

        <div className="cn-past">
          <h4>{historyTitle}</h4>
          <ReportHistory reports={history} />
        </div>
      </div>
    </div>,
    document.body,
  );
}
