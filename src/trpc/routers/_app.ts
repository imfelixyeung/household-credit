import { createTRPCRouter } from "../init";
import { mainRouter } from "./items";
import { tasksRouter } from "./tasks";

export const appRouter = createTRPCRouter({
    main: mainRouter,
    tasks: tasksRouter,
});

// export type definition of API
export type AppRouter = typeof appRouter;
