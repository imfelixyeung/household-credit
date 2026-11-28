"use client";

import {
    Button,
    buttonVariants,
    EmptyState,
    Alert as HeroUIAlert,
    Skeleton,
} from "@heroui/react";

export function PageLoading() {
    return (
        <div aria-label="Loading" className="grid gap-4" role="status">
            <Skeleton className="h-8 w-48" />
            <div className="grid gap-4 md:grid-cols-3">
                <Skeleton className="h-28" />
                <Skeleton className="h-28" />
                <Skeleton className="h-28" />
            </div>
            <Skeleton className="h-64" />
        </div>
    );
}

export function StateError({
    message = "Something went wrong. Please try again.",
    onRetry,
}: {
    message?: string;
    onRetry?: () => void;
}) {
    return (
        <HeroUIAlert status="danger">
            <HeroUIAlert.Indicator />
            <HeroUIAlert.Content>
                <HeroUIAlert.Title>Unable to load this page</HeroUIAlert.Title>
                <HeroUIAlert.Description>{message}</HeroUIAlert.Description>
                {onRetry ? (
                    <Button className="mt-3" size="sm" onPress={onRetry}>
                        Try again
                    </Button>
                ) : null}
            </HeroUIAlert.Content>
        </HeroUIAlert>
    );
}

export function EmptyStateCard({
    title,
    description,
    action,
}: {
    title: string;
    description: string;
    action?: { label: string; to: string };
}) {
    return (
        <EmptyState className="min-h-56 flex-col items-center justify-center gap-3 text-center">
            <div className="space-y-1">
                <h3 className="text-lg font-semibold">{title}</h3>
                <p className="text-default-500 text-sm">{description}</p>
            </div>
            {action ? (
                <a
                    className={buttonVariants({ variant: "outline" })}
                    href={action.to}
                >
                    {action.label}
                </a>
            ) : null}
        </EmptyState>
    );
}
