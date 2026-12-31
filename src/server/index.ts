import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { serve } from "bun";
import { clientEnv, env } from "../env";
import { createTRPCContext } from "../trpc/init";
import { appRouter } from "../trpc/routers/_app";
import index from "../web/index.html";

// `bun dev` passes --hot. Deploy with `bun start`.
const isDevelopment =
    process.env.NODE_ENV !== "production" &&
    process.execArgv.some((flag) => flag === "--hot" || flag === "--watch");

const server = serve({
    routes: {
        // Serve index.html for all unmatched routes.
        "/*": index,
        "/api/trpc/*": (req: Request) =>
            fetchRequestHandler({
                endpoint: "/api/trpc",
                req,
                router: appRouter,
                createContext: () => createTRPCContext({ request: req }),
            }),
        "/api/health": () => Response.json({ ok: true }),
        "/api/config": () =>
            Response.json({
                clerkPublishableKey:
                    clientEnv.VITE_CLERK_PUBLISHABLE_KEY ??
                    env.CLERK_PUBLISHABLE_KEY ??
                    null,
            }),
    },

    development: isDevelopment && {
        // Enable browser hot reloading in development
        hmr: true,

        // Echo console logs from the browser to the server
        console: true,
    },
});

console.log(`Household Credit server listening on ${server.url}`);
