import { randomUUID } from "node:crypto";
import { clerkClient } from "@clerk/nextjs/server";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { LibSQLTransaction } from "drizzle-orm/libsql";
import { db } from "../../db";
import type { relations } from "../../db/relations";
import type {
    RecurrenceType,
    TaskCompletionStatus,
    TaskOccurrenceStatus,
} from "../../db/schema";
import {
    householdSettings,
    taskAssignments,
    taskCompletions,
    taskOccurrences,
    tasks,
} from "../../db/schema";
import { type AppRole, resolveAppRole } from "./authorisation";
import {
    advanceDueAt,
    parseRecurrenceConfig,
    type RecurrenceConfig,
    serialiseRecurrenceConfig,
} from "./recurrence";

export interface HouseholdContext {
    userId: string;
    orgId: string;
    role: AppRole;
}

type TaskTx = LibSQLTransaction<typeof relations>;
type ReadClient = Pick<typeof db, "select">;

type TaskRow = typeof tasks.$inferSelect;
type OccurrenceRow = typeof taskOccurrences.$inferSelect;
type CompletionRow = typeof taskCompletions.$inferSelect;

export interface TaskDto {
    id: string;
    name: string;
    description: string | null;
    points: number;
    taskType: TaskRow["taskType"];
    recurrenceType: RecurrenceType | null;
    recurrence: RecurrenceConfig | null;
    approvalRequired: boolean;
    isActive: boolean;
    dueAt: Date | null;
    createdBy: string;
    createdAt: Date;
    updatedAt: Date;
    assignments: string[];
    openOccurrenceCount: number;
}

export interface CompletionDto {
    id: string;
    status: TaskCompletionStatus;
    submittedBy: string;
    submittedAt: Date;
    reviewedBy: string | null;
    reviewedAt: Date | null;
    reviewReason: string | null;
}

export interface OccurrenceDto {
    id: string;
    taskId: string;
    assignedMemberUserId: string;
    dueAt: Date | null;
    status: TaskOccurrenceStatus;
    completedAt: Date | null;
    approvedAt: Date | null;
    approvedBy: string | null;
    createdAt: Date;
    updatedAt: Date;
    completion: CompletionDto | null;
}

export interface MemberDto {
    userId: string;
    name: string;
    role: AppRole | "unknown";
}

function badRequest(message: string) {
    return new TRPCError({ code: "BAD_REQUEST", message });
}

function conflict(message: string) {
    return new TRPCError({ code: "CONFLICT", message });
}

function forbidden(message = "You do not have access to this household task.") {
    return new TRPCError({ code: "FORBIDDEN", message });
}

function notFound(message = "Task not found in this household.") {
    return new TRPCError({ code: "NOT_FOUND", message });
}

function isUniqueConstraintError(error: unknown): boolean {
    return (
        error instanceof Error &&
        /UNIQUE constraint failed|constraint failed/i.test(error.message)
    );
}

function taskToDto(
    row: TaskRow,
    assignments: string[],
    openOccurrenceCount: number,
): TaskDto {
    return {
        id: row.id,
        name: row.name,
        description: row.description,
        points: row.points,
        taskType: row.taskType,
        recurrenceType: row.recurrenceType,
        recurrence:
            row.taskType === "RECURRING"
                ? parseRecurrenceConfig(row.recurrenceConfig)
                : null,
        approvalRequired: row.approvalRequired,
        isActive: row.isActive,
        dueAt: row.dueAt,
        createdBy: row.createdBy,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        assignments,
        openOccurrenceCount,
    };
}

function completionToDto(row: CompletionRow): CompletionDto {
    return {
        id: row.id,
        status: row.status,
        submittedBy: row.submittedBy,
        submittedAt: row.submittedAt,
        reviewedBy: row.reviewedBy,
        reviewedAt: row.reviewedAt,
        reviewReason: row.reviewReason,
    };
}

function occurrenceToDto(
    row: OccurrenceRow,
    completion?: CompletionRow | null,
): OccurrenceDto {
    return {
        id: row.id,
        taskId: row.taskId,
        assignedMemberUserId: row.assignedMemberUserId,
        dueAt: row.dueAt,
        status: row.status,
        completedAt: row.completedAt,
        approvedAt: row.approvedAt,
        approvedBy: row.approvedBy,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        completion: completion ? completionToDto(completion) : null,
    };
}

async function getTaskRow(
    client: ReadClient,
    ctx: HouseholdContext,
    taskId: string,
): Promise<TaskRow> {
    const [task] = await client
        .select()
        .from(tasks)
        .where(and(eq(tasks.orgId, ctx.orgId), eq(tasks.id, taskId)))
        .limit(1);

    if (!task) throw notFound();
    return task;
}

async function getOccurrenceRow(
    client: ReadClient,
    ctx: HouseholdContext,
    occurrenceId: string,
): Promise<OccurrenceRow> {
    const [occurrence] = await client
        .select()
        .from(taskOccurrences)
        .where(
            and(
                eq(taskOccurrences.orgId, ctx.orgId),
                eq(taskOccurrences.id, occurrenceId),
            ),
        )
        .limit(1);

    if (!occurrence)
        throw notFound("Task occurrence not found in this household.");
    return occurrence;
}

async function getHouseholdTimezone(client: ReadClient, orgId: string) {
    const [settings] = await client
        .select({ timezone: householdSettings.timezone })
        .from(householdSettings)
        .where(eq(householdSettings.orgId, orgId))
        .limit(1);

    return settings?.timezone ?? "UTC";
}

async function getMemberships(ctx: HouseholdContext, userIds?: string[]) {
    const client = await clerkClient();
    try {
        const response =
            await client.organizations.getOrganizationMembershipList({
                organizationId: ctx.orgId,
                ...(userIds ? { userId: userIds } : {}),
                limit: 100,
                offset: 0,
            });
        return response.data;
    } catch (error) {
        throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Unable to load household members.",
            cause: error,
        });
    }
}

function membersToDtos(
    memberships: Awaited<ReturnType<typeof getMemberships>>,
): MemberDto[] {
    return memberships
        .map((membership) => {
            const user = membership.publicUserData;
            const name =
                [user?.firstName, user?.lastName]
                    .filter(Boolean)
                    .join(" ")
                    .trim() ||
                user?.identifier ||
                "";

            return {
                userId: user?.userId ?? "",
                name,
                role: resolveAppRole(membership.role) ?? ("unknown" as const),
            };
        })
        .filter((member) => member.userId.length > 0);
}

async function assertChildrenInHousehold(
    ctx: HouseholdContext,
    memberUserIds: string[],
) {
    const uniqueIds = [...new Set(memberUserIds)];
    if (uniqueIds.length === 0) return;

    const memberships = await getMemberships(ctx, uniqueIds);
    const byUserId = new Map(
        membersToDtos(memberships).map((member) => [member.userId, member]),
    );

    for (const userId of uniqueIds) {
        const member = byUserId.get(userId);
        if (member?.role !== "child") {
            throw badRequest(
                "All assigned members must be children in this household.",
            );
        }
    }
}

export async function listAssignableMembers(
    ctx: HouseholdContext,
): Promise<MemberDto[]> {
    return membersToDtos(await getMemberships(ctx)).filter(
        (member) => member.role === "child",
    );
}

async function readTaskDetail(
    client: ReadClient,
    ctx: HouseholdContext,
    taskId: string,
): Promise<{
    task: TaskDto;
    assignments: string[];
    occurrences: OccurrenceDto[];
}> {
    const task = await getTaskRow(client, ctx, taskId);

    const assignmentRows = await client
        .select()
        .from(taskAssignments)
        .where(
            and(
                eq(taskAssignments.orgId, ctx.orgId),
                eq(taskAssignments.taskId, taskId),
            ),
        );

    if (
        ctx.role === "child" &&
        !assignmentRows.some((row) => row.memberUserId === ctx.userId)
    ) {
        throw forbidden();
    }
    const visibleAssignmentRows =
        ctx.role === "child"
            ? assignmentRows.filter((row) => row.memberUserId === ctx.userId)
            : assignmentRows;

    const occurrenceConditions = [
        eq(taskOccurrences.orgId, ctx.orgId),
        eq(taskOccurrences.taskId, taskId),
    ];
    if (ctx.role === "child") {
        occurrenceConditions.push(
            eq(taskOccurrences.assignedMemberUserId, ctx.userId),
        );
    }

    const occurrenceRows = await client
        .select()
        .from(taskOccurrences)
        .where(and(...occurrenceConditions))
        .orderBy(desc(taskOccurrences.createdAt));

    const completionRows = occurrenceRows.length
        ? await client
              .select()
              .from(taskCompletions)
              .where(
                  and(
                      eq(taskCompletions.orgId, ctx.orgId),
                      inArray(
                          taskCompletions.taskOccurrenceId,
                          occurrenceRows.map((row) => row.id),
                      ),
                  ),
              )
        : [];

    const completionsByOccurrence = new Map(
        completionRows.map((row) => [row.taskOccurrenceId, row]),
    );

    return {
        task: taskToDto(
            task,
            visibleAssignmentRows.map((row) => row.memberUserId),
            occurrenceRows.filter((row) => row.status === "OPEN").length,
        ),
        assignments: visibleAssignmentRows.map((row) => row.memberUserId),
        occurrences: occurrenceRows.map((row) =>
            occurrenceToDto(row, completionsByOccurrence.get(row.id)),
        ),
    };
}

export async function listTasks(
    ctx: HouseholdContext,
    input?: { isActive?: boolean },
): Promise<TaskDto[]> {
    const conditions = [eq(tasks.orgId, ctx.orgId)];
    if (ctx.role === "child") {
        conditions.push(eq(tasks.isActive, true));
    } else if (input?.isActive !== undefined) {
        conditions.push(eq(tasks.isActive, input.isActive));
    }

    const rows = await db
        .select()
        .from(tasks)
        .where(and(...conditions))
        .orderBy(desc(tasks.createdAt));

    if (rows.length === 0) return [];
    const taskIds = rows.map((row) => row.id);

    const assignmentRows = await db
        .select()
        .from(taskAssignments)
        .where(
            and(
                eq(taskAssignments.orgId, ctx.orgId),
                inArray(taskAssignments.taskId, taskIds),
            ),
        );

    const openConditions = [
        eq(taskOccurrences.orgId, ctx.orgId),
        inArray(taskOccurrences.taskId, taskIds),
        eq(taskOccurrences.status, "OPEN"),
    ];
    if (ctx.role === "child") {
        openConditions.push(
            eq(taskOccurrences.assignedMemberUserId, ctx.userId),
        );
    }

    const openRows = await db
        .select({ taskId: taskOccurrences.taskId })
        .from(taskOccurrences)
        .where(and(...openConditions));

    const assignmentsByTask = new Map<string, string[]>();
    for (const row of assignmentRows) {
        const list = assignmentsByTask.get(row.taskId) ?? [];
        list.push(row.memberUserId);
        assignmentsByTask.set(row.taskId, list);
    }

    const openCounts = new Map<string, number>();
    for (const row of openRows) {
        openCounts.set(row.taskId, (openCounts.get(row.taskId) ?? 0) + 1);
    }

    return rows.map((row) =>
        taskToDto(
            row,
            ctx.role === "child"
                ? (assignmentsByTask.get(row.id) ?? []).filter(
                      (id) => id === ctx.userId,
                  )
                : (assignmentsByTask.get(row.id) ?? []),
            openCounts.get(row.id) ?? 0,
        ),
    );
}

export function getTaskById(ctx: HouseholdContext, taskId: string) {
    return readTaskDetail(db, ctx, taskId);
}

async function insertOccurrencesForMembersTx(
    tx: TaskTx,
    ctx: HouseholdContext,
    task: TaskRow,
    memberUserIds: string[],
    dueAt: Date | null,
): Promise<OccurrenceRow[]> {
    const uniqueIds = [...new Set(memberUserIds)];
    if (uniqueIds.length === 0) return [];

    let eligibleIds = uniqueIds;
    if (task.taskType === "ONE_OFF") {
        const existing = await tx
            .select({ memberUserId: taskOccurrences.assignedMemberUserId })
            .from(taskOccurrences)
            .where(
                and(
                    eq(taskOccurrences.orgId, ctx.orgId),
                    eq(taskOccurrences.taskId, task.id),
                    inArray(taskOccurrences.assignedMemberUserId, uniqueIds),
                ),
            );
        const existingIds = new Set(existing.map((row) => row.memberUserId));
        eligibleIds = uniqueIds.filter((id) => !existingIds.has(id));
    }

    if (eligibleIds.length === 0) return [];

    const now = new Date();
    try {
        return await tx
            .insert(taskOccurrences)
            .values(
                eligibleIds.map((memberUserId) => ({
                    id: randomUUID(),
                    orgId: ctx.orgId,
                    taskId: task.id,
                    assignedMemberUserId: memberUserId,
                    dueAt,
                    status: "OPEN" as const,
                    createdAt: now,
                    updatedAt: now,
                })),
            )
            .onConflictDoNothing()
            .returning();
    } catch (error) {
        if (isUniqueConstraintError(error)) return [];
        throw error;
    }
}

async function createNextOccurrenceTx(
    tx: TaskTx,
    ctx: HouseholdContext,
    task: TaskRow,
    completedOccurrence: OccurrenceRow,
): Promise<void> {
    if (task.taskType !== "RECURRING" || !task.recurrenceType) return;
    const config = parseRecurrenceConfig(task.recurrenceConfig);
    if (!config) return;

    const timeZone = await getHouseholdTimezone(tx, ctx.orgId);
    const nextDueAt = advanceDueAt(
        completedOccurrence.dueAt ?? new Date(),
        task.recurrenceType,
        config.interval,
        timeZone,
    );

    await insertOccurrencesForMembersTx(
        tx,
        ctx,
        task,
        [completedOccurrence.assignedMemberUserId],
        nextDueAt,
    );
}

async function replaceAssignmentsTx(
    tx: TaskTx,
    ctx: HouseholdContext,
    task: TaskRow,
    memberUserIds: string[],
): Promise<void> {
    const requestedIds = [...new Set(memberUserIds)];
    const existingRows = await tx
        .select()
        .from(taskAssignments)
        .where(
            and(
                eq(taskAssignments.orgId, ctx.orgId),
                eq(taskAssignments.taskId, task.id),
            ),
        );

    const existingIds = new Set(existingRows.map((row) => row.memberUserId));
    const addedIds = requestedIds.filter((id) => !existingIds.has(id));
    const removedIds = [...existingIds].filter(
        (id) => !requestedIds.includes(id),
    );

    if (removedIds.length > 0) {
        await tx
            .delete(taskAssignments)
            .where(
                and(
                    eq(taskAssignments.orgId, ctx.orgId),
                    eq(taskAssignments.taskId, task.id),
                    inArray(taskAssignments.memberUserId, removedIds),
                ),
            );
        await tx
            .update(taskOccurrences)
            .set({ status: "CANCELLED", updatedAt: new Date() })
            .where(
                and(
                    eq(taskOccurrences.orgId, ctx.orgId),
                    eq(taskOccurrences.taskId, task.id),
                    inArray(taskOccurrences.assignedMemberUserId, removedIds),
                    eq(taskOccurrences.status, "OPEN"),
                ),
            );
    }

    if (addedIds.length > 0) {
        await tx
            .insert(taskAssignments)
            .values(
                addedIds.map((memberUserId) => ({
                    id: randomUUID(),
                    orgId: ctx.orgId,
                    taskId: task.id,
                    memberUserId,
                })),
            )
            .onConflictDoNothing();

        if (task.isActive) {
            await insertOccurrencesForMembersTx(
                tx,
                ctx,
                task,
                addedIds,
                task.dueAt ?? new Date(),
            );
        }
    }
}

export interface CreateTaskInput {
    name: string;
    description?: string | null;
    points: number;
    taskType: TaskRow["taskType"];
    recurrenceType?: RecurrenceType;
    interval?: number;
    approvalRequired: boolean;
    isActive: boolean;
    dueAt?: Date | null;
    assignedMemberUserIds: string[];
}

export async function createTask(
    ctx: HouseholdContext,
    input: CreateTaskInput,
) {
    await assertChildrenInHousehold(ctx, input.assignedMemberUserIds);

    return db.transaction(async (tx) => {
        const now = new Date();
        const id = randomUUID();
        const isRecurring = input.taskType === "RECURRING";
        const recurrenceConfig = isRecurring
            ? serialiseRecurrenceConfig(input.interval ?? 1)
            : null;

        await tx.insert(tasks).values({
            id,
            orgId: ctx.orgId,
            name: input.name,
            description: input.description ?? null,
            points: input.points,
            taskType: input.taskType,
            recurrenceType: isRecurring
                ? (input.recurrenceType ?? "DAILY")
                : null,
            recurrenceConfig,
            dueAt: input.dueAt ?? null,
            approvalRequired: input.approvalRequired,
            isActive: input.isActive,
            createdBy: ctx.userId,
            createdAt: now,
            updatedAt: now,
        });

        if (input.assignedMemberUserIds.length > 0) {
            await tx.insert(taskAssignments).values(
                input.assignedMemberUserIds.map((memberUserId) => ({
                    id: randomUUID(),
                    orgId: ctx.orgId,
                    taskId: id,
                    memberUserId,
                })),
            );
        }

        const task = await getTaskRow(tx, ctx, id);
        if (task.isActive) {
            await insertOccurrencesForMembersTx(
                tx,
                ctx,
                task,
                input.assignedMemberUserIds,
                task.dueAt ?? now,
            );
        }

        return readTaskDetail(tx, ctx, id);
    });
}

export interface UpdateTaskInput {
    id: string;
    name?: string;
    description?: string | null;
    points?: number;
    recurrenceType?: RecurrenceType;
    interval?: number;
    approvalRequired?: boolean;
    isActive?: boolean;
    dueAt?: Date | null;
    assignedMemberUserIds?: string[];
}

export async function updateTask(
    ctx: HouseholdContext,
    input: UpdateTaskInput,
) {
    const current = await getTaskRow(db, ctx, input.id);
    if (input.assignedMemberUserIds) {
        await assertChildrenInHousehold(ctx, input.assignedMemberUserIds);
    }

    return db.transaction(async (tx) => {
        const isRecurring = current.taskType === "RECURRING";
        const recurrenceType = input.recurrenceType ?? current.recurrenceType;
        if (isRecurring && !recurrenceType) {
            throw badRequest("A recurring task needs a recurrence type.");
        }

        const interval =
            input.interval ??
            parseRecurrenceConfig(current.recurrenceConfig)?.interval;

        const [updated] = await tx
            .update(tasks)
            .set({
                name: input.name,
                description: input.description,
                points: input.points,
                recurrenceType: isRecurring ? recurrenceType : null,
                recurrenceConfig:
                    isRecurring && interval
                        ? serialiseRecurrenceConfig(interval)
                        : null,
                dueAt: input.dueAt,
                approvalRequired: input.approvalRequired,
                isActive: input.isActive,
            })
            .where(and(eq(tasks.orgId, ctx.orgId), eq(tasks.id, input.id)))
            .returning();

        if (!updated) throw notFound();

        if (input.assignedMemberUserIds) {
            await replaceAssignmentsTx(
                tx,
                ctx,
                updated,
                input.assignedMemberUserIds,
            );
        }

        return readTaskDetail(tx, ctx, updated.id);
    });
}

export async function assignMembers(
    ctx: HouseholdContext,
    taskId: string,
    memberUserIds: string[],
) {
    await assertChildrenInHousehold(ctx, memberUserIds);

    return db.transaction(async (tx) => {
        const task = await getTaskRow(tx, ctx, taskId);
        const uniqueIds = [...new Set(memberUserIds)];
        const existing = await tx
            .select({ memberUserId: taskAssignments.memberUserId })
            .from(taskAssignments)
            .where(
                and(
                    eq(taskAssignments.orgId, ctx.orgId),
                    eq(taskAssignments.taskId, taskId),
                    inArray(taskAssignments.memberUserId, uniqueIds),
                ),
            );
        const existingIds = new Set(existing.map((row) => row.memberUserId));
        const addedIds = uniqueIds.filter((id) => !existingIds.has(id));

        if (addedIds.length > 0) {
            await tx
                .insert(taskAssignments)
                .values(
                    addedIds.map((memberUserId) => ({
                        id: randomUUID(),
                        orgId: ctx.orgId,
                        taskId,
                        memberUserId,
                    })),
                )
                .onConflictDoNothing();

            if (task.isActive) {
                await insertOccurrencesForMembersTx(
                    tx,
                    ctx,
                    task,
                    addedIds,
                    task.dueAt ?? new Date(),
                );
            }
        }

        return readTaskDetail(tx, ctx, taskId);
    });
}

export async function unassignMembers(
    ctx: HouseholdContext,
    taskId: string,
    memberUserIds: string[],
) {
    return db.transaction(async (tx) => {
        await getTaskRow(tx, ctx, taskId);
        const uniqueIds = [...new Set(memberUserIds)];

        if (uniqueIds.length > 0) {
            await tx
                .delete(taskAssignments)
                .where(
                    and(
                        eq(taskAssignments.orgId, ctx.orgId),
                        eq(taskAssignments.taskId, taskId),
                        inArray(taskAssignments.memberUserId, uniqueIds),
                    ),
                );
            await tx
                .update(taskOccurrences)
                .set({ status: "CANCELLED", updatedAt: new Date() })
                .where(
                    and(
                        eq(taskOccurrences.orgId, ctx.orgId),
                        eq(taskOccurrences.taskId, taskId),
                        inArray(
                            taskOccurrences.assignedMemberUserId,
                            uniqueIds,
                        ),
                        eq(taskOccurrences.status, "OPEN"),
                    ),
                );
        }

        return readTaskDetail(tx, ctx, taskId);
    });
}

export async function generateOccurrences(
    ctx: HouseholdContext,
    taskId: string,
    memberUserIds?: string[],
) {
    return db.transaction(async (tx) => {
        const task = await getTaskRow(tx, ctx, taskId);
        if (!task.isActive)
            throw badRequest(
                "Reactivate the task before creating occurrences.",
            );

        const assignmentRows = await tx
            .select()
            .from(taskAssignments)
            .where(
                and(
                    eq(taskAssignments.orgId, ctx.orgId),
                    eq(taskAssignments.taskId, taskId),
                ),
            );
        const assignedIds = new Set(
            assignmentRows.map((row) => row.memberUserId),
        );
        const targetIds = memberUserIds ?? [...assignedIds];

        for (const memberUserId of targetIds) {
            if (!assignedIds.has(memberUserId)) {
                throw badRequest(
                    "Occurrences can only be created for assigned members.",
                );
            }
        }

        const created = await insertOccurrencesForMembersTx(
            tx,
            ctx,
            task,
            targetIds,
            task.dueAt ?? new Date(),
        );

        return { created: created.length };
    });
}

export async function createOccurrence(
    ctx: HouseholdContext,
    input: {
        taskId: string;
        memberUserId: string;
        dueAt?: Date | null;
    },
): Promise<OccurrenceDto> {
    return db.transaction(async (tx) => {
        const task = await getTaskRow(tx, ctx, input.taskId);
        if (!task.isActive)
            throw badRequest("Cannot create occurrences for an inactive task.");

        const [assignment] = await tx
            .select()
            .from(taskAssignments)
            .where(
                and(
                    eq(taskAssignments.orgId, ctx.orgId),
                    eq(taskAssignments.taskId, input.taskId),
                    eq(taskAssignments.memberUserId, input.memberUserId),
                ),
            )
            .limit(1);
        if (!assignment)
            throw badRequest("Member is not assigned to this task.");

        const [created] = await insertOccurrencesForMembersTx(
            tx,
            ctx,
            task,
            [input.memberUserId],
            input.dueAt ?? task.dueAt ?? new Date(),
        );
        if (!created) {
            throw conflict(
                "This member already has an open occurrence for this task.",
            );
        }

        return occurrenceToDto(created);
    });
}

export async function submitCompletion(
    ctx: HouseholdContext,
    occurrenceId: string,
): Promise<{ occurrenceId: string; status: TaskOccurrenceStatus }> {
    if (ctx.role !== "child")
        throw forbidden("Only children can submit completions.");

    const occurrence = await getOccurrenceRow(db, ctx, occurrenceId);
    if (occurrence.assignedMemberUserId !== ctx.userId) {
        throw forbidden("You can only complete tasks assigned to you.");
    }
    if (!["OPEN", "REJECTED"].includes(occurrence.status)) {
        throw conflict("This occurrence is not available for completion.");
    }

    const task = await getTaskRow(db, ctx, occurrence.taskId);
    if (!task.isActive) throw badRequest("This task is no longer active.");

    const now = new Date();
    const autoApprove = !task.approvalRequired;
    const nextStatus: TaskOccurrenceStatus = autoApprove
        ? "COMPLETED"
        : "PENDING_APPROVAL";
    const completionStatus: TaskCompletionStatus = autoApprove
        ? "APPROVED"
        : "PENDING";

    return db.transaction(async (tx) => {
        const [updated] = await tx
            .update(taskOccurrences)
            .set({
                status: nextStatus,
                completedAt: autoApprove ? now : null,
                approvedAt: autoApprove ? now : null,
                approvedBy: autoApprove ? ctx.userId : null,
                updatedAt: now,
            })
            .where(
                and(
                    eq(taskOccurrences.orgId, ctx.orgId),
                    eq(taskOccurrences.id, occurrenceId),
                    inArray(taskOccurrences.status, ["OPEN", "REJECTED"]),
                ),
            )
            .returning();

        if (!updated) throw conflict("This occurrence was already submitted.");

        await tx
            .insert(taskCompletions)
            .values({
                id: randomUUID(),
                orgId: ctx.orgId,
                taskOccurrenceId: occurrenceId,
                submittedBy: ctx.userId,
                status: completionStatus,
                submittedAt: now,
                reviewedBy: autoApprove ? ctx.userId : null,
                reviewedAt: autoApprove ? now : null,
                reviewReason: null,
            })
            .onConflictDoUpdate({
                target: [
                    taskCompletions.orgId,
                    taskCompletions.taskOccurrenceId,
                ],
                set: {
                    submittedBy: ctx.userId,
                    status: completionStatus,
                    submittedAt: now,
                    reviewedBy: autoApprove ? ctx.userId : null,
                    reviewedAt: autoApprove ? now : null,
                    reviewReason: null,
                },
            });

        if (autoApprove) {
            await createNextOccurrenceTx(tx, ctx, task, updated);
        }

        // Points posting is intentionally deferred to the ledger milestone.
        // The completion record preserves the value and outcome for that step.
        return { occurrenceId, status: nextStatus };
    });
}

export async function reviewCompletion(
    ctx: HouseholdContext,
    input: {
        occurrenceId: string;
        decision: "APPROVE" | "REJECT";
        reason?: string;
    },
): Promise<{ occurrenceId: string; status: TaskOccurrenceStatus }> {
    const occurrence = await getOccurrenceRow(db, ctx, input.occurrenceId);
    if (occurrence.status !== "PENDING_APPROVAL") {
        throw conflict("This completion is not awaiting approval.");
    }

    const [completion] = await db
        .select()
        .from(taskCompletions)
        .where(
            and(
                eq(taskCompletions.orgId, ctx.orgId),
                eq(taskCompletions.taskOccurrenceId, input.occurrenceId),
                eq(taskCompletions.status, "PENDING"),
            ),
        )
        .limit(1);
    if (!completion) throw conflict("This completion was already reviewed.");

    const task = await getTaskRow(db, ctx, occurrence.taskId);
    const now = new Date();
    const approved = input.decision === "APPROVE";
    const nextStatus: TaskOccurrenceStatus = approved
        ? "COMPLETED"
        : "REJECTED";
    const completionStatus: TaskCompletionStatus = approved
        ? "APPROVED"
        : "REJECTED";

    return db.transaction(async (tx) => {
        const [updatedCompletion] = await tx
            .update(taskCompletions)
            .set({
                status: completionStatus,
                reviewedBy: ctx.userId,
                reviewedAt: now,
                reviewReason: input.reason ?? null,
            })
            .where(
                and(
                    eq(taskCompletions.orgId, ctx.orgId),
                    eq(taskCompletions.id, completion.id),
                    eq(taskCompletions.status, "PENDING"),
                ),
            )
            .returning();
        if (!updatedCompletion)
            throw conflict("This completion was already reviewed.");

        const [updatedOccurrence] = await tx
            .update(taskOccurrences)
            .set({
                status: nextStatus,
                completedAt: approved ? now : null,
                approvedAt: approved ? now : null,
                approvedBy: approved ? ctx.userId : null,
                updatedAt: now,
            })
            .where(
                and(
                    eq(taskOccurrences.orgId, ctx.orgId),
                    eq(taskOccurrences.id, input.occurrenceId),
                    eq(taskOccurrences.status, "PENDING_APPROVAL"),
                ),
            )
            .returning();
        if (!updatedOccurrence)
            throw conflict("This occurrence was already reviewed.");

        if (approved) {
            await createNextOccurrenceTx(tx, ctx, task, updatedOccurrence);
        }

        // Points posting is intentionally deferred to the ledger milestone.
        return { occurrenceId: input.occurrenceId, status: nextStatus };
    });
}

export async function listPendingApprovals(
    ctx: HouseholdContext,
): Promise<(OccurrenceDto & { taskName: string })[]> {
    const rows = await db
        .select({
            occurrence: taskOccurrences,
            completion: taskCompletions,
            taskName: tasks.name,
        })
        .from(taskOccurrences)
        .innerJoin(
            taskCompletions,
            and(
                eq(taskCompletions.orgId, taskOccurrences.orgId),
                eq(taskCompletions.taskOccurrenceId, taskOccurrences.id),
            ),
        )
        .innerJoin(
            tasks,
            and(
                eq(tasks.orgId, taskOccurrences.orgId),
                eq(tasks.id, taskOccurrences.taskId),
            ),
        )
        .where(
            and(
                eq(taskOccurrences.orgId, ctx.orgId),
                eq(taskOccurrences.status, "PENDING_APPROVAL"),
                eq(taskCompletions.status, "PENDING"),
            ),
        )
        .orderBy(asc(taskOccurrences.dueAt), asc(taskOccurrences.createdAt));

    return rows.map((row) => ({
        ...occurrenceToDto(row.occurrence, row.completion),
        taskName: row.taskName,
    }));
}

export async function cancelOccurrence(
    ctx: HouseholdContext,
    occurrenceId: string,
    reason?: string,
): Promise<{ occurrenceId: string; status: TaskOccurrenceStatus }> {
    const occurrence = await getOccurrenceRow(db, ctx, occurrenceId);
    if (!["OPEN", "PENDING_APPROVAL"].includes(occurrence.status)) {
        throw conflict("Only open or pending occurrences can be cancelled.");
    }

    const now = new Date();
    return db.transaction(async (tx) => {
        const [updated] = await tx
            .update(taskOccurrences)
            .set({
                status: "CANCELLED",
                completedAt: null,
                approvedAt: null,
                approvedBy: null,
                updatedAt: now,
            })
            .where(
                and(
                    eq(taskOccurrences.orgId, ctx.orgId),
                    eq(taskOccurrences.id, occurrenceId),
                    inArray(taskOccurrences.status, [
                        "OPEN",
                        "PENDING_APPROVAL",
                    ]),
                ),
            )
            .returning();
        if (!updated) throw conflict("This occurrence could not be cancelled.");

        if (occurrence.status === "PENDING_APPROVAL") {
            await tx
                .update(taskCompletions)
                .set({
                    status: "REJECTED",
                    reviewedBy: ctx.userId,
                    reviewedAt: now,
                    reviewReason: reason ?? "Cancelled by parent",
                })
                .where(
                    and(
                        eq(taskCompletions.orgId, ctx.orgId),
                        eq(taskCompletions.taskOccurrenceId, occurrenceId),
                        eq(taskCompletions.status, "PENDING"),
                    ),
                );
        }

        return { occurrenceId, status: "CANCELLED" as const };
    });
}

export async function reopenOccurrence(
    ctx: HouseholdContext,
    occurrenceId: string,
): Promise<{ occurrenceId: string; status: TaskOccurrenceStatus }> {
    const occurrence = await getOccurrenceRow(db, ctx, occurrenceId);
    if (!["REJECTED", "CANCELLED"].includes(occurrence.status)) {
        throw conflict(
            "Only rejected or cancelled occurrences can be reopened.",
        );
    }

    let updated: OccurrenceRow | undefined;
    try {
        [updated] = await db
            .update(taskOccurrences)
            .set({
                status: "OPEN",
                completedAt: null,
                approvedAt: null,
                approvedBy: null,
                updatedAt: new Date(),
            })
            .where(
                and(
                    eq(taskOccurrences.orgId, ctx.orgId),
                    eq(taskOccurrences.id, occurrenceId),
                    inArray(taskOccurrences.status, ["REJECTED", "CANCELLED"]),
                ),
            )
            .returning();
    } catch (error) {
        if (isUniqueConstraintError(error)) {
            throw conflict(
                "This member already has another open occurrence for this task.",
            );
        }
        throw error;
    }
    if (!updated) throw conflict("This occurrence could not be reopened.");

    return { occurrenceId, status: "OPEN" as const };
}
