import { createTRPCRouter } from "../init";
import { mainRouter } from "./items";
import { ledgerRouter } from "./ledger";
import { tasksRouter } from "./tasks";

export const appRouter = createTRPCRouter({
    main: mainRouter,
    tasks: tasksRouter,
    ledger: ledgerRouter,
});

// export type definition of API
export type AppRouter = typeof appRouter;
