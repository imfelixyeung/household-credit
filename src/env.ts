import { createEnv } from "@t3-oss/env-nextjs";
import * as z from "zod";

export const env = createEnv({
    server: {
        TURSO_DATABASE_URL: z.url(),
        TURSO_AUTH_TOKEN: z.string().min(1),
    },
    client: {},
    runtimeEnv: {
        TURSO_DATABASE_URL: process.env.TURSO_DATABASE_URL,
        TURSO_AUTH_TOKEN: process.env.TURSO_AUTH_TOKEN,
    },
});
