/**
 * Supported Clerk organisation role mapping for Phase 1.
 *
 * Clerk ships with `org:admin` and `org:member`. Households that use custom
 * roles can name them `parent`/`org:parent` and `child`/`org:child`. Any other
 * role is treated as unknown and cannot access household data until it is
 * mapped here deliberately.
 */
export type AppRole = "parent" | "child";

const PARENT_ROLES = new Set(["org:admin", "admin", "parent", "org:parent"]);
const CHILD_ROLES = new Set(["org:member", "member", "child", "org:child"]);

export function resolveAppRole(
    orgRole: string | null | undefined,
): AppRole | null {
    if (!orgRole) return null;

    const role = orgRole.toLowerCase();
    if (PARENT_ROLES.has(role)) return "parent";
    if (CHILD_ROLES.has(role)) return "child";
    return null;
}
