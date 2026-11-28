import { auth } from "@clerk/nextjs/server";
import { initTRPC, TRPCError } from "@trpc/server";
import SuperJSON from "superjson";

/**
 * This context creator accepts `headers` so it can be reused in both
 * the RSC server caller (where you pass `next/headers`) and the
 * API route handler (where you pass the request headers).
 */
export const createTRPCContext = async () => {
    return { auth: await auth() };
};

// Avoid exporting the entire t-object
// since it's not very descriptive.
// For instance, the use of a t variable
// is common in i18n libraries.
const t = initTRPC
    .context<Awaited<ReturnType<typeof createTRPCContext>>>()
    .create({
        /**
         * @see https://trpc.io/docs/server/data-transformers
         */
        transformer: SuperJSON,
    });

const isAuthed = t.middleware(({ next, ctx }) => {
    if (!ctx.auth.userId) {
        throw new TRPCError({ code: "UNAUTHORIZED" });
    }
    return next({
        ctx: {
            auth: ctx.auth,
        },
    });
});

const isAuthedOrg = t.middleware(({ next, ctx }) => {
    const { auth } = ctx;
    const { userId, orgId } = auth;
    if (!userId || !orgId) {
        throw new TRPCError({ code: "UNAUTHORIZED" });
    }
    return next({
        ctx: {
            auth: { ...auth, userId, orgId },
        },
    });
});

const isOrgAdmin = t.middleware(({ next, ctx }) => {
    if (!ctx.auth.has({ role: "org:admin" })) {
        throw new TRPCError({
            code: "FORBIDDEN",
            message: "Only admins can modify inventory data.",
        });
    }
    return next();
});

// Base router and procedure helpers
export const createTRPCRouter = t.router;
export const createCallerFactory = t.createCallerFactory;
export const baseProcedure = t.procedure;
export const protectedProcedure = t.procedure.use(isAuthed);
export const protectedOrgProcedure = t.procedure.use(isAuthedOrg);
export const adminProcedure = protectedOrgProcedure.use(isOrgAdmin);
