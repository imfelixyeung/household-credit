import { appRouter } from "./routers/_app";
import { createTRPCContext } from "./init";

/**
 * Server-side caller for non-request contexts (scripts/tests can construct
 * their own context; HTTP requests use the Bun server adapter).
 */
export const createCaller = (request?: Request) =>
    appRouter.createCaller(() => createTRPCContext({ request }));
