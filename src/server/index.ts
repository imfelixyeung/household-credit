import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { createTRPCContext } from "../trpc/init";
import { appRouter } from "../trpc/routers/_app";
import { env, clientEnv } from "../env";

const port = Number(process.env.PORT ?? 3000);
const isProd = process.env.NODE_ENV === "production";

const routes: Record<string, any> = {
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
};

if (!isProd) {
    // In development, Bun bundles the HTML entry on the fly.
    const { default: indexHtml } = await import("../web/index.html");
    routes["/*"] = indexHtml;
}

const server = Bun.serve({
    port,
    routes,
    async fetch(req) {
        const url = new URL(req.url);

        if (url.pathname.startsWith("/api/")) {
            return new Response("Not found", { status: 404 });
        }

        // Production: serve prebuilt SPA assets from dist/.
        const filePath = url.pathname === "/" ? "/index.html" : url.pathname;
        const distFile = Bun.file(`./dist${filePath}`);
        if (await distFile.exists()) {
            return new Response(distFile);
        }

        const indexFile = Bun.file("./dist/index.html");
        if (await indexFile.exists()) {
            return new Response(indexFile);
        }

        return new Response("Not found", { status: 404 });
    },
    development: !isProd,
});

console.log(`Household Credit server listening on ${server.url}`);
