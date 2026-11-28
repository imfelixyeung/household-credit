import { createTRPCRouter } from "../init";
import { mainRouter } from "./items";

export const appRouter = createTRPCRouter({
    main: mainRouter,
});

// export type definition of API
export type AppRouter = typeof appRouter;
