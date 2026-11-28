import type { Metadata } from "next";
import { Google_Sans, Google_Sans_Code } from "next/font/google";
import "./globals.css";
import { ClerkProvider } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { cn } from "@heroui/styles";
import { RouterProvider } from "../router";
import Providers from "./providers";

const fontSans = Google_Sans({
    variable: "--font-sans",
    subsets: ["latin"],
});

const fontMono = Google_Sans_Code({
    variable: "--font-mono",
    subsets: ["latin"],
});

export const metadata: Metadata = {
    title: "Household Credit",
    description:
        "Manage chores, reward positive behaviour, apply accountability rules and exchange earned points for rewards",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
    await auth.protect();
    return (
        <html
            lang="en"
            className={cn(
                fontSans.variable,
                fontMono.variable,
                `h-full antialiased`,
            )}
            suppressHydrationWarning
        >
            <body className="flex min-h-full flex-col">
                <ClerkProvider>
                    <Providers>
                        <RouterProvider />
                        {children}
                    </Providers>
                </ClerkProvider>
            </body>
        </html>
    );
}
