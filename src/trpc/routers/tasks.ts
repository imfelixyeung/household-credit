import { z } from "zod";
import { recurrenceIntervalSchema } from "../../server/services/recurrence";
import * as taskService from "../../server/services/tasks";
import {
    childProcedure,
    createTRPCRouter,
    parentProcedure,
    protectedOrgProcedure,
} from "../init";

const id = z.string().min(1);
const memberIds = z.array(id).min(1).max(100);
const dueAt = z.preprocess((value) => {
    if (value === null || value === undefined || value === "") return value;
    if (value instanceof Date) return value;

    const parsed = new Date(value as string);
    return Number.isNaN(parsed.getTime()) ? value : parsed;
}, z.date().nullable().optional());

const recurrenceType = z.enum(["DAILY", "WEEKLY", "MONTHLY"]);

const createTaskInput = z
    .object({
        name: z.string().trim().min(1).max(200),
        description: z.string().trim().max(2000).nullable().optional(),
        points: z.number().int().min(0).max(100_000),
        taskType: z.enum(["ONE_OFF", "RECURRING"]),
        recurrenceType: recurrenceType.optional(),
        interval: recurrenceIntervalSchema.optional(),
        approvalRequired: z.boolean().default(true),
        isActive: z.boolean().default(true),
        dueAt,
        assignedMemberUserIds: z.array(id).max(100).default([]),
    })
    .superRefine((value, ctx) => {
        if (value.taskType === "RECURRING") {
            if (!value.recurrenceType) {
                ctx.addIssue({
                    code: "custom",
                    path: ["recurrenceType"],
                    message: "Recurring tasks need a recurrence type.",
                });
            }
            if (!value.interval) {
                ctx.addIssue({
                    code: "custom",
                    path: ["interval"],
                    message: "Recurring tasks need an interval of at least 1.",
                });
            }
        } else {
            if (value.recurrenceType) {
                ctx.addIssue({
                    code: "custom",
                    path: ["recurrenceType"],
                    message: "One-off tasks cannot have a recurrence type.",
                });
            }
            if (value.interval) {
                ctx.addIssue({
                    code: "custom",
                    path: ["interval"],
                    message: "One-off tasks cannot have a recurrence interval.",
                });
            }
        }
    });

const updateTaskInput = z.object({
    id,
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    points: z.number().int().min(0).max(100_000).optional(),
    recurrenceType: recurrenceType.optional(),
    interval: recurrenceIntervalSchema.optional(),
    approvalRequired: z.boolean().optional(),
    isActive: z.boolean().optional(),
    dueAt,
    assignedMemberUserIds: z.array(id).max(100).optional(),
});

export const tasksRouter = createTRPCRouter({
    me: protectedOrgProcedure.query(({ ctx }) => ({
        userId: ctx.household.userId,
        orgId: ctx.household.orgId,
        role: ctx.household.role,
    })),

    list: protectedOrgProcedure
        .input(z.object({ isActive: z.boolean().optional() }).optional())
        .query(({ ctx, input }) => taskService.listTasks(ctx.household, input)),

    getById: protectedOrgProcedure
        .input(z.object({ taskId: id }))
        .query(({ ctx, input }) =>
            taskService.getTaskById(ctx.household, input.taskId),
        ),

    listAssignees: parentProcedure.query(({ ctx }) =>
        taskService.listAssignableMembers(ctx.household),
    ),

    listPendingApprovals: parentProcedure.query(({ ctx }) =>
        taskService.listPendingApprovals(ctx.household),
    ),

    create: parentProcedure
        .input(createTaskInput)
        .mutation(({ ctx, input }) =>
            taskService.createTask(ctx.household, input),
        ),

    update: parentProcedure
        .input(updateTaskInput)
        .mutation(({ ctx, input }) =>
            taskService.updateTask(ctx.household, input),
        ),

    assignMembers: parentProcedure
        .input(z.object({ taskId: id, memberUserIds: memberIds }))
        .mutation(({ ctx, input }) =>
            taskService.assignMembers(
                ctx.household,
                input.taskId,
                input.memberUserIds,
            ),
        ),

    unassignMembers: parentProcedure
        .input(z.object({ taskId: id, memberUserIds: memberIds }))
        .mutation(({ ctx, input }) =>
            taskService.unassignMembers(
                ctx.household,
                input.taskId,
                input.memberUserIds,
            ),
        ),

    generateOccurrences: parentProcedure
        .input(
            z.object({
                taskId: id,
                memberUserIds: z.array(id).max(100).optional(),
            }),
        )
        .mutation(({ ctx, input }) =>
            taskService.generateOccurrences(
                ctx.household,
                input.taskId,
                input.memberUserIds,
            ),
        ),

    createOccurrence: parentProcedure
        .input(
            z.object({
                taskId: id,
                memberUserId: id,
                dueAt,
            }),
        )
        .mutation(({ ctx, input }) =>
            taskService.createOccurrence(ctx.household, input),
        ),

    submitCompletion: childProcedure
        .input(z.object({ occurrenceId: id }))
        .mutation(({ ctx, input }) =>
            taskService.submitCompletion(ctx.household, input.occurrenceId),
        ),

    reviewCompletion: parentProcedure
        .input(
            z.object({
                occurrenceId: id,
                decision: z.enum(["APPROVE", "REJECT"]),
                reason: z.string().trim().max(500).optional(),
            }),
        )
        .mutation(({ ctx, input }) =>
            taskService.reviewCompletion(ctx.household, input),
        ),

    cancelOccurrence: parentProcedure
        .input(
            z.object({
                occurrenceId: id,
                reason: z.string().trim().max(500).optional(),
            }),
        )
        .mutation(({ ctx, input }) =>
            taskService.cancelOccurrence(
                ctx.household,
                input.occurrenceId,
                input.reason,
            ),
        ),

    reopenOccurrence: parentProcedure
        .input(z.object({ occurrenceId: id }))
        .mutation(({ ctx, input }) =>
            taskService.reopenOccurrence(ctx.household, input.occurrenceId),
        ),
});
