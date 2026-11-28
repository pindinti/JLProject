import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import type { DependencyEndpoint, DependencyPreview } from "../domain/schedule-dependencies";
import { formatCivilDate } from "./civil-date";
import { messages } from "./locales/pt-BR";

const copy = messages.dependencyManagement;
export interface DependencyReview { preview: DependencyPreview; token?: string }

function dateText(value: string | null) { return value ? formatCivilDate(value) : copy.noDate; }
function interval(value: { start: string | null; end: string | null }) {
  return copy.interval(dateText(value.start), dateText(value.end));
}
function blockerText(code: DependencyPreview["blockers"][number]["code"]) {
  if (code === "cycle") return copy.cycle;
  if (code === "duplicate_dependency") return copy.duplicate;
  if (code === "missing_boundary" || code === "incomplete_activity_dates") return copy.missingDates;
  return copy.blocker;
}

export function DependencyReviewPanel({ review, label, reason, onReasonChange, onConfirm, onBack, busy,
  uncertain = false, canConfirm = true, confirmLabel = copy.confirmAdd, backLabel = copy.back, title = copy.preview, actionsTarget }: {
  review: DependencyReview; label: (endpoint: DependencyEndpoint) => string;
  reason: string; onReasonChange: (value: string) => void; onConfirm: () => void; onBack: () => void;
  busy: boolean; uncertain?: boolean; canConfirm?: boolean; confirmLabel?: string; backLabel?: string; title?: string;
  actionsTarget?: HTMLElement | null;
}) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const { preview } = review;
  const justification = reason.trim();
  const validReason = justification.length >= 10 && justification.length <= 2000 && !/\p{Cc}/u.test(justification);
  const change = preview.dependencyChange;
  const showConfirm = preview.status === "ready" && review.token && canConfirm;
  const formId = id + "-confirm";
  const confirm = <button type="submit" form={formId} className="jl-button jl-button--primary"
    disabled={!validReason || busy}>{confirmLabel}</button>;
  const back = !uncertain && <button type="button" className="jl-button jl-button--tertiary" disabled={busy} onClick={onBack}>
    {backLabel}
  </button>;

  return <section className="dependency-dialog__review">
    <h3 ref={heading} tabIndex={-1}>{title}</h3>
    {change && <p>{change.kind === "remove" ? copy.removePreview : copy.addPreview}: {label(change.dependency.predecessor)}
      {" → "}{label(change.dependency.successor)}</p>}
    {preview.status !== "ready" && <ul role="alert" className="dependency-review__blockers">
      {[...new Set(preview.blockers.length ? preview.blockers.map(item => {
        if (item.code === "inbound_conflict") return copy.inbound(label(item.entity), dateText(item.earliestStart));
        if (item.code === "stage_requires_explicit_dates") return copy.stageDates(label(item.entity),
          item.requiredBy.map(({ predecessor }) => `${label(predecessor)} → ${label(item.entity)}`).join("; "),
          item.dateSource, item.requestedEntity ? label(item.requestedEntity) : null);
        return blockerText(item.code);
      }) : [copy.blocker])]
        .map(item => <li key={item}>{item}</li>)}
    </ul>}
    {preview.status === "ready" && <>
      {preview.dateChanges.length ? <>
        <h4>{copy.dateChanges}</h4>
        {(["direct", "cascade"] as const).map(source => {
          const changes = preview.dateChanges.filter(item => item.source === source);
          if (!changes.length) return null;
          const headingId = id + "-" + source;
          return <div className="dependency-review__group" key={source}>
            <h5 id={headingId}>{source === "direct" ? copy.directChanges : copy.cascadeChanges}</h5>
            <ul role="list" aria-labelledby={headingId} className="dependency-review__changes">
              {changes.map(item => <li key={item.entity.kind + ":" + item.entity.id}>
                <strong>{label(item.entity)}</strong>
                <dl className="dependency-review__dates">
                  <div><dt>{copy.currentDates}</dt><dd>{interval(item.before)}</dd></div>
                  <div><dt>{copy.proposedDates}</dt><dd>{interval(item.after)}</dd></div>
                </dl>
              </li>)}
            </ul>
          </div>;
        })}
      </> : <p>{copy.noDateChanges}</p>}
      {[...new Set(preview.warnings.map(warning => {
        switch (warning.code) {
          case "fixed_target_conflict": return copy.targetWarning(dateText(warning.targetDate), dateText(warning.proposedEnd));
          case "stage_child_date_discrepancy": return copy.stageChildWarning;
          case "existing_dependency_conflict": return copy.existingConflict;
          case "unverified_optional_days": return copy.calendarWarning;
        }
      }))].map(warning => <p key={warning} className="dependency-review__warning">{warning}</p>)}
      {showConfirm && <form id={formId} className="dependency-dialog__form" onSubmit={event => {
        event.preventDefault();
        if (validReason && !busy) onConfirm();
      }}>
        <label htmlFor={id + "-reason"}>{copy.reason}</label>
        <textarea id={id + "-reason"} aria-describedby={id + "-reason-hint"} disabled={busy}
          readOnly={uncertain} required minLength={10} maxLength={2000} rows={2}
          value={reason} onChange={event => onReasonChange(event.target.value)} />
        <small id={id + "-reason-hint"}>{copy.reasonHint}</small>
        {actionsTarget === undefined && confirm}
      </form>}
    </>}
    {actionsTarget === undefined ? back : actionsTarget && createPortal(<>
      {back}
      {showConfirm && confirm}
    </>, actionsTarget)}
  </section>;
}
