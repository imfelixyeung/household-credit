"use client";

import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";
import { TRPCReactProvider } from "../trpc/client";

const Providers = ({ children }: { children: ReactNode }) => {
    return (
        <TRPCReactProvider>
            <ThemeProvider>{children}</ThemeProvider>
        </TRPCReactProvider>
    );
};

export default Providers;
