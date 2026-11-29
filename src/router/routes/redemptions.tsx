"use client";

import { Button, Table } from "@heroui/react";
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

            {error && !redemptions.data ? (
                <div className="mb-4">
                    <StateError
                        message={errorMessage(error)}
                        onRetry={() => void redemptions.refetch()}
                    />
                </div>
            ) : error ? (
                <div className="mb-4">
                    <Alert status="danger">
                        <Alert.Indicator />
                        <Alert.Content>
                            <Alert.Title>
                                Unable to refresh requests
                            </Alert.Title>
                            <Alert.Description>
                                {errorMessage(error)}
                            </Alert.Description>
                        </Alert.Content>
                    </Alert>
                </div>
            ) : null}

            <section className="border-border bg-surface overflow-hidden rounded-2xl border">
                {identity.isPending || redemptions.isPending ? (
                    <div className="p-5">
                        <PageLoading />
                    </div>
                ) : redemptions.data && redemptions.data.length > 0 ? (
                    <Table variant="secondary">
                        <Table.ScrollContainer>
                            <Table.Content
                                aria-label="Redemption requests"
                                className="min-w-[720px]"
                            >
                                <Table.Header className="tracking-wider uppercase">
                                    <Table.Column isRowHeader>
                                        Requested
                                    </Table.Column>
                                    <Table.Column>Reward</Table.Column>
                                    {isParent ? (
                                        <Table.Column>Member</Table.Column>
                                    ) : null}
                                    <Table.Column>Cost</Table.Column>
                                    <Table.Column>Status</Table.Column>
                                    <Table.Column>Review</Table.Column>
                                </Table.Header>
                                <Table.Body>
                                    {redemptions.data.map(
                                        (item: RedemptionDto) => (
                                            <Table.Row
                                                id={item.id}
                                                key={item.id}
                                            >
                                                <Table.Cell className="text-muted whitespace-nowrap">
                                                    {formatDate(
                                                        item.requestedAt,
                                                    )}
                                                </Table.Cell>
                                                <Table.Cell>
                                                    <span className="font-medium">
                                                        {item.rewardName}
                                                    </span>
                                                    {item.reviewReason && (
                                                        <span className="text-muted mt-1 block text-xs">
                                                            {item.reviewReason}
                                                        </span>
                                                    )}
                                                </Table.Cell>
                                                {isParent ? (
                                                    <Table.Cell>
                                                        {item.memberName}
                                                    </Table.Cell>
                                                ) : null}
                                                <Table.Cell className="font-medium">
                                                    {item.pointCostSnapshot} pts
                                                </Table.Cell>
                                                <Table.Cell>
                                                    <span
                                                        className={`${statusStyles[item.status]} rounded-full px-2.5 py-1 text-xs font-medium`}
                                                    >
                                                        {
                                                            statusLabels[
                                                                item.status
                                                            ]
                                                        }
                                                    </span>
                                                </Table.Cell>
                                                <Table.Cell>
                                                    {!isParent ? (
                                                        <span className="text-muted text-xs">
                                                            {formatDate(
                                                                item.fulfilledAt ??
                                                                    item.reviewedAt,
                                                            )}
                                                        </span>
                                                    ) : item.status ===
                                                      "PENDING" ? (
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <input
                                                                aria-label={`Review reason for ${item.rewardName}`}
                                                                className={`${fieldClass} max-w-48`}
                                                                onChange={(
                                                                    event,
                                                                ) =>
                                                                    setReasons(
                                                                        (
                                                                            current,
                                                                        ) => ({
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
                                                                    reasons[
                                                                        item.id
                                                                    ] ?? ""
                                                                }
                                                            />
                                                            <ConfirmDialog
                                                                confirmLabel="Approve request"
                                                                description={`Approving will deduct ${item.pointCostSnapshot} points from ${item.memberName}. This cannot be undone automatically.`}
                                                                isDisabled={
                                                                    review.isPending
                                                                }
                                                                onConfirm={() =>
                                                                    review.mutate(
                                                                        {
                                                                            decision:
                                                                                "APPROVE",
                                                                            redemptionId:
                                                                                item.id,
                                                                            reason: reasons[
                                                                                item
                                                                                    .id
                                                                            ],
                                                                        },
                                                                    )
                                                                }
                                                                status="success"
                                                                title="Approve this reward?"
                                                                trigger={
                                                                    <Button
                                                                        isDisabled={
                                                                            review.isPending
                                                                        }
                                                                        size="sm"
                                                                        variant="primary"
                                                                    >
                                                                        Approve
                                                                    </Button>
                                                                }
                                                            />
                                                            <ConfirmDialog
                                                                confirmLabel="Reject request"
                                                                description="The child will see the request as rejected and no points will be deducted."
                                                                isDisabled={
                                                                    review.isPending
                                                                }
                                                                onConfirm={() =>
                                                                    review.mutate(
                                                                        {
                                                                            decision:
                                                                                "REJECT",
                                                                            redemptionId:
                                                                                item.id,
                                                                            reason: reasons[
                                                                                item
                                                                                    .id
                                                                            ],
                                                                        },
                                                                    )
                                                                }
                                                                title="Reject this reward?"
                                                                trigger={
                                                                    <Button
                                                                        isDisabled={
                                                                            review.isPending
                                                                        }
                                                                        size="sm"
                                                                        variant="ghost"
                                                                    >
                                                                        Reject
                                                                    </Button>
                                                                }
                                                            />
                                                        </div>
                                                    ) : item.status ===
                                                      "APPROVED" ? (
                                                        <ConfirmDialog
                                                            confirmLabel="Mark fulfilled"
                                                            description="Confirm that the reward has been given. Points were already deducted at approval."
                                                            isDisabled={
                                                                fulfil.isPending
                                                            }
                                                            onConfirm={() =>
                                                                fulfil.mutate({
                                                                    redemptionId:
                                                                        item.id,
                                                                })
                                                            }
                                                            status="accent"
                                                            title="Mark this reward fulfilled?"
                                                            trigger={
                                                                <Button
                                                                    isDisabled={
                                                                        fulfil.isPending
                                                                    }
                                                                    size="sm"
                                                                    variant="primary"
                                                                >
                                                                    Mark
                                                                    fulfilled
                                                                </Button>
                                                            }
                                                        />
                                                    ) : (
                                                        <span className="text-muted text-xs">
                                                            {formatDate(
                                                                item.fulfilledAt ??
                                                                    item.reviewedAt,
                                                            )}
                                                        </span>
                                                    )}
                                                </Table.Cell>
                                            </Table.Row>
                                        ),
                                    )}
                                </Table.Body>
                            </Table.Content>
                        </Table.ScrollContainer>
                    </Table>
                ) : (
                    <div className="p-5">
                        <EmptyStateCard
                            action={
                                isParent
                                    ? undefined
                                    : {
                                          label: "Browse rewards",
                                          to: "/rewards",
                                      }
                            }
                            description={
                                isParent
                                    ? "Reward requests from your household will appear here."
                                    : "Request a reward from the catalogue to see it here."
                            }
                            title="No redemption requests"
                        />
                    </div>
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
