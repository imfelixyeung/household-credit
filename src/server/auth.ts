import { createClerkClient } from "@clerk/backend";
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

export async function getAuth(request: Request): Promise<AuthState> {
    try {
        const requestState = await clerk.authenticateRequest(request, {
            acceptsToken: "any",
        });
        const auth = (
            requestState as unknown as { toAuth?: () => unknown }
        ).toAuth?.() as
            | {
                  userId?: string | null;
                  orgId?: string | null;
                  orgRole?: string | null;
              }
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
