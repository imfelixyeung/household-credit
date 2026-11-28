import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "../../db";
import type { RedemptionStatus } from "../../db/schema";
import { redemptions, rewards } from "../../db/schema";
import type { HouseholdContext } from "./context";
import { getChildMember, getHouseholdMembers } from "./members";
import * as pointsService from "./points";

type ReadClient = Pick<typeof db, "select">;

type RewardRow = typeof rewards.$inferSelect;
type RedemptionRow = typeof redemptions.$inferSelect;

export interface RewardDto {
    id: string;
    name: string;
    description: string | null;
    imageUrl: string | null;
    pointCost: number;
    isActive: boolean;
    createdBy: string;
    createdAt: Date;
    updatedAt: Date;
}

export interface RedemptionDto {
    id: string;
    rewardId: string;
    rewardName: string;
    memberUserId: string;
    memberName: string;
    pointCostSnapshot: number;
    status: RedemptionStatus;
    requestedAt: Date;
    reviewedBy: string | null;
    reviewedAt: Date | null;
    reviewReason: string | null;
    fulfilledAt: Date | null;
}

function badRequest(message: string) {
    return new TRPCError({ code: "BAD_REQUEST", message });
}

function conflict(message: string) {
    return new TRPCError({ code: "CONFLICT", message });
}

function forbidden(message: string) {
    return new TRPCError({ code: "FORBIDDEN", message });
}

function notFound(message: string) {
    return new TRPCError({ code: "NOT_FOUND", message });
}

function isUniqueConstraintError(error: unknown): boolean {
    return (
        error instanceof Error &&
        /UNIQUE constraint failed|constraint failed/i.test(error.message)
    );
}

function rewardToDto(row: RewardRow): RewardDto {
    return {
        id: row.id,
        name: row.name,
        description: row.description,
        imageUrl: row.imageUrl,
        pointCost: row.pointCost,
        isActive: row.isActive,
        createdBy: row.createdBy,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
    };
}

function redemptionToDto(
    row: RedemptionRow,
    rewardName: string,
    memberName: string,
): RedemptionDto {
    return {
        id: row.id,
        rewardId: row.rewardId,
        rewardName,
        memberUserId: row.memberUserId,
        memberName,
        pointCostSnapshot: row.pointCostSnapshot,
        status: row.status,
        requestedAt: row.requestedAt,
        reviewedBy: row.reviewedBy,
        reviewedAt: row.reviewedAt,
        reviewReason: row.reviewReason,
        fulfilledAt: row.fulfilledAt,
    };
}

async function getRewardRow(
    client: ReadClient,
    ctx: HouseholdContext,
    rewardId: string,
): Promise<RewardRow> {
    const [reward] = await client
        .select()
        .from(rewards)
        .where(and(eq(rewards.orgId, ctx.orgId), eq(rewards.id, rewardId)))
        .limit(1);
    if (!reward) throw notFound("Reward not found in this household.");
    return reward;
}

async function getMemberNames(
    ctx: HouseholdContext,
    memberUserIds: string[],
): Promise<Map<string, string>> {
    const uniqueIds = [...new Set(memberUserIds)];
    if (uniqueIds.length === 0) return new Map();

    const members = await getHouseholdMembers(ctx);
    const membersById = new Map(
        members.map((member) => [member.userId, member]),
    );
    return new Map(
        uniqueIds.map((userId) => [
            userId,
            membersById.get(userId)?.name || userId,
        ]),
    );
}

async function getRedemptionMemberName(
    ctx: HouseholdContext,
    redemptionId: string,
): Promise<string> {
    const [row] = await db
        .select({ memberUserId: redemptions.memberUserId })
        .from(redemptions)
        .where(
            and(
                eq(redemptions.orgId, ctx.orgId),
                eq(redemptions.id, redemptionId),
            ),
        )
        .limit(1);
    if (!row) throw notFound("Redemption not found.");

    const names = await getMemberNames(ctx, [row.memberUserId]);
    return names.get(row.memberUserId) ?? row.memberUserId;
}

/** Parents see every reward; children only see active catalogue entries. */
export async function listRewards(
    ctx: HouseholdContext,
    input: { includeInactive?: boolean } = {},
): Promise<RewardDto[]> {
    const conditions = [eq(rewards.orgId, ctx.orgId)];
    if (!(ctx.role === "parent" && input.includeInactive)) {
        conditions.push(eq(rewards.isActive, true));
    }

    const rows = await db
        .select()
        .from(rewards)
        .where(and(...conditions))
        .orderBy(asc(rewards.name));
    return rows.map(rewardToDto);
}

export async function createReward(
    ctx: HouseholdContext,
    input: {
        name: string;
        description?: string | null;
        imageUrl?: string | null;
        pointCost: number;
        isActive?: boolean;
    },
): Promise<RewardDto> {
    if (ctx.role !== "parent") {
        throw forbidden("Only parents can manage rewards.");
    }

    const [created] = await db
        .insert(rewards)
        .values({
            id: randomUUID(),
            orgId: ctx.orgId,
            name: input.name,
            description: input.description ?? null,
            imageUrl: input.imageUrl ?? null,
            pointCost: input.pointCost,
            isActive: input.isActive ?? true,
            createdBy: ctx.userId,
        })
        .returning();
    return rewardToDto(created);
}

export async function updateReward(
    ctx: HouseholdContext,
    input: {
        id: string;
        name?: string;
        description?: string | null;
        imageUrl?: string | null;
        pointCost?: number;
        isActive?: boolean;
    },
): Promise<RewardDto> {
    if (ctx.role !== "parent") {
        throw forbidden("Only parents can manage rewards.");
    }
    const existing = await getRewardRow(db, ctx, input.id);

    const set: Partial<typeof rewards.$inferInsert> = {};
    if (input.name !== undefined) set.name = input.name;
    if (input.description !== undefined) set.description = input.description;
    if (input.imageUrl !== undefined) set.imageUrl = input.imageUrl;
    if (input.pointCost !== undefined) set.pointCost = input.pointCost;
    if (input.isActive !== undefined) set.isActive = input.isActive;
    if (Object.keys(set).length === 0) return rewardToDto(existing);

    const [updated] = await db
        .update(rewards)
        .set(set)
        .where(and(eq(rewards.orgId, ctx.orgId), eq(rewards.id, input.id)))
        .returning();
    if (!updated) throw notFound("Reward not found in this household.");
    return rewardToDto(updated);
}

/**
 * Record a child's request and snapshot the catalogue price. The actual
 * debit happens only if a parent approves the request.
 */
export async function requestRedemption(
    ctx: HouseholdContext,
    rewardId: string,
): Promise<RedemptionDto> {
    if (ctx.role !== "child") {
        throw forbidden("Only children can request rewards.");
    }
    const child = await getChildMember(ctx, ctx.userId);

    const result = await db.transaction(async (tx) => {
        const freshReward = await getRewardRow(tx, ctx, rewardId);
        if (!freshReward.isActive) {
            throw badRequest("This reward is not available.");
        }

        const balance = await pointsService.getBalanceTx(
            tx,
            ctx.orgId,
            ctx.userId,
        );
        if (balance < freshReward.pointCost) {
            throw badRequest("You do not have enough points for this reward.");
        }

        const [pending] = await tx
            .select({ id: redemptions.id })
            .from(redemptions)
            .where(
                and(
                    eq(redemptions.orgId, ctx.orgId),
                    eq(redemptions.rewardId, rewardId),
                    eq(redemptions.memberUserId, ctx.userId),
                    eq(redemptions.status, "PENDING"),
                ),
            )
            .limit(1);
        if (pending) {
            throw conflict(
                "You already have a pending request for this reward.",
            );
        }

        try {
            const [created] = await tx
                .insert(redemptions)
                .values({
                    id: randomUUID(),
                    orgId: ctx.orgId,
                    rewardId,
                    memberUserId: ctx.userId,
                    pointCostSnapshot: freshReward.pointCost,
                    status: "PENDING",
                    requestedAt: new Date(),
                })
                .returning();
            return { redemption: created, rewardName: freshReward.name };
        } catch (error) {
            if (isUniqueConstraintError(error)) {
                throw conflict(
                    "You already have a pending request for this reward.",
                );
            }
            throw error;
        }
    });

    return redemptionToDto(result.redemption, result.rewardName, child.name);
}

/**
 * Approve or reject a pending redemption. Approval rechecks the balance and
 * posts the ledger debit in the same transaction as the status transition.
 */
export async function reviewRedemption(
    ctx: HouseholdContext,
    input: {
        redemptionId: string;
        decision: "APPROVE" | "REJECT";
        reason?: string;
    },
): Promise<RedemptionDto> {
    if (ctx.role !== "parent") {
        throw forbidden("Only parents can review redemptions.");
    }
    const reason = input.reason?.trim() || null;
    const memberName = await getRedemptionMemberName(ctx, input.redemptionId);

    const result = await db.transaction(async (tx) => {
        const [redemption] = await tx
            .select()
            .from(redemptions)
            .where(
                and(
                    eq(redemptions.orgId, ctx.orgId),
                    eq(redemptions.id, input.redemptionId),
                ),
            )
            .limit(1);
        if (!redemption) throw notFound("Redemption not found.");
        if (redemption.status !== "PENDING") {
            throw conflict("This redemption has already been reviewed.");
        }

        const reward = await getRewardRow(tx, ctx, redemption.rewardId);
        const approved = input.decision === "APPROVE";
        const now = new Date();

        if (approved) {
            const balance = await pointsService.getBalanceTx(
                tx,
                ctx.orgId,
                redemption.memberUserId,
            );
            if (balance < redemption.pointCostSnapshot) {
                throw badRequest(
                    "This member no longer has enough points to approve the reward.",
                );
            }

            await pointsService.postRedemptionDebitTx(tx, ctx, {
                redemptionId: redemption.id,
                memberUserId: redemption.memberUserId,
                pointCost: redemption.pointCostSnapshot,
                rewardName: reward.name,
            });
        }

        const [updated] = await tx
            .update(redemptions)
            .set({
                status: approved ? "APPROVED" : "REJECTED",
                reviewedBy: ctx.userId,
                reviewedAt: now,
                reviewReason: reason,
            })
            .where(
                and(
                    eq(redemptions.orgId, ctx.orgId),
                    eq(redemptions.id, redemption.id),
                    eq(redemptions.status, "PENDING"),
                ),
            )
            .returning();
        if (!updated) {
            throw conflict("This redemption has already been reviewed.");
        }

        return { redemption: updated, rewardName: reward.name };
    });

    return redemptionToDto(result.redemption, result.rewardName, memberName);
}

/** Mark an approved redemption as fulfilled. No points move at this step. */
export async function fulfilRedemption(
    ctx: HouseholdContext,
    redemptionId: string,
): Promise<RedemptionDto> {
    if (ctx.role !== "parent") {
        throw forbidden("Only parents can fulfil redemptions.");
    }
    const memberName = await getRedemptionMemberName(ctx, redemptionId);

    const result = await db.transaction(async (tx) => {
        const [redemption] = await tx
            .select()
            .from(redemptions)
            .where(
                and(
                    eq(redemptions.orgId, ctx.orgId),
                    eq(redemptions.id, redemptionId),
                ),
            )
            .limit(1);
        if (!redemption) throw notFound("Redemption not found.");
        if (redemption.status !== "APPROVED") {
            throw conflict("Only approved redemptions can be fulfilled.");
        }

        const reward = await getRewardRow(tx, ctx, redemption.rewardId);
        const [updated] = await tx
            .update(redemptions)
            .set({ status: "FULFILLED", fulfilledAt: new Date() })
            .where(
                and(
                    eq(redemptions.orgId, ctx.orgId),
                    eq(redemptions.id, redemption.id),
                    eq(redemptions.status, "APPROVED"),
                ),
            )
            .returning();
        if (!updated) {
            throw conflict("This redemption could not be fulfilled.");
        }

        return { redemption: updated, rewardName: reward.name };
    });

    return redemptionToDto(result.redemption, result.rewardName, memberName);
}

/** Parents see household redemptions; children only see their own. */
export async function listRedemptions(
    ctx: HouseholdContext,
    input: {
        memberUserId?: string;
        status?: RedemptionStatus;
        limit?: number;
    } = {},
): Promise<RedemptionDto[]> {
    let memberUserId = input.memberUserId;
    if (ctx.role === "child") {
        if (memberUserId && memberUserId !== ctx.userId) {
            throw forbidden("Children can only view their own redemptions.");
        }
        memberUserId = ctx.userId;
    } else if (memberUserId) {
        await getChildMember(ctx, memberUserId);
    }

    const conditions = [eq(redemptions.orgId, ctx.orgId)];
    if (memberUserId) {
        conditions.push(eq(redemptions.memberUserId, memberUserId));
    }
    if (input.status) {
        conditions.push(eq(redemptions.status, input.status));
    }

    const rows = await db
        .select({ redemption: redemptions, rewardName: rewards.name })
        .from(redemptions)
        .innerJoin(
            rewards,
            and(
                eq(rewards.orgId, redemptions.orgId),
                eq(rewards.id, redemptions.rewardId),
            ),
        )
        .where(and(...conditions))
        .orderBy(desc(redemptions.requestedAt))
        .limit(input.limit ?? 100);

    const names = await getMemberNames(
        ctx,
        rows.map((row) => row.redemption.memberUserId),
    );
    return rows.map((row) =>
        redemptionToDto(
            row.redemption,
            row.rewardName,
            names.get(row.redemption.memberUserId) ??
                row.redemption.memberUserId,
        ),
    );
}
