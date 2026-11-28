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
import type { RedemptionDto, RewardDto } from "../../server/services/rewards";
import { useTRPC } from "../../trpc/client";
import { rootRoute } from "../root";

const fieldClass =
    "border-border bg-surface text-foreground placeholder:text-muted focus:border-accent w-full rounded-xl border px-3 py-2 text-sm outline-none";
const labelClass = "text-foreground mb-1 block text-sm font-medium";

interface RewardFormState {
    name: string;
    description: string;
    imageUrl: string;
    pointCost: string;
    isActive: boolean;
}

function toFormState(reward?: RewardDto): RewardFormState {
    return {
        name: reward?.name ?? "",
        description: reward?.description ?? "",
        imageUrl: reward?.imageUrl ?? "",
        pointCost: String(reward?.pointCost ?? 1),
        isActive: reward?.isActive ?? true,
    };
}

function errorMessage(error: unknown) {
    return error instanceof Error ? error.message : "Something went wrong.";
}

function RewardForm({
    reward,
    onSaved,
    onCancel,
}: {
    reward?: RewardDto;
    onSaved: () => Promise<unknown>;
    onCancel?: () => void;
}) {
    const trpc = useTRPC();
    const [form, setForm] = useState<RewardFormState>(toFormState(reward));
    const isEdit = Boolean(reward);

    const create = useMutation(
        trpc.rewards.create.mutationOptions({ onSuccess: onSaved }),
    );
    const update = useMutation(
        trpc.rewards.update.mutationOptions({ onSuccess: onSaved }),
    );

    const error = create.error ?? update.error;

    return (
        <form
            className="border-border bg-surface rounded-2xl border p-5"
            onSubmit={(event) => {
                event.preventDefault();
                const values = {
                    name: form.name,
                    description: form.description || null,
                    imageUrl: form.imageUrl || null,
                    pointCost: Number(form.pointCost),
                };
                if (reward) {
                    update.mutate({ ...values, id: reward.id });
                } else {
                    create.mutate({ ...values, isActive: form.isActive });
                }
            }}
        >
            <h2 className="text-foreground mb-4 text-lg font-semibold">
                {isEdit ? "Edit reward" : "Create a reward"}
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
                    <span className={labelClass}>Point cost</span>
                    <input
                        className={fieldClass}
                        min={1}
                        onChange={(event) =>
                            setForm((current) => ({
                                ...current,
                                pointCost: event.target.value,
                            }))
                        }
                        required
                        type="number"
                        value={form.pointCost}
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
                <label className="block md:col-span-2">
                    <span className={labelClass}>Image URL (optional)</span>
                    <input
                        className={fieldClass}
                        onChange={(event) =>
                            setForm((current) => ({
                                ...current,
                                imageUrl: event.target.value,
                            }))
                        }
                        type="url"
                        value={form.imageUrl}
                    />
                </label>
                {!isEdit && (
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
                        Available to children
                    </label>
                )}
                {isEdit && (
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
                )}
            </div>
            {error && (
                <p className="text-danger-700 mt-3 text-sm">
                    {errorMessage(error)}
                </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
                {onCancel && (
                    <Button onPress={onCancel} variant="ghost">
                        Cancel
                    </Button>
                )}
                <Button
                    isDisabled={create.isPending || update.isPending}
                    type="submit"
                    variant="primary"
                >
                    {create.isPending || update.isPending
                        ? "Saving…"
                        : isEdit
                          ? "Save changes"
                          : "Create reward"}
                </Button>
            </div>
        </form>
    );
}

function RewardsPage() {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const [showCreate, setShowCreate] = useState(false);
    const [editingId, setEditingId] = useState("");

    const identity = useQuery(
        trpc.tasks.me.queryOptions(undefined, { trpc: { ssr: false } }),
    );
    const isParent = identity.data?.role === "parent";

    const rewards = useQuery(
        trpc.rewards.list.queryOptions(
            { includeInactive: isParent },
            {
                enabled: Boolean(identity.data),
                trpc: { ssr: false },
            },
        ),
    );
    const balances = useQuery(
        trpc.ledger.balances.queryOptions(undefined, { trpc: { ssr: false } }),
    );
    const pending = useQuery({
        ...trpc.rewards.listRedemptions.queryOptions(
            { status: "PENDING" },
            { trpc: { ssr: false } },
        ),
        enabled: identity.data?.role === "child",
    });

    const invalidate = async () => {
        await Promise.all([
            queryClient.invalidateQueries({ queryKey: trpc.rewards.pathKey() }),
            queryClient.invalidateQueries({ queryKey: trpc.ledger.pathKey() }),
        ]);
    };

    const request = useMutation(
        trpc.rewards.request.mutationOptions({ onSuccess: invalidate }),
    );

    const balance =
        balances.data?.find(
            (item) => item.memberUserId === identity.data?.userId,
        )?.balance ?? 0;
    const pendingRewardIds = new Set(
        pending.data?.map((item: RedemptionDto) => item.rewardId) ?? [],
    );

    const error =
        identity.error ?? rewards.error ?? balances.error ?? request.error;

    return (
        <div className="mx-auto w-full max-w-5xl">
            <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-foreground text-2xl font-semibold">
                        Rewards
                    </h1>
                    <p className="text-muted mt-1 text-sm">
                        {isParent
                            ? "Manage the household reward catalogue and review requests."
                            : `Browse rewards with your current balance of ${balance} points.`}
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Link
                        className="text-foreground rounded-xl px-3 py-2 text-sm font-medium no-underline hover:underline"
                        to="/rewards/requests"
                    >
                        {isParent ? "Review requests" : "My requests"}
                    </Link>
                    {isParent && (
                        <Button
                            onPress={() => setShowCreate((open) => !open)}
                            variant="primary"
                        >
                            {showCreate ? "Cancel" : "New reward"}
                        </Button>
                    )}
                </div>
            </header>

            {error && !rewards.data ? (
                <div className="mb-4">
                    <StateError
                        message={errorMessage(error)}
                        onRetry={() => void rewards.refetch()}
                    />
                </div>
            ) : error ? (
                <div className="mb-4">
                    <Alert status="danger">
                        <Alert.Indicator />
                        <Alert.Content>
                            <Alert.Title>Unable to refresh rewards</Alert.Title>
                            <Alert.Description>
                                {errorMessage(error)}
                            </Alert.Description>
                        </Alert.Content>
                    </Alert>
                </div>
            ) : null}

            {isParent && showCreate && (
                <div className="mb-6">
                    <RewardForm
                        onSaved={async () => {
                            setShowCreate(false);
                            await invalidate();
                        }}
                    />
                </div>
            )}

            {identity.isPending || rewards.isPending ? (
                <PageLoading />
            ) : rewards.data && rewards.data.length > 0 ? (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {rewards.data.map((reward) => (
                        <article
                            key={reward.id}
                            className="border-border bg-surface rounded-2xl border p-5"
                        >
                            <div className="flex items-start justify-between gap-4">
                                <div>
                                    <h2 className="text-foreground text-lg font-semibold">
                                        {reward.name}
                                    </h2>
                                    {reward.description && (
                                        <p className="text-muted mt-1 text-sm">
                                            {reward.description}
                                        </p>
                                    )}
                                </div>
                                <span className="bg-accent text-accent-foreground shrink-0 rounded-full px-3 py-1 text-sm font-semibold">
                                    {reward.pointCost} pts
                                </span>
                            </div>
                            {!reward.isActive && (
                                <p className="bg-default text-muted mt-3 inline-flex rounded-full px-2.5 py-1 text-xs font-medium">
                                    Inactive
                                </p>
                            )}
                            <div className="mt-5 flex justify-end">
                                {isParent ? (
                                    <Button
                                        onPress={() =>
                                            setEditingId(
                                                editingId === reward.id
                                                    ? ""
                                                    : reward.id,
                                            )
                                        }
                                        variant="ghost"
                                    >
                                        {editingId === reward.id
                                            ? "Close"
                                            : "Edit"}
                                    </Button>
                                ) : (
                                    <Button
                                        isDisabled={
                                            !reward.isActive ||
                                            balance < reward.pointCost ||
                                            pendingRewardIds.has(reward.id) ||
                                            request.isPending
                                        }
                                        onPress={() =>
                                            request.mutate({
                                                rewardId: reward.id,
                                            })
                                        }
                                        variant="primary"
                                    >
                                        {pendingRewardIds.has(reward.id)
                                            ? "Requested"
                                            : balance < reward.pointCost
                                              ? "Not enough points"
                                              : "Request"}
                                    </Button>
                                )}
                            </div>
                            {isParent && editingId === reward.id && (
                                <div className="border-border mt-5 border-t pt-5">
                                    <RewardForm
                                        onSaved={async () => {
                                            setEditingId("");
                                            await invalidate();
                                        }}
                                        onCancel={() => setEditingId("")}
                                        reward={reward}
                                    />
                                </div>
                            )}
                        </article>
                    ))}
                </div>
            ) : (
                <EmptyStateCard
                    description={
                        isParent
                            ? "Create the first reward for your household."
                            : "Ask a parent to add a reward to the catalogue."
                    }
                    title="No rewards yet"
                />
            )}
        </div>
    );
}

export const rewardsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/rewards",
    component: RewardsPage,
});
