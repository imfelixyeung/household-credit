import { clerkClient } from "@clerk/nextjs/server";
import { TRPCError } from "@trpc/server";
import { type AppRole, resolveAppRole } from "./authorisation";
import type { HouseholdContext } from "./context";

export interface MemberDto {
    userId: string;
    name: string;
    role: AppRole | "unknown";
}

/** Read household membership from Clerk, which remains the source of truth. */
export async function getHouseholdMembers(
    ctx: HouseholdContext,
): Promise<MemberDto[]> {
    const client = await clerkClient();
    const members: MemberDto[] = [];
    const limit = 100;
    let offset = 0;

    try {
        while (true) {
            const response =
                await client.organizations.getOrganizationMembershipList({
                    organizationId: ctx.orgId,
                    limit,
                    offset,
                });

            for (const membership of response.data) {
                const user = membership.publicUserData;
                if (!user?.userId) continue;

                const name =
                    [user.firstName, user.lastName]
                        .filter(Boolean)
                        .join(" ")
                        .trim() ||
                    user.identifier ||
                    "";

                members.push({
                    userId: user.userId,
                    name,
                    role: resolveAppRole(membership.role) ?? "unknown",
                });
            }

            offset += response.data.length;
            if (
                response.data.length < limit ||
                offset >= response.totalCount ||
                response.data.length === 0
            ) {
                break;
            }
        }
    } catch (error) {
        throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Unable to load household members.",
            cause: error,
        });
    }

    return members;
}

export async function listChildMembers(
    ctx: HouseholdContext,
): Promise<MemberDto[]> {
    return (await getHouseholdMembers(ctx)).filter(
        (member) => member.role === "child",
    );
}

export async function assertChildMembers(
    ctx: HouseholdContext,
    memberUserIds: string[],
): Promise<void> {
    const uniqueIds = [...new Set(memberUserIds)];
    if (uniqueIds.length === 0) return;

    const members = await getHouseholdMembers(ctx);
    const membersById = new Map(
        members.map((member) => [member.userId, member]),
    );

    for (const userId of uniqueIds) {
        if (membersById.get(userId)?.role !== "child") {
            throw new TRPCError({
                code: "BAD_REQUEST",
                message:
                    "All selected members must be children in this household.",
            });
        }
    }
}

export async function getChildMember(
    ctx: HouseholdContext,
    memberUserId: string,
): Promise<MemberDto> {
    const members = await getHouseholdMembers(ctx);
    const member = members.find((item) => item.userId === memberUserId);

    if (member?.role !== "child") {
        throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Member is not a child in this household.",
        });
    }
    return member;
}
