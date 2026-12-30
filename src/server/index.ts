import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { createTRPCContext } from "../trpc/init";
import { appRouter } from "../trpc/routers/_app";
import indexHtml from "../web/index.html";
import { env, clientEnv } from "../env";

const port = Number(process.env.PORT ?? 3000);

const server = Bun.serve({
    port,
    routes: {
        "/api/trpc/*": (req) =>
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
        "/*": indexHtml,
    },
    development: process.env.NODE_ENV !== "production",
});

console.log(`Household Credit server listening on ${server.url}`);
