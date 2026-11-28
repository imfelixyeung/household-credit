import { defineRelations } from "drizzle-orm";
import {
    auditLogs,
    householdSettings,
    ledgerTransactions,
    redemptions,
    rewards,
    taskAssignments,
    taskCompletions,
    taskOccurrences,
    tasks,
} from "./schema";

/**
 * Users, organisations and memberships are managed by Clerk, so there are no
 * local user/organisation tables to relate to. `orgId` is the tenant boundary:
 * relations between household-owned tables include it so a join cannot link
 * records from different organisations.
 *
 * The polymorphic ledger reference (`referenceType` / `referenceId`) is left
 * out because it cannot be expressed as a plain key relation; resolve it in
 * the service layer after validating the reference type.
 */
const schema = {
    householdSettings,
    tasks,
    taskAssignments,
    taskOccurrences,
    taskCompletions,
    rewards,
    redemptions,
    ledgerTransactions,
    auditLogs,
};

export const relations = defineRelations(schema, (r) => ({
    householdSettings: {
        tasks: r.many.tasks({
            from: r.householdSettings.orgId,
            to: r.tasks.orgId,
        }),
        taskAssignments: r.many.taskAssignments({
            from: r.householdSettings.orgId,
            to: r.taskAssignments.orgId,
        }),
        taskOccurrences: r.many.taskOccurrences({
            from: r.householdSettings.orgId,
            to: r.taskOccurrences.orgId,
        }),
        taskCompletions: r.many.taskCompletions({
            from: r.householdSettings.orgId,
            to: r.taskCompletions.orgId,
        }),
        rewards: r.many.rewards({
            from: r.householdSettings.orgId,
            to: r.rewards.orgId,
        }),
        redemptions: r.many.redemptions({
            from: r.householdSettings.orgId,
            to: r.redemptions.orgId,
        }),
        ledgerTransactions: r.many.ledgerTransactions({
            from: r.householdSettings.orgId,
            to: r.ledgerTransactions.orgId,
        }),
        auditLogs: r.many.auditLogs({
            from: r.householdSettings.orgId,
            to: r.auditLogs.orgId,
        }),
    },

    tasks: {
        settings: r.one.householdSettings({
            from: r.tasks.orgId,
            to: r.householdSettings.orgId,
        }),
        assignments: r.many.taskAssignments({
            from: [r.tasks.orgId, r.tasks.id],
            to: [r.taskAssignments.orgId, r.taskAssignments.taskId],
        }),
        occurrences: r.many.taskOccurrences({
            from: [r.tasks.orgId, r.tasks.id],
            to: [r.taskOccurrences.orgId, r.taskOccurrences.taskId],
        }),
    },

    taskAssignments: {
        settings: r.one.householdSettings({
            from: r.taskAssignments.orgId,
            to: r.householdSettings.orgId,
        }),
        task: r.one.tasks({
            from: [r.taskAssignments.orgId, r.taskAssignments.taskId],
            to: [r.tasks.orgId, r.tasks.id],
        }),
        occurrences: r.many.taskOccurrences({
            from: [
                r.taskAssignments.orgId,
                r.taskAssignments.taskId,
                r.taskAssignments.memberUserId,
            ],
            to: [
                r.taskOccurrences.orgId,
                r.taskOccurrences.taskId,
                r.taskOccurrences.assignedMemberUserId,
            ],
        }),
    },

    taskOccurrences: {
        settings: r.one.householdSettings({
            from: r.taskOccurrences.orgId,
            to: r.householdSettings.orgId,
        }),
        task: r.one.tasks({
            from: [r.taskOccurrences.orgId, r.taskOccurrences.taskId],
            to: [r.tasks.orgId, r.tasks.id],
        }),
        assignment: r.one.taskAssignments({
            from: [
                r.taskOccurrences.orgId,
                r.taskOccurrences.taskId,
                r.taskOccurrences.assignedMemberUserId,
            ],
            to: [
                r.taskAssignments.orgId,
                r.taskAssignments.taskId,
                r.taskAssignments.memberUserId,
            ],
        }),
        completion: r.one.taskCompletions({
            from: [r.taskOccurrences.orgId, r.taskOccurrences.id],
            to: [r.taskCompletions.orgId, r.taskCompletions.taskOccurrenceId],
        }),
    },

    taskCompletions: {
        settings: r.one.householdSettings({
            from: r.taskCompletions.orgId,
            to: r.householdSettings.orgId,
        }),
        occurrence: r.one.taskOccurrences({
            from: [r.taskCompletions.orgId, r.taskCompletions.taskOccurrenceId],
            to: [r.taskOccurrences.orgId, r.taskOccurrences.id],
        }),
    },

    rewards: {
        settings: r.one.householdSettings({
            from: r.rewards.orgId,
            to: r.householdSettings.orgId,
        }),
        redemptions: r.many.redemptions({
            from: [r.rewards.orgId, r.rewards.id],
            to: [r.redemptions.orgId, r.redemptions.rewardId],
        }),
    },

    redemptions: {
        settings: r.one.householdSettings({
            from: r.redemptions.orgId,
            to: r.householdSettings.orgId,
        }),
        reward: r.one.rewards({
            from: [r.redemptions.orgId, r.redemptions.rewardId],
            to: [r.rewards.orgId, r.rewards.id],
        }),
    },

    ledgerTransactions: {
        settings: r.one.householdSettings({
            from: r.ledgerTransactions.orgId,
            to: r.householdSettings.orgId,
        }),
    },

    auditLogs: {
        settings: r.one.householdSettings({
            from: r.auditLogs.orgId,
            to: r.householdSettings.orgId,
        }),
    },
}));
