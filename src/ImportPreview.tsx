import { useEffect, useRef, useState } from "react";
import { canLeavePage, useNavigationGuard } from "./navigation";
import { authenticatedFetch } from "./auth";
import { buildImportSubmission } from "../domain/build-import-submission";
import { validateImportSubmission } from "../domain/import-contract";
import { formatCivilDate } from "./civil-date";
import { ImportFileError, parseWorkbookFile } from "./import-xlsx";
import { messages } from "./locales/pt-BR";
import type { ImportIssue, ImportPreview as Preview } from "../domain/import-preview";

const count = new Intl.NumberFormat("pt-BR");

function issueText(issue: ImportIssue): string {
  const description = messages.importIssues[issue.code];
  return `${issue.sheet}${issue.row ? `, ${messages.importRow} ${count.format(issue.row)}` : ""}: ${description}`;
}

export function ImportPreview({ workspaceId, onBack, onAccessLost, onImported }: {
  workspaceId: string; onBack: () => void; onAccessLost: () => void; onImported: (productId: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const openCreatedSchedule = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [fileError, setFileError] = useState("");
  const [sourceFilename, setSourceFilename] = useState("");
  const [productName, setProductName] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [created, setCreated] = useState<{ productId: string; revisionId: string; revisionLabel: string } | null>(null);
  useNavigationGuard(Boolean(preview && !created), importing);
  useEffect(() => {
    if (created) openCreatedSchedule.current?.focus();
  }, [created]);

  async function select(file?: File) {
    setPreview(null);
    setFileError("");
    setImportError("");
    setCreated(null);
    setConfirmed(new Set());
    if (!file) { setState("idle"); return; }
    setState("loading");
    try {
      const result = await parseWorkbookFile(file);
      setPreview(result);
      setSourceFilename(file.name);
      setProductName(result.productSuggestion);
      setIdempotencyKey(crypto.randomUUID());
      setState("ready");
    } catch (error) {
      setFileError(error instanceof ImportFileError && error.message === "file_size"
        ? messages.importFileSizeError : messages.importFileError);
      setState("error");
    }
  }

  function clear() {
    if (importing || state === "loading" || !canLeavePage()) return;
    if (input.current) input.current.value = "";
    setPreview(null);
    setFileError("");
    setImportError("");
    setCreated(null);
    setConfirmed(new Set());
    setSourceFilename("");
    setProductName("");
    setIdempotencyKey("");
    setState("idle");
    queueMicrotask(() => input.current?.focus());
  }

  const submission = preview && buildImportSubmission(preview, productName, sourceFilename, idempotencyKey, confirmed);
  const canImport = Boolean(submission && validateImportSubmission(submission));
  const pendingMatches = preview?.sourceMeta.filter((meta) => meta.matchKind !== "exact" &&
    (meta.matchKind !== "date_suggestion" || !confirmed.has(meta.sourceId))) ?? [];
  const unresolvedMatches = pendingMatches.filter((meta) => meta.matchKind === "unresolved").length;
  const pendingProposals = pendingMatches.length - unresolvedMatches;
  const blockingIssues = preview?.issues.filter((issue) => issue.severity === "error" || issue.code === "count") ?? [];
  const invalidProductName = productName.trim().length < 1 || productName.trim().length > 200;
  const invalidFilename = sourceFilename.length > 255 || !/\.xlsx$/i.test(sourceFilename);
  const invalidSubmission = Boolean(preview && !blockingIssues.length && !pendingMatches.length &&
    !invalidProductName && !invalidFilename && !canImport);
  const visibleIssues = preview?.issues.filter((issue) => issue.code !== "target_match" ||
    issue.severity !== "warning" || issue.sheet !== "Cronograma Produto" ||
    !preview.sourceMeta.some((meta) => meta.sourceRow === issue.row &&
      (meta.matchKind === "exact" || (meta.matchKind === "date_suggestion" && confirmed.has(meta.sourceId))))) ?? [];

  function toggleConfirmation(sourceId: string) {
    setConfirmed((previous) => {
      const next = new Set(previous);
      if (next.has(sourceId)) next.delete(sourceId); else next.add(sourceId);
      return next;
    });
  }

  async function confirmImport() {
    if (!submission || !canImport || importing || created ||
      !window.confirm(messages.importFinalConfirmation(productName))) return;
    setImporting(true);
    setImportError("");
    try {
      const response = await authenticatedFetch(`/api/workspaces/${workspaceId}/imports`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(submission)
      });
      if (response.status === 401 || response.status === 403) { onAccessLost(); return; }
      if (response.status === 409) {
        const value = await response.json() as { code?: string };
        setImportError(value.code === "duplicate" ? messages.importDuplicate : messages.importConflict);
        return;
      }
      if (!response.ok) { setImportError(messages.importSaveError); return; }
      const result = await response.json() as { productId?: string; revisionId?: string; revisionLabel?: string };
      if (!result.productId || !result.revisionId || result.revisionLabel !== "R00") {
        setImportError(messages.importSaveError); return;
      }
      setCreated({ productId: result.productId, revisionId: result.revisionId,
        revisionLabel: result.revisionLabel });
    } catch { setImportError(messages.importSaveError); }
    finally { setImporting(false); }
  }

  return <section className="import-preview" aria-labelledby="import-title">
    <header className="import-heading">
      <button type="button" className="contextual-back" onClick={onBack}><span aria-hidden="true">&#x2039;</span> {messages.backToProducts}</button>
      <h2 id="import-title">{messages.importTitle}</h2>
    </header>
    <div className="import-file-picker">
      <label htmlFor="import-file">{messages.importChooseFile}</label>
      <input ref={input} id="import-file" type="file" accept=".xlsx" disabled={state === "loading" || importing || Boolean(preview)}
        aria-describedby="import-file-notice" onChange={(event) => void select(event.target.files?.[0])} />
      {state !== "idle" && <button type="button" disabled={state === "loading" || importing} onClick={clear}>{messages.importReplaceFile}</button>}
    </div>
    <p id="import-file-notice" className="import-notice">{messages.importPredecessorNotice}</p>
    {!preview && <p className="import-notice">{messages.importPreviewOnly}</p>}
    {state === "loading" && <p role="status">{messages.importLoading}</p>}
    {state === "error" && <p role="alert">{fileError}</p>}
    {preview && <>
      <div className="import-summary-header">
        <h3>{messages.importSummary}</h3>
        <p>{messages.importProductSuggestion}: {preview.productSuggestion}</p>
      </div>
      <dl className="import-summary">
        {([
          [messages.importSourceRecords, preview.summary.sourceRecords],
          [messages.importActivities, preview.summary.activities],
          [messages.importTargets, preview.summary.targets],
          [messages.importDisciplines, preview.summary.disciplines],
          [messages.importDependencies, preview.summary.dependencies],
          [messages.importDateRange, messages.dateRange(formatCivilDate(preview.summary.firstDate), formatCivilDate(preview.summary.lastDate))]
        ] as const).map(([label, value]) => <div key={label}>
          <dt>{label}</dt><dd>{typeof value === "number" ? count.format(value) : value}</dd>
        </div>)}
      </dl>
      <h3>{messages.importValidation}</h3>
      {visibleIssues.length === 0 ? <p>{messages.importNoIssues}</p> : <ul className="import-issues">
        {visibleIssues.map((issue, index) => {
          const blocking = issue.severity === "error" || issue.code === "count";
          return <li key={`${issue.sheet}-${issue.row}-${issue.code}-${index}`} data-blocking={blocking}>
            <strong>{blocking ? messages.importErrorLabel : messages.importWarningLabel}</strong> {issueText(issue)}
          </li>;
        })}
      </ul>}
      <h3>{messages.importReconciliation}</h3>
      <p role="status" aria-live="polite">{messages.importPendingMatches(pendingMatches.length)}</p>
      <ul className="import-reconciliation">{preview.sourceMeta.map((meta) => {
        const candidate = preview.targets.find((target) => target.sourceRow === meta.suggestedTargetRow);
        return <li key={meta.sourceId}>
          {messages.importSourceRow(meta.sourceRow)}: {meta.matchKind === "exact"
            ? messages.importExactMatch
            : meta.matchKind === "date_suggestion" && candidate
              ? <label><input type="checkbox" checked={confirmed.has(meta.sourceId)} disabled={importing || Boolean(created)}
                  onChange={() => toggleConfirmation(meta.sourceId)} />
                  {messages.importConfirmDateMatch(meta.name, candidate.name, formatCivilDate(candidate.targetDate))}</label>
              : messages.importUnresolvedMatch}
        </li>;
      })}</ul>
      <h3>{messages.importActivities}</h3>
      {preview.disciplines.map((discipline) => <section key={discipline.name} className="import-discipline">
        <h4>{discipline.name}</h4>
        {discipline.stages.map((stage) => <div key={stage.name} className="import-stage">
          <h5>{stage.name}</h5>
          {stage.activities.length === 0 && <p>{messages.importNoOperationalActivities}</p>}
          {stage.activities.length > 0 && <table className="import-preview-table" aria-label={`${discipline.name} · ${stage.name}`}>
            <thead><tr><th scope="col">{messages.importSourceIdentifier}</th><th scope="col">{messages.importActivityLabel}</th>
              <th scope="col">{messages.plannedStart}</th><th scope="col">{messages.plannedEnd}</th></tr></thead>
            <tbody>{stage.activities.map((activity) => <tr key={activity.sourceId}>
              <td>{activity.sourceId}</td><th scope="row">{activity.name}</th>
              <td>{formatCivilDate(activity.plannedStart)}</td><td>{formatCivilDate(activity.plannedEnd)}</td>
            </tr>)}</tbody>
          </table>}
        </div>)}
      </section>)}
      <h3>{messages.importTargets}</h3>
      <ul>{preview.targets.map((target) => <li key={target.sourceRow}>
        {target.name} · {formatCivilDate(target.targetDate)}
        {target.operationalDate && ` · ${messages.importOperationalDate}: ${formatCivilDate(target.operationalDate)}`}
      </li>)}</ul>
      {!created && <div className="import-confirmation" aria-busy={importing || undefined}>
        <label htmlFor="import-product-name">{messages.importProductName}</label>
        <input id="import-product-name" maxLength={200} value={productName} disabled={importing}
          onChange={(event) => setProductName(event.target.value)} />
        <p>{messages.importNewProductNotice}</p>
        {!canImport && <ul className="import-blockers" aria-live="polite">
          {blockingIssues.length > 0 && <li>{messages.importBlockingErrors(blockingIssues.length)}</li>}
          {pendingProposals > 0 && <li>{messages.importConfirmProposals(pendingProposals)}</li>}
          {unresolvedMatches > 0 && <li>{messages.importUnresolvedMatches(unresolvedMatches)}</li>}
          {invalidProductName && <li>{messages.importInvalidProductName}</li>}
          {invalidFilename && <li>{messages.importInvalidFilename}</li>}
          {invalidSubmission && <li>{messages.importInvalidSubmission}</li>}
        </ul>}
        {importError && <p role="alert" className="import-error">{importError}</p>}
        <button type="button" className="jl-button jl-button--primary" disabled={!canImport || importing} onClick={() => void confirmImport()}>
          {importing ? messages.importSaving : messages.importConfirm}
        </button>
      </div>}
      {created && <div role="status" className="import-confirmation">
        <p>{messages.importSuccess}</p>
        <p>{messages.importCreatedProduct(productName)}</p>
        <p>{messages.importRevision}: {created.revisionLabel}</p>
        <p>{messages.importRevisionIdentifier}: {created.revisionId}</p>
        <button ref={openCreatedSchedule} type="button" className="jl-button jl-button--primary"
          onClick={() => onImported(created.productId)}>{messages.openSchedule}</button>
      </div>}
    </>}
  </section>;
}
