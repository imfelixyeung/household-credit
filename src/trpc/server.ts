/* eslint-disable @typescript-eslint/no-explicit-any */
import "server-only"; // <-- ensure this file cannot be imported from the client

import type { TRPCQueryOptions } from "@trpc/tanstack-react-query";
import {
    createTRPCOptionsProxy,
    unstable_createHydrateClient,
} from "@trpc/tanstack-react-query";
import { cache } from "react";
import { createTRPCContext } from "./init";
import { makeQueryClient } from "./query-client";
import { appRouter } from "./routers/_app";

// IMPORTANT: Create a stable getter for the query client that
//            will return the same client during the same request.
export const getQueryClient = cache(makeQueryClient);

const createContext = async () => createTRPCContext();

export const trpc = createTRPCOptionsProxy({
    ctx: createContext,
    router: appRouter,
    queryClient: getQueryClient,
});

// Sends the request's queries to client components, pending ones too
export const HydrateClient = unstable_createHydrateClient(getQueryClient);

// biome-ignore lint/suspicious/noExplicitAny: copied from docs
export function prefetch<T extends ReturnType<TRPCQueryOptions<any>>>(
    queryOptions: T,
) {
    const queryClient = getQueryClient();
    if (queryOptions.queryKey[1]?.type === "infinite") {
        // biome-ignore lint/suspicious/noExplicitAny: copied from docs
        void queryClient.prefetchInfiniteQuery(queryOptions as any);
    } else {
        void queryClient.prefetchQuery(queryOptions);
    }
}

export const caller = appRouter.createCaller(createContext);
