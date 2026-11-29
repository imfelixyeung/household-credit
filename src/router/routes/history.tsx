"use client";

import { Button, Table } from "@heroui/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Alert } from "../../components/ui/alert";
import { ConfirmDialog } from "../../components/ui/confirm-dialog";
import {
    EmptyStateCard,
    PageLoading,
    StateError,
} from "../../components/ui/states";
import type {
    LedgerHistoryEntry,
    MemberBalanceDto,
} from "../../server/services/points";
import { useTRPC } from "../../trpc/client";
import { rootRoute } from "../root";

const fieldClass =
    "border-border bg-surface text-foreground placeholder:text-muted focus:border-accent w-full rounded-xl border px-3 py-2 text-sm outline-none";
const labelClass = "text-foreground mb-1 block text-sm font-medium";

type AdjustmentType = "BONUS" | "DEDUCTION";

const typeLabels: Record<LedgerHistoryEntry["type"], string> = {
    TASK_REWARD: "Task reward",
    MANUAL_BONUS: "Manual bonus",
    MANUAL_DEDUCTION: "Manual deduction",
    REWARD_REDEMPTION: "Reward redemption",
    REVERSAL: "Reversal",
};

const typeStyles: Record<LedgerHistoryEntry["type"], string> = {
    TASK_REWARD: "bg-success-100 text-success-700",
    MANUAL_BONUS: "bg-success-100 text-success-700",
    MANUAL_DEDUCTION: "bg-danger-100 text-danger-700",
    REWARD_REDEMPTION: "bg-danger-100 text-danger-700",
    REVERSAL: "bg-default text-muted",
};

function errorMessage(error: unknown) {
    return error instanceof Error ? error.message : "Something went wrong.";
}

function formatDate(value: Date) {
    return new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(value);
}

function formatPoints(value: number) {
    return value > 0 ? `+${value}` : String(value);
}

function BalanceCard({ balance }: { balance: MemberBalanceDto }) {
    return (
        <div className="border-border bg-surface rounded-2xl border p-4">
            <p className="text-muted text-xs font-semibold tracking-wider uppercase">
                {balance.name || balance.memberUserId}
            </p>
            <p className="text-foreground mt-2 text-2xl font-semibold">
                {balance.balance}
            </p>
            <p className="text-muted mt-1 text-xs">
                {balance.transactionCount} ledger{" "}
                {balance.transactionCount === 1 ? "entry" : "entries"}
            </p>
        </div>
    );
}

function AdjustmentForm({
    memberUserId,
    members,
    onSaved,
}: {
    memberUserId: string;
    members: MemberBalanceDto[];
    onSaved: () => Promise<unknown>;
}) {
    const trpc = useTRPC();
    const [type, setType] = useState<AdjustmentType>("BONUS");
    const [points, setPoints] = useState("");
    const [reason, setReason] = useState("");

    const adjust = useMutation(
        trpc.ledger.adjust.mutationOptions({
            onSuccess: async () => {
                setPoints("");
                setReason("");
                await onSaved();
            },
        }),
    );

    const memberName =
        members.find((member) => member.memberUserId === memberUserId)?.name ||
        memberUserId;

    return (
        <form
            className="border-border bg-surface rounded-2xl border p-5"
            onSubmit={(event) => {
                event.preventDefault();
                const amount = Number(points);
                adjust.mutate({
                    memberUserId,
                    points: type === "BONUS" ? amount : -amount,
                    reason,
                });
            }}
        >
            <h2 className="text-foreground mb-1 text-lg font-semibold">
                Adjust points
            </h2>
            <p className="text-muted mb-4 text-sm">For {memberName}</p>
            <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                    <span className={labelClass}>Type</span>
                    <select
                        className={fieldClass}
                        onChange={(event) =>
                            setType(event.target.value as AdjustmentType)
                        }
                        value={type}
                    >
                        <option value="BONUS">Bonus</option>
                        <option value="DEDUCTION">Deduction</option>
                    </select>
                </label>
                <label className="block">
                    <span className={labelClass}>Points</span>
                    <input
                        className={fieldClass}
                        min={1}
                        onChange={(event) => setPoints(event.target.value)}
                        required
                        type="number"
                        value={points}
                    />
                </label>
                <label className="block sm:col-span-2">
                    <span className={labelClass}>Reason</span>
                    <input
                        className={fieldClass}
                        maxLength={500}
                        onChange={(event) => setReason(event.target.value)}
                        placeholder="Explain this adjustment"
                        required
                        value={reason}
                    />
                </label>
            </div>
            {adjust.error && (
                <p className="text-danger-700 mt-3 text-sm">
                    {errorMessage(adjust.error)}
                </p>
            )}
            <div className="mt-5 flex justify-end">
                <Button
                    isDisabled={adjust.isPending}
                    type="submit"
                    variant="primary"
                >
                    {adjust.isPending ? "Saving…" : "Post adjustment"}
                </Button>
            </div>
        </form>
    );
}

function HistoryPage() {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const [selectedChildId, setSelectedChildId] = useState("");
    const [reversalReasons, setReversalReasons] = useState<
        Record<string, string>
    >({});

    const identity = useQuery(
        trpc.tasks.me.queryOptions(undefined, { trpc: { ssr: false } }),
    );
    const balances = useQuery(
        trpc.ledger.balances.queryOptions(undefined, { trpc: { ssr: false } }),
    );

    const isParent = identity.data?.role === "parent";
    const memberUserId =
        identity.data?.role === "child"
            ? identity.data.userId
            : selectedChildId || balances.data?.[0]?.memberUserId;

    const history = useQuery(
        trpc.ledger.history.queryOptions(
            { memberUserId, limit: 100 },
            {
                enabled: Boolean(identity.data),
                trpc: { ssr: false },
            },
        ),
    );

    const invalidateLedger = () =>
        queryClient.invalidateQueries({ queryKey: trpc.ledger.pathKey() });

    const reverse = useMutation(
        trpc.ledger.reverse.mutationOptions({ onSuccess: invalidateLedger }),
    );

    const error =
        history.error || balances.error || identity.error || reverse.error;

    return (
        <div className="mx-auto w-full max-w-5xl">
            <header className="mb-6">
                <h1 className="text-foreground text-2xl font-semibold">
                    Points history
                </h1>
                <p className="text-muted mt-1 text-sm">
                    Every points movement is recorded here. Balances are
                    calculated from the ledger.
                </p>
            </header>

            {error && !history.data ? (
                <div className="mb-4">
                    <StateError
                        message={errorMessage(error)}
                        onRetry={() => void history.refetch()}
                    />
                </div>
            ) : error ? (
                <div className="mb-4">
                    <Alert status="danger">
                        <Alert.Indicator />
                        <Alert.Content>
                            <Alert.Title>
                                Unable to refresh the ledger
                            </Alert.Title>
                            <Alert.Description>
                                {errorMessage(error)}
                            </Alert.Description>
                        </Alert.Content>
                    </Alert>
                </div>
            ) : null}

            {isParent && balances.data && balances.data.length > 0 && (
                <label className="mb-6 block max-w-sm">
                    <span className={labelClass}>View child</span>
                    <select
                        className={fieldClass}
                        onChange={(event) =>
                            setSelectedChildId(event.target.value)
                        }
                        value={memberUserId ?? ""}
                    >
                        {balances.data.map((balance) => (
                            <option
                                key={balance.memberUserId}
                                value={balance.memberUserId}
                            >
                                {balance.name || balance.memberUserId}
                            </option>
                        ))}
                    </select>
                </label>
            )}

            {balances.isPending ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="border-border bg-surface h-28 animate-pulse rounded-2xl border" />
                    <div className="border-border bg-surface h-28 animate-pulse rounded-2xl border" />
                    <div className="border-border bg-surface hidden h-28 animate-pulse rounded-2xl border lg:block" />
                </div>
            ) : balances.data && balances.data.length > 0 ? (
                <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {balances.data.map((balance) => (
                        <BalanceCard
                            key={balance.memberUserId}
                            balance={balance}
                        />
                    ))}
                </div>
            ) : (
                <p className="text-muted bg-surface border-border mb-6 rounded-2xl border px-4 py-5 text-sm">
                    No household members with ledger balances yet.
                </p>
            )}

            {isParent && memberUserId && (
                <div className="mb-6">
                    <AdjustmentForm
                        memberUserId={memberUserId}
                        members={balances.data ?? []}
                        onSaved={invalidateLedger}
                    />
                </div>
            )}

            <section className="border-border bg-surface overflow-hidden rounded-2xl border">
                <div className="border-border border-b px-5 py-4">
                    <h2 className="text-foreground text-lg font-semibold">
                        Ledger
                    </h2>
                </div>
                {history.isPending ? (
                    <div className="p-5">
                        <PageLoading />
                    </div>
                ) : history.data && history.data.length > 0 ? (
                    <Table variant="secondary">
                        <Table.ScrollContainer>
                            <Table.Content
                                aria-label="Points ledger"
                                className="min-w-[640px]"
                            >
                                <Table.Header className="tracking-wider uppercase">
                                    <Table.Column isRowHeader>
                                        Date
                                    </Table.Column>
                                    <Table.Column>Description</Table.Column>
                                    <Table.Column>Type</Table.Column>
                                    <Table.Column className="text-end">
                                        Change
                                    </Table.Column>
                                    <Table.Column className="text-end">
                                        Balance
                                    </Table.Column>
                                    {isParent ? (
                                        <Table.Column className="text-end">
                                            Actions
                                        </Table.Column>
                                    ) : null}
                                </Table.Header>
                                <Table.Body>
                                    {history.data.map((entry) => (
                                        <Table.Row id={entry.id} key={entry.id}>
                                            <Table.Cell className="text-muted whitespace-nowrap">
                                                {formatDate(entry.createdAt)}
                                            </Table.Cell>
                                            <Table.Cell>
                                                {entry.description}
                                            </Table.Cell>
                                            <Table.Cell>
                                                <span
                                                    className={`${typeStyles[entry.type]} rounded-full px-2.5 py-1 text-xs font-medium`}
                                                >
                                                    {typeLabels[entry.type]}
                                                </span>
                                            </Table.Cell>
                                            <Table.Cell
                                                className={`text-end font-semibold whitespace-nowrap ${
                                                    entry.points > 0
                                                        ? "text-success-700"
                                                        : "text-danger-700"
                                                }`}
                                            >
                                                {formatPoints(entry.points)}
                                            </Table.Cell>
                                            <Table.Cell className="text-end font-medium">
                                                {entry.balanceAfter}
                                            </Table.Cell>
                                            {isParent ? (
                                                <Table.Cell className="text-end">
                                                    {entry.type ===
                                                    "REVERSAL" ? (
                                                        <span className="text-muted text-xs">
                                                            Corrected
                                                        </span>
                                                    ) : (
                                                        <ConfirmDialog
                                                            confirmLabel="Post reversal"
                                                            description="This appends a compensating entry. The original entry is never changed."
                                                            isDisabled={
                                                                !reversalReasons[
                                                                    entry.id
                                                                ]?.trim() ||
                                                                reverse.isPending
                                                            }
                                                            onConfirm={() =>
                                                                reverse.mutate({
                                                                    reason:
                                                                        reversalReasons[
                                                                            entry
                                                                                .id
                                                                        ] ?? "",
                                                                    transactionId:
                                                                        entry.id,
                                                                })
                                                            }
                                                            title="Reverse this entry?"
                                                            trigger={
                                                                <Button
                                                                    size="sm"
                                                                    variant="ghost"
                                                                >
                                                                    Reverse
                                                                </Button>
                                                            }
                                                        >
                                                            <input
                                                                aria-label="Reason for reversal"
                                                                className={`${fieldClass} mt-3`}
                                                                onChange={(
                                                                    event,
                                                                ) =>
                                                                    setReversalReasons(
                                                                        (
                                                                            current,
                                                                        ) => ({
                                                                            ...current,
                                                                            [entry.id]:
                                                                                event
                                                                                    .target
                                                                                    .value,
                                                                        }),
                                                                    )
                                                                }
                                                                placeholder="Reason for reversal"
                                                                value={
                                                                    reversalReasons[
                                                                        entry.id
                                                                    ] ?? ""
                                                                }
                                                            />
                                                        </ConfirmDialog>
                                                    )}
                                                </Table.Cell>
                                            ) : null}
                                        </Table.Row>
                                    ))}
                                </Table.Body>
                            </Table.Content>
                        </Table.ScrollContainer>
                    </Table>
                ) : (
                    <div className="p-5">
                        <EmptyStateCard
                            description="Completed tasks, adjustments, and redemptions will appear here."
                            title="No ledger entries yet"
                        />
                    </div>
                )}
            </section>
        </div>
    );
}

export const historyRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/history",
    component: HistoryPage,
});
