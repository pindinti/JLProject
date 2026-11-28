import { ganttPresetColors } from "./design/gantt-colors";
import { ChangeHistoryDialog } from "./ChangeHistoryDialog";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { authenticatedFetch, type WorkspaceSummary } from "./auth";
import { messages } from "./locales/pt-BR";
import { ColorField } from "./ColorField";
import { formatCivilDate, parseBrazilianDate } from "./civil-date";
import { ScheduleWorkspace } from "./ScheduleWorkspace";
import { DatePickerField } from "./DatePickerField";
import { CalendarRescheduleHistoryDialog } from "./CalendarRescheduleHistoryDialog";
import { ProductChangeHistoryDialog } from "./ProductChangeHistoryDialog";
import { canLeavePage, useNavigationGuard } from "./navigation";
import type { ScheduleTarget, VisibleRow } from "../domain/schedule-workspace";
import { dayNumber, rootActivityDefaultColor } from "../domain/schedule-workspace";
import type { HierarchyMoveRequest } from "../domain/hierarchy-movement";
import type { ActivityCalendarImpact } from "../domain/calendar-impact";
import type { SkippedDateReason, SkippedWorkingDate } from "../domain/working-day-calculation";
import { rememberRecentCustomColor } from "./recent-color-history";
import type { DependencyEndpoint } from "../domain/schedule-dependencies";
import { DependencyReviewPanel, type DependencyReview } from "./DependencyReviewPanel";
import { hierarchyItems, messageFor } from "./dependency-management";

export interface ScheduleProduct { id: string; name: string; active: boolean; status?: "vigente" | "em_estudo" | "arquivado" }

function CalendarImpactDates({ impact }: { impact: ActivityCalendarImpact }) {
  const dates = [
    { label: messages.calendarImpactStart, current: impact.currentStartDate, proposed: impact.proposedStartDate },
    { label: messages.calendarImpactEnd, current: impact.currentEndDate, proposed: impact.proposedEndDate }
  ];
  return <table className="calendar-impact-dates">
    <thead><tr><td /><th scope="col">{messages.calendarImpactCurrent}</th>
      <th scope="col">{messages.calendarImpactProposed}</th></tr></thead>
    <tbody>{dates.map(({ label, current, proposed }) => <tr key={label}>
      <th scope="row">{label}</th>
      <td><time dateTime={current}>{formatCivilDate(current)}</time></td>
      <td className={current !== proposed ? "calendar-impact-dates__changed" : undefined}>
        <time dateTime={proposed}>{formatCivilDate(proposed)}</time>
      </td>
    </tr>)}</tbody>
  </table>;
}
interface Activity {
  id: string; stageId: string | null; name: string; activityType: string | null;
  plannedStart: string | null; plannedEnd: string | null;
  displayOrder: number; notes: string | null; colorOverride: string | null; version: number;
  planningMode: "manual" | "working_days"; workingDayDuration: number | null;
  planningCalendarVersion: number | null;
}
interface Stage {
  id: string; disciplineId: string; code: string; color: string; displayName: string;
  displayOrder: number; plannedStart: string | null; plannedEnd: string | null;
  derivedStart: string | null; derivedEnd: string | null;
  version: number; activities: Activity[];
}
interface Discipline {
  id: string; productId: string; name: string; shortCode: string; color: string;
  displayOrder: number; description: string | null; version: number; stages: Stage[];
}
interface Hierarchy { productId: string; disciplines: Discipline[]; rootActivities?: Activity[] }
interface StageDefinition { id: string; code: string; color: string }
interface WorkingPreview {
  startDate: string; endDate: string; workingDays: number; skippedDates: SkippedWorkingDate[];
  optionalDaysVerified: boolean; unverifiedOptionalYears: number[]; calendarVersion: number;
}
function previewMatches(preview: WorkingPreview | null, start: string, duration: string): preview is WorkingPreview {
  const parsedStart = parseBrazilianDate(start);
  return !!preview && !!parsedStart && preview.startDate === parsedStart &&
    /^\d+$/.test(duration) && preview.workingDays === Number(duration);
}
interface ActivityDateDraft {
  kind: "activity";
  originalStart: string; originalEnd: string; plannedStart: string; plannedEnd: string; reason: string;
  version: number; planningMode: "manual" | "working_days"; workingDays: string;
  originalPlanningMode: "manual" | "working_days"; originalWorkingDays: number | null;
  originalCalendarVersion: number | null;
}
interface StageDateDraft {
  kind: "stage"; originalStart: string | null; originalEnd: string | null;
  plannedStart: string; plannedEnd: string; reason: string; version: number;
}
type DateProposal = { start: string; end: string };
type ScheduleDateEdit = { kind: "edit_dates"; entity: Pick<DependencyEndpoint, "kind" | "id">;
  dates: { start: string | null; end: string | null } } |
  { kind: "edit_working_plan"; entity: Pick<DependencyEndpoint, "kind" | "id">; start: string; duration: number };
type DateDraft = ActivityDateDraft | StageDateDraft;
interface CalendarImpactResponse { calendarVersion: number; impacts: ActivityCalendarImpact[] }
type DraftKind = "discipline" | "stage" | "activity";
interface Draft {
  kind: DraftKind; id?: string; disciplineId?: string; stageId?: string; rootActivity: boolean; version?: number;
  name: string; shortCode: string; code: string; color: string; displayName: string;
  displayOrder: string; description: string; activityType: string; dateReason: string;
  plannedStart: string; plannedEnd: string; notes: string; definitionId: string;
  planningMode: "manual" | "working_days"; workingDays: string;
  colorOverride: string | null; stageColor: string; colorSelected: boolean;
}
const newDefinition = "new";

function initialDraft(kind: DraftKind): Draft {
  return { kind, rootActivity: false, name: "", shortCode: "", code: "", color: ganttPresetColors[0], displayName: "",
    displayOrder: "0", description: "", activityType: "", plannedStart: "", plannedEnd: "",
    dateReason: "", notes: "", definitionId: newDefinition, planningMode: "manual", workingDays: "",
    colorOverride: null, stageColor: "#336699", colorSelected: false };
}

function sameDraftValue(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function workingReason(reason: SkippedDateReason): string {
  const label = reason.kind === "weekend" ? messages.workingDayWeekend(reason.code)
    : messages.workingDayReasonLabels[reason.kind];
  const detail = reason.kind === "municipal_holiday" ? reason.name ?? reason.municipality
    : reason.kind === "collective_vacation" || reason.kind === "company_shutdown"
      ? reason.description : null;
  return detail ? `${label}: ${detail}` : label;
}

function WorkingPreviewDetails({ preview, loading }: { preview: WorkingPreview | null; loading: boolean }) {
  if (loading) return <p role="status">{messages.workingDayLoading}</p>;
  if (!preview) return null;
  return <section className="working-day-preview" aria-live="polite">
    <p><strong>{messages.workingDayProposedEnd}:</strong> {formatCivilDate(preview.endDate)}</p>
    {!preview.optionalDaysVerified && <p role="status" className="working-day-preview__warning">
      {messages.workingDayCoverageWarning(preview.unverifiedOptionalYears.join(", "))}
    </p>}
    <p>{messages.workingDaySkippedCount(preview.skippedDates.length)}</p>
    {preview.skippedDates.length === 0 ? <p>{messages.workingDayNoSkipped}</p> :
      <ul aria-label={messages.workingDaySkipped}>
        {preview.skippedDates.map((item) => <li key={item.date}>
          {formatCivilDate(item.date)} — {item.reasons.map(workingReason).join(", ")}
        </li>)}
      </ul>}
  </section>;
}

export function ScheduleEditor({ workspace, product, userId = null, backLabel = messages.backToProducts, onBack, onAccessLost, onSummaryRefresh }: {
  workspace: WorkspaceSummary; product: ScheduleProduct;
  userId?: string | null;
  backLabel?: string;
  onBack: () => void; onAccessLost: () => void;
  onSummaryRefresh?: () => Promise<void>;
}) {
  const [hierarchy, setHierarchy] = useState<Hierarchy | null>(null);
  const [productRevealGeneration, setProductRevealGeneration] = useState(0);
  const [definitions, setDefinitions] = useState<StageDefinition[]>([]);
  const [targets, setTargets] = useState<ScheduleTarget[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error" | "notFound">("loading");
  const [openDisciplines, setOpenDisciplines] = useState<Set<string> | null>(null);
  const [openStages, setOpenStages] = useState<Set<string> | null>(null);
  const hierarchyRequestGeneration = useRef(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dateDraft, setDateDraft] = useState<DateDraft | null>(null);
  const initialDraftSnapshot = useRef<Draft | null>(null);
  const initialDateDraftSnapshot = useRef<DateDraft | null>(null);
  const [dateReview, setDateReview] = useState<DependencyReview | null>(null);
  const [dateReviewUncertain, setDateReviewUncertain] = useState(false);
  const returnToDateDraft = useRef(false);
  const dateFormRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!dateReview && returnToDateDraft.current) {
      returnToDateDraft.current = false;
      dateFormRef.current?.querySelector("input")?.focus();
    }
  }, [dateReview]);
  const [workingPreview, setWorkingPreview] = useState<WorkingPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const workingPreviewRequest = useRef(0);
  const movementSubmitting = useRef(false);
  const dateMutationSubmitting = useRef(false);
  const [productHistoryOpen, setProductHistoryOpen] = useState(false);
  const [productHistoryActivity, setProductHistoryActivity] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [impactState, setImpactState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [impactData, setImpactData] = useState<CalendarImpactResponse | null>(null);
  const [impactOpen, setImpactOpen] = useState(false);
  const [rescheduleHistoryOpen, setRescheduleHistoryOpen] = useState(false);
  const [selectedImpactIds, setSelectedImpactIds] = useState<Set<string>>(new Set());
  const [impactReason, setImpactReason] = useState("");
  const [impactConfirmOpen, setImpactConfirmOpen] = useState(false);
  const [impactBusy, setImpactBusy] = useState(false);
  const [impactFeedback, setImpactFeedback] = useState("");
  const impactSubmitting = useRef(false);
  const impactRequest = useRef(0);
  const impactPanelRef = useRef<HTMLElement>(null);
  const impactConfirmRef = useRef<HTMLDivElement>(null);
  const impactTriggerRef = useRef<HTMLElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const canEdit = product.active && (workspace.role === "admin" || workspace.role === "editor");
  const base = `/api/workspaces/${workspace.id}/products/${product.id}`;
  useNavigationGuard(impactOpen && Boolean(impactReason || selectedImpactIds.size), impactBusy || dateReviewUncertain || (!draft && busy));

  const refreshImpacts = useCallback(async () => {
    const requestId = ++impactRequest.current;
    setSelectedImpactIds(new Set());
    setImpactConfirmOpen(false);
    setImpactFeedback("");
    setImpactState("loading");
    setImpactData(null);
    try {
      const result = await authenticatedFetch(`${base}/calendar-impact`);
      if (requestId !== impactRequest.current) return;
      if (result.status === 401 || result.status === 403) { onAccessLost(); return; }
      if (!result.ok) throw new Error("Calendar impact lookup failed.");
      const payload = await result.json() as CalendarImpactResponse;
      if (!Number.isSafeInteger(payload?.calendarVersion) || !Array.isArray(payload?.impacts) ||
          payload.impacts.some((item) => !item || typeof item.activityId !== "string" ||
            !["date_change", "version_only"].includes(item.impact))) {
        throw new Error("Invalid calendar impact response.");
      }
      setImpactData(payload);
      setImpactState("ready");
      const hasDateChange = payload.impacts.some((item) =>
        item.proposedStartDate !== item.currentStartDate || item.proposedEndDate !== item.currentEndDate);
      if (!hasDateChange) setImpactOpen(false);
    } catch { if (requestId === impactRequest.current) setImpactState("error"); }
  }, [base, onAccessLost]);

  const load = useCallback(async (showLoading = true): Promise<boolean> => {
    const requestGeneration = ++hierarchyRequestGeneration.current;
    if (showLoading) setState("loading");
    try {
      const [treeResponse, targetsResponse, definitionsResponse] = await Promise.all([
        authenticatedFetch(`${base}/hierarchy`),
        authenticatedFetch(`${base}/targets`),
        canEdit ? authenticatedFetch(`/api/workspaces/${workspace.id}/stage-definitions`) : Promise.resolve(null)
      ]);
      if (requestGeneration !== hierarchyRequestGeneration.current) return true;
      if ([treeResponse, targetsResponse, definitionsResponse].some((result) => result?.status === 401 || result?.status === 403)) {
        onAccessLost(); return false;
      }
      if (treeResponse.status === 404) { setState("notFound"); return false; }
      if (!treeResponse.ok || !targetsResponse.ok || (definitionsResponse && !definitionsResponse.ok))
        throw new Error("Schedule lookup failed.");
      const tree = (await treeResponse.json() as { hierarchy: Hierarchy }).hierarchy;
      const targetList = (await targetsResponse.json() as { targets: ScheduleTarget[] }).targets;
      const catalog = definitionsResponse
        ? (await definitionsResponse.json() as { stageDefinitions: StageDefinition[] }).stageDefinitions : [];
      if (requestGeneration !== hierarchyRequestGeneration.current) return true;
      setHierarchy(tree);
      setTargets(targetList);
      setDefinitions(catalog);
      setOpenDisciplines((previous) => previous ?? new Set(tree.disciplines.map((item) => item.id)));
      setOpenStages((previous) => previous ?? new Set(tree.disciplines.flatMap((item) => item.stages.map((stage) => stage.id))));
      setState("ready");
      return true;
    } catch {
      if (requestGeneration !== hierarchyRequestGeneration.current) return true;
      setState((current) => current === "loading" ? "error" : current);
      return false;
    }
  }, [base, canEdit, onAccessLost, workspace.id]);

  async function calculateWorkingPreview(startText: string, durationText: string) {
    const requestId = ++workingPreviewRequest.current;
    setWorkingPreview(null);
    setPreviewLoading(false);
    const startDate = parseBrazilianDate(startText);
    const workingDays = Number(durationText);
    if (!startDate || !/^\d+$/.test(durationText) || !Number.isSafeInteger(workingDays) ||
        workingDays < 1 || workingDays > 27393) {
      setFeedback(messages.workingDayInvalid);
      return;
    }
    setPreviewLoading(true);
    setFeedback("");
    try {
      const query = new URLSearchParams({ startDate, workingDays: String(workingDays) });
      const result = await authenticatedFetch(`/api/workspaces/${workspace.id}/calendar/working-day-preview?${query}`);
      if (requestId !== workingPreviewRequest.current) return;
      if (result.status === 401 || result.status === 403) { onAccessLost(); return; }
      if (result.status === 409) { setFeedback(messages.workingDayCalendarChanged); return; }
      if (!result.ok) { setFeedback(messages.workingDayPreviewError); return; }
      const data = await result.json() as { preview?: WorkingPreview };
      const preview = data.preview;
      if (!preview || preview.startDate !== startDate || preview.workingDays !== workingDays ||
          !/^\d{4}-\d{2}-\d{2}$/.test(preview.endDate) || !Array.isArray(preview.skippedDates) ||
          !Number.isSafeInteger(preview.calendarVersion) || !Array.isArray(preview.unverifiedOptionalYears) ||
          typeof preview.optionalDaysVerified !== "boolean") throw new Error("Invalid working-day preview.");
      setWorkingPreview(preview);
    } catch { if (requestId === workingPreviewRequest.current) setFeedback(messages.workingDayPreviewError); }
    finally { if (requestId === workingPreviewRequest.current) setPreviewLoading(false); }
  }

  const clearWorkingPreview = useCallback(() => {
    workingPreviewRequest.current++;
    setWorkingPreview(null);
    setPreviewLoading(false);
  }, []);

  const closeDraft = useCallback((saved = false): boolean => {
    const changed = !sameDraftValue(draft, initialDraftSnapshot.current) ||
      !sameDraftValue(dateDraft, initialDateDraftSnapshot.current);
    if (!saved && (busy || dateReviewUncertain || (changed && !window.confirm(messages.confirmDiscardChanges)))) return false;
    setDraft(null);
    setDateDraft(null);
    initialDraftSnapshot.current = null;
    initialDateDraftSnapshot.current = null;
    setDateReview(null);
    setDateReviewUncertain(false);
    clearWorkingPreview();
    setFeedback("");
    queueMicrotask(() => previousFocus.current?.focus());
    return true;
  }, [busy, clearWorkingPreview, dateDraft, dateReviewUncertain, draft]);

  useEffect(() => { queueMicrotask(() => void load()); }, [load]);
  useEffect(() => {
    if (state === "ready" && hierarchy) queueMicrotask(() => void refreshImpacts());
  }, [state, hierarchy, refreshImpacts]);
  useEffect(() => {
    if (!impactOpen || impactConfirmOpen) return;
    queueMicrotask(() => impactPanelRef.current?.querySelector<HTMLElement>("button")?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setImpactOpen(false);
        queueMicrotask(() => impactTriggerRef.current?.focus());
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [impactOpen, impactConfirmOpen]);

  useEffect(() => {
    if (!impactConfirmOpen) return;
    queueMicrotask(() => impactConfirmRef.current?.querySelector<HTMLElement>("button")?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !impactBusy) {
        event.preventDefault();
        setImpactConfirmOpen(false);
        queueMicrotask(() => impactPanelRef.current?.querySelector<HTMLElement>("#calendar-impact-reason")?.focus());
      }
      if (event.key !== "Tab" || !impactConfirmRef.current) return;
      const buttons = [...impactConfirmRef.current.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
      if (buttons.length === 0) return;
      if (event.shiftKey && document.activeElement === buttons[0]) {
        event.preventDefault(); buttons[buttons.length - 1].focus();
      } else if (!event.shiftKey && document.activeElement === buttons[buttons.length - 1]) {
        event.preventDefault(); buttons[0].focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [impactConfirmOpen, impactBusy]);


  function rememberFocus() {
    previousFocus.current = document.activeElement as HTMLElement | null;
    setImpactOpen(false);
  }

  function canReplaceDraft() {
    const changed = !sameDraftValue(draft, initialDraftSnapshot.current) ||
      !sameDraftValue(dateDraft, initialDateDraftSnapshot.current);
    return !busy && !dateReviewUncertain && (!changed || window.confirm(messages.confirmDiscardChanges));
  }


  function toggle(id: string, level: "discipline" | "stage") {
    const update = (previous: Set<string> | null) => {
      const next = new Set(previous ?? []);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    };
    if (level === "discipline") setOpenDisciplines(update); else setOpenStages(update);
  }

  function startDiscipline(item?: Discipline) {
    if (!canReplaceDraft()) return;
    rememberFocus();
    clearWorkingPreview();
    setFeedback("");
    const nextDraft = item ? { ...initialDraft("discipline"), id: item.id, version: item.version,
      name: item.name, shortCode: item.shortCode, color: item.color,
      displayOrder: String(item.displayOrder), description: item.description ?? "" }
      : initialDraft("discipline");
    initialDraftSnapshot.current = nextDraft;
    initialDateDraftSnapshot.current = null;
    setDateDraft(null);
    setDraft(nextDraft);
  }
  function startStage(disciplineId: string, item?: Stage, editDates = false, proposal?: DateProposal) {
    if (!canReplaceDraft()) return;
    rememberFocus();
    setDateReview(null);
    setDateReviewUncertain(false);
    const nextDateDraft = item && editDates ? { kind: "stage" as const, originalStart: item.plannedStart, originalEnd: item.plannedEnd,
      plannedStart: proposal ? formatCivilDate(proposal.start) : item.plannedStart ? formatCivilDate(item.plannedStart) : "",
      plannedEnd: proposal ? formatCivilDate(proposal.end) : item.plannedEnd ? formatCivilDate(item.plannedEnd) : "", reason: "", version: item.version } : null;
    clearWorkingPreview();
    const match = item && definitions.find((definition) => definition.code.toLowerCase() === item.code.toLowerCase());
    setFeedback("");
    const nextDraft = item ? { ...initialDraft("stage"), id: item.id, version: item.version, disciplineId,
      code: item.code, color: item.color, displayName: item.displayName,
      displayOrder: String(item.displayOrder), definitionId: match?.id ?? newDefinition }
      : { ...initialDraft("stage"), disciplineId };
    initialDraftSnapshot.current = nextDraft;
    initialDateDraftSnapshot.current = nextDateDraft;
    setDateDraft(nextDateDraft);
    setDraft(nextDraft);
  }
  function startActivity(disciplineId: string | null, stageId: string | null, item?: Activity, rootActivity = false, editDates = false,
    proposal?: DateProposal) {
    if (!canReplaceDraft()) return;
    rememberFocus();
    setDateReview(null);
    setDateReviewUncertain(false);
    setFeedback("");
    clearWorkingPreview();
    const nextDateDraft = item && editDates ? { kind: "activity" as const, originalStart: formatCivilDate(item.plannedStart),
      originalEnd: formatCivilDate(item.plannedEnd), plannedStart: proposal ? formatCivilDate(proposal.start) : item.plannedStart ? formatCivilDate(item.plannedStart) : "",
      plannedEnd: proposal ? formatCivilDate(proposal.end) : item.plannedEnd ? formatCivilDate(item.plannedEnd) : "", reason: "", version: item.version,
      planningMode: item.planningMode, workingDays: item.workingDayDuration?.toString() ?? "",
      originalPlanningMode: item.planningMode, originalWorkingDays: item.workingDayDuration,
      originalCalendarVersion: item.planningCalendarVersion } : null;
    if (editDates && item?.planningMode === "working_days" && (proposal?.start ?? item.plannedStart) && item.workingDayDuration)
      void calculateWorkingPreview(formatCivilDate(proposal?.start ?? item.plannedStart), String(item.workingDayDuration));
    const stageColor = rootActivity ? rootActivityDefaultColor : hierarchy?.disciplines
      .find((discipline) => discipline.id === disciplineId)
      ?.stages.find((stage) => stage.id === stageId)?.color ?? "#336699";
    const nextDraft = item ? { ...initialDraft("activity"), id: item.id, version: item.version,
      rootActivity, disciplineId: disciplineId ?? undefined, stageId: stageId ?? undefined,
      name: item.name, activityType: item.activityType ?? "",
      plannedStart: formatCivilDate(item.plannedStart), plannedEnd: formatCivilDate(item.plannedEnd),
      displayOrder: String(item.displayOrder), notes: item.notes ?? "", colorOverride: item.colorOverride, stageColor }
      : { ...initialDraft("activity"), rootActivity, disciplineId: disciplineId ?? undefined,
        stageId: stageId ?? undefined, stageColor };
    initialDraftSnapshot.current = nextDraft;
    initialDateDraftSnapshot.current = nextDateDraft;
    setDateDraft(nextDateDraft);
    setDraft(nextDraft);
  }

  function revealCreatedHierarchyItem(kind: DraftKind, id: string | null, item: Draft) {
    const disciplineId = kind === "discipline" ? id : item.disciplineId ?? null;
    if (disciplineId) setOpenDisciplines((current) => new Set(current ??
      hierarchy?.disciplines.map((discipline) => discipline.id) ?? []).add(disciplineId));
    if (kind === "stage" && id) setOpenStages((current) => new Set(current ??
      hierarchy?.disciplines.flatMap((discipline) => discipline.stages.map((stage) => stage.id)) ?? []).add(id));
    if (kind === "activity" && item.stageId)
      setOpenStages((current) => new Set(current ??
        hierarchy?.disciplines.flatMap((discipline) => discipline.stages.map((stage) => stage.id)) ?? [])
        .add(item.stageId!));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !canEdit || busy) return;
    if (draft.kind === "stage" && (stageCodeConflict || stageCodeColorConflict)) return;
    if (draft.kind === "stage" && draft.definitionId !== newDefinition && selectedStageDefinition &&
        draft.color.toUpperCase() !== selectedStageDefinition.color.toUpperCase()) {
      setFeedback(messages.saveSharedColorFirst); return;
    }
    if (draft.kind === "activity" && draft.id && dateDraft?.kind === "activity" &&
        (dateDraft.plannedStart !== (draft.plannedStart === messages.noDate ? "" : draft.plannedStart) ||
         dateDraft.plannedEnd !== (draft.plannedEnd === messages.noDate ? "" : draft.plannedEnd))) {
      setFeedback(messages.saveDatesSeparately); return;
    }
    const displayOrder = Number(draft.displayOrder);
    if (!/^\d+$/.test(draft.displayOrder) || !Number.isSafeInteger(displayOrder) || displayOrder > 1000000) {
      setFeedback(messages.scheduleInvalidOrder); return;
    }
    const plannedStart = draft.plannedStart ? parseBrazilianDate(draft.plannedStart) : null;
    const plannedEnd = draft.plannedEnd ? parseBrazilianDate(draft.plannedEnd) : null;
    let stageDatePlan: { plannedStart: string | null; plannedEnd: string | null } | null = null;
    if (draft.kind === "stage" && !draft.id) {
      const startEntered = draft.plannedStart.trim().length > 0;
      const endEntered = draft.plannedEnd.trim().length > 0;
      if ((startEntered && !plannedStart) || (endEntered && !plannedEnd) ||
          (plannedStart !== null && plannedEnd !== null && plannedStart > plannedEnd)) {
        setFeedback(messages.stageDateInvalidInterval); return;
      }
      if (plannedStart !== null || plannedEnd !== null) {
        const reason = draft.dateReason.trim();
        if (reason.length < 10 || reason.length > 2000 ||
            Array.from(reason).some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
          setFeedback(messages.stageDateReasonRequired); return;
        }
        stageDatePlan = { plannedStart, plannedEnd };
      }
    }
    if (draft.kind === "activity" && !draft.id) {
      if (draft.planningMode === "manual" &&
          ((!!draft.plannedStart !== !!draft.plannedEnd) ||
           (!!draft.plannedStart && (!plannedStart || !plannedEnd || plannedStart > plannedEnd)))) {
        setFeedback(messages.scheduleInvalidDates); return;
      }
      if (draft.planningMode === "working_days" &&
          (!plannedStart || !/^\d+$/.test(draft.workingDays) ||
           !previewMatches(workingPreview, draft.plannedStart, draft.workingDays))) {
        setFeedback(messages.workingDayPreviewRequired); return;
      }
      if ((plannedStart !== null || plannedEnd !== null) &&
          (draft.dateReason.trim().length < 10 || draft.dateReason.trim().length > 2000 ||
           Array.from(draft.dateReason.trim()).some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127))) {
        setFeedback(messages.scheduleDateReasonRequired); return;
      }
    }
    if (draft.id && !window.confirm(messages.confirmHierarchyEdit)) return;
    let path = `${base}/disciplines`;
    let data: Record<string, unknown>;
    if (draft.kind === "discipline") {
      data = { name: draft.name, shortCode: draft.shortCode, color: draft.color,
        displayOrder, description: draft.description || null };
      if (draft.id) path += `/${draft.id}`;
    } else if (draft.kind === "stage") {
      path += `/${draft.disciplineId}/stages`;
      data = { code: draft.code, color: draft.color, displayName: draft.displayName, displayOrder };
      if (stageDatePlan) data = { ...data, ...stageDatePlan, reason: draft.dateReason.trim() };
      if (draft.id) path += `/${draft.id}`;
    } else {
      if (draft.rootActivity) {
        path = `${base}/root-activities`;
        data = { name: draft.name, activityType: draft.activityType || null,
          displayOrder, notes: draft.notes || null, colorOverride: draft.colorOverride };
      } else {
        path += `/${draft.disciplineId}/stages/${draft.stageId}/activities`;
        data = { name: draft.name, activityType: draft.activityType || null,
          displayOrder, notes: draft.notes || null };
        if (draft.id) data.colorOverride = draft.colorOverride;
      }
      if (!draft.id && draft.planningMode === "working_days" && previewMatches(workingPreview, draft.plannedStart, draft.workingDays)) {
        data = { ...data, planningMode: "working_days", plannedStart,
          workingDays: Number(draft.workingDays), calendarVersion: workingPreview.calendarVersion };
      } else if (!draft.id) data = { ...data, planningMode: "manual", plannedStart, plannedEnd };
      if (!draft.id && (plannedStart !== null || plannedEnd !== null))
        data = { ...data, reason: draft.dateReason.trim() };
      if (draft.id) path += `/${draft.id}`;
    }
    if (draft.id) data.version = draft.version;
    setBusy(true);
    setFeedback("");
    try {
      const result = await authenticatedFetch(path, {
        method: draft.id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      });
      if (result.status === 401 || result.status === 403) { onAccessLost(); return; }
      if (result.status === 409) {
        if (draft.kind === "stage") {
          const payload = await result.json().catch(() => null) as Record<string, unknown> | null;
          if (payload?.code === "stage_code_in_use") {
            const conflict = payload.conflictingStage;
            if (conflict && typeof conflict === "object") {
              const details = conflict as Record<string, unknown>;
              if (typeof details.code === "string" && typeof details.displayName === "string") {
                setFeedback(messages.stageCodeAlreadyUsed(details.code, details.displayName, details.deleted === true));
                return;
              }
            }
            setFeedback(messages.stageCodeAlreadyReserved(draft.code.trim())); return;
          }
          if (payload?.code === "stage_definition_color_conflict") {
            const definition = payload.definition;
            if (definition && typeof definition === "object") {
              const details = definition as Record<string, unknown>;
              setFeedback(messages.stageDefinitionColorConflict(
                typeof details.code === "string" ? details.code : draft.code.trim(),
                typeof details.color === "string" ? details.color : undefined));
            } else setFeedback(messages.stageDefinitionColorConflict(draft.code.trim()));
            return;
          }
        }
        setFeedback(messages.scheduleConflict); return;
      }
      if (result.status === 404) { setFeedback(messages.scheduleNotFound); return; }
      if (!result.ok) { setFeedback(messages.scheduleSaveError); return; }
      let createdId: string | null = null;
      if (!draft.id) {
        const payload = await result.json().catch(() => null) as Record<string, unknown> | null;
        const entity = payload?.[draft.kind];
        if (entity && typeof entity === "object" && "id" in entity && typeof entity.id === "string")
          createdId = entity.id;
        revealCreatedHierarchyItem(draft.kind, createdId, draft);
        setProductRevealGeneration((current) => current + 1);
      }
      if (draft.colorSelected) rememberRecentCustomColor(userId,
        draft.kind === "activity" ? draft.colorOverride : draft.color);
      closeDraft(true);
      setFeedback(messages.scheduleSaved);
      if (!(await load(false))) setFeedback(messages.scheduleSavedRefreshError);
    } catch { setFeedback(messages.scheduleSaveError); }
    finally { setBusy(false); }
  }

  async function retrySavedHierarchyRefresh() {
    if (await load(false)) setFeedback(messages.scheduleSaved);
    else setFeedback(messages.scheduleSavedRefreshError);
  }

  function dependencyLabel(endpoint: DependencyEndpoint): string {
    return (hierarchy && hierarchyItems(hierarchy).find((item) => item.kind === endpoint.kind && item.id === endpoint.id)?.label)
      ?? messages.dependencyManagement.missing;
  }

  async function requestDateReview(edit: ScheduleDateEdit, entityVersion: number) {
    if (!canEdit || dateMutationSubmitting.current) return;
    dateMutationSubmitting.current = true;
    setBusy(true);
    setFeedback("");
    setDateReview(null);
    setDateReviewUncertain(false);
    const path = `${base}/dependencies`;
    try {
      const graphResponse = await authenticatedFetch(path);
      if (graphResponse.status === 401 || graphResponse.status === 403) { onAccessLost(); return; }
      if (!graphResponse.ok) { setFeedback(messageFor(graphResponse.status)); return; }
      const graphPayload = await graphResponse.json() as { graph?: { productId?: string; status?: string;
        cursor?: { scheduleVersion?: string } } };
      const scheduleVersion = graphPayload.graph?.cursor?.scheduleVersion;
      if (graphPayload.graph?.productId !== product.id || !scheduleVersion || !/^(0|[1-9]\d{0,18})$/.test(scheduleVersion)) {
        setFeedback(messages.dependencyManagement.loadError);
        return;
      }
      if (graphPayload.graph.status === "arquivado") {
        setFeedback(messages.dependencyManagement.archived);
        return;
      }
      const response = await authenticatedFetch(`${path}/preview`, { method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ edit, scheduleVersion, entityVersion }) });
      if (response.status === 401 || response.status === 403) { onAccessLost(); return; }
      if (response.status === 409) {
        setFeedback(messageFor(response.status));
        await load(false);
        return;
      }
      if (!response.ok) { setFeedback(messageFor(response.status)); return; }
      const result = await response.json() as DependencyReview;
      if (!result.preview || !Array.isArray(result.preview.dateChanges) || !Array.isArray(result.preview.blockers))
        throw new Error("Invalid schedule dependency preview.");
      setDateReview(result);
    } catch { setFeedback(messages.dependencyManagement.operationError); }
    finally { dateMutationSubmitting.current = false; setBusy(false); }
  }

  async function confirmDateReview() {
    if (!canEdit || dateMutationSubmitting.current || !dateDraft || !dateReview?.token ||
        dateReview.preview.status !== "ready") return;
    const reason = dateDraft.reason.trim();
    if (reason.length < 10 || reason.length > 2000 || /\p{Cc}/u.test(reason)) {
      setFeedback(dateDraft.kind === "stage" ? messages.dateChangeReasonRequired : messages.activityPlanReasonRequired);
      return;
    }
    dateMutationSubmitting.current = true;
    setBusy(true);
    setFeedback("");
    try {
      const response = await authenticatedFetch(`${base}/dependencies/confirm`, { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: dateReview.token, justification: reason }) });
      if (response.status === 401 || response.status === 403) { onAccessLost(); return; }
      if (response.status === 409) {
        setDateReview(null);
        setDateReviewUncertain(false);
        setFeedback(messages.scheduleConflict);
        await load(false);
        return;
      }
      if (!response.ok) { setFeedback(messageFor(response.status)); return; }
      const result = await response.json() as { status?: string };
      if (result.status !== "applied" && result.status !== "replayed") throw new Error("Unknown confirmation result.");
      const entityKind = dateDraft.kind;
      const entityId = draft?.id;
      const direct = dateReview.preview.dateChanges.find((item) => item.source === "direct" &&
        item.entity.kind === entityKind && item.entity.id === entityId);
      const expectedVersion = dateReview.preview.confirmation?.expectedEntityVersions.find((item) =>
        item.entity.kind === entityKind && item.entity.id === entityId)?.version;
      if (direct && expectedVersion !== undefined) {
        const nextVersion = expectedVersion + 1;
        const nextDraft = draft ? { ...draft, version: nextVersion } : null;
        initialDraftSnapshot.current = nextDraft;
        setDraft(nextDraft);
        let nextDateDraft: DateDraft;
        if (dateDraft.kind === "stage") {
          nextDateDraft = { kind: "stage", originalStart: direct.after.start, originalEnd: direct.after.end,
            plannedStart: direct.after.start ? formatCivilDate(direct.after.start) : "",
            plannedEnd: direct.after.end ? formatCivilDate(direct.after.end) : "", reason: "", version: nextVersion };
        } else {
          const plan = direct.planningAfter;
          const workingDays = plan?.mode === "working_days" ? direct.duration?.workingDays ?? dateDraft.originalWorkingDays : null;
          nextDateDraft = { ...dateDraft, originalStart: formatCivilDate(direct.after.start),
            originalEnd: formatCivilDate(direct.after.end),
            plannedStart: direct.after.start ? formatCivilDate(direct.after.start) : "",
            plannedEnd: direct.after.end ? formatCivilDate(direct.after.end) : "", reason: "", version: nextVersion,
            planningMode: plan?.mode ?? "manual", workingDays: workingDays?.toString() ?? "",
            originalPlanningMode: plan?.mode ?? "manual", originalWorkingDays: workingDays,
            originalCalendarVersion: plan?.mode === "working_days" ? plan.calendarVersion : null };
          clearWorkingPreview();
        }
        initialDateDraftSnapshot.current = nextDateDraft;
        setDateDraft(nextDateDraft);
      } else {
        closeDraft(true);
      }
      setDateReview(null);
      setDateReviewUncertain(false);
      setFeedback(entityKind === "stage" ? messages.stageDateChangeSaved : messages.dateChangeSaved);
      if (!await load(false)) setFeedback(messages.scheduleSavedRefreshError);
    } catch {
      setDateReviewUncertain(true);
      setFeedback(messages.dependencyManagement.unknownOutcome);
    } finally { dateMutationSubmitting.current = false; setBusy(false); }
  }

  async function saveDates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft?.id || !dateDraft || !canEdit || busy) return;
    if (dateDraft.kind === "stage") {
      if (draft.kind !== "stage" || !draft.disciplineId) return;
      const startText = dateDraft.plannedStart.trim();
      const endText = dateDraft.plannedEnd.trim();
      const start = startText ? parseBrazilianDate(startText) : null;
      const end = endText ? parseBrazilianDate(endText) : null;
      if ((startText && !start) || (endText && !end) ||
          (start !== null && end !== null && start > end)) {
        setFeedback(messages.stageDateInvalidInterval); return;
      }
      const changed = start !== dateDraft.originalStart || end !== dateDraft.originalEnd;
      if (!changed) { setFeedback(messages.dateChangeUnchanged); return; }
      const reason = dateDraft.reason.trim();
      if (reason.length < 10 || reason.length > 2000 || /\p{Cc}/u.test(reason)) {
        setFeedback(messages.dateChangeReasonRequired); return;
      }
      await requestDateReview({ kind: "edit_dates", entity: { kind: "stage", id: draft.id }, dates: { start, end } },
        dateDraft.version);
      return;
    }
    if (draft.kind !== "activity" || dateDraft.kind !== "activity" ||
        (!draft.rootActivity && (!draft.disciplineId || !draft.stageId))) return;
    const start = parseBrazilianDate(dateDraft.plannedStart);
    const workingMode = dateDraft.planningMode === "working_days";
    const end = workingMode && previewMatches(workingPreview, dateDraft.plannedStart, dateDraft.workingDays)
      ? workingPreview.endDate : parseBrazilianDate(dateDraft.plannedEnd);
    const duration = Number(dateDraft.workingDays);
    if (!start || !end || start > end || (workingMode && (!/^\d+$/.test(dateDraft.workingDays) ||
        !Number.isSafeInteger(duration) || duration < 1 || duration > 27393 ||
        !previewMatches(workingPreview, dateDraft.plannedStart, dateDraft.workingDays)))) {
      setFeedback(workingMode ? messages.workingDayPreviewRequired : messages.dateChangeInvalid);
      return;
    }
    const originalStart = parseBrazilianDate(dateDraft.originalStart);
    const originalEnd = parseBrazilianDate(dateDraft.originalEnd);
    const dateChanged = start !== originalStart || end !== originalEnd;
    const planChanged = dateDraft.planningMode !== dateDraft.originalPlanningMode ||
      (workingMode && (duration !== dateDraft.originalWorkingDays ||
        workingPreview?.calendarVersion !== dateDraft.originalCalendarVersion));
    if (!dateChanged && !planChanged) {
      setFeedback(messages.dateChangeUnchanged); return;
    }
    const reason = dateDraft.reason.trim();
    if ((dateChanged || planChanged) && (reason.length < 10 || reason.length > 2000 ||
        /\p{Cc}/u.test(reason))) {
      setFeedback(messages.activityPlanReasonRequired); return;
    }
    const edit: ScheduleDateEdit = workingMode
      ? { kind: "edit_working_plan", entity: { kind: "activity", id: draft.id }, start, duration }
      : { kind: "edit_dates", entity: { kind: "activity", id: draft.id }, dates: { start, end } };
    await requestDateReview(edit, dateDraft.version);
  }

  async function targetRequest(path: string, method: string, data?: unknown): Promise<Response> {
    let result: Response;
    try {
      result = await authenticatedFetch(path, { method, ...(data === undefined ? {} : {
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(data)
      }) });
    } catch { throw new Error(messages.milestoneSaveError); }
    if (result.status === 401 || result.status === 403) {
      onAccessLost();
      throw new Error(messages.accessDenied);
    }
    return result;
  }
  async function createTarget(value: Omit<ScheduleTarget, "id" | "operationalDate" | "displayOrder" | "version"> & { reason: string }): Promise<ScheduleTarget> {
    const result = await targetRequest(`${base}/targets`, "POST", value);
    if (!result.ok) throw new Error((await result.json().catch(() => null))?.error ?? messages.milestoneSaveError);
    const target = (await result.json() as { target: ScheduleTarget }).target;
    setTargets((current) => [...current, target].sort((a, b) => a.displayOrder - b.displayOrder));
    return target;
  }
  async function updateTarget(target: ScheduleTarget, value: { name: string; description: string | null;
    targetDate: string; color: string; reason: string | null }): Promise<ScheduleTarget> {
    const result = await targetRequest(`${base}/targets/${target.id}`, "PATCH", { ...value, version: target.version });
    if (!result.ok) throw new Error((await result.json().catch(() => null))?.error ?? messages.milestoneSaveError);
    const updated = (await result.json() as { target: ScheduleTarget }).target;
    setTargets((current) => current.map((item) => item.id === updated.id ? updated : item));
    return updated;
  }
  async function deleteTarget(target: ScheduleTarget, reason: string): Promise<void> {
    const result = await targetRequest(`${base}/targets/${target.id}`, "DELETE", {
      version: target.version, reason
    });
    if (!result.ok) throw new Error((await result.json().catch(() => null))?.error ?? messages.milestoneDeleteError);
    setTargets((current) => current.filter((item) => item.id !== target.id));
  }

  async function moveActivity(request: HierarchyMoveRequest): Promise<"moved" | "unchanged" | "stale" | "invalid" | "forbidden" | "error"> {
    if (!canEdit) return "forbidden";
    if (movementSubmitting.current) return "error";
    movementSubmitting.current = true;
    try {
      const result = await authenticatedFetch(`${base}/hierarchy/moves`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request)
      });
      if (result.status === 401 || result.status === 403) { onAccessLost(); return "forbidden"; }
      if (result.status === 409) {
        await load(false);
        return "stale";
      }
      if (result.status === 400 || result.status === 404) return "invalid";
      if (!result.ok) return "error";
      const payload = await result.json() as { changed?: unknown; version?: unknown; operationId?: unknown };
      if (typeof payload.changed !== "boolean" || !Number.isSafeInteger(payload.version) || Number(payload.version) < 1 ||
          payload.changed && typeof payload.operationId !== "string") return "error";
      if (!payload.changed) return "unchanged";
      if (!(await load(false))) return "error";
      try { await onSummaryRefresh?.(); } catch { /* The confirmed hierarchy refresh is authoritative for this view. */ }
      return "moved";
    } catch { return "error"; }
    finally { movementSubmitting.current = false; }
  }

  function changeDefinition(id: string) {
    const selected = definitions.find((definition) => definition.id === id);
    setFeedback("");
    setDraft((previous) => previous ? { ...previous, definitionId: id,
      code: selected?.code ?? "", color: selected?.color ?? ganttPresetColors[0], colorSelected: false } : null);
  }

  async function saveSharedStageColor() {
    if (!draft || draft.kind !== "stage" || draft.definitionId === newDefinition || !canEdit || busy) return;
    const definition = definitions.find((item) => item.id === draft.definitionId);
    if (!definition) { setFeedback(messages.sharedStageDefinitionMissing); return; }
    if (draft.color.toUpperCase() === definition.color.toUpperCase()) return;
    if (!window.confirm(messages.confirmSharedStageColor(definition.code))) return;
    setBusy(true);
    setFeedback("");
    try {
      const response = await authenticatedFetch(`/api/workspaces/${workspace.id}/stage-definitions/${definition.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ color: draft.color, expectedColor: definition.color })
      });
      if (response.status === 401 || response.status === 403) { onAccessLost(); return; }
      if (response.status === 404) { setFeedback(messages.sharedStageDefinitionMissing); return; }
      if (response.status === 409) { setFeedback(messages.sharedStageColorConflict); return; }
      if (response.status === 400) { setFeedback(messages.hexadecimalColorHint); return; }
      if (!response.ok) { setFeedback(messages.sharedStageColorSaveError); return; }
      const payload = await response.json() as { stageDefinition: StageDefinition };
      if (draft.colorSelected) rememberRecentCustomColor(userId, draft.color);
      initialDraftSnapshot.current = initialDraftSnapshot.current ? {
        ...initialDraftSnapshot.current, color: payload.stageDefinition.color, colorSelected: false
      } : null;
      setDefinitions((current) => current.map((item) => item.id === payload.stageDefinition.id
        ? payload.stageDefinition : item));
      setDraft((current) => current?.kind === "stage" ? { ...current, color: payload.stageDefinition.color,
        colorSelected: false } : current);
      await load(false);
      setFeedback(messages.sharedStageColorSaved);
    } catch { setFeedback(messages.sharedStageColorSaveError); }
    finally { setBusy(false); }
  }

  const selectedStageDefinition = draft?.kind === "stage"
    ? definitions.find((item) => item.id === draft.definitionId) : undefined;
  const draftDiscipline = draft?.disciplineId
    ? hierarchy?.disciplines.find((item) => item.id === draft.disciplineId) : undefined;
  const stageCodeConflict = draft?.kind === "stage" && draft.code.trim()
    ? draftDiscipline?.stages.find((item) => item.id !== draft.id &&
      item.code.toLowerCase() === draft.code.trim().toLowerCase()) : undefined;
  const typedStageDefinition = draft?.kind === "stage"
    ? definitions.find((item) => item.code.toLowerCase() === draft.code.trim().toLowerCase()) : undefined;
  const stageCodeColorConflict = draft?.kind === "stage" && draft.definitionId === newDefinition &&
    !!typedStageDefinition && draft.color.toUpperCase() !== typedStageDefinition.color.toUpperCase();
  const stageCodeFeedback = stageCodeConflict
    ? messages.stageCodeAlreadyUsed(stageCodeConflict.code, stageCodeConflict.displayName)
    : stageCodeColorConflict && typedStageDefinition
      ? messages.stageDefinitionColorConflict(typedStageDefinition.code, typedStageDefinition.color) : "";
  const sharedStageColorChanged = !!selectedStageDefinition && draft?.kind === "stage" &&
    draft.color.toUpperCase() !== selectedStageDefinition.color.toUpperCase();

  function editRow(row: VisibleRow, editDates = false) {
    if (row.kind === "activity") {
      const rootActivity = hierarchy?.rootActivities?.find((item) => item.id === row.id);
      if (rootActivity) { startActivity(null, null, rootActivity, true, editDates); return; }
    }
    const discipline = hierarchy?.disciplines.find((item) => item.id === row.disciplineId);
    if (!discipline) return;
    if (row.kind === "discipline") startDiscipline(discipline);
    if (row.kind === "stage") {
      const stage = discipline.stages.find((item) => item.id === row.id);
      if (stage) startStage(discipline.id, stage, editDates);
    }
    if (row.kind === "activity") {
      const stage = discipline.stages.find((item) => item.id === row.stageId);
      const activity = stage?.activities.find((item) => item.id === row.id);
      if (stage && activity) startActivity(discipline.id, stage.id, activity, false, editDates);
    }
  }

  function editDatesFromGantt(row: VisibleRow, start: string, end: string,
    mode: "move" | "resize-start" | "resize-end") {
    if (!canEdit || !hierarchy) return;
    const proposal = { start, end };
    if (row.kind === "stage" && row.dateSource === "planned" && row.disciplineId) {
      const discipline = hierarchy.disciplines.find((item) => item.id === row.disciplineId);
      const stage = discipline?.stages.find((item) => item.id === row.id);
      if (stage?.plannedStart && stage.plannedEnd) startStage(discipline!.id, stage, true, proposal);
      return;
    }
    if (row.kind !== "activity") return;
    const root = hierarchy.rootActivities?.find((item) => item.id === row.id);
    if (root) {
      if (root.planningMode !== "working_days" || mode === "move") startActivity(null, null, root, true, true, proposal);
      return;
    }
    const discipline = hierarchy.disciplines.find((item) => item.id === row.disciplineId);
    const stage = discipline?.stages.find((item) => item.id === row.stageId);
    const activity = stage?.activities.find((item) => item.id === row.id);
    if (discipline && stage && activity && (activity.planningMode !== "working_days" || mode === "move"))
      startActivity(discipline.id, stage.id, activity, false, true, proposal);
  }

  function addChild(row: VisibleRow) {
    if (row.kind === "discipline") startStage(row.id);
    if (row.kind === "stage" && row.disciplineId) startActivity(row.disciplineId, row.id);
  }

  function addRootActivity() { startActivity(null, null, undefined, true); }

  function openHistory(row: VisibleRow) {
    if (row.kind !== "activity") return;
    rememberFocus();
    setDraft(null);
    setDateDraft(null);
    setFeedback("");
    setProductHistoryActivity({ id: row.id, name: row.label });
    setProductHistoryOpen(true);
  }

  const impactRows = useMemo(() => (impactData?.impacts ?? []).map((impact) => ({
    impact,
    activity: impact.disciplineId === null && impact.stageId === null
      ? hierarchy?.rootActivities?.find((item) => item.id === impact.activityId)
      : hierarchy?.disciplines.find((item) => item.id === impact.disciplineId)
        ?.stages.find((item) => item.id === impact.stageId)
        ?.activities.find((item) => item.id === impact.activityId)
  })), [impactData, hierarchy]);
  const dateChangingRows = impactRows.filter(({ impact }) => impact.impact === "date_change" &&
    (impact.proposedStartDate !== impact.currentStartDate || impact.proposedEndDate !== impact.currentEndDate));
  const versionOnlyRows = impactRows.filter(({ impact }) => impact.impact === "version_only" ||
    (impact.proposedStartDate === impact.currentStartDate && impact.proposedEndDate === impact.currentEndDate));
  const impactStale = impactRows.some(({ impact, activity }) =>
    !activity || activity.planningMode !== "working_days" ||
    activity.version !== impact.activityVersion ||
    activity.plannedStart !== impact.currentStartDate ||
    activity.plannedEnd !== impact.currentEndDate ||
    activity.workingDayDuration !== impact.workingDays ||
    activity.planningCalendarVersion !== impact.savedCalendarVersion ||
    impact.currentCalendarVersion !== impactData?.calendarVersion);
  const visibleImpacts = useMemo(() => impactState === "ready" && !impactStale
    ? impactRows.map(({ impact }) => impact) : [], [impactRows, impactStale, impactState]);
  const actualDateChangeCount = visibleImpacts.filter((impact) =>
    impact.proposedStartDate !== impact.currentStartDate || impact.proposedEndDate !== impact.currentEndDate).length;
  const unverifiedCoverageYears = [...new Set(visibleImpacts.flatMap((impact) =>
    impact.optionalDaysVerified ? [] : impact.unverifiedOptionalYears))].sort((left, right) => left - right);
  const selectableImpacts = visibleImpacts.filter((impact) => impact.impact === "date_change" &&
    (impact.proposedStartDate !== impact.currentStartDate || impact.proposedEndDate !== impact.currentEndDate));
  const selectedImpacts = selectableImpacts.filter((impact) => selectedImpactIds.has(impact.activityId));

  async function applyCalendarImpacts() {
    if (impactSubmitting.current || !canEdit || impactState !== "ready" || impactStale ||
        !impactData || selectedImpacts.length === 0 || !impactConfirmOpen) return;
    const reason = impactReason.trim();
    if (reason.length < 10 || reason.length > 2000 ||
        Array.from(reason).some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) {
      setImpactFeedback(messages.calendarImpactReasonRequired);
      setImpactConfirmOpen(false);
      return;
    }
    impactSubmitting.current = true;
    setImpactBusy(true);
    setImpactFeedback("");
    try {
      const result = await authenticatedFetch(`${base}/calendar-impact/apply`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ calendarVersion: impactData.calendarVersion, reason,
          selections: selectedImpacts.map((impact) => ({ activityId: impact.activityId,
            version: impact.activityVersion })) })
      });
      if (result.status === 401 || result.status === 403) {
        setImpactFeedback(messages.accessDenied);
        onAccessLost();
        return;
      }
      if (result.status === 409) {
        setImpactFeedback(messages.calendarImpactApplyStale);
        setImpactData(null);
        setImpactState("idle");
        setSelectedImpactIds(new Set());
        return;
      }
      if (result.status === 400) { setImpactFeedback(messages.calendarImpactApplyInvalid); return; }
      if (!result.ok) { setImpactFeedback(messages.calendarImpactApplyError); return; }
      const payload = await result.json() as { changedCount?: number };
      if (payload.changedCount !== selectedImpacts.length) throw new Error("Invalid reschedule result.");
      setImpactOpen(false);
      setSelectedImpactIds(new Set());
      setImpactReason("");
      setFeedback(messages.calendarImpactApplySuccess(payload.changedCount));
      await load(false);
      queueMicrotask(() => (impactTriggerRef.current?.isConnected
        ? impactTriggerRef.current : document.querySelector<HTMLElement>(".schedule-breadcrumb"))?.focus());
    } catch { setImpactFeedback(messages.calendarImpactApplyError); }
    finally {
      impactSubmitting.current = false;
      setImpactBusy(false);
      setImpactConfirmOpen(false);
    }
  }

  return (
    <section className="schedule-editor" aria-labelledby="schedule-title">
      <header className="schedule-titlebar">
        <button type="button" className="schedule-breadcrumb contextual-back" aria-label={backLabel} onClick={() => {
          if (canLeavePage()) onBack();
        }}>
          <span aria-hidden="true">‹</span> {backLabel === messages.backToProducts ? messages.products : backLabel}
        </button>
        <h2 id="schedule-title">{product.name}</h2>
        <span className="product-card__status">{messages.productStatus[product.status ?? (product.active ? "vigente" : "arquivado")]}</span>
      </header>
      {product.status === "em_estudo" && <p className="product-study-notice" role="status">{messages.productStudyNotice}</p>}
      {product.status === "arquivado" && <p className="product-study-notice" role="status">{messages.productArchivedNotice}</p>}
      {state === "loading" && <p role="status">{messages.scheduleLoading}</p>}
      {state === "notFound" && <p role="alert">{messages.scheduleNotFound}</p>}
      {state === "error" && <div role="alert"><p>{messages.scheduleLoadError}</p><button type="button" onClick={() => void load()}>{messages.retry}</button></div>}
      {state === "ready" && hierarchy && (
        <>
          {impactState === "loading" && <p className="calendar-impact-status" role="status">{messages.calendarImpactLoading}</p>}
          {impactState === "error" && <div className="calendar-impact-notice" role="alert">
            <span>{messages.calendarImpactError}</span>
            <button type="button" onClick={() => void refreshImpacts()}>{messages.retry}</button>
          </div>}
          {impactState === "ready" && impactStale && <div className="calendar-impact-notice" role="alert">
            <span>{messages.calendarImpactStale}</span>
            <button type="button" onClick={() => void load(false)}>{messages.refreshHierarchy}</button>
          </div>}
          {unverifiedCoverageYears.length > 0 && <div className="calendar-impact-notice calendar-impact-warning" role="status">
            <span>{messages.calendarImpactCoverageWarning(unverifiedCoverageYears.join(", "))}</span>
          </div>}
          {actualDateChangeCount > 0 && <div className="calendar-impact-notice" aria-live="polite">
            <span>{messages.calendarImpactNotice(actualDateChangeCount)}</span>
            <button type="button" onClick={(event) => {
              impactTriggerRef.current = event.currentTarget;
              setImpactOpen(true);
            }}>{messages.reviewCalendarImpacts}</button>
          </div>}
          {feedback && !draft && <div role="alert" className="feedback"><p>{feedback}</p>
            {feedback === messages.scheduleSavedRefreshError && <button type="button"
              onClick={() => void retrySavedHierarchyRefresh()}>{messages.refreshHierarchy}</button>}
          </div>}
          {hierarchy.disciplines.length === 0 && (hierarchy.rootActivities?.length ?? 0) === 0 &&
            <p>{messages.noDisciplines}</p>}
          <ScheduleWorkspace key={`${workspace.id}:${product.id}`} workspaceId={workspace.id} userId={userId}
            revealProductGeneration={productRevealGeneration}
            product={product} tree={hierarchy} targets={targets}
            calendarImpacts={impactOpen ? visibleImpacts : undefined}
            openDisciplines={openDisciplines ?? new Set()} openStages={openStages ?? new Set()}
            canEdit={canEdit} onToggle={(row) => {
              if (row.kind === "discipline" || row.kind === "stage") toggle(row.id, row.kind);
            }} onEdit={editRow} onOpenDateEditor={(row) => editRow(row, true)} onEditDates={editDatesFromGantt} onAdd={addChild} onAddDiscipline={() => startDiscipline()}
            onAddRootActivity={addRootActivity}
            onMoveActivity={moveActivity}
            onMoveHierarchyItem={moveActivity}
            onRefresh={async () => {
              if (!closeDraft()) return;
              const refreshed = await load(false);
              if (!refreshed) setFeedback(messages.scheduleRefreshError);
              if (refreshed && impactOpen) await refreshImpacts();
              await onSummaryRefresh?.();
              return refreshed;
            }} onHistory={openHistory}
            onProductHistory={() => { setProductHistoryActivity(null); setProductHistoryOpen(true); }}
            onRescheduleHistory={() => setRescheduleHistoryOpen(true)}
            onCreateTarget={createTarget} onUpdateTarget={updateTarget} onDeleteTarget={deleteTarget}
            onAccessLost={onAccessLost} />
        </>
      )}
      {impactOpen && state === "ready" && <aside ref={impactPanelRef} className="calendar-impact-panel"
        role="dialog" aria-labelledby="calendar-impact-title">
        <header className="calendar-impact-panel__header">
          <h3 id="calendar-impact-title">{messages.calendarImpactTitle}</h3>
          <button type="button" disabled={impactBusy} onClick={() => {
            setImpactOpen(false);
            queueMicrotask(() => impactTriggerRef.current?.focus());
          }}>{messages.calendarImpactLater}</button>
        </header>
        <div className="calendar-impact-panel__context">
          <p>{messages.calendarImpactReadOnly}</p>
          {impactFeedback && <p role="alert" className="calendar-impact-warning">{impactFeedback}</p>}
          {impactState === "loading" && <p role="status">{messages.calendarImpactLoading}</p>}
          {impactState === "error" && <p role="alert">{messages.calendarImpactError}</p>}
          {impactState === "ready" && impactStale && <p role="alert">{messages.calendarImpactStale}</p>}
          {impactState === "ready" && !impactStale &&
            <p className="calendar-impact-panel__version">{messages.calendarImpactSnapshot(impactData?.calendarVersion ?? 0)}</p>}
        </div>
        {impactState === "ready" && !impactStale && <div className="calendar-impact-list-region"
          role="region" aria-label={messages.calendarImpactDateChangesHeading} tabIndex={0}>
          {canEdit && selectableImpacts.length > 0 && <div className="calendar-impact-selection">
            <label className="calendar-impact-selection__label">
              <input type="checkbox" checked={selectedImpacts.length === selectableImpacts.length}
                ref={(input) => {
                  if (input) input.indeterminate = selectedImpacts.length > 0 && selectedImpacts.length < selectableImpacts.length;
                }}
              disabled={impactBusy} onChange={(event) => setSelectedImpactIds(event.target.checked
                  ? new Set(selectableImpacts.map((impact) => impact.activityId)) : new Set())} />
              <span>{messages.calendarImpactSelectAll}</span>
            </label>
            <span className="calendar-impact-selection__count" aria-live="polite">
              {messages.calendarImpactSelectionCount(selectedImpacts.length, selectableImpacts.length)}
            </span>
          </div>}
          <ol className="calendar-impact-list" aria-label={messages.calendarImpactDateChangesHeading}>
            {dateChangingRows.map(({ impact, activity }) => {
              const difference = dayNumber(impact.proposedEndDate) - dayNumber(impact.currentEndDate);
              return <li key={impact.activityId}>
                <h4>{canEdit && impact.impact === "date_change" &&
                  (impact.proposedStartDate !== impact.currentStartDate ||
                    impact.proposedEndDate !== impact.currentEndDate) ? <label className="calendar-impact-activity">
                  <input type="checkbox" checked={selectedImpactIds.has(impact.activityId)} disabled={impactBusy}
                    onChange={(event) => setSelectedImpactIds((previous) => {
                      const next = new Set(previous);
                      if (event.target.checked) next.add(impact.activityId); else next.delete(impact.activityId);
                      return next;
                    })} />
                  <span className="calendar-impact-activity__name">{activity?.name ?? messages.scheduleNotFound}</span>
                </label> : <span className="calendar-impact-activity__name">
                  {activity?.name ?? messages.scheduleNotFound}
                </span>}</h4>
                <span className="calendar-impact-kind">{messages.calendarImpactDateChange}</span>
                <CalendarImpactDates impact={impact} />
                <div className="calendar-impact-meta">
                  <p>{messages.calendarImpactDifference(difference)}</p>
                  <p>{messages.calendarImpactVersions(impact.savedCalendarVersion, impact.currentCalendarVersion)}</p>
                </div>
                {!impact.optionalDaysVerified && <p className="calendar-impact-warning" role="status">
                  {messages.calendarImpactCoverageWarning(impact.unverifiedOptionalYears.join(", "))}
                </p>}
              </li>;
            })}
          </ol>
          {versionOnlyRows.length > 0 && <details className="calendar-impact-version-only">
            <summary>{messages.calendarImpactVersionOnlyCount(versionOnlyRows.length)}</summary>
            <ol className="calendar-impact-version-only__list">
              {versionOnlyRows.map(({ impact, activity }) => <li key={impact.activityId}>
                <h4 className="calendar-impact-activity__name">{activity?.name ?? messages.scheduleNotFound}</h4>
                <p className="calendar-impact-kind">{messages.calendarImpactVersionOnly}</p>
                <CalendarImpactDates impact={impact} />
                <div className="calendar-impact-meta">
                  <p>{messages.calendarImpactVersions(impact.savedCalendarVersion, impact.currentCalendarVersion)}</p>
                </div>
                {!impact.optionalDaysVerified && <p className="calendar-impact-warning" role="status">
                  {messages.calendarImpactCoverageWarning(impact.unverifiedOptionalYears.join(", "))}
                </p>}
              </li>)}
            </ol>
          </details>}
        </div>}
        <footer className="calendar-impact-panel__footer">
          {impactState === "ready" && !impactStale && canEdit && selectableImpacts.length > 0 &&
            <div className="calendar-impact-apply">
              <label htmlFor="calendar-impact-reason">{messages.calendarImpactReason}</label>
              <textarea id="calendar-impact-reason" value={impactReason} maxLength={2000} rows={3}
                disabled={impactBusy} onChange={(event) => setImpactReason(event.target.value)} />
              <p>{messages.calendarImpactReversalHistoryHint}</p>
              <button type="button" disabled={impactBusy || selectedImpacts.length === 0 ||
                impactReason.trim().length < 10} onClick={() => {
                  setImpactFeedback("");
                  setImpactConfirmOpen(true);
                }}>{messages.calendarImpactApply}</button>
            </div>}
          <button type="button" onClick={() => void (impactStale ? load(false) : refreshImpacts())}
            disabled={impactState === "loading" || impactBusy}>{messages.calendarImpactRefresh}</button>
        </footer>
      </aside>}
      {impactConfirmOpen && impactOpen && <div className="calendar-impact-confirm-backdrop">
        <div ref={impactConfirmRef} role="alertdialog" aria-modal="true" aria-labelledby="calendar-impact-confirm-title"
          aria-describedby="calendar-impact-confirm-description" className="calendar-impact-confirm">
          <h3 id="calendar-impact-confirm-title">{messages.calendarImpactConfirmTitle}</h3>
          <p id="calendar-impact-confirm-description">{messages.calendarImpactConfirmDescription(selectedImpacts.length)}</p>
          <div className="calendar-impact-confirm__actions">
            <button type="button" disabled={impactBusy} onClick={() => {
              setImpactConfirmOpen(false);
              queueMicrotask(() => impactPanelRef.current?.querySelector<HTMLElement>("#calendar-impact-reason")?.focus());
            }}>{messages.cancel}</button>
            <button type="button" disabled={impactBusy} onClick={() => void applyCalendarImpacts()}>
              {impactBusy ? messages.calendarImpactApplying : messages.calendarImpactConfirm}
            </button>
          </div>
        </div>
      </div>}
      {productHistoryOpen && state === "ready" && <ProductChangeHistoryDialog
        key={productHistoryActivity?.id ?? "product"} base={base} activity={productHistoryActivity ?? undefined}
        onAccessLost={onAccessLost} onClose={() => {
          setProductHistoryOpen(false);
          setProductHistoryActivity(null);
        }} />}
      {rescheduleHistoryOpen && state === "ready" && <CalendarRescheduleHistoryDialog base={base} hierarchy={hierarchy}
        canEdit={canEdit} onClose={() => setRescheduleHistoryOpen(false)} onAccessLost={onAccessLost}
        onReversed={async () => { await load(false); await refreshImpacts(); }} />}
      {draft && canEdit && <ChangeHistoryDialog title={dateDraft ? messages.editScheduleDates : draft.id
        ? (draft.kind === "discipline" ? messages.editDiscipline : draft.kind === "stage" ? messages.editStage : messages.editActivity)
        : messages.newItem} closeLabel={messages.closeForm} onClose={() => closeDraft(true)}
        busy={busy || dateReviewUncertain} dismissOnBackdrop={false} className={dateDraft ? "schedule-date-drawer" : "schedule-metadata-modal"}
        hasUnsavedChanges={() => !sameDraftValue(draft, initialDraftSnapshot.current) ||
          !sameDraftValue(dateDraft, initialDateDraftSnapshot.current)}
        footer={dateReview ? null : (requestClose) => <div className="settings-form-dialog__actions">
          <button type="submit" form="schedule-entity-form" disabled={busy}>{dateDraft
            ? (dateDraft.kind === "stage" ? messages.saveStageDates : messages.saveActivityDates)
            : draft.kind === "activity" && draft.id ? messages.saveActivityDetails : messages.save}</button>
          <button type="button" onClick={requestClose} disabled={busy || dateReviewUncertain}>{messages.cancel}</button>
        </div>}>
        {dateDraft && <p className="schedule-date-context"><strong>{draft.kind === "stage" ? draft.displayName : draft.name}</strong>
          <span>{[product.name, draftDiscipline?.name, draft.kind === "activity"
            ? draftDiscipline?.stages.find((stage) => stage.id === draft.stageId)?.displayName : null].filter(Boolean).join(" / ")}</span></p>}
        {!dateDraft && <form id="schedule-entity-form" className="hierarchy-form" onSubmit={(event) => void save(event)}>
        {draft.kind === "discipline" && <>
          <label htmlFor="hierarchy-name">{messages.disciplineName}</label>
          <input id="hierarchy-name" required maxLength={200} value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          <label htmlFor="hierarchy-code">{messages.disciplineCode}</label>
          <input id="hierarchy-code" required maxLength={24} value={draft.shortCode}
            onChange={(event) => setDraft({ ...draft, shortCode: event.target.value })} />
          <ColorField id="hierarchy-color" label={messages.color} value={draft.color} userId={userId}
            onChange={(color) => setDraft({ ...draft, color, colorSelected: true })} />
          <label htmlFor="hierarchy-description">{messages.productDescription}</label>
          <textarea id="hierarchy-description" maxLength={2000} value={draft.description}
            onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
        </>}
        {draft.kind === "stage" && <>
          <label htmlFor="stage-definition">{messages.stageDefinition}</label>
          <select id="stage-definition" value={draft.definitionId} aria-invalid={!!stageCodeConflict}
            aria-describedby={stageCodeFeedback ? "stage-code-feedback" : undefined}
            onChange={(event) => changeDefinition(event.target.value)}>
            <option value={newDefinition}>{messages.newStageCode}</option>
            {definitions.map((definition) => {
              const usedStage = !draft.id ? draftDiscipline?.stages.find((item) =>
                item.code.toLowerCase() === definition.code.toLowerCase()) : undefined;
              return <option key={definition.id} value={definition.id} disabled={!!usedStage}>
                {usedStage ? messages.stageDefinitionUsedInDiscipline(definition.code, usedStage.displayName) : definition.code}
              </option>;
            })}
          </select>
          {draft.definitionId === newDefinition && <>
            <label htmlFor="stage-code">{messages.stageCode}</label>
            <input id="stage-code" required maxLength={24} value={draft.code}
              aria-invalid={!!stageCodeConflict || stageCodeColorConflict}
              aria-describedby={stageCodeFeedback ? "stage-code-feedback" : undefined}
              onChange={(event) => { setFeedback(""); setDraft({ ...draft, code: event.target.value }); }} />
            <ColorField id="stage-color" label={messages.color} value={draft.color} userId={userId}
              onChange={(color) => setDraft({ ...draft, color, colorSelected: true })} />
          </>}
          {draft.definitionId !== newDefinition && <>
            <ColorField id="shared-stage-color" label={messages.color} value={draft.color} userId={userId}
              onChange={(color) => setDraft({ ...draft, color, colorSelected: true })} />
            <p>{messages.sharedStageColor(draft.code)}</p>
            {sharedStageColorChanged && <div className="schedule-toolbar">
              <button type="button" onClick={() => void saveSharedStageColor()} disabled={busy}>
                {messages.saveSharedStageColor}
              </button>
            </div>}
          </>}
          <label htmlFor="stage-name">{messages.stageName}</label>
          <input id="stage-name" required maxLength={200} value={draft.displayName}
            onChange={(event) => setDraft({ ...draft, displayName: event.target.value })} />
          {!draft.id && <fieldset className="stage-date-planning">
            <legend>{messages.stageDatePlanning}</legend>
            <p>{messages.stageDatePlanningHint}</p>
            <label htmlFor="stage-planned-start">{messages.plannedStart}</label>
            <DatePickerField id="stage-planned-start" portalWithinDialog label={messages.plannedStart} value={draft.plannedStart}
              onChange={(plannedStart) => setDraft({ ...draft, plannedStart })} />
            <label htmlFor="stage-planned-end">{messages.plannedEnd}</label>
            <DatePickerField id="stage-planned-end" portalWithinDialog label={messages.plannedEnd} value={draft.plannedEnd}
              onChange={(plannedEnd) => setDraft({ ...draft, plannedEnd })} />
            {(draft.plannedStart.trim() || draft.plannedEnd.trim()) && <>
              <label htmlFor="stage-date-reason">{messages.dateChangeReason}</label>
              <textarea id="stage-date-reason" required minLength={10} maxLength={2000}
                value={draft.dateReason} onChange={(event) => setDraft({ ...draft, dateReason: event.target.value })} />
            </>}
          </fieldset>}
          {stageCodeFeedback && <p id="stage-code-feedback" role="alert" className="feedback">{stageCodeFeedback}</p>}
        </>}
        {draft.kind === "activity" && <>
          <label htmlFor="activity-name">{messages.activityName}</label>
          <input id="activity-name" required maxLength={300} value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          <label htmlFor="activity-type">{messages.activityType}</label>
          <input id="activity-type" maxLength={80} value={draft.activityType}
            onChange={(event) => setDraft({ ...draft, activityType: event.target.value })} />
          {(draft.id || draft.rootActivity) && <div className="activity-color-field">
            <ColorField id="activity-color" label={messages.activityColorSelection}
              value={draft.colorOverride ?? draft.stageColor} userId={userId}
              inheritance={draft.colorOverride === null
                ? draft.rootActivity ? messages.defaultActivityColor(draft.stageColor)
                  : messages.inheritedStageColor(draft.stageColor)
                : messages.overriddenActivityColor(draft.colorOverride)}
              onChange={(colorOverride) => setDraft({ ...draft, colorOverride, colorSelected: true })} />
            <div className="activity-color-field__status">
              {draft.colorOverride !== null && <button type="button" className="activity-color-field__restore"
                onClick={() => setDraft({ ...draft, colorOverride: null, colorSelected: false })}>
                {draft.rootActivity ? messages.restoreDefaultActivityColor : messages.restoreStageColor}
              </button>}
            </div>
          </div>}
          {draft.id ? <p>{messages.existingDates}: {messages.dateRange(draft.plannedStart, draft.plannedEnd)}</p>
            : <>
              <label htmlFor="activity-planning-mode">{messages.activityPlanningMode}</label>
              <select id="activity-planning-mode" value={draft.planningMode} onChange={(event) => {
                clearWorkingPreview();
                setDraft({ ...draft, planningMode: event.target.value as Draft["planningMode"] });
              }}>
                <option value="manual">{messages.manualPlanning}</option>
                <option value="working_days">{messages.workingDaysPlanning}</option>
              </select>
              <label htmlFor="activity-start">{messages.plannedStart}</label>
              <DatePickerField id="activity-start" portalWithinDialog label={messages.plannedStart} value={draft.plannedStart}
                onChange={(plannedStart) => { clearWorkingPreview(); setDraft({ ...draft, plannedStart }); }} />
              {draft.planningMode === "manual" ? <>
                <label htmlFor="activity-end">{messages.plannedEnd}</label>
                <DatePickerField id="activity-end" portalWithinDialog label={messages.plannedEnd} value={draft.plannedEnd}
                  onChange={(plannedEnd) => setDraft({ ...draft, plannedEnd })} />
              </> : <>
                <label htmlFor="activity-working-days">{messages.workingDayDuration}</label>
                <input id="activity-working-days" type="number" min={1} max={27393} step={1}
                  value={draft.workingDays} onChange={(event) => {
                    clearWorkingPreview(); setDraft({ ...draft, workingDays: event.target.value });
                  }} />
                <button type="button" onClick={() => void calculateWorkingPreview(draft.plannedStart, draft.workingDays)}
                  disabled={previewLoading || busy}>{messages.calculateWorkingEnd}</button>
                <WorkingPreviewDetails preview={workingPreview} loading={previewLoading} />
              </>}
              {(draft.plannedStart.trim() || draft.plannedEnd.trim()) && <>
                <label htmlFor="activity-date-creation-reason">{messages.scheduleDateCreationReason}</label>
                <textarea id="activity-date-creation-reason" minLength={10} maxLength={2000} aria-required="true"
                  value={draft.dateReason} aria-describedby="activity-date-creation-reason-hint"
                  onChange={(event) => setDraft({ ...draft, dateReason: event.target.value })} />
                <small id="activity-date-creation-reason-hint">{messages.scheduleDateCreationReasonHint}</small>
              </>}
            </>}
          <label htmlFor="activity-notes">{messages.activityNotes}</label>
          <textarea id="activity-notes" maxLength={4000} value={draft.notes}
            onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
        </>}
      </form>}
      {draft?.kind === "stage" && draft.id && dateDraft?.kind === "stage" && canEdit && !dateReview && <form id="schedule-entity-form" ref={dateFormRef} className="schedule-date-form stage-date-form"
        onSubmit={(event) => void saveDates(event)}>
        <h4>{messages.stageDatePlanning}</h4>
        <p>{messages.stageDatePlanningHint}</p>
        <p>{messages.originalDates}: {messages.dateRange(formatCivilDate(dateDraft.originalStart),
          formatCivilDate(dateDraft.originalEnd))}</p>
        <div className="calendar-form-dates">
          <div>
            <label htmlFor="stage-date-start">{messages.plannedStart}</label>
            <DatePickerField id="stage-date-start" portalWithinDialog label={messages.plannedStart} value={dateDraft.plannedStart}
              onChange={(plannedStart) => setDateDraft({ ...dateDraft, plannedStart })} />
          </div>
          <div>
            <label htmlFor="stage-date-end">{messages.plannedEnd}</label>
            <DatePickerField id="stage-date-end" portalWithinDialog label={messages.plannedEnd} value={dateDraft.plannedEnd}
              onChange={(plannedEnd) => setDateDraft({ ...dateDraft, plannedEnd })} />
          </div>
        </div>
        <label htmlFor="stage-date-reason-edit">{messages.dateChangeReason}</label>
        <textarea id="stage-date-reason-edit" maxLength={2000} value={dateDraft.reason}
          onChange={(event) => setDateDraft({ ...dateDraft, reason: event.target.value })} />
      </form>}
      {draft?.kind === "activity" && draft.id && dateDraft?.kind === "activity" && canEdit && !dateReview && <form id="schedule-entity-form" ref={dateFormRef} className="schedule-date-form"
        onSubmit={(event) => void saveDates(event)}>
        <h4>{messages.proposedDates}</h4>
        <p>{messages.originalDates}: {messages.dateRange(dateDraft.originalStart, dateDraft.originalEnd)}</p>
        <p>{messages.dateChangesLater}</p>
        <label htmlFor="date-planning-mode">{messages.activityPlanningMode}</label>
        <select id="date-planning-mode" value={dateDraft.planningMode} onChange={(event) => {
          clearWorkingPreview();
          setDateDraft({ ...dateDraft, planningMode: event.target.value as ActivityDateDraft["planningMode"] });
        }}>
          <option value="manual">{messages.manualPlanning}</option>
          <option value="working_days">{messages.workingDaysPlanning}</option>
        </select>
        <div className="calendar-form-dates">
          <div>
            <label htmlFor="date-start">{messages.plannedStart}</label>
            <DatePickerField id="date-start" portalWithinDialog label={messages.plannedStart} value={dateDraft.plannedStart}
              onChange={(plannedStart) => { clearWorkingPreview(); setDateDraft({ ...dateDraft, plannedStart }); }} />
          </div>
          {dateDraft.planningMode === "manual" && <div>
            <label htmlFor="date-end">{messages.plannedEnd}</label>
            <DatePickerField id="date-end" portalWithinDialog label={messages.plannedEnd} value={dateDraft.plannedEnd}
              onChange={(plannedEnd) => setDateDraft({ ...dateDraft, plannedEnd })} />
          </div>}
        </div>
        {dateDraft.planningMode === "working_days" && <>
          <label htmlFor="date-working-days">{messages.workingDayDuration}</label>
          <input id="date-working-days" type="number" min={1} max={27393} step={1}
            value={dateDraft.workingDays} onChange={(event) => {
              clearWorkingPreview(); setDateDraft({ ...dateDraft, workingDays: event.target.value });
            }} />
          <button type="button" onClick={() => void calculateWorkingPreview(dateDraft.plannedStart, dateDraft.workingDays)}
            disabled={previewLoading || busy}>{messages.calculateWorkingEnd}</button>
          <WorkingPreviewDetails preview={workingPreview} loading={previewLoading} />
        </>}
        <label htmlFor="date-reason">{messages.dateChangeReason}</label>
        <textarea id="date-reason" maxLength={2000} value={dateDraft.reason}
          onChange={(event) => setDateDraft({ ...dateDraft, reason: event.target.value })} />
      </form>}
      {dateReview && dateDraft && <DependencyReviewPanel review={dateReview} label={dependencyLabel}
        reason={dateDraft.reason} onReasonChange={(reason) => setDateDraft((previous) => previous
          ? { ...previous, reason } : previous)} onConfirm={() => void confirmDateReview()}
        onBack={() => {
          if (dateReviewUncertain) return;
          returnToDateDraft.current = true;
          setDateReview(null);
          setFeedback("");
        }} busy={busy} uncertain={dateReviewUncertain}
        title={messages.dependencyManagement.scheduleDatePreview}
        confirmLabel={messages.confirmScheduleDateChange} backLabel={messages.scheduleDateReviewBack} />}
      {feedback && <div role="alert" className="feedback"><p>{feedback}</p>
        {feedback === messages.scheduleConflict && <button type="button" onClick={() => {
          if (closeDraft()) void load(false);
        }}>{messages.refreshHierarchy}</button>}
      </div>}
      </ChangeHistoryDialog>}
    </section>
  );
}
