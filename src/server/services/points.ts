import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { LibSQLTransaction } from "drizzle-orm/libsql";
import { db } from "../../db";
import type { relations } from "../../db/relations";
import type { LedgerTransactionType } from "../../db/schema";
import { ledgerTransactions } from "../../db/schema";
import type { HouseholdContext } from "./context";
import { getChildMember, listChildMembers } from "./members";

type LedgerClient = Pick<typeof db, "select">;
export type LedgerTx = LibSQLTransaction<typeof relations>;

export type LedgerEntry = typeof ledgerTransactions.$inferSelect;

export interface LedgerHistoryEntry extends LedgerEntry {
    balanceAfter: number;
}

export interface MemberBalanceDto {
    memberUserId: string;
    name: string;
    balance: number;
    transactionCount: number;
    lastTransactionAt: Date | null;
}

export interface PostLedgerEntryInput {
    memberUserId: string;
    points: number;
    type: LedgerTransactionType;
    description: string;
    idempotencyKey: string;
    referenceType?: string | null;
    referenceId?: string | null;
}

function badRequest(message: string) {
    return new TRPCError({ code: "BAD_REQUEST", message });
}

function forbidden(message: string) {
    return new TRPCError({ code: "FORBIDDEN", message });
}

function notFound(message: string) {
    return new TRPCError({ code: "NOT_FOUND", message });
}

function conflict(message: string) {
    return new TRPCError({ code: "CONFLICT", message });
}

function toDate(value: number | Date | null | undefined): Date | null {
    if (value === null || value === undefined) return null;
    return value instanceof Date ? value : new Date(value);
}

async function readBalance(
    client: LedgerClient,
    orgId: string,
    memberUserId: string,
): Promise<number> {
    const [row] = await client
        .select({
            value: sql<number>`coalesce(sum(${ledgerTransactions.points}), 0)`,
        })
        .from(ledgerTransactions)
        .where(
            and(
                eq(ledgerTransactions.orgId, orgId),
                eq(ledgerTransactions.memberUserId, memberUserId),
            ),
        )
        .limit(1);

    return Number(row?.value ?? 0);
}

async function findByIdempotencyKey(
    client: LedgerClient,
    orgId: string,
    idempotencyKey: string,
): Promise<LedgerEntry | undefined> {
    const [entry] = await client
        .select()
        .from(ledgerTransactions)
        .where(
            and(
                eq(ledgerTransactions.orgId, orgId),
                eq(ledgerTransactions.idempotencyKey, idempotencyKey),
            ),
        )
        .limit(1);
    return entry;
}

/**
 * Post one append-only ledger entry. This function must be called inside the
 * same database transaction as the business change it records.
 *
 * The balance sum and insert happen in that transaction, so a debit cannot be
 * posted when it would take the member below zero. A duplicate idempotency key
 * returns the original entry instead of posting a second one.
 */
export async function postLedgerEntryTx(
    tx: LedgerTx,
    ctx: HouseholdContext,
    input: PostLedgerEntryInput,
): Promise<{ entry: LedgerEntry; posted: boolean }> {
    if (!input.memberUserId) throw badRequest("A ledger member is required.");
    if (!Number.isInteger(input.points) || input.points === 0) {
        throw badRequest("Ledger points must be a non-zero integer.");
    }
    const description = input.description.trim();
    if (!description) throw badRequest("A ledger reason is required.");
    if (!input.idempotencyKey) {
        throw badRequest("A ledger idempotency key is required.");
    }

    const existing = await findByIdempotencyKey(
        tx,
        ctx.orgId,
        input.idempotencyKey,
    );
    if (existing) return { entry: existing, posted: false };

    if (input.points < 0) {
        const balance = await readBalance(tx, ctx.orgId, input.memberUserId);
        if (balance + input.points < 0) {
            throw badRequest(
                "This deduction would take the balance below zero.",
            );
        }
    }

    const [inserted] = await tx
        .insert(ledgerTransactions)
        .values({
            id: randomUUID(),
            orgId: ctx.orgId,
            memberUserId: input.memberUserId,
            type: input.type,
            points: input.points,
            description,
            referenceType: input.referenceType ?? null,
            referenceId: input.referenceId ?? null,
            idempotencyKey: input.idempotencyKey,
            createdBy: ctx.userId,
        })
        .onConflictDoNothing()
        .returning();

    if (inserted) return { entry: inserted, posted: true };

    const raced = await findByIdempotencyKey(
        tx,
        ctx.orgId,
        input.idempotencyKey,
    );
    if (raced) return { entry: raced, posted: false };
    throw conflict("The ledger entry could not be posted.");
}

/**
 * Award points for a completed task occurrence. The idempotency key is based
 * on the occurrence, never on the mutable task point value.
 */
export async function awardTaskRewardTx(
    tx: LedgerTx,
    ctx: HouseholdContext,
    input: {
        occurrenceId: string;
        memberUserId: string;
        taskName: string;
        points: number;
    },
): Promise<LedgerEntry | null> {
    if (!input.occurrenceId) {
        throw badRequest("A task occurrence is required for a reward.");
    }
    if (input.points < 0) {
        throw badRequest("Task rewards cannot be negative.");
    }
    // The ledger has a non-zero constraint, and zero-point tasks need no
    // points movement. If the task value changes later, the key still stops a
    // second award for the same occurrence.
    if (input.points === 0) return null;

    const { entry } = await postLedgerEntryTx(tx, ctx, {
        memberUserId: input.memberUserId,
        points: input.points,
        type: "TASK_REWARD",
        description: `Completed: ${input.taskName.trim() || "task"}`,
        referenceType: "TASK_OCCURRENCE",
        referenceId: input.occurrenceId,
        idempotencyKey: `task-reward:${input.occurrenceId}`,
    });
    return entry;
}

/**
 * Debit points for an approved redemption. The redemption id is the
 * idempotency key, so the same request can never post two deductions.
 */
export async function postRedemptionDebitTx(
    tx: LedgerTx,
    ctx: HouseholdContext,
    input: {
        redemptionId: string;
        memberUserId: string;
        pointCost: number;
        rewardName: string;
    },
): Promise<LedgerEntry> {
    if (!input.redemptionId) {
        throw badRequest("A redemption is required for a points deduction.");
    }
    if (!Number.isInteger(input.pointCost) || input.pointCost <= 0) {
        throw badRequest("A redemption must have a positive point cost.");
    }

    const { entry } = await postLedgerEntryTx(tx, ctx, {
        memberUserId: input.memberUserId,
        points: -input.pointCost,
        type: "REWARD_REDEMPTION",
        description: `Redeemed: ${input.rewardName.trim() || "reward"}`,
        referenceType: "REDEMPTION",
        referenceId: input.redemptionId,
        idempotencyKey: `redemption-debit:${input.redemptionId}`,
    });
    return entry;
}

/** Balance read for use inside an existing database transaction. */
export function getBalanceTx(
    tx: LedgerTx,
    orgId: string,
    memberUserId: string,
): Promise<number> {
    return readBalance(tx, orgId, memberUserId);
}

async function assertLedgerTarget(
    ctx: HouseholdContext,
    memberUserId: string,
): Promise<void> {
    if (ctx.role === "child" && ctx.userId !== memberUserId) {
        throw forbidden("Children can only access their own ledger.");
    }
    await getChildMember(ctx, memberUserId);
}

/** Calculate a member's balance from the authoritative ledger. */
export async function getBalance(
    ctx: HouseholdContext,
    memberUserId: string,
): Promise<number> {
    await assertLedgerTarget(ctx, memberUserId);
    return readBalance(db, ctx.orgId, memberUserId);
}

/** Parents see every child; children only receive their own balance. */
export async function getBalances(
    ctx: HouseholdContext,
): Promise<MemberBalanceDto[]> {
    const members =
        ctx.role === "parent"
            ? await listChildMembers(ctx)
            : [await getChildMember(ctx, ctx.userId)];
    if (members.length === 0) return [];

    const memberIds = members.map((member) => member.userId);
    const rows = await db
        .select({
            memberUserId: ledgerTransactions.memberUserId,
            balance: sql<number>`coalesce(sum(${ledgerTransactions.points}), 0)`,
            transactionCount: sql<number>`count(*)`,
            lastTransactionAt: sql<
                number | null
            >`max(${ledgerTransactions.createdAt})`,
        })
        .from(ledgerTransactions)
        .where(
            and(
                eq(ledgerTransactions.orgId, ctx.orgId),
                inArray(ledgerTransactions.memberUserId, memberIds),
            ),
        )
        .groupBy(ledgerTransactions.memberUserId);

    const byMember = new Map(rows.map((row) => [row.memberUserId, row]));
    return members.map((member) => {
        const row = byMember.get(member.userId);
        return {
            memberUserId: member.userId,
            name: member.name,
            balance: Number(row?.balance ?? 0),
            transactionCount: Number(row?.transactionCount ?? 0),
            lastTransactionAt: toDate(row?.lastTransactionAt),
        };
    });
}

/** Parents may inspect any child; children are restricted to themselves. */
export async function listHistory(
    ctx: HouseholdContext,
    input: { memberUserId?: string; limit?: number } = {},
): Promise<LedgerHistoryEntry[]> {
    const memberUserId =
        input.memberUserId ?? (ctx.role === "child" ? ctx.userId : undefined);

    if (ctx.role === "child" && memberUserId !== ctx.userId) {
        throw forbidden("Children can only access their own ledger.");
    }
    if (memberUserId) await getChildMember(ctx, memberUserId);

    const conditions = [eq(ledgerTransactions.orgId, ctx.orgId)];
    if (memberUserId) {
        conditions.push(eq(ledgerTransactions.memberUserId, memberUserId));
    }
    const where = and(...conditions);
    const limit = input.limit ?? 100;

    const [entries, balanceRows] = await Promise.all([
        db
            .select()
            .from(ledgerTransactions)
            .where(where)
            .orderBy(
                desc(ledgerTransactions.createdAt),
                desc(ledgerTransactions.id),
            )
            .limit(limit),
        db
            .select({
                memberUserId: ledgerTransactions.memberUserId,
                balance: sql<number>`sum(${ledgerTransactions.points})`,
            })
            .from(ledgerTransactions)
            .where(where)
            .groupBy(ledgerTransactions.memberUserId),
    ]);

    const balances = new Map(
        balanceRows.map((row) => [row.memberUserId, Number(row.balance ?? 0)]),
    );

    // Entries are newest-first. Walking backwards subtracts each newer entry
    // so every row can show the balance immediately after it was posted.
    return entries.map((entry) => {
        const balanceAfter = balances.get(entry.memberUserId) ?? 0;
        balances.set(entry.memberUserId, balanceAfter - entry.points);
        return { ...entry, balanceAfter };
    });
}

/** Parent bonus (positive) or deduction (negative). */
export async function adjustPoints(
    ctx: HouseholdContext,
    input: { memberUserId: string; points: number; reason: string },
): Promise<LedgerEntry> {
    if (ctx.role !== "parent") {
        throw forbidden("Only parents can adjust points.");
    }
    if (!Number.isInteger(input.points) || input.points === 0) {
        throw badRequest("Adjustment points must be a non-zero integer.");
    }
    const reason = input.reason.trim();
    if (!reason) throw badRequest("A reason is required for adjustments.");

    await getChildMember(ctx, input.memberUserId);

    return db.transaction(async (tx) => {
        const { entry } = await postLedgerEntryTx(tx, ctx, {
            memberUserId: input.memberUserId,
            points: input.points,
            type: input.points > 0 ? "MANUAL_BONUS" : "MANUAL_DEDUCTION",
            description: reason,
            idempotencyKey: `manual-adjustment:${randomUUID()}`,
        });
        return entry;
    });
}

/**
 * Correct an earlier entry with an append-only compensating transaction.
 * A second reversal of the same original transaction returns the first one.
 */
export async function reverseTransaction(
    ctx: HouseholdContext,
    input: { transactionId: string; reason: string },
): Promise<LedgerEntry> {
    if (ctx.role !== "parent") {
        throw forbidden("Only parents can reverse ledger transactions.");
    }
    const reason = input.reason.trim();
    if (!reason) throw badRequest("A reason is required for reversals.");

    return db.transaction(async (tx) => {
        const [original] = await tx
            .select()
            .from(ledgerTransactions)
            .where(
                and(
                    eq(ledgerTransactions.orgId, ctx.orgId),
                    eq(ledgerTransactions.id, input.transactionId),
                ),
            )
            .limit(1);
        if (!original) throw notFound("Ledger transaction not found.");
        if (original.type === "REVERSAL") {
            throw badRequest("A reversal cannot be reversed again.");
        }

        const [existingReversal] = await tx
            .select()
            .from(ledgerTransactions)
            .where(
                and(
                    eq(ledgerTransactions.orgId, ctx.orgId),
                    eq(ledgerTransactions.type, "REVERSAL"),
                    eq(ledgerTransactions.referenceType, "LEDGER_TRANSACTION"),
                    eq(ledgerTransactions.referenceId, original.id),
                ),
            )
            .limit(1);
        if (existingReversal) return existingReversal;

        const { entry } = await postLedgerEntryTx(tx, ctx, {
            memberUserId: original.memberUserId,
            points: -original.points,
            type: "REVERSAL",
            description: `Reversal of ${original.description} — ${reason}`,
            referenceType: "LEDGER_TRANSACTION",
            referenceId: original.id,
            idempotencyKey: `reversal:${original.id}`,
        });
        return entry;
    });
}
