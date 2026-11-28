"use client";

import { Button } from "@heroui/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Alert } from "../../components/ui/alert";
import {
    EmptyStateCard,
    PageLoading,
    StateError,
} from "../../components/ui/states";
import { useTRPC } from "../../trpc/client";
import { rootRoute } from "../root";

const fieldClass =
    "border-border bg-surface text-foreground placeholder:text-muted focus:border-accent w-full rounded-xl border px-3 py-2 text-sm outline-none";
const labelClass = "text-foreground mb-1 block text-sm font-medium";
const cardClass =
    "border-border bg-surface hover:border-accent block rounded-2xl border p-5 no-underline transition-colors";

type TaskType = "ONE_OFF" | "RECURRING";
type RecurrenceType = "DAILY" | "WEEKLY" | "MONTHLY";

interface FormState {
    name: string;
    description: string;
    points: string;
    taskType: TaskType;
    recurrenceType: RecurrenceType;
    interval: string;
    approvalRequired: boolean;
    isActive: boolean;
    dueAt: string;
    assignments: string[];
}

const initialForm: FormState = {
    name: "",
    description: "",
    points: "1",
    taskType: "ONE_OFF",
    recurrenceType: "DAILY",
    interval: "1",
    approvalRequired: true,
    isActive: true,
    dueAt: "",
    assignments: [],
};

function formatDate(value: Date | null) {
    if (!value) return "No due date";
    return new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(value);
}

function errorMessage(error: unknown) {
    return error instanceof Error ? error.message : "Something went wrong.";
}

function TasksPage() {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState<FormState>(initialForm);

    const identity = useQuery(
        trpc.tasks.me.queryOptions(undefined, { trpc: { ssr: false } }),
    );
    const tasks = useQuery(
        trpc.tasks.list.queryOptions(undefined, { trpc: { ssr: false } }),
    );
    const assignees = useQuery({
        ...trpc.tasks.listAssignees.queryOptions(undefined, {
            trpc: { ssr: false },
        }),
        enabled: identity.data?.role === "parent",
    });

    const invalidateTasks = () =>
        queryClient.invalidateQueries({ queryKey: trpc.tasks.pathKey() });

    const createTask = useMutation(
        trpc.tasks.create.mutationOptions({
            onSuccess: async () => {
                setForm(initialForm);
                setShowForm(false);
                await invalidateTasks();
            },
        }),
    );

    const isParent = identity.data?.role === "parent";
    const actionError = createTask.error;

    return (
        <div className="mx-auto w-full max-w-5xl">
            <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-foreground text-2xl font-semibold">
                        Tasks
                    </h1>
                    <p className="text-muted mt-1 text-sm">
                        Create chores, assign them, and track completions.
                    </p>
                </div>
                {isParent && (
                    <Button
                        onPress={() => setShowForm((open) => !open)}
                        variant="primary"
                    >
                        {showForm ? "Cancel" : "New task"}
                    </Button>
                )}
            </header>

            {actionError && (
                <div className="mb-4">
                    <Alert status="danger">
                        <Alert.Indicator />
                        <Alert.Content>
                            <Alert.Title>Task could not be created</Alert.Title>
                            <Alert.Description>
                                {errorMessage(actionError)}
                            </Alert.Description>
                        </Alert.Content>
                    </Alert>
                </div>
            )}

            {isParent && showForm && (
                <form
                    className="border-border bg-surface mb-6 rounded-2xl border p-5"
                    onSubmit={(event) => {
                        event.preventDefault();
                        createTask.mutate({
                            name: form.name,
                            description: form.description || null,
                            points: Number(form.points),
                            taskType: form.taskType,
                            ...(form.taskType === "RECURRING"
                                ? {
                                      recurrenceType: form.recurrenceType,
                                      interval: Number(form.interval),
                                  }
                                : {}),
                            approvalRequired: form.approvalRequired,
                            isActive: form.isActive,
                            dueAt: form.dueAt ? new Date(form.dueAt) : null,
                            assignedMemberUserIds: form.assignments,
                        });
                    }}
                >
                    <h2 className="text-foreground mb-4 text-lg font-semibold">
                        Create a task
                    </h2>
                    <div className="grid gap-4 md:grid-cols-2">
                        <label className="block">
                            <span className={labelClass}>Name</span>
                            <input
                                className={fieldClass}
                                onChange={(event) =>
                                    setForm((current) => ({
                                        ...current,
                                        name: event.target.value,
                                    }))
                                }
                                required
                                value={form.name}
                            />
                        </label>
                        <label className="block">
                            <span className={labelClass}>Points</span>
                            <input
                                className={fieldClass}
                                min={0}
                                onChange={(event) =>
                                    setForm((current) => ({
                                        ...current,
                                        points: event.target.value,
                                    }))
                                }
                                required
                                type="number"
                                value={form.points}
                            />
                        </label>
                        <label className="block md:col-span-2">
                            <span className={labelClass}>Description</span>
                            <textarea
                                className={fieldClass}
                                onChange={(event) =>
                                    setForm((current) => ({
                                        ...current,
                                        description: event.target.value,
                                    }))
                                }
                                rows={2}
                                value={form.description}
                            />
                        </label>
                        <label className="block">
                            <span className={labelClass}>Type</span>
                            <select
                                className={fieldClass}
                                onChange={(event) =>
                                    setForm((current) => ({
                                        ...current,
                                        taskType: event.target
                                            .value as TaskType,
                                    }))
                                }
                                value={form.taskType}
                            >
                                <option value="ONE_OFF">One-off</option>
                                <option value="RECURRING">Recurring</option>
                            </select>
                        </label>
                        {form.taskType === "RECURRING" && (
                            <>
                                <label className="block">
                                    <span className={labelClass}>Repeats</span>
                                    <select
                                        className={fieldClass}
                                        onChange={(event) =>
                                            setForm((current) => ({
                                                ...current,
                                                recurrenceType: event.target
                                                    .value as RecurrenceType,
                                            }))
                                        }
                                        value={form.recurrenceType}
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
                                            setForm((current) => ({
                                                ...current,
                                                interval: event.target.value,
                                            }))
                                        }
                                        type="number"
                                        value={form.interval}
                                    />
                                </label>
                            </>
                        )}
                        <label className="block">
                            <span className={labelClass}>First due date</span>
                            <input
                                className={fieldClass}
                                onChange={(event) =>
                                    setForm((current) => ({
                                        ...current,
                                        dueAt: event.target.value,
                                    }))
                                }
                                type="datetime-local"
                                value={form.dueAt}
                            />
                        </label>
                        <label className="block">
                            <span className={labelClass}>Assign to</span>
                            <select
                                className={fieldClass}
                                multiple
                                onChange={(event) =>
                                    setForm((current) => ({
                                        ...current,
                                        assignments: Array.from(
                                            event.target.selectedOptions,
                                        ).map((option) => option.value),
                                    }))
                                }
                                value={form.assignments}
                            >
                                {assignees.data?.map((member) => (
                                    <option
                                        key={member.userId}
                                        value={member.userId}
                                    >
                                        {member.name || member.userId}
                                    </option>
                                ))}
                            </select>
                            <span className="text-muted mt-1 block text-xs">
                                Hold Ctrl/Cmd to select more than one child.
                            </span>
                        </label>
                        <label className="text-foreground flex items-center gap-2 text-sm">
                            <input
                                checked={form.approvalRequired}
                                onChange={(event) =>
                                    setForm((current) => ({
                                        ...current,
                                        approvalRequired: event.target.checked,
                                    }))
                                }
                                type="checkbox"
                            />
                            Require parent approval
                        </label>
                        <label className="text-foreground flex items-center gap-2 text-sm">
                            <input
                                checked={form.isActive}
                                onChange={(event) =>
                                    setForm((current) => ({
                                        ...current,
                                        isActive: event.target.checked,
                                    }))
                                }
                                type="checkbox"
                            />
                            Active
                        </label>
                    </div>
                    <div className="mt-5 flex justify-end">
                        <Button
                            isDisabled={createTask.isPending}
                            type="submit"
                            variant="primary"
                        >
                            {createTask.isPending ? "Creating…" : "Create task"}
                        </Button>
                    </div>
                </form>
            )}

            {identity.isLoading || tasks.isLoading ? (
                <PageLoading />
            ) : identity.error || tasks.error ? (
                <StateError
                    message={errorMessage(identity.error ?? tasks.error)}
                    onRetry={() => {
                        void identity.refetch();
                        void tasks.refetch();
                    }}
                />
            ) : tasks.data?.length === 0 ? (
                <EmptyStateCard
                    description={
                        isParent
                            ? "Create the first chore for your household."
                            : "Ask a parent to assign a task to you."
                    }
                    title="No tasks yet"
                />
            ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {tasks.data?.map((task) => (
                        <Link
                            className={cardClass}
                            key={task.id}
                            params={{ taskId: task.id }}
                            to="/tasks/$taskId"
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <p className="text-foreground truncate font-semibold">
                                        {task.name}
                                    </p>
                                    {task.description && (
                                        <p className="text-muted mt-1 line-clamp-2 text-sm">
                                            {task.description}
                                        </p>
                                    )}
                                </div>
                                <span className="bg-accent text-accent-foreground shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold">
                                    {task.points} pts
                                </span>
                            </div>
                            <div className="text-muted mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                                <span>
                                    {task.taskType === "RECURRING"
                                        ? `${task.recurrenceType?.toLowerCase()} · every ${task.recurrence?.interval}`
                                        : "One-off"}
                                </span>
                                <span>{formatDate(task.dueAt)}</span>
                                {!task.isActive && <span>Inactive</span>}
                                <span>{task.openOccurrenceCount} open</span>
                            </div>
                        </Link>
                    ))}
                </div>
            )}
        </div>
    );
}

export const tasksRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/tasks",
    component: TasksPage,
});
