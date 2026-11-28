"use client";

import {
    createRouter,
    RouterProvider as TanstackRouterProvider,
} from "@tanstack/react-router";
import { rootRoute } from "./root";
import { dashboardRoute } from "./routes/dashboard";
import { historyRoute } from "./routes/history";
import { redemptionsRoute } from "./routes/redemptions";
import { rewardsRoute } from "./routes/rewards";
import { taskRoute } from "./routes/task";
import { tasksRoute } from "./routes/tasks";

const routeTree = rootRoute.addChildren([
    dashboardRoute,
    tasksRoute,
    taskRoute,
    historyRoute,
    rewardsRoute,
    redemptionsRoute,
]);

export const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
    interface Register {
        router: typeof router;
    }
}

export const RouterProvider = () => <TanstackRouterProvider router={router} />;
