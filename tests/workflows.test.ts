import { beforeEach, describe, expect, test } from "bun:test";
import {
    childContext,
    getLedgerRows,
    parentContext,
    resetDatabase,
    testDb,
} from "./helpers/test-db";

const points = await import("../src/server/services/points");
const rewards = await import("../src/server/services/rewards");

beforeEach(async () => {
    await resetDatabase();
});

async function awardPoints(pointsAmount: number) {
    return points.adjustPoints(parentContext, {
        memberUserId: childContext.userId,
        points: pointsAmount,
        reason: "Test bonus",
    });
}

describe("ledger workflows", () => {
    test("task rewards are idempotent per occurrence", async () => {
        await testDb.transaction(async (tx) => {
            await points.awardTaskRewardTx(tx, parentContext, {
                occurrenceId: "occurrence-1",
                memberUserId: childContext.userId,
                taskName: "Wash dishes",
                points: 10,
            });
            await points.awardTaskRewardTx(tx, parentContext, {
                occurrenceId: "occurrence-1",
                memberUserId: childContext.userId,
                taskName: "Wash dishes (renamed)",
                points: 25,
            });
        });

        const entries = await getLedgerRows();
        expect(entries).toHaveLength(1);
        expect(entries[0]?.points).toBe(10);
        expect(await points.getBalance(childContext, childContext.userId)).toBe(
            10,
        );
    });

    test("deductions cannot create a negative balance", async () => {
        await expect(
            points.adjustPoints(parentContext, {
                memberUserId: childContext.userId,
                points: -1,
                reason: "Not allowed",
            }),
        ).rejects.toThrow("below zero");

        expect(await getLedgerRows()).toHaveLength(0);
    });

    test("reversals append a compensating entry once", async () => {
        const bonus = await awardPoints(20);
        const reversal = await points.reverseTransaction(parentContext, {
            reason: "Corrected mistake",
            transactionId: bonus.id,
        });
        const secondReversal = await points.reverseTransaction(parentContext, {
            reason: "Corrected mistake again",
            transactionId: bonus.id,
        });

        expect(reversal.type).toBe("REVERSAL");
        expect(reversal.points).toBe(-20);
        expect(secondReversal.id).toBe(reversal.id);

        const entries = await getLedgerRows();
        expect(entries).toHaveLength(2);
        expect(await points.getBalance(childContext, childContext.userId)).toBe(
            0,
        );
    });
});

describe("redemption workflows", () => {
    test("approval debits points once and fulfilment does not debit again", async () => {
        await awardPoints(50);
        const reward = await rewards.createReward(parentContext, {
            name: "Ice cream",
            pointCost: 20,
        });
        const request = await rewards.requestRedemption(
            childContext,
            reward.id,
        );

        const approved = await rewards.reviewRedemption(parentContext, {
            decision: "APPROVE",
            redemptionId: request.id,
        });
        expect(approved.status).toBe("APPROVED");
        expect(await points.getBalance(childContext, childContext.userId)).toBe(
            30,
        );

        await expect(
            rewards.reviewRedemption(parentContext, {
                decision: "APPROVE",
                redemptionId: request.id,
            }),
        ).rejects.toThrow("already been reviewed");

        const fulfilled = await rewards.fulfilRedemption(
            parentContext,
            request.id,
        );
        expect(fulfilled.status).toBe("FULFILLED");

        const debits = (await getLedgerRows()).filter(
            (entry) => entry.type === "REWARD_REDEMPTION",
        );
        expect(debits).toHaveLength(1);
        expect(debits[0]?.points).toBe(-20);
        expect(await points.getBalance(childContext, childContext.userId)).toBe(
            30,
        );
    });

    test("children cannot submit two pending requests for the same reward", async () => {
        await awardPoints(50);
        const reward = await rewards.createReward(parentContext, {
            name: "Movie night",
            pointCost: 10,
        });

        await rewards.requestRedemption(childContext, reward.id);
        await expect(
            rewards.requestRedemption(childContext, reward.id),
        ).rejects.toThrow("pending request");
    });

    test("approval fails and leaves the request pending when the balance is too low", async () => {
        await awardPoints(10);
        const reward = await rewards.createReward(parentContext, {
            name: "Book",
            pointCost: 10,
        });
        const request = await rewards.requestRedemption(
            childContext,
            reward.id,
        );

        await points.adjustPoints(parentContext, {
            memberUserId: childContext.userId,
            points: -10,
            reason: "Spent elsewhere",
        });

        await expect(
            rewards.reviewRedemption(parentContext, {
                decision: "APPROVE",
                redemptionId: request.id,
            }),
        ).rejects.toThrow("no longer has enough points");

        const pending = await rewards.listRedemptions(parentContext, {
            status: "PENDING",
        });
        expect(pending.map((item) => item.id)).toContain(request.id);
        expect(await points.getBalance(childContext, childContext.userId)).toBe(
            0,
        );
    });

    test("rejection does not create a ledger entry", async () => {
        await awardPoints(30);
        const reward = await rewards.createReward(parentContext, {
            name: "Extra screen time",
            pointCost: 15,
        });
        const request = await rewards.requestRedemption(
            childContext,
            reward.id,
        );

        const rejected = await rewards.reviewRedemption(parentContext, {
            decision: "REJECT",
            reason: "Ask again tomorrow",
            redemptionId: request.id,
        });
        expect(rejected.status).toBe("REJECTED");
        expect(rejected.reviewReason).toBe("Ask again tomorrow");

        expect(
            (await getLedgerRows()).filter(
                (entry) => entry.type === "REWARD_REDEMPTION",
            ),
        ).toHaveLength(0);
        expect(await points.getBalance(childContext, childContext.userId)).toBe(
            30,
        );
    });
});
