import { mock } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { relations } from "../../src/db/relations";
import { ledgerTransactions } from "../../src/db/schema";

const client = createClient({ url: "file::memory:" });

export const testDb = drizzle({ client, relations });

const migrationsDirectory = new URL("../../.migrations/", import.meta.url);
const migrations = readdirSync(migrationsDirectory)
    .filter((entry) => /^\d/.test(entry))
    .sort();

for (const migration of migrations) {
    const sql = readFileSync(
        join(migrationsDirectory.pathname, migration, "migration.sql"),
        "utf8",
    );
    for (const statement of sql.split("--> statement-breakpoint")) {
        const trimmed = statement.trim();
        if (trimmed) await client.execute(trimmed);
    }
}

const members = [
    { userId: "parent-1", name: "Parent", role: "parent" as const },
    { userId: "child-1", name: "Child", role: "child" as const },
    { userId: "child-2", name: "Other child", role: "child" as const },
];

mock.module("../../src/db", () => ({ db: testDb }));
mock.module("../../src/server/services/members", () => ({
    assertChildMembers: async () => undefined,
    getChildMember: async (_ctx: { orgId: string }, memberUserId: string) => {
        const member = members.find((item) => item.userId === memberUserId);
        if (member?.role !== "child") {
            throw new Error("Member is not a child in this household.");
        }
        return member;
    },
    getHouseholdMembers: async () => members,
    listChildMembers: async () =>
        members.filter((member) => member.role === "child"),
}));

export const parentContext = {
    orgId: "org-1",
    role: "parent" as const,
    userId: "parent-1",
};

export const childContext = {
    orgId: "org-1",
    role: "child" as const,
    userId: "child-1",
};

export const tables = [
    "audit_logs",
    "household_settings",
    "ledger_transactions",
    "redemptions",
    "rewards",
    "task_assignments",
    "task_completions",
    "task_occurrences",
    "tasks",
];

export async function resetDatabase() {
    for (const table of tables) {
        await client.execute(`DELETE FROM ${table}`);
    }
}

export function getLedgerRows() {
    return testDb.select().from(ledgerTransactions);
}
