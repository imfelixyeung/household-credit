"use client";

import {
    createRouter,
    RouterProvider as TanstackRouterProvider,
} from "@tanstack/react-router";
import { rootRoute } from "./root";
import { dashboardRoute } from "./routes/dashboard";

const routeTree = rootRoute.addChildren([dashboardRoute]);

export const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
    interface Register {
        router: typeof router;
    }
}

export const RouterProvider = () => <TanstackRouterProvider router={router} />;
