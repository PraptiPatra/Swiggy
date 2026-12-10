import { Suspense } from "react";
import { ConnectionPanel } from "./connection-panel";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-5 py-10">
      <p className="text-sm font-semibold uppercase tracking-wide text-swiggy">Squad Planner</p>
      <h1 className="mt-1 text-2xl font-semibold">Phase 0 · Swiggy MCP spike</h1>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        Connect the organiser&apos;s Swiggy account, then check that all four servers answer. Nothing here
        orders, books or changes a cart.
      </p>
      <Suspense fallback={<div className="mt-8 h-40 animate-pulse rounded-2xl bg-zinc-100 dark:bg-zinc-900" />}>
        <ConnectionPanel />
      </Suspense>
    </main>
  );
}
