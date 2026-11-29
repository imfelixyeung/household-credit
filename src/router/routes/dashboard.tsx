"use client";

import { buttonVariants, Card, Chip, Table } from "@heroui/react";
import { useQuery } from "@tanstack/react-query";
import { createRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight, Coins, Gift, ListChecks, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import { Alert } from "../../components/ui/alert";
import {
    EmptyStateCard,
    PageLoading,
    StateError,
} from "../../components/ui/states";
import type { LedgerHistoryEntry } from "../../server/services/points";
import { useTRPC } from "../../trpc/client";
import { rootRoute } from "../root";

function errorMessage(error: unknown) {
    return error instanceof Error ? error.message : "Something went wrong.";
}

function formatDate(value: Date) {
    return new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
    }).format(value);
}

function StatCard({
    icon,
    label,
    value,
    hint,
}: {
    icon: ReactNode;
    label: string;
    value: string | number;
    hint?: string;
}) {
    return (
        <Card className="gap-2 p-4">
            <div className="text-accent flex items-center gap-2 text-xs font-semibold tracking-wider uppercase">
                {icon}
                {label}
            </div>
            <p className="text-foreground text-3xl font-semibold">{value}</p>
            {hint ? <p className="text-muted text-xs">{hint}</p> : null}
        </Card>
    );
}

function OverviewCard({
    children,
    action,
    description,
    title,
}: {
    children: ReactNode;
    action?: { href: string; label: string };
    description?: string;
    title: string;
}) {
    return (
        <Card className="h-full min-w-0">
            <Card.Header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <Card.Title>{title}</Card.Title>
                    {description ? (
                        <Card.Description>{description}</Card.Description>
                    ) : null}
                </div>
                {action ? (
                    <a
                        className={`${buttonVariants({ size: "sm", variant: "ghost" })} shrink-0`}
                        href={action.href}
                    >
                        {action.label}
                        <ArrowUpRight aria-hidden="true" className="size-4" />
                    </a>
                ) : null}
            </Card.Header>
            <Card.Content className="min-w-0">{children}</Card.Content>
        </Card>
    );
}

function RecentActivity({ entries }: { entries: LedgerHistoryEntry[] }) {
    if (entries.length === 0) {
        return (
            <EmptyStateCard
                description="Completed tasks and redeemed rewards will appear here."
                title="No points activity yet"
            />
        );
    }

    return (
        <Table variant="secondary">
            <Table.ScrollContainer>
                <Table.Content
                    aria-label="Recent points activity"
                    className="min-w-[460px]"
                >
                    <Table.Header className="tracking-wider uppercase">
                        <Table.Column isRowHeader>Activity</Table.Column>
                        <Table.Column>Date</Table.Column>
                        <Table.Column className="text-end">Points</Table.Column>
                    </Table.Header>
                    <Table.Body>
                        {entries.map((entry) => (
                            <Table.Row id={entry.id} key={entry.id}>
                                <Table.Cell className="max-w-56 truncate">
                                    {entry.description}
                                </Table.Cell>
                                <Table.Cell className="text-muted whitespace-nowrap">
                                    {formatDate(entry.createdAt)}
                                </Table.Cell>
                                <Table.Cell
                                    className={`text-end font-semibold whitespace-nowrap ${
                                        entry.points > 0
                                            ? "text-success-700"
                                            : "text-danger-700"
                                    }`}
                                >
                                    {entry.points > 0 ? "+" : ""}
                                    {entry.points}
                                </Table.Cell>
                            </Table.Row>
                        ))}
                    </Table.Body>
                </Table.Content>
            </Table.ScrollContainer>
        </Table>
    );
}

function ParentDashboard() {
    const trpc = useTRPC();
    const balances = useQuery(
        trpc.ledger.balances.queryOptions(undefined, { trpc: { ssr: false } }),
    );
    const taskApprovals = useQuery(
        trpc.tasks.listPendingApprovals.queryOptions(undefined, {
            trpc: { ssr: false },
        }),
    );
    const rewardRequests = useQuery(
        trpc.rewards.listRedemptions.queryOptions(
            { status: "PENDING", limit: 10 },
            { trpc: { ssr: false } },
        ),
    );
    const history = useQuery(
        trpc.ledger.history.queryOptions(
            { limit: 5 },
            { trpc: { ssr: false } },
        ),
    );

    if (
        balances.isPending ||
        taskApprovals.isPending ||
        rewardRequests.isPending ||
        history.isPending
    ) {
        return <PageLoading />;
    }

    const error =
        balances.error ??
        taskApprovals.error ??
        rewardRequests.error ??
        history.error;
    if (error) {
        return (
            <StateError
                message={errorMessage(error)}
                onRetry={() => {
                    void balances.refetch();
                    void taskApprovals.refetch();
                    void rewardRequests.refetch();
                    void history.refetch();
                }}
            />
        );
    }

    const children = balances.data ?? [];
    const totalPoints = children.reduce(
        (total, member) => total + member.balance,
        0,
    );
    const approvals = taskApprovals.data ?? [];
    const requests = rewardRequests.data ?? [];
    const entries = history.data ?? [];

    return (
        <div className="grid gap-4">
            <section
                aria-label="Household summary"
                className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
            >
                <StatCard
                    hint="Children in this household"
                    icon={<Sparkles className="size-4" />}
                    label="Household"
                    value={children.length}
                />
                <StatCard
                    hint="Combined ledger balance"
                    icon={<Coins className="size-4" />}
                    label="Total points"
                    value={totalPoints}
                />
                <StatCard
                    hint="Tasks waiting for review"
                    icon={<ListChecks className="size-4" />}
                    label="Task approvals"
                    value={approvals.length}
                />
                <StatCard
                    hint="Rewards waiting for review"
                    icon={<Gift className="size-4" />}
                    label="Requests"
                    value={requests.length}
                />
            </section>

            {approvals.length + requests.length > 0 ? (
                <Alert status="warning">
                    <Alert.Indicator />
                    <Alert.Content>
                        <Alert.Title>Your attention is needed</Alert.Title>
                        <Alert.Description>
                            {approvals.length} task{" "}
                            {approvals.length === 1
                                ? "completion"
                                : "completions"}{" "}
                            and {requests.length} reward{" "}
                            {requests.length === 1 ? "request" : "requests"} are
                            waiting for review.
                        </Alert.Description>
                    </Alert.Content>
                </Alert>
            ) : null}

            <section className="grid gap-4 lg:grid-cols-2">
                <OverviewCard
                    action={{ href: "/tasks", label: "Open tasks" }}
                    description="Completions submitted by your children"
                    title="Task approvals"
                >
                    {approvals.length === 0 ? (
                        <EmptyStateCard
                            description="No task completions are waiting for approval."
                            title="All caught up"
                        />
                    ) : (
                        <ul className="divide-border divide-y text-sm">
                            {approvals.slice(0, 5).map((approval) => (
                                <li
                                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                                    key={approval.id}
                                >
                                    <div className="min-w-0">
                                        <p className="text-foreground truncate font-medium">
                                            {approval.taskName}
                                        </p>
                                        <p className="text-muted text-xs">
                                            Due{" "}
                                            {approval.dueAt
                                                ? formatDate(approval.dueAt)
                                                : "no date"}
                                        </p>
                                    </div>
                                    <Link
                                        className={buttonVariants({
                                            size: "sm",
                                            variant: "outline",
                                        })}
                                        params={{ taskId: approval.taskId }}
                                        to="/tasks/$taskId"
                                    >
                                        Review
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    )}
                </OverviewCard>

                <OverviewCard
                    action={{ href: "/rewards/requests", label: "Review all" }}
                    description="Reward requests from your children"
                    title="Reward requests"
                >
                    {requests.length === 0 ? (
                        <EmptyStateCard
                            description="New reward requests will appear here."
                            title="No pending requests"
                        />
                    ) : (
                        <ul className="divide-border divide-y text-sm">
                            {requests.slice(0, 5).map((request) => (
                                <li
                                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                                    key={request.id}
                                >
                                    <div className="min-w-0">
                                        <p className="text-foreground truncate font-medium">
                                            {request.rewardName}
                                        </p>
                                        <p className="text-muted text-xs">
                                            {request.memberName} ·{" "}
                                            {request.pointCostSnapshot} pts
                                        </p>
                                    </div>
                                    <Chip
                                        color="warning"
                                        size="sm"
                                        variant="soft"
                                    >
                                        Pending
                                    </Chip>
                                </li>
                            ))}
                        </ul>
                    )}
                </OverviewCard>
            </section>

            <section className="grid gap-4 lg:grid-cols-2">
                <OverviewCard
                    action={{ href: "/history", label: "Full history" }}
                    description="Current ledger balances"
                    title="Household points"
                >
                    {children.length === 0 ? (
                        <EmptyStateCard
                            description="Add children to your household to start tracking points."
                            title="No children yet"
                        />
                    ) : (
                        <ul className="divide-border divide-y text-sm">
                            {children.map((member) => (
                                <li
                                    className="flex items-center justify-between gap-3 py-2"
                                    key={member.memberUserId}
                                >
                                    <span className="text-foreground truncate font-medium">
                                        {member.name || member.memberUserId}
                                    </span>
                                    <Chip
                                        color="accent"
                                        size="sm"
                                        variant="soft"
                                    >
                                        {member.balance} pts
                                    </Chip>
                                </li>
                            ))}
                        </ul>
                    )}
                </OverviewCard>

                <OverviewCard
                    action={{ href: "/history", label: "View ledger" }}
                    description="Latest points movements"
                    title="Recent activity"
                >
                    <RecentActivity entries={entries} />
                </OverviewCard>
            </section>
        </div>
    );
}

function ChildDashboard() {
    const trpc = useTRPC();
    const identity = useQuery(
        trpc.tasks.me.queryOptions(undefined, { trpc: { ssr: false } }),
    );
    const balances = useQuery(
        trpc.ledger.balances.queryOptions(undefined, { trpc: { ssr: false } }),
    );
    const tasks = useQuery(
        trpc.tasks.list.queryOptions(undefined, { trpc: { ssr: false } }),
    );
    const rewards = useQuery(
        trpc.rewards.list.queryOptions(undefined, { trpc: { ssr: false } }),
    );
    const requests = useQuery(
        trpc.rewards.listRedemptions.queryOptions(
            { status: "PENDING", limit: 5 },
            { trpc: { ssr: false } },
        ),
    );
    const history = useQuery(
        trpc.ledger.history.queryOptions(
            { limit: 5 },
            { trpc: { ssr: false } },
        ),
    );

    if (
        balances.isPending ||
        tasks.isPending ||
        rewards.isPending ||
        requests.isPending ||
        history.isPending
    ) {
        return <PageLoading />;
    }

    const error =
        balances.error ??
        tasks.error ??
        rewards.error ??
        requests.error ??
        history.error;
    if (error) {
        return (
            <StateError
                message={errorMessage(error)}
                onRetry={() => {
                    void balances.refetch();
                    void tasks.refetch();
                    void rewards.refetch();
                    void requests.refetch();
                    void history.refetch();
                }}
            />
        );
    }

    const balance =
        balances.data?.find(
            (member) => member.memberUserId === identity.data?.userId,
        )?.balance ?? 0;
    const taskList = tasks.data ?? [];
    const openTasks = taskList.filter((task) => task.openOccurrenceCount > 0);
    const rewardList = rewards.data ?? [];
    const affordableRewards = rewardList.filter(
        (reward) => reward.pointCost <= balance,
    );
    const pendingRequests = requests.data ?? [];
    const entries = history.data ?? [];

    return (
        <div className="grid gap-4">
            <section
                aria-label="Your summary"
                className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
            >
                <StatCard
                    hint="Available to spend"
                    icon={<Coins className="size-4" />}
                    label="Your points"
                    value={balance}
                />
                <StatCard
                    hint="Tasks ready to complete"
                    icon={<ListChecks className="size-4" />}
                    label="Open tasks"
                    value={openTasks.length}
                />
                <StatCard
                    hint="Rewards you can request"
                    icon={<Gift className="size-4" />}
                    label="Affordable"
                    value={affordableRewards.length}
                />
                <StatCard
                    hint="Awaiting parent approval"
                    icon={<Sparkles className="size-4" />}
                    label="Requests"
                    value={pendingRequests.length}
                />
            </section>

            <section className="grid gap-4 lg:grid-cols-2">
                <OverviewCard
                    action={{ href: "/tasks", label: "All tasks" }}
                    description="Tasks assigned to you"
                    title="Your next tasks"
                >
                    {openTasks.length === 0 ? (
                        <EmptyStateCard
                            action={{ label: "Browse tasks", to: "/tasks" }}
                            description="You are all caught up. Check back for new chores."
                            title="Nothing due right now"
                        />
                    ) : (
                        <ul className="divide-border divide-y text-sm">
                            {openTasks.slice(0, 5).map((task) => (
                                <li
                                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                                    key={task.id}
                                >
                                    <div className="min-w-0">
                                        <p className="text-foreground truncate font-medium">
                                            {task.name}
                                        </p>
                                        <p className="text-muted text-xs">
                                            {task.openOccurrenceCount} open ·{" "}
                                            {task.points} pts
                                        </p>
                                    </div>
                                    <Link
                                        className={buttonVariants({
                                            size: "sm",
                                            variant: "outline",
                                        })}
                                        params={{ taskId: task.id }}
                                        to="/tasks/$taskId"
                                    >
                                        Open
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    )}
                </OverviewCard>

                <OverviewCard
                    action={{ href: "/rewards", label: "All rewards" }}
                    description="Rewards available in your household"
                    title="Rewards to aim for"
                >
                    {rewardList.length === 0 ? (
                        <EmptyStateCard
                            description="Ask a parent to add a reward to the catalogue."
                            title="No rewards available"
                        />
                    ) : (
                        <ul className="divide-border divide-y text-sm">
                            {rewardList.slice(0, 5).map((reward) => (
                                <li
                                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                                    key={reward.id}
                                >
                                    <span className="text-foreground min-w-0 truncate font-medium">
                                        {reward.name}
                                    </span>
                                    <Chip
                                        color={
                                            reward.pointCost <= balance
                                                ? "success"
                                                : "default"
                                        }
                                        size="sm"
                                        variant="soft"
                                    >
                                        {reward.pointCost} pts
                                    </Chip>
                                </li>
                            ))}
                        </ul>
                    )}
                </OverviewCard>
            </section>

            <OverviewCard
                action={{ href: "/history", label: "Full history" }}
                description="Your latest points movements"
                title="Recent activity"
            >
                <RecentActivity entries={entries} />
            </OverviewCard>
        </div>
    );
}

function DashboardPage() {
    const trpc = useTRPC();
    const identity = useQuery(
        trpc.tasks.me.queryOptions(undefined, { trpc: { ssr: false } }),
    );

    if (identity.isPending) return <PageLoading />;
    if (identity.error) {
        return (
            <StateError
                message={errorMessage(identity.error)}
                onRetry={() => void identity.refetch()}
            />
        );
    }
    if (!identity.data) return null;

    const roleLabel = identity.data.role === "parent" ? "Parent" : "Child";

    return (
        <div className="mx-auto grid w-full max-w-6xl gap-6">
            <header className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <p className="text-accent text-xs font-semibold tracking-wider uppercase">
                        Household credit
                    </p>
                    <h1 className="text-foreground mt-1 text-3xl font-semibold">
                        {roleLabel} dashboard
                    </h1>
                    <p className="text-muted mt-1 text-sm">
                        {identity.data.role === "parent"
                            ? "Review household progress and keep rewards moving."
                            : "Track your points, tasks, and rewards in one place."}
                    </p>
                </div>
            </header>

            {identity.data.role === "parent" ? (
                <ParentDashboard />
            ) : (
                <ChildDashboard />
            )}
        </div>
    );
}

export const dashboardRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: DashboardPage,
});
