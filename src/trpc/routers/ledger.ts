import { z } from "zod";
import * as pointsService from "../../server/services/points";
import {
    createTRPCRouter,
    parentProcedure,
    protectedOrgProcedure,
} from "../init";

const id = z.string().min(1);
const reason = z.string().trim().min(1).max(500);
const signedPoints = z
    .number()
    .int()
    .min(-100_000)
    .max(100_000)
    .refine((value) => value !== 0, {
        message: "Adjustment points must not be zero.",
    });

export const ledgerRouter = createTRPCRouter({
    balances: protectedOrgProcedure.query(({ ctx }) =>
        pointsService.getBalances(ctx.household),
    ),

    history: protectedOrgProcedure
        .input(
            z
                .object({
                    memberUserId: id.optional(),
                    limit: z.number().int().min(1).max(500).default(100),
                })
                .optional(),
        )
        .query(({ ctx, input }) =>
            pointsService.listHistory(ctx.household, input),
        ),

    adjust: parentProcedure
        .input(
            z.object({
                memberUserId: id,
                points: signedPoints,
                reason,
            }),
        )
        .mutation(({ ctx, input }) =>
            pointsService.adjustPoints(ctx.household, input),
        ),

    reverse: parentProcedure
        .input(
            z.object({
                transactionId: id,
                reason,
            }),
        )
        .mutation(({ ctx, input }) =>
            pointsService.reverseTransaction(ctx.household, input),
        ),
});
