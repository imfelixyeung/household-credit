import { z } from "zod";
import { redemptionStatusValues } from "../../db/schema";
import * as rewardsService from "../../server/services/rewards";
import {
    childProcedure,
    createTRPCRouter,
    parentProcedure,
    protectedOrgProcedure,
} from "../init";

const id = z.string().min(1);
const description = z.string().trim().max(2000).nullable().optional();
const imageUrl = z.string().trim().url().max(2000).nullable().optional();
const pointCost = z.number().int().min(1).max(100_000);

const createRewardInput = z.object({
    name: z.string().trim().min(1).max(200),
    description,
    imageUrl,
    pointCost,
    isActive: z.boolean().default(true),
});

const updateRewardInput = z.object({
    id,
    name: z.string().trim().min(1).max(200).optional(),
    description,
    imageUrl,
    pointCost: pointCost.optional(),
    isActive: z.boolean().optional(),
});

export const rewardsRouter = createTRPCRouter({
    list: protectedOrgProcedure
        .input(z.object({ includeInactive: z.boolean().optional() }).optional())
        .query(({ ctx, input }) =>
            rewardsService.listRewards(ctx.household, input),
        ),

    create: parentProcedure
        .input(createRewardInput)
        .mutation(({ ctx, input }) =>
            rewardsService.createReward(ctx.household, input),
        ),

    update: parentProcedure
        .input(updateRewardInput)
        .mutation(({ ctx, input }) =>
            rewardsService.updateReward(ctx.household, input),
        ),

    listRedemptions: protectedOrgProcedure
        .input(
            z
                .object({
                    memberUserId: id.optional(),
                    status: z.enum(redemptionStatusValues).optional(),
                    limit: z.number().int().min(1).max(500).default(100),
                })
                .optional(),
        )
        .query(({ ctx, input }) =>
            rewardsService.listRedemptions(ctx.household, input),
        ),

    request: childProcedure
        .input(z.object({ rewardId: id }))
        .mutation(({ ctx, input }) =>
            rewardsService.requestRedemption(ctx.household, input.rewardId),
        ),

    review: parentProcedure
        .input(
            z.object({
                redemptionId: id,
                decision: z.enum(["APPROVE", "REJECT"]),
                reason: z.string().trim().max(500).optional(),
            }),
        )
        .mutation(({ ctx, input }) =>
            rewardsService.reviewRedemption(ctx.household, input),
        ),

    fulfil: parentProcedure
        .input(z.object({ redemptionId: id }))
        .mutation(({ ctx, input }) =>
            rewardsService.fulfilRedemption(ctx.household, input.redemptionId),
        ),
});
