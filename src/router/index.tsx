"use client";

import {
    createRouter,
    RouterProvider as TanstackRouterProvider,
} from "@tanstack/react-router";
import { rootRoute } from "./root";
import { homeRoute } from "./routes/home";

const routeTree = rootRoute.addChildren([homeRoute]);

export const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
    interface Register {
        router: typeof router;
    }
}

export const RouterProvider = () => <TanstackRouterProvider router={router} />;
