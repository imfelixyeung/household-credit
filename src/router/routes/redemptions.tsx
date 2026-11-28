"use client";

import { Button } from "@heroui/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import type { RedemptionStatus } from "../../db/schema";
import type { RedemptionDto } from "../../server/services/rewards";
import { useTRPC } from "../../trpc/client";
import { rootRoute } from "../root";

const fieldClass =
    "border-border bg-surface text-foreground placeholder:text-muted focus:border-accent w-full rounded-xl border px-3 py-2 text-sm outline-none";
const labelClass = "text-foreground mb-1 block text-sm font-medium";

const statuses: RedemptionStatus[] = [
    "PENDING",
    "APPROVED",
    "REJECTED",
    "FULFILLED",
    "CANCELLED",
];

const statusLabels: Record<RedemptionStatus, string> = {
    PENDING: "Awaiting approval",
    APPROVED: "Approved",
    REJECTED: "Rejected",
    FULFILLED: "Fulfilled",
    CANCELLED: "Cancelled",
};

const statusStyles: Record<RedemptionStatus, string> = {
    PENDING: "bg-warning-100 text-warning-700",
    APPROVED: "bg-success-100 text-success-700",
    REJECTED: "bg-danger-100 text-danger-700",
    FULFILLED: "bg-accent text-accent-foreground",
    CANCELLED: "bg-default text-muted",
};

function errorMessage(error: unknown) {
    return error instanceof Error ? error.message : "Something went wrong.";
}

function formatDate(value: Date | null) {
    if (!value) return "—";
    return new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(value);
}

function RedemptionsPage() {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const [status, setStatus] = useState<RedemptionStatus | "">("");
    const [reasons, setReasons] = useState<Record<string, string>>({});

    const identity = useQuery(
        trpc.tasks.me.queryOptions(undefined, { trpc: { ssr: false } }),
    );
    const isParent = identity.data?.role === "parent";

    const redemptions = useQuery(
        trpc.rewards.listRedemptions.queryOptions(
            { status: status || undefined },
            {
                enabled: Boolean(identity.data),
                trpc: { ssr: false },
            },
        ),
    );

    const invalidate = async () => {
        await Promise.all([
            queryClient.invalidateQueries({ queryKey: trpc.rewards.pathKey() }),
            queryClient.invalidateQueries({ queryKey: trpc.ledger.pathKey() }),
        ]);
    };

    const review = useMutation(
        trpc.rewards.review.mutationOptions({ onSuccess: invalidate }),
    );
    const fulfil = useMutation(
        trpc.rewards.fulfil.mutationOptions({ onSuccess: invalidate }),
    );

    const error =
        identity.error ?? redemptions.error ?? review.error ?? fulfil.error;

    return (
        <div className="mx-auto w-full max-w-6xl">
            <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-foreground text-2xl font-semibold">
                        Redemption requests
                    </h1>
                    <p className="text-muted mt-1 text-sm">
                        {isParent
                            ? "Approve or reject requests, then mark approved rewards as fulfilled."
                            : "Track the status of your reward requests."}
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <label className="block">
                        <span className={labelClass}>Status</span>
                        <select
                            className={fieldClass}
                            onChange={(event) =>
                                setStatus(
                                    event.target.value as RedemptionStatus | "",
                                )
                            }
                            value={status}
                        >
                            <option value="">All</option>
                            {statuses.map((item) => (
                                <option key={item} value={item}>
                                    {statusLabels[item]}
                                </option>
                            ))}
                        </select>
                    </label>
                    <Link
                        className="text-foreground mt-6 rounded-xl px-3 py-2 text-sm font-medium no-underline hover:underline"
                        to="/rewards"
                    >
                        Rewards
                    </Link>
                </div>
            </header>

            {error && (
                <p className="bg-danger-50 text-danger-700 mb-4 rounded-xl px-4 py-3 text-sm">
                    {errorMessage(error)}
                </p>
            )}

            <section className="border-border bg-surface overflow-hidden rounded-2xl border">
                {redemptions.isPending ? (
                    <p className="text-muted px-5 py-8 text-sm">
                        Loading requests…
                    </p>
                ) : redemptions.data && redemptions.data.length > 0 ? (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="border-border border-b">
                                <tr className="text-muted text-xs tracking-wider uppercase">
                                    <th className="px-5 py-3 font-medium">
                                        Requested
                                    </th>
                                    <th className="px-5 py-3 font-medium">
                                        Reward
                                    </th>
                                    {isParent && (
                                        <th className="px-5 py-3 font-medium">
                                            Member
                                        </th>
                                    )}
                                    <th className="px-5 py-3 font-medium">
                                        Cost
                                    </th>
                                    <th className="px-5 py-3 font-medium">
                                        Status
                                    </th>
                                    <th className="px-5 py-3 font-medium">
                                        Review
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {redemptions.data.map((item: RedemptionDto) => (
                                    <tr
                                        key={item.id}
                                        className="border-border border-b last:border-b-0"
                                    >
                                        <td className="text-muted px-5 py-3 whitespace-nowrap">
                                            {formatDate(item.requestedAt)}
                                        </td>
                                        <td className="text-foreground px-5 py-3">
                                            <span className="font-medium">
                                                {item.rewardName}
                                            </span>
                                            {item.reviewReason && (
                                                <span className="text-muted mt-1 block text-xs">
                                                    {item.reviewReason}
                                                </span>
                                            )}
                                        </td>
                                        {isParent && (
                                            <td className="text-foreground px-5 py-3">
                                                {item.memberName}
                                            </td>
                                        )}
                                        <td className="text-foreground px-5 py-3 font-medium">
                                            {item.pointCostSnapshot} pts
                                        </td>
                                        <td className="px-5 py-3">
                                            <span
                                                className={`${statusStyles[item.status]} rounded-full px-2.5 py-1 text-xs font-medium`}
                                            >
                                                {statusLabels[item.status]}
                                            </span>
                                        </td>
                                        <td className="px-5 py-3">
                                            {!isParent ? (
                                                <span className="text-muted text-xs">
                                                    {formatDate(
                                                        item.fulfilledAt ??
                                                            item.reviewedAt,
                                                    )}
                                                </span>
                                            ) : item.status === "PENDING" ? (
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <input
                                                        aria-label={`Review reason for ${item.rewardName}`}
                                                        className={`${fieldClass} max-w-48`}
                                                        onChange={(event) =>
                                                            setReasons(
                                                                (current) => ({
                                                                    ...current,
                                                                    [item.id]:
                                                                        event
                                                                            .target
                                                                            .value,
                                                                }),
                                                            )
                                                        }
                                                        placeholder="Reason (optional)"
                                                        value={
                                                            reasons[item.id] ??
                                                            ""
                                                        }
                                                    />
                                                    <Button
                                                        isDisabled={
                                                            review.isPending
                                                        }
                                                        onPress={() =>
                                                            review.mutate({
                                                                decision:
                                                                    "APPROVE",
                                                                redemptionId:
                                                                    item.id,
                                                                reason: reasons[
                                                                    item.id
                                                                ],
                                                            })
                                                        }
                                                        variant="primary"
                                                    >
                                                        Approve
                                                    </Button>
                                                    <Button
                                                        isDisabled={
                                                            review.isPending
                                                        }
                                                        onPress={() =>
                                                            review.mutate({
                                                                decision:
                                                                    "REJECT",
                                                                redemptionId:
                                                                    item.id,
                                                                reason: reasons[
                                                                    item.id
                                                                ],
                                                            })
                                                        }
                                                        variant="ghost"
                                                    >
                                                        Reject
                                                    </Button>
                                                </div>
                                            ) : item.status === "APPROVED" ? (
                                                <Button
                                                    isDisabled={
                                                        fulfil.isPending
                                                    }
                                                    onPress={() =>
                                                        fulfil.mutate({
                                                            redemptionId:
                                                                item.id,
                                                        })
                                                    }
                                                    variant="primary"
                                                >
                                                    Mark fulfilled
                                                </Button>
                                            ) : (
                                                <span className="text-muted text-xs">
                                                    {formatDate(
                                                        item.fulfilledAt ??
                                                            item.reviewedAt,
                                                    )}
                                                </span>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <p className="text-muted px-5 py-8 text-sm">
                        No redemption requests yet.
                    </p>
                )}
            </section>
        </div>
    );
}

export const redemptionsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/rewards/requests",
    component: RedemptionsPage,
});
