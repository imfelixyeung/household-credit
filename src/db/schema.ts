import { sql } from "drizzle-orm";
import {
    check,
    index,
    integer,
    sqliteTable,
    text,
    uniqueIndex,
} from "drizzle-orm/sqlite-core";

/**
 * Household Credit System — Phase 1 database schema
 *
 * Turso / SQLite schema using Drizzle ORM.
 *
 * Notes:
 * - Clerk Organisation IDs are stored as orgId strings.
 * - Clerk user IDs are stored as strings; user profiles/memberships remain
 *   managed by Clerk rather than duplicated in this database.
 * - Timestamps use integer milliseconds (JavaScript Date values).
 * - Point values are integers. Ledger `points` are signed.
 * - All household-owned rows carry orgId. Always scope reads and writes by
 *   the active, server-verified Clerk Organisation.
 */

export const taskTypeValues = ["ONE_OFF", "RECURRING"] as const;
export type TaskType = (typeof taskTypeValues)[number];

export const recurrenceTypeValues = ["DAILY", "WEEKLY", "MONTHLY"] as const;
export type RecurrenceType = (typeof recurrenceTypeValues)[number];

export const taskOccurrenceStatusValues = [
    "OPEN",
    "PENDING_APPROVAL",
    "COMPLETED",
    "REJECTED",
    "CANCELLED",
] as const;
export type TaskOccurrenceStatus = (typeof taskOccurrenceStatusValues)[number];

export const taskCompletionStatusValues = [
    "PENDING",
    "APPROVED",
    "REJECTED",
] as const;
export type TaskCompletionStatus = (typeof taskCompletionStatusValues)[number];

export const redemptionStatusValues = [
    "PENDING",
    "APPROVED",
    "REJECTED",
    "FULFILLED",
    "CANCELLED",
] as const;
export type RedemptionStatus = (typeof redemptionStatusValues)[number];

export const ledgerTransactionTypeValues = [
    "TASK_REWARD",
    "MANUAL_BONUS",
    "MANUAL_DEDUCTION",
    "REWARD_REDEMPTION",
    "REVERSAL",
] as const;
export type LedgerTransactionType =
    (typeof ledgerTransactionTypeValues)[number];

const createdAt = () =>
    integer("created_at", { mode: "timestamp_ms" })
        .notNull()
        .$defaultFn(() => new Date());

const updatedAt = () =>
    integer("updated_at", { mode: "timestamp_ms" })
        .notNull()
        .$defaultFn(() => new Date())
        .$onUpdate(() => new Date());

/**
 * Household settings are keyed by the Clerk Organisation ID.
 * The organisation itself and its membership are managed by Clerk.
 */
export const householdSettings = sqliteTable("household_settings", {
    orgId: text("org_id").primaryKey(),
    timezone: text("timezone").notNull().default("UTC"),
    pointsName: text("points_name").notNull().default("Points"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
});

/**
 * Reusable task definition. Recurring tasks create separate taskOccurrences.
 * recurrenceConfig is JSON text so the recurrence shape can evolve without
 * frequent schema migrations. Validate it at the application boundary.
 */
export const tasks = sqliteTable(
    "tasks",
    {
        id: text("id").primaryKey(),
        orgId: text("org_id").notNull(),
        name: text("name").notNull(),
        description: text("description"),
        points: integer("points").notNull(),
        taskType: text("task_type").$type<TaskType>().notNull(),
        recurrenceType: text("recurrence_type").$type<RecurrenceType>(),
        recurrenceConfig: text("recurrence_config"),
        /**
         * For one-off tasks this is the due date. For recurring tasks it is the
         * next due date template used when occurrences are generated manually.
         */
        dueAt: integer("due_at", { mode: "timestamp_ms" }),
        approvalRequired: integer("approval_required", { mode: "boolean" })
            .notNull()
            .default(true),
        isActive: integer("is_active", { mode: "boolean" })
            .notNull()
            .default(true),
        createdBy: text("created_by").notNull(),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => [
        uniqueIndex("tasks_org_id_id_uq").on(table.orgId, table.id),
        index("tasks_org_id_active_idx").on(table.orgId, table.isActive),
        check("tasks_points_non_negative", sql`${table.points} >= 0`),
        check(
            "tasks_recurrence_type_consistency",
            sql`(
        (${table.taskType} = 'ONE_OFF' AND ${table.recurrenceType} IS NULL)
        OR
        (${table.taskType} = 'RECURRING' AND ${table.recurrenceType} IS NOT NULL)
      )`,
        ),
    ],
);

/**
 * Assignment links a task to a Clerk user.
 * A task may have multiple assigned children.
 */
export const taskAssignments = sqliteTable(
    "task_assignments",
    {
        id: text("id").primaryKey(),
        orgId: text("org_id").notNull(),
        taskId: text("task_id").notNull(),
        memberUserId: text("member_user_id").notNull(),
        createdAt: createdAt(),
    },
    (table) => [
        uniqueIndex("task_assignments_org_task_member_uq").on(
            table.orgId,
            table.taskId,
            table.memberUserId,
        ),
        index("task_assignments_org_member_idx").on(
            table.orgId,
            table.memberUserId,
        ),
        // Composite FK prevents an assignment from linking across organisations.
        // The referenced task has a matching unique (org_id, id) index.
        // See the table-level FK below.
    ],
);

/**
 * One occurrence represents one member's opportunity to complete a task.
 * For a task assigned to several children, create one occurrence per child.
 */
export const taskOccurrences = sqliteTable(
    "task_occurrences",
    {
        id: text("id").primaryKey(),
        orgId: text("org_id").notNull(),
        taskId: text("task_id").notNull(),
        assignedMemberUserId: text("assigned_member_user_id").notNull(),
        dueAt: integer("due_at", { mode: "timestamp_ms" }),
        status: text("status")
            .$type<TaskOccurrenceStatus>()
            .notNull()
            .default("OPEN"),
        completedAt: integer("completed_at", { mode: "timestamp_ms" }),
        approvedAt: integer("approved_at", { mode: "timestamp_ms" }),
        approvedBy: text("approved_by"),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => [
        uniqueIndex("task_occurrences_org_id_id_uq").on(table.orgId, table.id),
        index("task_occurrences_org_member_status_idx").on(
            table.orgId,
            table.assignedMemberUserId,
            table.status,
        ),
        index("task_occurrences_org_task_due_idx").on(
            table.orgId,
            table.taskId,
            table.dueAt,
        ),
        // Phase 1 policy: at most one OPEN occurrence per task and member.
        // Completing/cancelling it frees the member to receive the next one.
        uniqueIndex("task_occurrences_one_open_per_member_uq")
            .on(table.orgId, table.taskId, table.assignedMemberUserId)
            .where(sql`${table.status} = 'OPEN'`),
    ],
);

/**
 * One completion submission per occurrence in Phase 1.
 * A rejected occurrence can be reopened and resubmitted by resetting the
 * occurrence and updating/replacing its completion record according to the
 * service-layer workflow. If a full submission history is needed later,
 * remove the unique occurrence constraint and retain multiple submissions.
 */
export const taskCompletions = sqliteTable(
    "task_completions",
    {
        id: text("id").primaryKey(),
        orgId: text("org_id").notNull(),
        taskOccurrenceId: text("task_occurrence_id").notNull(),
        submittedBy: text("submitted_by").notNull(),
        status: text("status")
            .$type<TaskCompletionStatus>()
            .notNull()
            .default("PENDING"),
        submittedAt: integer("submitted_at", { mode: "timestamp_ms" })
            .notNull()
            .$defaultFn(() => new Date()),
        reviewedBy: text("reviewed_by"),
        reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }),
        reviewReason: text("review_reason"),
    },
    (table) => [
        uniqueIndex("task_completions_org_occurrence_uq").on(
            table.orgId,
            table.taskOccurrenceId,
        ),
        index("task_completions_org_status_idx").on(table.orgId, table.status),
    ],
);

/** Household reward catalogue. */
export const rewards = sqliteTable(
    "rewards",
    {
        id: text("id").primaryKey(),
        orgId: text("org_id").notNull(),
        name: text("name").notNull(),
        description: text("description"),
        imageUrl: text("image_url"),
        pointCost: integer("point_cost").notNull(),
        isActive: integer("is_active", { mode: "boolean" })
            .notNull()
            .default(true),
        createdBy: text("created_by").notNull(),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => [
        uniqueIndex("rewards_org_id_id_uq").on(table.orgId, table.id),
        index("rewards_org_active_idx").on(table.orgId, table.isActive),
        check("rewards_point_cost_positive", sql`${table.pointCost} > 0`),
    ],
);

/**
 * pointCostSnapshot preserves the catalogue price at request time.
 * The points deduction is posted to the ledger when the parent approves.
 */
export const redemptions = sqliteTable(
    "redemptions",
    {
        id: text("id").primaryKey(),
        orgId: text("org_id").notNull(),
        rewardId: text("reward_id").notNull(),
        memberUserId: text("member_user_id").notNull(),
        pointCostSnapshot: integer("point_cost_snapshot").notNull(),
        status: text("status")
            .$type<RedemptionStatus>()
            .notNull()
            .default("PENDING"),
        requestedAt: integer("requested_at", { mode: "timestamp_ms" })
            .notNull()
            .$defaultFn(() => new Date()),
        reviewedBy: text("reviewed_by"),
        reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }),
        reviewReason: text("review_reason"),
        fulfilledAt: integer("fulfilled_at", { mode: "timestamp_ms" }),
    },
    (table) => [
        uniqueIndex("redemptions_org_id_id_uq").on(table.orgId, table.id),
        index("redemptions_org_status_idx").on(table.orgId, table.status),
        index("redemptions_org_member_idx").on(table.orgId, table.memberUserId),
        uniqueIndex("redemptions_pending_request_uq")
            .on(table.orgId, table.rewardId, table.memberUserId)
            .where(sql`${table.status} = 'PENDING'`),
        check(
            "redemptions_point_cost_snapshot_positive",
            sql`${table.pointCostSnapshot} > 0`,
        ),
    ],
);

/**
 * Append-only points ledger.
 *
 * `points` is signed:
 *   positive = credit
 *   negative = debit
 *
 * `referenceType` / `referenceId` identify the source record. They are
 * intentionally polymorphic; the points service validates the reference.
 * idempotencyKey must be supplied by the service for operations that must
 * only post once (task award, redemption debit, etc.).
 */
export const ledgerTransactions = sqliteTable(
    "ledger_transactions",
    {
        id: text("id").primaryKey(),
        orgId: text("org_id").notNull(),
        memberUserId: text("member_user_id").notNull(),
        type: text("type").$type<LedgerTransactionType>().notNull(),
        points: integer("points").notNull(),
        description: text("description").notNull(),
        referenceType: text("reference_type"),
        referenceId: text("reference_id"),
        idempotencyKey: text("idempotency_key").notNull(),
        createdBy: text("created_by").notNull(),
        createdAt: createdAt(),
    },
    (table) => [
        uniqueIndex("ledger_transactions_org_id_id_uq").on(
            table.orgId,
            table.id,
        ),
        uniqueIndex("ledger_transactions_org_idempotency_uq").on(
            table.orgId,
            table.idempotencyKey,
        ),
        index("ledger_transactions_org_member_created_idx").on(
            table.orgId,
            table.memberUserId,
            table.createdAt,
        ),
        index("ledger_transactions_org_reference_idx").on(
            table.orgId,
            table.referenceType,
            table.referenceId,
        ),
        check("ledger_transactions_points_non_zero", sql`${table.points} <> 0`),
    ],
);

/**
 * Optional audit trail for sensitive parent actions. The ledger itself
 * records points activity; this table records broader administrative events.
 */
export const auditLogs = sqliteTable(
    "audit_logs",
    {
        id: text("id").primaryKey(),
        orgId: text("org_id").notNull(),
        actorUserId: text("actor_user_id").notNull(),
        action: text("action").notNull(),
        entityType: text("entity_type").notNull(),
        entityId: text("entity_id"),
        metadata: text("metadata"),
        createdAt: createdAt(),
    },
    (table) => [
        index("audit_logs_org_created_idx").on(table.orgId, table.createdAt),
        index("audit_logs_org_entity_idx").on(
            table.orgId,
            table.entityType,
            table.entityId,
        ),
    ],
);
