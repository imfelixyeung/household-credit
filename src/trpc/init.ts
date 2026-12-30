import { initTRPC, TRPCError } from "@trpc/server";
import SuperJSON from "superjson";
import { type AppRole, resolveAppRole } from "../server/services/authorisation";
import { getAuth } from "../server/auth";

/**
 * Clerk resolves the active session and organisation from the request, so the
 * same context can be used by the API server.
 */
export const createTRPCContext = async (opts?: { request?: Request }) => {
    const request = opts?.request;
    const authObject = request
        ? await getAuth(request)
        : { userId: null, orgId: null, orgRole: null };
    const role = resolveAppRole(authObject.orgRole);

    return { auth: authObject, role };
};

export type TRPCContext = Awaited<ReturnType<typeof createTRPCContext>>;

// Avoid exporting the entire t-object
// since it's not very descriptive.
// For instance, the use of a t variable
// is common in i18n libraries.
const t = initTRPC.context<TRPCContext>().create({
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
    const { userId, orgId } = ctx.auth;
    if (!userId || !orgId) {
        throw new TRPCError({
            code: "UNAUTHORIZED",
            message: "Select a household organisation first.",
        });
    }
    if (!ctx.role) {
        throw new TRPCError({
            code: "FORBIDDEN",
            message:
                "Your organisation role is not mapped to a household role. Supported roles are parent and child.",
        });
    }

    return next({
        ctx: {
            auth: ctx.auth,
            household: {
                userId,
                orgId,
                role: ctx.role,
            } satisfies {
                userId: string;
                orgId: string;
                role: AppRole;
            },
        },
    });
});

const isParent = t.middleware(({ next, ctx }) => {
    if (ctx.role !== "parent") {
        throw new TRPCError({
            code: "FORBIDDEN",
            message: "Only a household parent can perform this action.",
        });
    }
    return next();
});

const isChild = t.middleware(({ next, ctx }) => {
    if (ctx.role !== "child") {
        throw new TRPCError({
            code: "FORBIDDEN",
            message: "Only a household child can perform this action.",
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
export const parentProcedure = protectedOrgProcedure.use(isParent);
export const childProcedure = protectedOrgProcedure.use(isChild);
/** @deprecated Use `parentProcedure` for household administration. */
export const adminProcedure = parentProcedure;
