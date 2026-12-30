import { createClerkClient, verifyToken } from "@clerk/backend";
import { env } from "../env";

export const clerk = createClerkClient({
    secretKey: env.CLERK_SECRET_KEY,
    publishableKey: env.CLERK_PUBLISHABLE_KEY,
});

export type AuthState = {
    userId: string | null;
    orgId: string | null;
    orgRole: string | null | undefined;
};

function getBearerToken(request: Request): string | null {
    const header = request.headers.get("authorization");
    if (!header) return null;
    const [scheme, token] = header.split(" ");
    if (scheme?.toLowerCase() !== "bearer" || !token) return null;
    return token;
}

export async function getAuth(request: Request): Promise<AuthState> {
    // First try bearer token verification (works well for SPA API calls).
    const token = getBearerToken(request);
    if (token) {
        try {
            const verified = await verifyToken(token, {
                secretKey: env.CLERK_SECRET_KEY,
            });
            const userId =
                typeof verified.sub === "string" ? verified.sub : null;
            const orgId =
                typeof (verified as { org_id?: unknown }).org_id === "string"
                    ? ((verified as { org_id?: string }).org_id ?? null)
                    : null;
            const orgRole =
                typeof (verified as { org_role?: unknown }).org_role ===
                "string"
                    ? ((verified as { org_role?: string }).org_role ?? null)
                    : null;
            return { userId, orgId, orgRole };
        } catch {
            // fall through to authenticateRequest
        }
    }

    try {
        const requestState = await clerk.authenticateRequest(request, {
            acceptsToken: "any",
        });
        const auth = (requestState as unknown as { toAuth?: () => unknown }).toAuth?.() as
            | { userId?: string | null; orgId?: string | null; orgRole?: string | null }
            | undefined;
        return {
            userId: auth?.userId ?? null,
            orgId: auth?.orgId ?? null,
            orgRole: auth?.orgRole ?? null,
        };
    } catch {
        return { userId: null, orgId: null, orgRole: null };
    }
}
