import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ClerkProvider, SignedIn, SignedOut, SignIn } from "@clerk/clerk-react";
import { ThemeProvider } from "next-themes";
import { TRPCReactProvider } from "../trpc/client";
import { RouterProvider } from "../router";

async function getPublishableKey(): Promise<string> {
    const fromMeta = document
        .querySelector('meta[name="clerk-publishable-key"]')
        ?.getAttribute("content");
    if (fromMeta) return fromMeta;

    const res = await fetch("/api/config");
    if (!res.ok) {
        throw new Error("Failed to load app config");
    }
    const data = (await res.json()) as { clerkPublishableKey?: string };
    if (!data.clerkPublishableKey) {
        throw new Error("Missing Clerk publishable key");
    }
    return data.clerkPublishableKey;
}

function App({ publishableKey }: { publishableKey: string }) {
    return (
        <ClerkProvider publishableKey={publishableKey} afterSignOutUrl="/">
            <TRPCReactProvider>
                <ThemeProvider>
                    <SignedIn>
                        <RouterProvider />
                    </SignedIn>
                    <SignedOut>
                        <div className="bg-background text-foreground flex min-h-screen items-center justify-center p-6">
                            <div className="w-full max-w-md">
                                <div className="mb-6 text-center">
                                    <h1 className="text-2xl font-semibold">
                                        Household Credit
                                    </h1>
                                    <p className="text-muted mt-2 text-sm">
                                        Sign in to manage your household.
                                    </p>
                                </div>
                                <SignIn routing="hash" />
                            </div>
                        </div>
                    </SignedOut>
                </ThemeProvider>
            </TRPCReactProvider>
        </ClerkProvider>
    );
}

async function main() {
    const publishableKey = await getPublishableKey();
    const rootEl = document.getElementById("root");
    if (!rootEl) throw new Error("Root element not found");
    createRoot(rootEl).render(
        <StrictMode>
            <App publishableKey={publishableKey} />
        </StrictMode>,
    );
}

main().catch((error) => {
    const rootEl = document.getElementById("root");
    if (rootEl) {
        rootEl.innerHTML = `<div style="padding:24px;font-family:system-ui,sans-serif">
          <h1 style="font-size:20px;margin:0 0 8px">Failed to start app</h1>
          <pre style="white-space:pre-wrap;color:#b42318">${String(error instanceof Error ? error.message : error)}</pre>
        </div>`;
    }
    console.error(error);
});
