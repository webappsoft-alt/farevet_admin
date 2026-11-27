import React, { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CircleDot, Info, User } from "lucide-react";
import useWorkItems from "../careNavigator/useWorkItems";
import useStaffDirectory from "../careNavigator/useStaffDirectory";
import { getCurrentStaff } from "../../lib/adminPermissions";
import "../careNavigator/careNavigator.scss";

const FILTERS = [
  { value: "Mine", label: "Assigned to Me", title: "Assigned to Me" },
  { value: "Unassigned", label: "Unassigned", title: "Unassigned Cases" },
  { value: "Flagged", label: "Flagged", title: "Flagged for Review" },
  { value: "Closed", label: "Closed / Completed", title: "Closed / Completed Archive" },
  { value: "All", label: "All Cases", title: "All Cases" },
];

const isUnassigned = (owner) => !owner;

export default function MyWork() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const staff = useStaffDirectory();
  const me = getCurrentStaff();
  const { items, quotesLoading } = useWorkItems({ staff });
  const [query, setQuery] = useState("");

  const filter = FILTERS.some((f) => f.value === params.get("filter")) ? params.get("filter") : "Mine";
  const setFilter = (value) => {
    const next = new URLSearchParams(params);
    if (value === "Mine") next.delete("filter");
    else next.set("filter", value);
    setParams(next, { replace: true });
  };

  const counts = useMemo(() => {
    const mine = items.filter((x) => String(x.owner) === String(me.id) && !x.closed).length;
    const unassigned = items.filter((x) => isUnassigned(x.owner) && !x.closed).length;
    const flagged = items.filter((x) => x.flagged && !x.closed).length;
    const closed = items.filter((x) => x.closed).length;
    return { Mine: mine, Unassigned: unassigned, Flagged: flagged, Closed: closed };
  }, [items, me.id]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((r) => {
      if (filter === "Mine" && (String(r.owner) !== String(me.id) || r.closed)) return false;
      if (filter === "Unassigned" && (!isUnassigned(r.owner) || r.closed)) return false;
      if (filter === "Flagged" && (!r.flagged || r.closed)) return false;
      if (filter === "Closed" && !r.closed) return false;
      if (!q) return true;
      return [r.kind, r.id, r.name, r.pet, r.status, r.ownerName, r.details].join(" ").toLowerCase().includes(q);
    });
  }, [items, filter, query, me.id]);

  const title = FILTERS.find((f) => f.value === filter)?.title || "Cases";

  return (
    <main className="cn">
      <div className="cn-heading">
        <div className="cn-eyebrow">FareVet admin · Care Navigator</div>
        <h2 className="cn-title">My Work &amp; Closed Cases</h2>
        <p className="cn-subtext">View every assignment, flag and completed case in one place.</p>
      </div>

      <div className="cn-banner">
        <Info aria-hidden />
        <span>
          <strong>Unified queue:</strong> Ask FareVet chats, Concierge quotes and callbacks. Concierge quotes are
          live; chats, callbacks and notes use local preview data until the new api.php tables are connected.
        </span>
      </div>

      <section aria-label="All work assignments">
        <div className="cn-mywork-intro">
          <div>
            <span className="cn-eyebrow">Navigator operations</span>
            <h3>My Work &amp; Closed Cases</h3>
            <p>One place for assigned chats, Concierge research, scheduled calls, escalations and completed work.</p>
          </div>
          <span className="cn-owner-pill">
            Viewing as <strong>{me.name}</strong>
          </span>
        </div>

        <div className="cn-work-metrics">
          {[
            ["Mine", "Assigned to Me"],
            ["Unassigned", "Unassigned"],
            ["Flagged", "Flagged for Review"],
            ["Closed", "Closed / Completed"],
          ].map(([key, label]) => (
            <button key={key} type="button" onClick={() => setFilter(key)}>
              <span>{label}</span>
              <strong>{counts[key]}</strong>
            </button>
          ))}
        </div>

        <div className="cn-worktabs" role="tablist" aria-label="Filter cases">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              role="tab"
              aria-selected={filter === f.value}
              className={filter === f.value ? "active" : ""}
              onClick={() => setFilter(f.value)}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="cn-work-table">
          <div className="cn-work-toolbar">
            <strong>
              {title} ({rows.length})
            </strong>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search case, person, pet, ID or owner"
              aria-label="Search cases"
            />
          </div>
          {rows.length ? (
            rows.map((r) => (
              <div className="cn-work-row" key={r.key}>
                <span className={`cn-work-kind ${r.kind === "Concierge" ? "quote" : r.kind === "Callback" ? "callback" : ""}`}>
                  {r.kind}
                </span>
                <div className="cn-work-main">
                  <strong>{r.name}</strong>
                  <small>{[r.id, r.pet, r.details].filter(Boolean).join(" · ")}</small>
                </div>
                <span className="cn-work-status">
                  {r.status}
                  {r.flagged ? " ⚑" : ""}
                </span>
                <span className="cn-work-owner">
                  {isUnassigned(r.owner) ? <CircleDot aria-hidden color="#a5a8b5" /> : <User aria-hidden />}
                  <span>{r.ownerName}</span>
                </span>
                <button className="cn-btn outline tiny" type="button" onClick={() => navigate(r.link)}>
                  Open
                </button>
              </div>
            ))
          ) : (
            <div className="cn-empty">
              <h3>{quotesLoading ? "Loading cases…" : "No cases in this view"}</h3>
              <p>Try another filter, or assign a case from Chat, Concierge, or Callbacks.</p>
            </div>
          )}
        </div>
        <p className="cn-work-note">
          A case stays searchable after it is completed or closed. Concierge assignments use the live quotes
          table; chat and callback assignments and notifications are local until the backend is connected.
        </p>
      </section>
    </main>
  );
}
