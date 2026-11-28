"use client";

import type { ReactNode } from "react";
import { TRPCReactProvider } from "../trpc/client";

const Providers = ({ children }: { children: ReactNode }) => {
    return <TRPCReactProvider>{children}</TRPCReactProvider>;
};

export default Providers;
