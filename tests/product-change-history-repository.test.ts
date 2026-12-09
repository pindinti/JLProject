// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const { neonMock } = vi.hoisted(() => ({ neonMock: vi.fn() }));
vi.mock("@neondatabase/serverless", () => ({ neon: neonMock }));

import { createScheduleRepository } from "../worker/schedule-repository";

const workspaceId = "e97c159e-3f7b-4e27-8b1e-38036bf47a3f";
const productId = "e3aa998a-a2c3-4376-9105-90af0d1dbfe3";
const actorId = "f5ad4d8b-019c-4c1f-9aa0-ff56739e40ca";
const activityId = "a6666666-6666-4666-8666-666666666666";
const targetId = "f7777777-7777-4777-8777-777777777777";
const occurredAt = "2026-11-10T12:00:00.000000Z";

function event(id: string, time: string, eventType: string) {
  return {
    id, occurredAt: time, actorId, actorName: null, eventType,
    item: { kind: "activity", id: activityId, name: "Synthetic activity",
      hierarchy: { discipline: "Synthetic discipline", stage: "Synthetic stage" } },
    justification: "Synthetic audit reason",
    before: { plannedStart: "2026-11-01", plannedEnd: "2026-11-03" },
    after: { plannedStart: "2026-11-01", plannedEnd: "2026-11-04" }, affectedItems: []
  };
}

describe("product change history repository", () => {
  let sql: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    sql = vi.fn(async () => []);
    neonMock.mockReset();
    neonMock.mockReturnValue(sql);
  });

  it("maps audit details and enriches only the returned page's actor identities", async () => {
    const newest = event(`activity-date:${activityId}`, occurredAt, "activity_dates_changed");
    const oldest = event(`target-date:${targetId}`, "2026-11-09T12:00:00.000000Z", "business_target_date_changed");
    sql.mockResolvedValueOnce([{ result: { status: "ok", events: [newest, oldest],
      nextCursor: { occurredAt: oldest.occurredAt, eventId: oldest.id } } }])
      .mockResolvedValueOnce([{ id: actorId, name: "Synthetic actor" }]);

    const result = await createScheduleRepository({ DATABASE_URL: "postgresql://example.invalid" })
      .listProductChangeHistory(workspaceId, productId, actorId, 2, null);

    expect(result).toMatchObject({ status: "ok", events: [
      { id: newest.id, occurredAt, actorId, actorName: "Synthetic actor", eventType: "activity_dates_changed",
        item: { name: "Synthetic activity", hierarchy: { discipline: "Synthetic discipline", stage: "Synthetic stage" } },
        justification: "Synthetic audit reason", before: { plannedEnd: "2026-11-03" },
        after: { plannedEnd: "2026-11-04" } },
      { id: oldest.id, eventType: "business_target_date_changed" }
    ], nextCursor: { occurredAt: oldest.occurredAt, eventId: oldest.id } });
    expect(sql).toHaveBeenCalledTimes(2);
    const historySql = sql.mock.calls[0]?.[0] as TemplateStringsArray;
    expect(historySql.join("?")).toContain("list_product_change_history");
    const actorSql = sql.mock.calls[1]?.[0] as TemplateStringsArray;
    expect(actorSql.join("?")).toContain('neon_auth."user"');
    expect(actorSql.join("?")).toContain("jsonb_array_elements_text");
    expect(actorSql.join("?")).not.toContain("activity_date_changes");
  });

  it("maps one hierarchy movement audit row with its parent/position details and cursor", async () => {
    const movementId = `hierarchy-movement:${activityId}`;
    const movement = { id: movementId, occurredAt, actorId, actorName: null, eventType: "hierarchy_moved",
      item: { kind: "activity", id: activityId, name: "Synthetic activity",
        hierarchy: { scope: "product_root" } }, justification: null,
      before: { parent: { scope: "stage", discipline: "Synthetic discipline", stage: "Synthetic stage" }, position: 3 },
      after: { parent: { scope: "product_root", discipline: null, stage: null }, position: 1 }, affectedItems: [] };
    sql.mockResolvedValueOnce([{ result: { status: "ok", events: [movement],
      nextCursor: { occurredAt, eventId: movementId } } }])
      .mockResolvedValueOnce([{ id: actorId, name: "Synthetic mover" }]);

    const result = await createScheduleRepository({ DATABASE_URL: "postgresql://example.invalid" })
      .listProductChangeHistory(workspaceId, productId, actorId, 1, null);

    expect(result).toMatchObject({ status: "ok", events: [{ id: movementId, occurredAt, actorId,
      actorName: "Synthetic mover", eventType: "hierarchy_moved",
      item: { kind: "activity", id: activityId, name: "Synthetic activity",
        hierarchy: { scope: "product_root" } },
      before: { parent: { scope: "stage", discipline: "Synthetic discipline", stage: "Synthetic stage" }, position: 3 },
      after: { parent: { scope: "product_root" }, position: 1 } }],
      nextCursor: { occurredAt, eventId: movementId } });
    const query = sql.mock.calls[0]?.[0] as TemplateStringsArray;
    expect(query.join("?")).toContain("list_product_change_history");
    expect(sql).toHaveBeenCalledTimes(2);
  });

  it("rejects non-newest-first results instead of returning an unstable page", async () => {
    const newest = event(`activity-date:${activityId}`, occurredAt, "activity_dates_changed");
    const oldest = event(`target-date:${targetId}`, "2026-11-09T12:00:00.000000Z", "business_target_date_changed");
    sql.mockResolvedValueOnce([{ result: { status: "ok", events: [oldest, newest], nextCursor: null } }])
      .mockResolvedValueOnce([{ id: actorId, name: "Synthetic actor" }]);
    await expect(createScheduleRepository({ DATABASE_URL: "postgresql://example.invalid" })
      .listProductChangeHistory(workspaceId, productId, actorId, 2, null))
      .rejects.toThrow("Product change history is not ordered newest first.");
  });

  it("returns an empty page without an actor lookup", async () => {
    sql.mockResolvedValueOnce([{ result: { status: "ok", events: [], nextCursor: null } }]);
    await expect(createScheduleRepository({ DATABASE_URL: "postgresql://example.invalid" })
      .listProductChangeHistory(workspaceId, productId, actorId, 25, null))
      .resolves.toEqual({ status: "ok", events: [], nextCursor: null });
    expect(sql).toHaveBeenCalledTimes(1);
  });

  it("preserves exact stage-event IDs and their shared operation group", async () => {
    const operationId = "b5555555-5555-4555-8555-555555555555";
    const firstStageId = "a5555555-5555-4555-8555-555555555555";
    const secondStageId = "c5555555-5555-4555-8555-555555555555";
    const firstStageEvent = { ...event(`stage-date:${firstStageId}`,
      occurredAt, "stage_dates_changed"), item: { kind: "stage", id: "a5555555-5555-4555-8555-555555555555",
      name: "Synthetic stage A", operationId,
      hierarchy: { discipline: "Synthetic discipline", stage: "Synthetic stage A" } },
      before: { plannedStart: null, plannedEnd: null },
      after: { plannedStart: "2026-11-01", plannedEnd: null } };
    const secondStageEvent = { ...event(`stage-date:${secondStageId}`,
      "2026-11-10T11:59:00.000000Z", "stage_dates_changed"), item: { kind: "stage", id: secondStageId,
      name: "Synthetic stage B", operationId,
      hierarchy: { discipline: "Synthetic discipline", stage: "Synthetic stage B" } },
      before: { plannedStart: null, plannedEnd: null },
      after: { plannedStart: null, plannedEnd: "2026-11-05" } };
    sql.mockResolvedValueOnce([{ result: { status: "ok", events: [firstStageEvent, secondStageEvent],
      nextCursor: { occurredAt: secondStageEvent.occurredAt, eventId: secondStageEvent.id } } }])
      .mockResolvedValueOnce([{ id: actorId, name: "Synthetic actor" }]);

    const result = await createScheduleRepository({ DATABASE_URL: "postgresql://example.invalid" })
      .listProductChangeHistory(workspaceId, productId, actorId, 2, null);

    expect(result).toMatchObject({ status: "ok", events: [
      { id: firstStageEvent.id, eventType: "stage_dates_changed",
        item: { kind: "stage", id: firstStageId, name: "Synthetic stage A", operationId },
        before: { plannedStart: null }, after: { plannedStart: "2026-11-01" },
        actorName: "Synthetic actor" },
      { id: secondStageEvent.id, eventType: "stage_dates_changed",
        item: { kind: "stage", id: secondStageId, name: "Synthetic stage B", operationId },
        before: { plannedEnd: null }, after: { plannedEnd: "2026-11-05" } }
    ], nextCursor: { occurredAt: secondStageEvent.occurredAt, eventId: secondStageEvent.id } });
    const query = sql.mock.calls[0]?.[0] as TemplateStringsArray;
    expect(query.join("?")).toContain("list_product_change_history");
    expect(query.join("?")).not.toContain("list_stage_date_change_history");
  });

  it("maps complete grouped operations with stable same-time ordering and reversal lineage", async () => {
    const operationIdA = "ffffffff-ffff-4fff-8fff-ffffffffffff";
    const operationIdB = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const grouped = (operationId: string, operationType: string) => ({
      id: `operation:${operationId}`, occurredAt, actorId, actorName: null,
      eventType: "living_schedule_operation", item: null, justification: "Synthetic grouped reason",
      before: null, after: null, affectedItems: [], operationId, operationType,
      reversalOfOperationId: operationType === "calendar_reschedule_reversed" ? "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" : null,
      sourceEventTypes: ["living_schedule_operation", "calendar_reschedule_reversed"],
      details: [
        { eventId: "calendar-reversal:cccccccc-cccc-4ccc-8ccc-cccccccccccc", source: "specialized",
          eventType: "calendar_reschedule_reversed", item: { kind: "calendar_reschedule_reversal",
            id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", name: null },
          justification: "Synthetic grouped reason", before: { originalOperationId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" },
          after: { originalOperationId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }, affectedItems: [] },
        { eventId: "9081", source: "living_schedule", eventType: "schedule_operation_detail",
          entityType: "stage_activities", entityId: activityId, changeType: "stage_activities_updated",
          item: { kind: "activity", id: activityId, name: null }, parentBefore: { stageId: "stage-id" },
          parentAfter: { stageId: "stage-id" }, before: { name: "Old recorded name",
            working_day_duration: 5, planning_calendar_version: 7 },
          after: { name: "New recorded name", working_day_duration: 8, planning_calendar_version: 7 } }
      ]
    });
    const first = grouped(operationIdA, "calendar_reschedule_reversed");
    const second = grouped(operationIdB, "schedule_metadata_updated");
    sql.mockResolvedValueOnce([{ result: { status: "ok", events: [first, second],
      nextCursor: { occurredAt, eventId: second.id } } }])
      .mockResolvedValueOnce([{ id: actorId, name: "Synthetic actor" }]);

    const result = await createScheduleRepository({ DATABASE_URL: "postgresql://example.invalid" })
      .listProductChangeHistory(workspaceId, productId, actorId, 2, null);

    expect(result).toMatchObject({ status: "ok", events: [
      { id: first.id, operationId: operationIdA, operationType: "calendar_reschedule_reversed",
        reversalOfOperationId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", actorName: "Synthetic actor",
        details: [
          { id: "calendar-reversal:cccccccc-cccc-4ccc-8ccc-cccccccccccc", source: "specialized" },
          { id: "9081", source: "living_schedule", entityId: activityId,
            before: { name: "Old recorded name", working_day_duration: 5, planning_calendar_version: 7 },
            after: { name: "New recorded name", working_day_duration: 8, planning_calendar_version: 7 } }
        ] },
      { id: second.id, operationId: operationIdB }
    ], nextCursor: { occurredAt, eventId: second.id } });
    expect(sql).toHaveBeenCalledTimes(2);
    const query = sql.mock.calls[0]?.[0] as TemplateStringsArray;
    expect(query.join("?")).toContain("list_product_change_history");
    expect(query.join("?")).not.toContain("product_schedule_operation_events");
  });

  it("preserves snake_case working-plan values in generic activity details", async () => {
    const operationId = "abababab-abab-4bab-8bab-abababababab";
    const operation = { ...event(`operation:${operationId}`, occurredAt, "living_schedule_operation"),
      item: null, operationId, operationType: "activity_working_plan_changed",
      before: null, after: null,
      details: [{ eventId: "1021", source: "living_schedule", eventType: "schedule_operation_detail",
        entityType: "stage_activities", entityId: activityId, changeType: "stage_activities_updated",
        item: { kind: "activity", id: activityId, name: null },
        before: { working_day_duration: 5, planning_calendar_version: 7 },
        after: { working_day_duration: 8, planning_calendar_version: 7 } }] };
    sql.mockResolvedValueOnce([{ result: { status: "ok", events: [operation], nextCursor: null } }])
      .mockResolvedValueOnce([{ id: actorId, name: "Synthetic actor" }]);

    const result = await createScheduleRepository({ DATABASE_URL: "postgresql://example.invalid" })
      .listProductChangeHistory(workspaceId, productId, actorId, 25, null);

    expect(result).toMatchObject({ status: "ok", events: [{
      operationType: "activity_working_plan_changed",
      details: [{ before: { working_day_duration: 5, planning_calendar_version: 7 },
        after: { working_day_duration: 8, planning_calendar_version: 7 } }]
    }] });
  });


  const deletedItem = { kind: "activity", id: activityId, version: 3 };
  const legacyDeletionDetail = {
    eventId: "9082", source: "living_schedule", eventType: "schedule_operation_detail",
    entityType: "activity", entityId: activityId, changeType: "schedule_deleted",
    item: { kind: "schedule_item", id: activityId, name: null },
    before: [deletedItem], after: {}, parentBefore: [deletedItem], parentAfter: {}
  };

  function groupedDeletion(operationId: string, time: string, detail: Record<string, unknown>) {
    return {
      ...event("operation:" + operationId, time, "living_schedule_operation"),
      operationId, operationType: "schedule_deleted", item: null, before: null, after: null,
      sourceEventTypes: ["living_schedule_operation", "schedule_hierarchy_deleted"],
      affectedItems: [{ ...deletedItem, name: "Synthetic deleted activity" }],
      details: [
        { eventId: "deletion:" + operationId, source: "specialized",
          eventType: "schedule_hierarchy_deleted", affectedItems: [{ ...deletedItem, name: "Synthetic deleted activity" }] },
        detail
      ]
    };
  }

  it.each([
    { product: "Clube de Surf", page: 1, count: 24, position: 3, key: "1", more: false },
    { product: "Mountain - Narbona", page: 1, count: 25, position: 8, key: "2", more: true },
    { product: "Mountain - Narbona", page: 2, count: 25, position: 12, key: "3", more: true },
    { product: "Multi 5 Golf", page: 1, count: 25, position: 4, key: "4", more: true }
  ])("keeps all events on $product history page $page when a grouped deletion uses arrays", async ({
    page, count, position, key, more
  }) => {
    const actorName = "Synthetic actor";
    const rows = Array.from({ length: count }, (_, index) => {
      const time = new Date(Date.UTC(2026, 11, 4, 12, 0, -index)).toISOString();
      const id = "a0000000-0000-4000-8000-" + String(index).padStart(12, "0");
      return index === position
        ? groupedDeletion("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa" + key, time, legacyDeletionDetail)
        : event("activity-date:" + id, time, "activity_dates_changed");
    });
    const before = structuredClone(rows);
    const last = rows.at(-1)!;
    const nextCursor = more ? { occurredAt: last.occurredAt, eventId: last.id } : null;
    const requestCursor = page === 2
      ? { occurredAt: "2026-12-04T12:01:00.000Z", eventId: "activity-date:" + targetId } : null;
    sql.mockResolvedValueOnce([{ result: { status: "ok", events: rows, nextCursor } }])
      .mockResolvedValueOnce([{ id: actorId, name: actorName }]);

    const result = await createScheduleRepository({ DATABASE_URL: "postgresql://example.invalid" })
      .listProductChangeHistory(workspaceId, productId, actorId, 25, requestCursor);

    if (result.status !== "ok") throw new Error("Expected a successful history page.");
    expect(result.events.map(row => [row.id, row.occurredAt, row.actorId, row.actorName]))
      .toEqual(before.map(row => [row.id, row.occurredAt, actorId, actorName]));
    expect(result.events[position]).toMatchObject({
      eventType: "living_schedule_operation", operationType: "schedule_deleted",
      affectedItems: [{ ...deletedItem, name: "Synthetic deleted activity" }],
      details: [
        { source: "specialized", eventType: "schedule_hierarchy_deleted",
          affectedItems: [{ ...deletedItem, name: "Synthetic deleted activity" }] },
        { source: "living_schedule", changeType: "schedule_deleted",
          before: null, after: {}, parentAfter: {}, affectedItems: [deletedItem] }
      ]
    });
    expect(result.events[position]?.details?.[1]).not.toHaveProperty("parentBefore");
    expect(rows).toEqual(before);
    expect(result.nextCursor).toEqual(nextCursor);
    expect(sql.mock.calls[0]?.slice(-2)).toEqual([requestCursor?.occurredAt ?? null, requestCursor?.eventId ?? null]);
  });

  it.each([
    ["an unrelated grouped change", { changeType: "stage_activities_updated" }],
    ["an unrelated grouped detail type", { eventType: "activity_dates_changed" }],
    ["a specialized source", { source: "specialized" }],
    ["a mismatched parent list", { parentBefore: [{ ...deletedItem, version: 4 }] }],
    ["a malformed deleted item", { before: [{ ...deletedItem, version: "3" }],
      parentBefore: [{ ...deletedItem, version: "3" }] }],
    ["a malformed affected-item list", { affectedItems: ["invalid"] }]
  ] as const)("still rejects array payloads for %s", async (_case, overrides) => {
    const operation = groupedDeletion("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", occurredAt,
      { ...legacyDeletionDetail, ...overrides });
    sql.mockResolvedValueOnce([{ result: { status: "ok", events: [operation], nextCursor: null } }]);

    await expect(createScheduleRepository({ DATABASE_URL: "postgresql://example.invalid" })
      .listProductChangeHistory(workspaceId, productId, actorId, 25, null))
      .rejects.toThrow("Invalid product change history grouped detail.");
  });


  it("rejects malformed grouped detail payloads", async () => {
    sql.mockResolvedValueOnce([{ result: { status: "ok", events: [{
      ...event("operation:dddddddd-dddd-4ddd-8ddd-dddddddddddd", occurredAt, "living_schedule_operation"),
      operationId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", operationType: "schedule_metadata_updated",
      sourceEventTypes: ["living_schedule_operation"], details: [{ eventId: "bad", source: "untrusted" }]
    }], nextCursor: null } }]);
    await expect(createScheduleRepository({ DATABASE_URL: "postgresql://example.invalid" })
      .listProductChangeHistory(workspaceId, productId, actorId, 25, null))
      .rejects.toThrow("Invalid product change history grouped detail.");
  });
});
