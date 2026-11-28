"use client";

import { Button } from "@heroui/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Alert } from "../../components/ui/alert";
import { ConfirmDialog } from "../../components/ui/confirm-dialog";
import {
    EmptyStateCard,
    PageLoading,
    StateError,
} from "../../components/ui/states";
import type {
    MemberDto,
    OccurrenceDto,
    TaskDto,
} from "../../server/services/tasks";
import { useTRPC } from "../../trpc/client";
import { rootRoute } from "../root";

const fieldClass =
    "border-border bg-surface text-foreground placeholder:text-muted focus:border-accent w-full rounded-xl border px-3 py-2 text-sm outline-none";
const labelClass = "text-foreground mb-1 block text-sm font-medium";

type RecurrenceType = "DAILY" | "WEEKLY" | "MONTHLY";

const occurrenceLabels = {
    OPEN: "Open",
    PENDING_APPROVAL: "Awaiting approval",
    COMPLETED: "Completed",
    REJECTED: "Rejected",
    CANCELLED: "Cancelled",
} as const;

const statusStyles = {
    OPEN: "bg-accent text-accent-foreground",
    PENDING_APPROVAL: "bg-warning-100 text-warning-700",
    COMPLETED: "bg-success-100 text-success-700",
    REJECTED: "bg-danger-100 text-danger-700",
    CANCELLED: "bg-default text-muted",
} as const;

function formatDate(value: Date | null) {
    if (!value) return "No due date";
    return new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(value);
}

function toDatetimeLocal(value: Date | null) {
    if (!value) return "";
    const pad = (part: number) => String(part).padStart(2, "0");
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}T${pad(value.getHours())}:${pad(value.getMinutes())}`;
}

function errorMessage(error: unknown) {
    return error instanceof Error ? error.message : "Something went wrong.";
}

interface EditTaskFormProps {
    task: TaskDto;
    assignments: string[];
    members: MemberDto[];
    onSaved: () => Promise<void> | void;
}

function EditTaskForm({
    task,
    assignments,
    members,
    onSaved,
}: EditTaskFormProps) {
    const trpc = useTRPC();
    const [name, setName] = useState(task.name);
    const [description, setDescription] = useState(task.description ?? "");
    const [points, setPoints] = useState(String(task.points));
    const [recurrenceType, setRecurrenceType] = useState<RecurrenceType>(
        task.recurrenceType ?? "DAILY",
    );
    const [interval, setInterval] = useState(
        String(task.recurrence?.interval ?? 1),
    );
    const [approvalRequired, setApprovalRequired] = useState(
        task.approvalRequired,
    );
    const [isActive, setIsActive] = useState(task.isActive);
    const [dueAt, setDueAt] = useState(toDatetimeLocal(task.dueAt));
    const [selectedMembers, setSelectedMembers] = useState(assignments);

    const update = useMutation(
        trpc.tasks.update.mutationOptions({
            onSuccess: onSaved,
        }),
    );

    return (
        <form
            className="border-border bg-surface rounded-2xl border p-5"
            onSubmit={(event) => {
                event.preventDefault();
                update.mutate({
                    id: task.id,
                    name,
                    description: description || null,
                    points: Number(points),
                    ...(task.taskType === "RECURRING"
                        ? { recurrenceType, interval: Number(interval) }
                        : {}),
                    approvalRequired,
                    isActive,
                    dueAt: dueAt ? new Date(dueAt) : null,
                    assignedMemberUserIds: selectedMembers,
                });
            }}
        >
            <h2 className="text-foreground mb-4 text-lg font-semibold">
                Edit task
            </h2>
            <div className="grid gap-4 md:grid-cols-2">
                <label className="block">
                    <span className={labelClass}>Name</span>
                    <input
                        className={fieldClass}
                        onChange={(event) => setName(event.target.value)}
                        required
                        value={name}
                    />
                </label>
                <label className="block">
                    <span className={labelClass}>Points</span>
                    <input
                        className={fieldClass}
                        min={0}
                        onChange={(event) => setPoints(event.target.value)}
                        type="number"
                        value={points}
                    />
                </label>
                <label className="block md:col-span-2">
                    <span className={labelClass}>Description</span>
                    <textarea
                        className={fieldClass}
                        onChange={(event) => setDescription(event.target.value)}
                        rows={2}
                        value={description}
                    />
                </label>
                {task.taskType === "RECURRING" && (
                    <>
                        <label className="block">
                            <span className={labelClass}>Repeats</span>
                            <select
                                className={fieldClass}
                                onChange={(event) =>
                                    setRecurrenceType(
                                        event.target.value as RecurrenceType,
                                    )
                                }
                                value={recurrenceType}
                            >
                                <option value="DAILY">Daily</option>
                                <option value="WEEKLY">Weekly</option>
                                <option value="MONTHLY">Monthly</option>
                            </select>
                        </label>
                        <label className="block">
                            <span className={labelClass}>Every</span>
                            <input
                                className={fieldClass}
                                min={1}
                                onChange={(event) =>
                                    setInterval(event.target.value)
                                }
                                type="number"
                                value={interval}
                            />
                        </label>
                    </>
                )}
                <label className="block">
                    <span className={labelClass}>Next due date</span>
                    <input
                        className={fieldClass}
                        onChange={(event) => setDueAt(event.target.value)}
                        type="datetime-local"
                        value={dueAt}
                    />
                </label>
                <label className="block">
                    <span className={labelClass}>Assign to</span>
                    <select
                        className={fieldClass}
                        multiple
                        onChange={(event) =>
                            setSelectedMembers(
                                Array.from(event.target.selectedOptions).map(
                                    (option) => option.value,
                                ),
                            )
                        }
                        value={selectedMembers}
                    >
                        {members.map((member) => (
                            <option key={member.userId} value={member.userId}>
                                {member.name || member.userId}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="text-foreground flex items-center gap-2 text-sm">
                    <input
                        checked={approvalRequired}
                        onChange={(event) =>
                            setApprovalRequired(event.target.checked)
                        }
                        type="checkbox"
                    />
                    Require parent approval
                </label>
                <label className="text-foreground flex items-center gap-2 text-sm">
                    <input
                        checked={isActive}
                        onChange={(event) => setIsActive(event.target.checked)}
                        type="checkbox"
                    />
                    Active
                </label>
            </div>
            {update.error && (
                <p className="text-danger-700 mt-3 text-sm">
                    {errorMessage(update.error)}
                </p>
            )}
            <div className="mt-5 flex justify-end">
                <Button
                    isDisabled={update.isPending}
                    type="submit"
                    variant="primary"
                >
                    {update.isPending ? "Saving…" : "Save changes"}
                </Button>
            </div>
        </form>
    );
}

function TaskDetailPage() {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const { taskId } = taskRoute.useParams();
    const [showEdit, setShowEdit] = useState(false);
    const [reviewReasons, setReviewReasons] = useState<Record<string, string>>(
        {},
    );
    const [newOccurrenceMember, setNewOccurrenceMember] = useState("");
    const [newOccurrenceDueAt, setNewOccurrenceDueAt] = useState("");

    const identity = useQuery(
        trpc.tasks.me.queryOptions(undefined, { trpc: { ssr: false } }),
    );
    const detail = useQuery(
        trpc.tasks.getById.queryOptions({ taskId }, { trpc: { ssr: false } }),
    );
    const isParent = identity.data?.role === "parent";

    const assignees = useQuery({
        ...trpc.tasks.listAssignees.queryOptions(undefined, {
            trpc: { ssr: false },
        }),
        enabled: isParent,
    });

    const invalidate = async () => {
        await Promise.all([
            queryClient.invalidateQueries({ queryKey: trpc.tasks.pathKey() }),
            queryClient.invalidateQueries({ queryKey: trpc.ledger.pathKey() }),
        ]);
    };

    const submit = useMutation(
        trpc.tasks.submitCompletion.mutationOptions({ onSuccess: invalidate }),
    );
    const review = useMutation(
        trpc.tasks.reviewCompletion.mutationOptions({ onSuccess: invalidate }),
    );
    const cancel = useMutation(
        trpc.tasks.cancelOccurrence.mutationOptions({ onSuccess: invalidate }),
    );
    const reopen = useMutation(
        trpc.tasks.reopenOccurrence.mutationOptions({ onSuccess: invalidate }),
    );
    const generate = useMutation(
        trpc.tasks.generateOccurrences.mutationOptions({
            onSuccess: invalidate,
        }),
    );
    const createOccurrence = useMutation(
        trpc.tasks.createOccurrence.mutationOptions({
            onSuccess: async () => {
                setNewOccurrenceMember("");
                setNewOccurrenceDueAt("");
                await invalidate();
            },
        }),
    );

    const actionError =
        submit.error ??
        review.error ??
        cancel.error ??
        reopen.error ??
        generate.error ??
        createOccurrence.error;

    const memberName = (userId: string) => {
        const member = assignees.data?.find((item) => item.userId === userId);
        return member?.name || userId;
    };

    if (detail.isLoading || identity.isLoading) {
        return <PageLoading />;
    }
    if (detail.error || identity.error) {
        const error = detail.error ?? identity.error;
        return (
            <StateError
                message={errorMessage(error)}
                onRetry={() => {
                    void detail.refetch();
                    void identity.refetch();
                }}
            />
        );
    }
    if (!detail.data) return null;

    const { task, assignments, occurrences } = detail.data;

    return (
        <div className="mx-auto w-full max-w-4xl">
            <Link className="text-accent text-sm no-underline" to="/tasks">
                ← Back to tasks
            </Link>

            <header className="mt-4 mb-6 flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-foreground text-2xl font-semibold">
                        {task.name}
                    </h1>
                    <p className="text-muted mt-1 text-sm">
                        {task.description || "No description"}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <span className="bg-accent text-accent-foreground rounded-full px-3 py-1 text-sm font-semibold">
                        {task.points} points
                    </span>
                    {isParent && (
                        <Button onPress={() => setShowEdit((open) => !open)}>
                            {showEdit ? "Close editor" : "Edit task"}
                        </Button>
                    )}
                </div>
            </header>

            {actionError && (
                <div className="mb-4">
                    <Alert status="danger">
                        <Alert.Indicator />
                        <Alert.Content>
                            <Alert.Title>
                                That action could not be completed
                            </Alert.Title>
                            <Alert.Description>
                                {errorMessage(actionError)}
                            </Alert.Description>
                        </Alert.Content>
                    </Alert>
                </div>
            )}

            <dl className="border-border bg-surface mb-6 grid gap-4 rounded-2xl border p-5 text-sm sm:grid-cols-2">
                <div>
                    <dt className="text-muted">Type</dt>
                    <dd className="text-foreground mt-1 font-medium">
                        {task.taskType === "RECURRING"
                            ? `${task.recurrenceType?.toLowerCase()} recurring (every ${task.recurrence?.interval})`
                            : "One-off"}
                    </dd>
                </div>
                <div>
                    <dt className="text-muted">Next due date</dt>
                    <dd className="text-foreground mt-1 font-medium">
                        {formatDate(task.dueAt)}
                    </dd>
                </div>
                <div>
                    <dt className="text-muted">Approval</dt>
                    <dd className="text-foreground mt-1 font-medium">
                        {task.approvalRequired ? "Required" : "Auto-complete"}
                    </dd>
                </div>
                <div>
                    <dt className="text-muted">Status</dt>
                    <dd className="text-foreground mt-1 font-medium">
                        {task.isActive ? "Active" : "Inactive"}
                    </dd>
                </div>
                <div className="sm:col-span-2">
                    <dt className="text-muted">Assigned to</dt>
                    <dd className="text-foreground mt-1 font-medium">
                        {assignments.length > 0
                            ? assignments.map(memberName).join(", ")
                            : "No one yet"}
                    </dd>
                </div>
            </dl>

            {isParent && showEdit && (
                <div className="mb-6">
                    <EditTaskForm
                        assignments={assignments}
                        key={task.id}
                        members={assignees.data ?? []}
                        onSaved={invalidate}
                        task={task}
                    />
                </div>
            )}

            {isParent && (
                <section className="border-border bg-surface mb-6 rounded-2xl border p-5">
                    <h2 className="text-foreground mb-3 text-lg font-semibold">
                        Occurrences
                    </h2>
                    <div className="flex flex-wrap items-end gap-3">
                        <label className="block min-w-48">
                            <span className={labelClass}>Child</span>
                            <select
                                className={fieldClass}
                                onChange={(event) =>
                                    setNewOccurrenceMember(event.target.value)
                                }
                                value={newOccurrenceMember}
                            >
                                <option value="">Choose a child</option>
                                {assignments.map((memberUserId) => (
                                    <option
                                        key={memberUserId}
                                        value={memberUserId}
                                    >
                                        {memberName(memberUserId)}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="block min-w-48">
                            <span className={labelClass}>Due date</span>
                            <input
                                className={fieldClass}
                                onChange={(event) =>
                                    setNewOccurrenceDueAt(event.target.value)
                                }
                                type="datetime-local"
                                value={newOccurrenceDueAt}
                            />
                        </label>
                        <Button
                            isDisabled={
                                !newOccurrenceMember ||
                                createOccurrence.isPending
                            }
                            onPress={() =>
                                createOccurrence.mutate({
                                    taskId,
                                    memberUserId: newOccurrenceMember,
                                    dueAt: newOccurrenceDueAt
                                        ? new Date(newOccurrenceDueAt)
                                        : null,
                                })
                            }
                        >
                            Create occurrence
                        </Button>
                        <Button
                            isDisabled={!task.isActive || generate.isPending}
                            onPress={() => generate.mutate({ taskId })}
                            variant="secondary"
                        >
                            Generate for all assignees
                        </Button>
                    </div>
                </section>
            )}

            <section>
                <h2 className="text-foreground mb-3 text-lg font-semibold">
                    Task history
                </h2>
                {occurrences.length === 0 ? (
                    <EmptyStateCard
                        description={
                            isParent
                                ? "Create an occurrence or assign a child to get started."
                                : "You do not have any assigned occurrences for this task yet."
                        }
                        title="No occurrences yet"
                    />
                ) : (
                    <ul className="space-y-3">
                        {occurrences.map((occurrence) => (
                            <OccurrenceCard
                                canSubmit={
                                    identity.data?.role === "child" &&
                                    occurrence.assignedMemberUserId ===
                                        identity.data.userId
                                }
                                isParent={Boolean(isParent)}
                                key={occurrence.id}
                                occurrence={occurrence}
                                onCancel={(reason) =>
                                    cancel.mutate({
                                        occurrenceId: occurrence.id,
                                        reason,
                                    })
                                }
                                onReopen={() =>
                                    reopen.mutate({
                                        occurrenceId: occurrence.id,
                                    })
                                }
                                onReview={(decision, reason) =>
                                    review.mutate({
                                        occurrenceId: occurrence.id,
                                        decision,
                                        reason: reason || undefined,
                                    })
                                }
                                onSubmit={() =>
                                    submit.mutate({
                                        occurrenceId: occurrence.id,
                                    })
                                }
                                reviewerName={memberName}
                                reviewReason={
                                    reviewReasons[occurrence.id] ?? ""
                                }
                                setReviewReason={(value) =>
                                    setReviewReasons((current) => ({
                                        ...current,
                                        [occurrence.id]: value,
                                    }))
                                }
                            />
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
}

interface OccurrenceCardProps {
    occurrence: OccurrenceDto;
    canSubmit: boolean;
    isParent: boolean;
    reviewReason: string;
    reviewerName: (userId: string) => string;
    setReviewReason: (value: string) => void;
    onSubmit: () => void;
    onReview: (decision: "APPROVE" | "REJECT", reason: string) => void;
    onCancel: (reason?: string) => void;
    onReopen: () => void;
}

function OccurrenceCard({
    occurrence,
    canSubmit,
    isParent,
    reviewReason,
    reviewerName,
    setReviewReason,
    onSubmit,
    onReview,
    onCancel,
    onReopen,
}: OccurrenceCardProps) {
    const canReview = isParent && occurrence.status === "PENDING_APPROVAL";

    return (
        <li className="border-border bg-surface rounded-2xl border p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <p className="text-foreground font-medium">
                        {reviewerName(occurrence.assignedMemberUserId)}
                    </p>
                    <p className="text-muted mt-1 text-xs">
                        Due {formatDate(occurrence.dueAt)}
                    </p>
                </div>
                <span
                    className={`${statusStyles[occurrence.status]} rounded-full px-2.5 py-1 text-xs font-semibold`}
                >
                    {occurrenceLabels[occurrence.status]}
                </span>
            </div>

            {occurrence.completion && (
                <p className="text-muted mt-3 text-xs">
                    Submitted {formatDate(occurrence.completion.submittedAt)}
                    {occurrence.completion.reviewReason
                        ? ` · ${occurrence.completion.reviewReason}`
                        : ""}
                </p>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
                {canSubmit &&
                    ["OPEN", "REJECTED"].includes(occurrence.status) && (
                        <Button onPress={onSubmit} size="sm" variant="primary">
                            Mark complete
                        </Button>
                    )}
                {canSubmit && occurrence.status === "PENDING_APPROVAL" && (
                    <span className="text-muted text-sm">
                        Waiting for approval
                    </span>
                )}
                {isParent &&
                    ["REJECTED", "CANCELLED"].includes(occurrence.status) && (
                        <ConfirmDialog
                            confirmLabel="Reopen occurrence"
                            description="This makes the occurrence available to the child again."
                            onConfirm={onReopen}
                            status="accent"
                            title="Reopen this occurrence?"
                            trigger={
                                <Button size="sm" variant="secondary">
                                    Reopen
                                </Button>
                            }
                        />
                    )}
                {isParent &&
                    ["OPEN", "PENDING_APPROVAL"].includes(
                        occurrence.status,
                    ) && (
                        <ConfirmDialog
                            confirmLabel="Cancel occurrence"
                            description="The child will no longer be able to complete this occurrence."
                            onConfirm={() => onCancel()}
                            title="Cancel this occurrence?"
                            trigger={
                                <Button size="sm" variant="ghost">
                                    Cancel occurrence
                                </Button>
                            }
                        />
                    )}
            </div>

            {canReview && (
                <div className="border-border mt-4 flex flex-wrap items-end gap-2 border-t pt-4">
                    <label className="min-w-48 flex-1">
                        <span className={labelClass}>Review note</span>
                        <input
                            className={fieldClass}
                            onChange={(event) =>
                                setReviewReason(event.target.value)
                            }
                            placeholder="Optional reason"
                            value={reviewReason}
                        />
                    </label>
                    <ConfirmDialog
                        confirmLabel="Approve completion"
                        description="Approving marks the task complete and awards its points to the child."
                        onConfirm={() => onReview("APPROVE", reviewReason)}
                        status="success"
                        title="Approve this completion?"
                        trigger={
                            <Button size="sm" variant="primary">
                                Approve
                            </Button>
                        }
                    />
                    <ConfirmDialog
                        confirmLabel="Reject completion"
                        description="Rejecting sends the task back to the child without awarding points."
                        onConfirm={() => onReview("REJECT", reviewReason)}
                        title="Reject this completion?"
                        trigger={
                            <Button size="sm" variant="danger">
                                Reject
                            </Button>
                        }
                    />
                </div>
            )}
        </li>
    );
}

export const taskRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/tasks/$taskId",
    component: TaskDetailPage,
});
