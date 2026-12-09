import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getBundles, getMcpCalls, getMembersPublic, getPlan } from "@/lib/db";
import { payers } from "@/lib/bundles";
import { BundlesView } from "./bundles-view";

/** Screen 2 · Bundles (organiser). */
export default function PlanPage({ params }: PageProps<"/plan/[id]">) {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-8">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-zinc-100" />}>
        <Plan params={params} />
      </Suspense>
    </main>
  );
}

async function Plan({ params }: { params: PageProps<"/plan/[id]">["params"] }) {
  const { id } = await params;
  await connection();
  const plan = getPlan(id);
  if (!plan) notFound();
  const members = getMembersPublic(id);
  const honoree = members.find((m) => m.role === "guest_of_honour");
  const organiser = members.find((m) => m.role === "organiser");
  const paying = payers({ headcount: plan.headcount, budget_per_head: plan.budget_per_head, hasHonoree: !!honoree });

  return (
    <>
      <Link href="/" className="text-sm text-zinc-500 hover:text-zinc-800">← New brief</Link>
      <p className="mt-4 text-sm font-semibold uppercase tracking-wide text-orange-600">
        {plan.occasion}
        {honoree && ` · ${honoree.name}`}
        {honoree && <span className="ml-2 rounded-full bg-zinc-900 px-2 py-0.5 text-[11px] normal-case text-white">surprise</span>}
      </p>
      <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Pick a plan</h1>
      <p className="mt-1 text-sm text-zinc-600">
        {formatDate(plan.date)} · {plan.time} · {plan.area} · {plan.headcount} people ({plan.veg_count} veg) · ₹
        {plan.budget_per_head}/head · {paying} paying
        {organiser && <> · organised by {organiser.name}</>}
      </p>

      <BundlesView
        planId={plan.id}
        budget={plan.budget_per_head}
        initial={{
          status: plan.bundles_status,
          error: plan.bundles_error,
          ms: plan.bundles_ms,
          bundles: getBundles(plan.id),
          calls: getMcpCalls(plan.id),
        }}
      />
    </>
  );
}

function formatDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}
