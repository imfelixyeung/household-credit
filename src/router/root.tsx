"use client";

import { OrganizationSwitcher, UserButton } from "@clerk/clerk-react";
import { Button, Chip, Drawer, Header, useOverlayState } from "@heroui/react";
import { cn, linkVariants } from "@heroui/styles";
import { useQuery } from "@tanstack/react-query";
import { createRootRoute, Link, Outlet } from "@tanstack/react-router";
import { Coins, Gift, History, House, ListTodo, Menu } from "lucide-react";
import { useTRPC } from "../trpc/client";

const linkStyles = linkVariants();

const navigation = [
    { label: "Dashboard", to: "/", icon: House },
    { label: "Tasks", to: "/tasks", icon: ListTodo },
    { label: "Rewards", to: "/rewards", icon: Gift },
    { label: "History", to: "/history", icon: History },
] as const;

function Navigation({ onNavigate }: { onNavigate?: () => void }) {
    return (
        <nav aria-label="Main navigation" className="flex flex-col gap-1 p-3">
            {navigation.map((item) => (
                <Link
                    key={item.to}
                    className={cn(
                        linkStyles.base(),
                        `hover:bg-default [&.active]:bg-default [&.active]:text-foreground flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium no-underline [&.active]:font-semibold`,
                    )}
                    onClick={onNavigate}
                    to={item.to}
                >
                    <item.icon aria-hidden="true" className="size-4" />
                    {item.label}
                </Link>
            ))}
        </nav>
    );
}

function SidebarAccount() {
    return (
        <div className="border-border border-t p-4">
            <OrganizationSwitcher hidePersonal />
            <div className="mt-3">
                <UserButton />
            </div>
        </div>
    );
}

function PointsBadge() {
    const trpc = useTRPC();
    const identity = useQuery(
        trpc.tasks.me.queryOptions(undefined, { trpc: { ssr: false } }),
    );
    const balances = useQuery({
        ...trpc.ledger.balances.queryOptions(undefined, {
            trpc: { ssr: false },
        }),
        enabled: identity.data?.role === "child",
    });

    if (identity.data?.role !== "child") return null;

    const userId = identity.data.userId;
    const balance =
        balances.data?.find((member) => member.memberUserId === userId)
            ?.balance ?? 0;

    return (
        <Chip
            aria-label={`${balance} points`}
            className="shrink-0"
            color="accent"
            size="sm"
            variant="soft"
        >
            <span className="flex items-center gap-1">
                <Coins aria-hidden="true" className="size-3.5" />
                {balance} pts
            </span>
        </Chip>
    );
}

function AppLayout() {
    const drawer = useOverlayState();

    return (
        <div className="bg-background text-foreground flex min-h-screen flex-col">
            <Header className="border-border bg-surface sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b px-4 md:px-6">
                <Button
                    aria-label="Open navigation menu"
                    className="md:hidden"
                    isIconOnly
                    onPress={drawer.open}
                    variant="ghost"
                >
                    <Menu aria-hidden="true" className="size-5" />
                </Button>
                <div className="flex min-w-0 items-center gap-2">
                    <span className="bg-accent text-accent-foreground grid size-9 shrink-0 place-items-center rounded-xl">
                        <House aria-hidden="true" className="size-5" />
                    </span>
                    <span className="text-foreground truncate text-base font-semibold">
                        Household Credit
                    </span>
                </div>
                <div className="ml-auto flex items-center gap-3">
                    <PointsBadge />
                    <div className="md:hidden">
                        <UserButton />
                    </div>
                </div>
            </Header>

            <div className="flex min-h-0 flex-1">
                <aside className="border-border bg-surface sticky top-16 hidden h-[calc(100vh-4rem)] w-64 shrink-0 flex-col border-r md:flex">
                    <p className="text-muted px-5 pt-5 text-xs font-semibold tracking-wider uppercase">
                        Navigation
                    </p>
                    <Navigation />
                    <div className="mt-auto">
                        <SidebarAccount />
                    </div>
                </aside>

                <Drawer.Backdrop
                    isOpen={drawer.isOpen}
                    onOpenChange={drawer.setOpen}
                >
                    <Drawer.Content placement="left">
                        <Drawer.Dialog className="bg-surface p-0">
                            <Drawer.CloseTrigger />
                            <Drawer.Header className="px-5 pt-5">
                                <Drawer.Heading>
                                    Household Credit
                                </Drawer.Heading>
                            </Drawer.Header>
                            <Drawer.Body className="py-3">
                                <Navigation onNavigate={drawer.close} />
                                <div className="border-border mt-4 border-t pt-4">
                                    <OrganizationSwitcher hidePersonal />
                                </div>
                            </Drawer.Body>
                        </Drawer.Dialog>
                    </Drawer.Content>
                </Drawer.Backdrop>

                <main className="min-w-0 flex-1 p-4 md:p-8">
                    <Outlet />
                </main>
            </div>
        </div>
    );
}

export const rootRoute = createRootRoute({
    component: AppLayout,
});
