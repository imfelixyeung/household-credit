import { createTRPCRouter } from "../init";
import { mainRouter } from "./items";
import { ledgerRouter } from "./ledger";
import { rewardsRouter } from "./rewards";
import { tasksRouter } from "./tasks";

export const appRouter = createTRPCRouter({
    main: mainRouter,
    tasks: tasksRouter,
    ledger: ledgerRouter,
    rewards: rewardsRouter,
});

// export type definition of API
export type AppRouter = typeof appRouter;
