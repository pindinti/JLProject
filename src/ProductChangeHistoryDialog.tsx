import { useCallback, useEffect, useRef, useState } from "react";
import { authenticatedFetch } from "./auth";
import { formatCivilDate } from "./civil-date";
import { ChangeHistoryDialog } from "./ChangeHistoryDialog";
import { messages } from "./locales/pt-BR";

type ProductHistoryEventType = "product_created" | "schedule_imported" | "activity_dates_changed" |
  "stage_dates_changed" | "business_target_date_changed" | "calendar_rescheduled" | "calendar_reschedule_reversed" |
  "schedule_hierarchy_deleted" | "hierarchy_moved" | "living_schedule_operation";
interface ProductHistoryItem {
  kind: string; id: string; name: string | null;
  hierarchy?: { scope?: string; discipline?: string | null; stage?: string | null };
}
interface ProductHistoryDetail {
  id: string; source: "specialized" | "living_schedule"; eventType: string;
  item: ProductHistoryItem | null; justification?: string | null;
  before?: Record<string, unknown> | null; after?: Record<string, unknown> | null;
  affectedItems?: Record<string, unknown>[]; entityType?: string; entityId?: string;
  changeType?: string; parentBefore?: Record<string, unknown>; parentAfter?: Record<string, unknown>;
}
interface ProductHistoryEvent {
  id: string; occurredAt: string; actorId: string; actorName: string | null; eventType: ProductHistoryEventType;
  item: ProductHistoryItem | null; justification: string | null;
  before: Record<string, unknown> | null; after: Record<string, unknown> | null;
  affectedItems: Record<string, unknown>[];
  operationId?: string; operationType?: string | null; reversalOfOperationId?: string | null;
  sourceEventTypes?: ProductHistoryEventType[]; details?: ProductHistoryDetail[];
}
interface ProductHistoryPage { events: ProductHistoryEvent[]; nextCursor: string | null }
interface ActivityChange {
  activityId: string; plannedStart?: string | null; plannedEnd?: string | null;
  workingDays?: number | null; calendarVersion?: number | null;
}

const pageSize = 25;
const historyTime = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit"
});
const eventTypes: ProductHistoryEventType[] = ["product_created", "schedule_imported", "activity_dates_changed",
  "stage_dates_changed", "business_target_date_changed", "calendar_rescheduled", "calendar_reschedule_reversed",
  "schedule_hierarchy_deleted", "hierarchy_moved", "living_schedule_operation"];
const eventLabels: Record<ProductHistoryEventType, string> = {
  product_created: messages.productHistoryTypeProductCreated,
  schedule_imported: messages.productHistoryTypeImport,
  activity_dates_changed: messages.productHistoryTypeActivityDates,
  stage_dates_changed: messages.productHistoryTypeStageDates,
  business_target_date_changed: messages.productHistoryTypeTargetDate,
  calendar_rescheduled: messages.productHistoryTypeCalendarReschedule,
  calendar_reschedule_reversed: messages.productHistoryTypeCalendarReversal,
  schedule_hierarchy_deleted: messages.productHistoryTypeDeletion,
  hierarchy_moved: messages.productHistoryTypeMovement,
  living_schedule_operation: messages.productHistoryTypeOperation
};
const detailLabels: Record<string, string> = {
  plannedStart: messages.productHistoryStart,
  planned_start: messages.productHistoryStart,
  plannedEnd: messages.productHistoryEnd,
  planned_end: messages.productHistoryEnd,
  targetDate: messages.productHistoryTargetDate,
  target_date: messages.productHistoryTargetDate,
  sourceReferenceCount: messages.productHistorySourceReferences,
  affectedCount: messages.productHistoryAffectedCount,
  targetKind: messages.productHistoryItemType,
  workingDays: messages.productHistoryWorkingDays,
  calendarVersion: messages.productHistoryCalendarVersion,
  planning_calendar_version: messages.productHistoryCalendarVersion,
  working_day_duration: messages.productHistoryWorkingDays,
  planning_mode: messages.productHistoryPlanningMode,
  name: messages.productHistoryFieldName,
  description: messages.productHistoryFieldDescription,
  short_code: messages.productHistoryFieldShortCode,
  code: messages.productHistoryFieldCode,
  display_name: messages.productHistoryFieldName,
  display_order: messages.productHistoryFieldOrder,
  color: messages.productHistoryFieldColor,
  color_override: messages.productHistoryFieldColor,
  activity_type: messages.productHistoryFieldActivityType,
  notes: messages.productHistoryFieldNotes,
  active: messages.productHistoryFieldActive,
  planning_classification: messages.productHistoryFieldPlanningClassification,
  is_active: messages.productHistoryFieldActive,
};

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

const uuidValue = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function recordedName(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 && !uuidValue.test(value.trim())
    ? value.trim() : null;
}

function isEvent(value: unknown): value is ProductHistoryEvent {
  const item = record(value);
  const detailItem = item && record(item.item);
  const hierarchy = detailItem?.hierarchy === undefined ? null : record(detailItem.hierarchy);
  const detailRows = item && Array.isArray(item.details) ? item.details : undefined;
  const validDetails = (detailRows: unknown[]): boolean => detailRows.every((entry) => {
    const detail = record(entry);
    const detailItem = detail?.item === null || detail?.item === undefined ? null : record(detail.item);
    return !!detail && typeof detail.id === "string" &&
      (detail.source === "specialized" || detail.source === "living_schedule") &&
      typeof detail.eventType === "string" &&
      (detail.justification === undefined || detail.justification === null || typeof detail.justification === "string") &&
      (detail.before === undefined || detail.before === null || !!record(detail.before)) &&
      (detail.after === undefined || detail.after === null || !!record(detail.after)) &&
      (detail.affectedItems === undefined || (Array.isArray(detail.affectedItems) &&
        detail.affectedItems.every((affected) => !!record(affected)))) &&
      (detail.item === undefined || detail.item === null || (!!detailItem &&
        typeof detailItem.kind === "string" && typeof detailItem.id === "string" &&
        (detailItem.name === null || detailItem.name === undefined || typeof detailItem.name === "string")));
  });
  return !!item && typeof item.id === "string" && typeof item.occurredAt === "string" &&
    !Number.isNaN(Date.parse(item.occurredAt)) &&
    typeof item.actorId === "string" &&
    (item.actorName === null || typeof item.actorName === "string") &&
    eventTypes.includes(item.eventType as ProductHistoryEventType) &&
    (item.item === null || (!!detailItem && typeof detailItem.kind === "string" &&
      typeof detailItem.id === "string" && (detailItem.name === null || typeof detailItem.name === "string") &&
      (detailItem.hierarchy === undefined || !!hierarchy))) &&
    (item.justification === null || typeof item.justification === "string") &&
    (item.before === null || !!record(item.before)) && (item.after === null || !!record(item.after)) &&
    Array.isArray(item.affectedItems) && item.affectedItems.every((entry) => !!record(entry)) &&
    (item.operationId === undefined || typeof item.operationId === "string") &&
    (item.operationType === undefined || item.operationType === null || typeof item.operationType === "string") &&
    (item.reversalOfOperationId === undefined || item.reversalOfOperationId === null ||
      typeof item.reversalOfOperationId === "string") &&
    (item.sourceEventTypes === undefined || (Array.isArray(item.sourceEventTypes) &&
      item.sourceEventTypes.every((type) => eventTypes.includes(type as ProductHistoryEventType)))) &&
    (detailRows === undefined || validDetails(detailRows));
}

function decodePage(value: unknown): ProductHistoryPage {
  const page = record(value);
  if (!page || !Array.isArray(page.events) || !page.events.every(isEvent) ||
      (page.nextCursor !== null && typeof page.nextCursor !== "string"))
    throw new Error("Invalid product change history page.");
  return { events: page.events, nextCursor: page.nextCursor as string | null };
}

function hierarchyLabel(item: ProductHistoryItem | Record<string, unknown> | null | undefined): string | null {
  const hierarchy = record(item?.hierarchy);
  if (hierarchy?.scope === "product_root") return messages.productHistoryProductRoot;
  const discipline = recordedName(hierarchy?.discipline);
  const stage = recordedName(hierarchy?.stage);
  const parts = [
    discipline ?? ("discipline" in (hierarchy ?? {}) ? messages.productHistoryEntityDiscipline : null),
    stage ?? ("stage" in (hierarchy ?? {}) ? messages.productHistoryEntityStage : null)
  ].filter((value): value is string => value !== null);
  return parts.length ? parts.join(" › ") : null;
}

function eventItemName(event: ProductHistoryEvent): string {
  const itemName = recordedName(event.item?.name);
  if (itemName) return itemName;
  if (event.eventType === "calendar_rescheduled") return messages.productHistoryBatchReschedule;
  if (event.eventType === "calendar_reschedule_reversed") return messages.productHistoryBatchReversal;
  if (event.eventType === "living_schedule_operation") {
    const titles = [...new Set((event.details ?? []).map(detailOperationTitle)
      .filter((title): title is string => title !== null))];
    if (titles.length === 1) return titles[0]!;
    const operationTitle = operationTypeLabels[event.operationType ?? ""];
    if (titles.length === 0 && operationTitle && operationTitle !== messages.productHistoryOperationMetadata)
      return operationTitle;
    return messages.productHistoryOperationScheduleChanges;
  }
  return eventLabels[event.eventType];
}

const operationTypeLabels: Record<string, string> = {
  product_created: messages.productHistoryTypeProductCreated,
  product_metadata_updated: messages.productHistoryOperationProductMetadata,
  product_archived: messages.productHistoryOperationProductArchived,
  product_status_changed: messages.productHistoryOperationProductStatus,
  schedule_imported: messages.productHistoryTypeImport,
  activity_created_with_dates: messages.productHistoryOperationActivityCreated,
  stage_created_with_dates: messages.productHistoryOperationStageCreated,
  schedule_entity_created: messages.productHistoryOperationEntityCreated,
  schedule_metadata_updated: messages.productHistoryOperationMetadata,
  schedule_dates_changed: messages.productHistoryOperationDates,
  activity_dates_changed: messages.productHistoryTypeActivityDates,
  stage_dates_changed: messages.productHistoryTypeStageDates,
  activity_working_plan_changed: messages.productHistoryOperationActivityPlan,
  business_target_created: messages.productHistoryOperationTargetCreated,
  business_target_updated: messages.productHistoryOperationTargetUpdated,
  business_target_date_changed: messages.productHistoryTypeTargetDate,
  business_target_deleted: messages.productHistoryOperationTargetDeleted,
  schedule_deleted: messages.productHistoryTypeDeletion,
  hierarchy_moved: messages.productHistoryTypeMovement,
  schedule_dependencies_confirmed: messages.dependencyManagement.historyOperation,
  calendar_rescheduled: messages.productHistoryTypeCalendarReschedule,
  calendar_reschedule_reversed: messages.productHistoryTypeCalendarReversal
};

function operationTypeLabel(operationType: string | null | undefined): string {
  return operationType ? operationTypeLabels[operationType] ?? messages.productHistoryTypeOperation
    : messages.productHistoryTypeOperation;
}

function detailOperationTitle(detail: ProductHistoryDetail): string | null {
  if (detail.source !== "living_schedule") return null;
  const before = record(detail.before);
  const after = record(detail.after);
  if (!before || !after) return null;
  const changedKeys = new Set([...Object.keys(before), ...Object.keys(after)]
    .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key])));
  if (!["name", "display_name"].some((key) => changedKeys.has(key))) return null;
  switch (detail.item?.kind) {
    case "product": return messages.productHistoryOperationRenameProduct;
    case "discipline": return messages.productHistoryOperationRenameDiscipline;
    case "stage": return messages.productHistoryOperationRenameStage;
    case "activity": return messages.productHistoryOperationRenameActivity;
    case "business_target": return messages.productHistoryOperationRenameTarget;
    default: return null;
  }
}

function entityDescription(kind: string | undefined): string {
  switch (kind) {
    case "product": return messages.productHistoryEntityProduct;
    case "discipline": return messages.productHistoryEntityDiscipline;
    case "stage": return messages.productHistoryEntityStage;
    case "activity": return messages.productHistoryEntityActivity;
    case "business_target": return messages.productHistoryEntityTarget;
    default: return messages.productHistoryEntityScheduleItem;
  }
}

function historicalDetailName(detail: ProductHistoryDetail): string {
  if (detail.changeType === "dependency_added") return messages.dependencyManagement.historyAdd;
  if (detail.changeType === "dependency_removed") return messages.dependencyManagement.historyRemove;
  const candidates = [detail.item?.name, detail.after?.["name"], detail.after?.["display_name"],
    detail.before?.["name"], detail.before?.["display_name"]];
  for (const candidate of candidates) {
    const name = recordedName(candidate);
    if (name) return name;
  }
  return entityDescription(detail.item?.kind);
}

function affectsActivity(event: ProductHistoryEvent, activityId: string): boolean {
  return (event.item?.kind === "activity" && event.item.id === activityId) ||
    event.affectedItems.some((item) => item.id === activityId);
}

function displayScalar(value: unknown, key: string): string | null {
  if (typeof value === "string") {
    if (uuidValue.test(value.trim())) return null;
    if (/^(plannedStart|plannedEnd|targetDate|planned_start|planned_end|target_date)$/.test(key) && /^\d{4}-\d{2}-\d{2}$/.test(value))
      return formatCivilDate(value);
    if (key === "targetKind" || key === "target_kind") return value === "activity" ? messages.productHistoryActivityKind :
      value === "stage" ? messages.productHistoryStageKind :
        value === "discipline" ? messages.productHistoryDisciplineKind :
          value === "business_target" ? messages.productHistoryTarget : value;
    if (key === "planning_mode") return value === "working_days" ? messages.productHistoryPlanningByWorkingDays :
      value === "manual" ? messages.productHistoryPlanningManual : value;
    if (key === "planning_classification") return value === "em_estudo"
      ? messages.productStatus.em_estudo : messages.productStatus.vigente;
    return value;
  }
  if (typeof value === "boolean" && (key === "active" || key === "is_active"))
    return value ? messages.productHistoryActive : messages.productHistoryInactive;
  if (typeof value === "number" && Number.isFinite(value)) return value.toLocaleString("pt-BR");
  return null;
}

function detailRows(details: Record<string, unknown> | null): [string, string][] {
  if (!details) return [];
  return Object.entries(details).flatMap(([key, rawValue]) => {
    const label = detailLabels[key];
    if (!label) return [];
    const isCivilDate = /^(plannedStart|plannedEnd|targetDate|planned_start|planned_end|target_date)$/.test(key);
    const value = rawValue === null ? isCivilDate ? messages.noDate : messages.productHistoryNoValue
      : displayScalar(rawValue, key);
    return value === null ? [] : [[label, value] as [string, string]];
  });
}

function recordedParentLabel(value: Record<string, unknown> | undefined): string | null {
  if (!value) return null;
  if (value.scope === "product_root") return messages.productHistoryProductRoot;
  if (value.scope === "product") return messages.productHistoryProduct;
  if (value.productId !== undefined) return messages.productHistoryProduct;
  if (value.disciplineId === null && value.stageId === null) return messages.productHistoryProductRoot;
  const hasLocation = ["discipline", "disciplineName", "stage", "stageName", "disciplineId", "stageId"]
    .some((key) => key in value);
  if (!hasLocation) return null;
  const labels: string[] = [];
  const discipline = [value.discipline, value.disciplineName]
    .map(recordedName).find((candidate) => candidate !== null);
  const stage = [value.stage, value.stageName]
    .map(recordedName).find((candidate) => candidate !== null);
  if (discipline) labels.push(discipline);
  else if (typeof value.disciplineId === "string" || typeof value.stageId === "string")
    labels.push(messages.productHistoryEntityDiscipline);
  if (stage) labels.push(stage);
  else if (typeof value.stageId === "string") labels.push(messages.productHistoryEntityStage);
  return labels.length ? labels.join(" · ") : messages.productHistoryLocationUnavailable;
}

const locationKeys = ["scope", "productId", "discipline", "disciplineName", "disciplineId",
  "stage", "stageName", "stageId"];
function sameRecordedLocation(before: Record<string, unknown>, after: Record<string, unknown>): boolean {
  const identityKeys = ["scope", "productId", "disciplineId", "stageId"];
  if (identityKeys.some((key) => key in before || key in after))
    return identityKeys.every((key) => JSON.stringify(before[key]) === JSON.stringify(after[key]));
  return locationKeys.every((key) => JSON.stringify(before[key]) === JSON.stringify(after[key]));
}

function GroupedOperationDetails({ details, operationTitle }: {
  details: ProductHistoryDetail[]; operationTitle: string;
}) {
  if (details.length === 0) return null;
  return <details className="product-history__details product-history__operation-details">
    <summary>{messages.productHistoryOperationDetails(details.length)}</summary>
    <ol className="product-history__operation-items">
      {details.map((detail) => {
        const detailTitle = detailOperationTitle(detail);
        const detailName = historicalDetailName(detail);
        const showDetailTitle = detailTitle !== null && detailTitle !== operationTitle;
        const beforeRows = detailRows(detail.before ?? null);
        const afterRows = detailRows(detail.after ?? null);
        const parentBefore = recordedParentLabel(detail.parentBefore);
        const parentAfter = recordedParentLabel(detail.parentAfter);
        const sameLocation = !!detail.parentBefore && !!detail.parentAfter &&
          sameRecordedLocation(detail.parentBefore, detail.parentAfter);
        const singleLocation = sameLocation ? parentBefore ?? parentAfter : null;
        const isCalendarEvent = detail.eventType === "calendar_rescheduled" ||
          detail.eventType === "calendar_reschedule_reversed";
        return <li key={`${detail.source}:${detail.id}`}>
          <strong>{showDetailTitle ? detailTitle : detailName}</strong>
          {showDetailTitle && <span className="product-history__operation-kind">{detailName}</span>}
          {detail.source === "specialized" && detail.eventType === "hierarchy_moved" &&
            <span className="product-history__operation-kind">{messages.productHistoryTypeMovement}</span>}
          {singleLocation && <span className="product-history__hierarchy">{singleLocation}</span>}
          {!sameLocation && parentBefore && parentAfter && <span className="product-history__hierarchy">
            <span>{messages.productHistoryPreviousParent}: {parentBefore}</span>
            <span>{messages.productHistoryNewParent}: {parentAfter}</span>
          </span>}
          {!sameLocation && (parentBefore || parentAfter) && (!parentBefore || !parentAfter) &&
            <span className="product-history__hierarchy">{messages.productHistoryLocation}: {parentBefore ?? parentAfter}</span>}
          {detail.source === "specialized" && detail.eventType === "hierarchy_moved" &&
            <MovementComparison event={{ before: detail.before ?? null, after: detail.after ?? null }} />}
          {detail.source === "specialized" && isCalendarEvent &&
            <ActivityDateComparison event={{ before: detail.before ?? null, after: detail.after ?? null,
              affectedItems: detail.affectedItems ?? [] }} />}
          {(beforeRows.length > 0 || afterRows.length > 0) && <div className="product-history__value-columns">
            {beforeRows.length > 0 && <section><h3>{messages.calendarBefore}</h3><dl>{beforeRows.map(([label, value]) =>
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>}
            {afterRows.length > 0 && <section><h3>{messages.calendarAfter}</h3><dl>{afterRows.map(([label, value]) =>
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>}
          </div>}
        </li>;
      })}
    </ol>
  </details>;
}

function movementParentLabel(details: Record<string, unknown> | null): string | null {
  const parent = record(details?.parent);
  if (!parent) return null;
  if (parent.scope === "product_root") return messages.productHistoryProductRoot;
  if (parent.scope === "product") return messages.productHistoryProduct;
  const parts = [recordedName(parent.discipline), recordedName(parent.stage)]
    .filter((value): value is string => value !== null);
  return parts.length ? parts.join(" › ") : messages.productHistoryLocationUnavailable;
}

function movementPosition(details: Record<string, unknown> | null): string | null {
  const position = details?.position;
  return typeof position === "number" && Number.isSafeInteger(position) && position > 0
    ? position.toLocaleString("pt-BR") : null;
}

function movementEventLabel(event: ProductHistoryEvent): string {
  if (event.eventType !== "hierarchy_moved") return event.eventType === "living_schedule_operation"
    ? operationTypeLabel(event.operationType) : eventLabels[event.eventType];
  if (event.item?.kind === "activity") return messages.productHistoryActivityMoved;
  if (event.item?.kind === "stage") return messages.productHistoryStageMoved;
  if (event.item?.kind === "discipline") return messages.productHistoryDisciplineMoved;
  return eventLabels.hierarchy_moved;
}

function MovementComparison({ event }: { event: Pick<ProductHistoryEvent, "before" | "after"> }) {
  const beforeLocation = movementParentLabel(event.before);
  const afterLocation = movementParentLabel(event.after);
  const beforePosition = movementPosition(event.before);
  const afterPosition = movementPosition(event.after);
  return <div className="product-history__value-columns product-history__movement-comparison">
    <section><h3>{messages.calendarBefore}</h3><dl>
      {beforeLocation && <div><dt>{messages.productHistoryPreviousParent}</dt><dd>{beforeLocation}</dd></div>}
      {beforePosition && <div><dt>{messages.productHistoryPreviousPosition}</dt><dd>{beforePosition}</dd></div>}
    </dl></section>
    <section><h3>{messages.calendarAfter}</h3><dl>
      {afterLocation && <div><dt>{messages.productHistoryNewParent}</dt><dd>{afterLocation}</dd></div>}
      {afterPosition && <div><dt>{messages.productHistoryNewPosition}</dt><dd>{afterPosition}</dd></div>}
    </dl></section>
  </div>;
}

function activityChanges(value: unknown): ActivityChange[] {
  const details = record(value);
  if (!Array.isArray(details?.activities)) return [];
  return details.activities.flatMap((entry) => {
    const item = record(entry);
    return item && typeof item.activityId === "string" ? [item as unknown as ActivityChange] : [];
  });
}

function ActivityDateComparison({ event }: { event: {
  before: Record<string, unknown> | null; after: Record<string, unknown> | null;
  affectedItems: Record<string, unknown>[];
} }) {
  const before = activityChanges(event.before);
  const after = activityChanges(event.after);
  if (before.length === 0 && after.length === 0) return null;
  const beforeById = new Map(before.map((item) => [item.activityId, item]));
  const afterById = new Map(after.map((item) => [item.activityId, item]));
  const affected = new Map(event.affectedItems.flatMap((item) =>
    typeof item.id === "string" ? [[item.id, item] as const] : []));
  const ids = [...new Set([...beforeById.keys(), ...afterById.keys()])];
  return <ul className="product-history__activity-changes">
    {ids.map((id) => {
      const item = affected.get(id);
      const previous = beforeById.get(id);
      const next = afterById.get(id);
      const dateRange = (change: ActivityChange | undefined) => change
        ? messages.dateRange(formatCivilDate(change.plannedStart ?? null), formatCivilDate(change.plannedEnd ?? null))
        : messages.noDate;
      return <li key={id}>
        <strong>{recordedName(item?.name) ?? messages.productHistoryNameUnavailable}</strong>
        {hierarchyLabel(item) && <span className="product-history__hierarchy">{hierarchyLabel(item)}</span>}
        <div className="product-history__date-comparison">
          <span><small>{messages.calendarBefore}</small>{dateRange(previous)}</span>
          <span><small>{messages.calendarAfter}</small>{dateRange(next)}</span>
        </div>
        {(previous?.workingDays !== undefined || next?.workingDays !== undefined) && <small>
          {messages.productHistoryWorkingDays}: {displayScalar(next?.workingDays ?? previous?.workingDays, "workingDays") ?? messages.noDate}
        </small>}
        {(previous?.calendarVersion !== undefined || next?.calendarVersion !== undefined) && <small>
          {messages.productHistoryCalendarVersion}: {displayScalar(next?.calendarVersion ?? previous?.calendarVersion, "calendarVersion") ?? messages.noDate}
        </small>}
      </li>;
    })}
  </ul>;
}

function StageDateComparison({ event }: { event: ProductHistoryEvent }) {
  const dateValue = (value: Record<string, unknown> | null, key: "plannedStart" | "plannedEnd") => {
    const date = value?.[key];
    return typeof date === "string" ? displayScalar(date, key) ?? messages.noDate : messages.noDate;
  };
  return <div className="product-history__value-columns product-history__stage-date-comparison">
    <section><h3>{messages.calendarBefore}</h3><dl>
      <div><dt>{messages.productHistoryStart}</dt><dd>{dateValue(event.before, "plannedStart")}</dd></div>
      <div><dt>{messages.productHistoryEnd}</dt><dd>{dateValue(event.before, "plannedEnd")}</dd></div>
    </dl></section>
    <section><h3>{messages.calendarAfter}</h3><dl>
      <div><dt>{messages.productHistoryStart}</dt><dd>{dateValue(event.after, "plannedStart")}</dd></div>
      <div><dt>{messages.productHistoryEnd}</dt><dd>{dateValue(event.after, "plannedEnd")}</dd></div>
    </dl></section>
  </div>;
}

function HistoryEventCard({ event }: { event: ProductHistoryEvent }) {
  const itemHierarchy = hierarchyLabel(event.item);
  const affected = event.affectedItems.filter((item) => recordedName(item.name) !== null);
  const beforeRows = detailRows(event.before);
  const afterRows = detailRows(event.after);
  const hasMovement = event.eventType === "hierarchy_moved";
  const hasStageDates = event.eventType === "stage_dates_changed";
  const hasActivityDates = activityChanges(event.before).length > 0 || activityChanges(event.after).length > 0;
  const genericDetails = beforeRows.length > 0 || afterRows.length > 0;
  return <li className="product-history__event history-feed__entry">
    <header className="product-history__event-header">
      <div className="product-history__event-main">
        <strong className="product-history__item-name">{eventItemName(event)}</strong>
      </div>
        {event.eventType !== "living_schedule_operation" &&
          <span className="product-history__event-type">{movementEventLabel(event)}</span>}
    </header>
    <div className="history-feed__meta">
      <time dateTime={event.occurredAt}>{historyTime.format(new Date(event.occurredAt))}</time>
      <span>{recordedName(event.actorName) ?? messages.productHistoryActorUnavailable}</span>
    </div>
    {itemHierarchy && <p className="product-history__hierarchy">{itemHierarchy}</p>}
    {event.justification && <p className="product-history__justification">
      <strong>{messages.productHistoryJustification}:</strong> {event.justification}
    </p>}
    {event.reversalOfOperationId && <p className="product-history__operation-context">
      <strong>{messages.productHistoryOriginalOperation}:</strong> {messages.productHistoryReversalContext}
    </p>}
    {event.operationId && event.details &&
      (event.eventType === "living_schedule_operation" || event.details.length > 1) &&
      <GroupedOperationDetails details={event.details} operationTitle={eventItemName(event)} />}
    {affected.length > 0 && <details className="product-history__details">
      <summary>{messages.productHistoryAffected(affected.length)}</summary>
      <ul className="product-history__affected-items">{affected.map((item, index) => <li key={`${String(item.id)}:${index}`}>
        <strong>{recordedName(item.name)}</strong>
        {hierarchyLabel(item) && <span className="product-history__hierarchy">{hierarchyLabel(item)}</span>}
      </li>)}</ul>
    </details>}
    {(genericDetails || hasActivityDates || hasMovement || hasStageDates) && <details className="product-history__details">
      <summary>{messages.productHistoryBeforeAfter}</summary>
      {hasMovement ? <MovementComparison event={event} /> : hasActivityDates ? <ActivityDateComparison event={event} /> : hasStageDates
        ? <StageDateComparison event={event} /> : <div className="product-history__value-columns">
        {beforeRows.length > 0 && <section><h3>{messages.calendarBefore}</h3><dl>{beforeRows.map(([label, value]) => <div key={label}>
          <dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>}
        {afterRows.length > 0 && <section><h3>{messages.calendarAfter}</h3><dl>{afterRows.map(([label, value]) => <div key={label}>
          <dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>}
      </div>}
    </details>}
  </li>;
}

export function ProductChangeHistoryDialog({ base, onAccessLost, onClose, activity }: {
  base: string; onAccessLost: () => void; onClose: () => void;
  activity?: { id: string; name: string };
}) {
  const [events, setEvents] = useState<ProductHistoryEvent[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [filter, setFilter] = useState<ProductHistoryEventType | "all">("all");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [retryCursor, setRetryCursor] = useState<string | null>(null);
  const requestSequence = useRef(0);

  const loadPage = useCallback(async (cursor: string | null, append: boolean) => {
    const requestId = ++requestSequence.current;
    setError(false);
    setRetryCursor(null);
    if (append) setLoadingMore(true); else setLoading(true);
    try {
      const params = new URLSearchParams({ limit: String(pageSize) });
      if (cursor) params.set("cursor", cursor);
      const response = await authenticatedFetch(`${base}/change-history?${params}`, { cache: "no-store" });
      if (requestId !== requestSequence.current) return;
      if (response.status === 401 || response.status === 403) { onAccessLost(); return; }
      if (!response.ok) throw new Error("Product change history lookup failed.");
      const page = decodePage(await response.json());
      if (requestId !== requestSequence.current) return;
      setEvents((previous) => {
        const combined = append ? [...previous, ...page.events] : page.events;
        const seen = new Set<string>();
        return combined.filter((event) => {
          if (seen.has(event.id)) return false;
          seen.add(event.id);
          return true;
        });
      });
      setNextCursor(page.nextCursor);
    } catch {
      if (requestId === requestSequence.current) { setError(true); setRetryCursor(cursor); }
    } finally {
      if (requestId === requestSequence.current) { setLoading(false); setLoadingMore(false); }
    }
  }, [base, onAccessLost]);

  useEffect(() => {
    queueMicrotask(() => void loadPage(null, false));
    return () => { requestSequence.current += 1; };
  }, [loadPage]);

  const visibleEvents = events.filter((event) => (filter === "all" || event.eventType === filter ||
    event.sourceEventTypes?.includes(filter)) &&
    (!activity || affectsActivity(event, activity.id)));
  const title = activity ? messages.productActivityHistory(activity.name) : messages.productHistoryTitle;
  const noEvents = events.length === 0 && nextCursor === null;
  const noMatches = visibleEvents.length === 0 && (events.length > 0 || nextCursor !== null);
  const noMatchMessage = nextCursor ? messages.productHistoryMoreToSearch
    : activity ? (filter === "all" ? messages.productHistoryActivityEmpty : messages.productHistoryActivityFilterEmpty)
      : messages.productHistoryFilterEmpty;

  return <ChangeHistoryDialog title={title} className="product-history-dialog" closeLabel={messages.productHistoryClose}
    onClose={onClose} footer={<div className="product-history__footer">
      <span>{messages.productHistoryAuditDisclaimer}</span>
      <div>
        {nextCursor && !error && <button type="button" disabled={loading || loadingMore}
          onClick={() => void loadPage(nextCursor, true)}>
          {loadingMore ? messages.productHistoryLoadingMore : messages.productHistoryMore}</button>}
        <button type="button" onClick={onClose}>{messages.closeHistory}</button>
      </div>
    </div>}>
    <p className="product-history__coverage" role="note">{messages.productHistoryCoverage}</p>
    {activity && <p className="product-history__scope">{messages.productHistoryFilteredBy(activity.name)}</p>}
    <label className="product-history__filter" htmlFor="product-history-filter">{messages.productHistoryFilter}</label>
    <select id="product-history-filter" value={filter}
      onChange={(event) => setFilter(event.target.value as ProductHistoryEventType | "all")}>
      <option value="all">{messages.productHistoryAllTypes}</option>
      {eventTypes.map((type) => <option key={type} value={type}>{eventLabels[type]}</option>)}
    </select>
    {loading && events.length === 0 && <p role="status">{messages.productHistoryLoading}</p>}
    {error && <div role="alert"><p>{messages.productHistoryError}</p>
      <button type="button" onClick={() => void loadPage(retryCursor, events.length > 0)}>{messages.retry}</button>
    </div>}
    {!loading && !error && noEvents && <p>{messages.productHistoryEmpty}</p>}
    {!loading && !error && noMatches && <p>{noMatchMessage}</p>}
    {visibleEvents.length > 0 && <ol className="product-history__list">
      {visibleEvents.map((event) => <HistoryEventCard event={event} key={event.id} />)}
    </ol>}
    {loadingMore && <p role="status">{messages.productHistoryLoadingMore}</p>}
  </ChangeHistoryDialog>;
}
