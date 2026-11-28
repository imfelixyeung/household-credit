import type { AppRole } from "./authorisation";

/** Server-derived identity for the active Clerk organisation. */
export interface HouseholdContext {
    userId: string;
    orgId: string;
    role: AppRole;
}
