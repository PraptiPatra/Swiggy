import { Suspense } from "react";
import { connection } from "next/server";
import { isLoggedIn } from "@/lib/mcp";
import { BriefForm } from "./brief-form";

/** Screen 1 · Brief (organiser). */
export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-5 py-8">
      <p className="text-sm font-semibold uppercase tracking-wide text-orange-600">Squad Planner</p>
      <h1 className="mt-1 text-3xl font-bold">What are we celebrating?</h1>
      <p className="mt-2 text-zinc-600">One brief. Three costed plans from live Swiggy data.</p>

      <Suspense fallback={<div className="mt-6 h-14 animate-pulse rounded-2xl bg-zinc-100" />}>
        <ConnectionBanner searchParams={searchParams} />
      </Suspense>

      <Suspense fallback={<div className="mt-6 h-[560px] animate-pulse rounded-2xl bg-zinc-100" />}>
        <Form />
      </Suspense>

      <p className="mt-8 text-xs text-zinc-500">
        Runs on localhost only. Nothing is ordered or booked without a tap from you.
      </p>
    </main>
  );
}

async function Form() {
  await connection();
  return <BriefForm defaultDate={nextSaturday()} />;
}

function nextSaturday(): string {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function ConnectionBanner({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const params = await searchParams;
  const login = typeof params.login === "string" ? params.login : undefined;
  const reason = typeof params.reason === "string" ? params.reason : undefined;
  const loggedIn = await isLoggedIn();

  return (
    <>
      {login === "error" && (
        <p className="mt-6 rounded-xl bg-red-50 p-3 text-sm text-red-800">Login failed: {reason ?? "unknown error"}</p>
      )}
      {loggedIn ? (
        <p className="mt-6 flex items-center gap-2 rounded-xl bg-green-50 px-3 py-2.5 text-sm text-green-800">
          <span className="text-green-600">●</span> Swiggy connected
        </p>
      ) : (
        <div className="mt-6 rounded-2xl border border-orange-200 bg-orange-50 p-4">
          <p className="text-sm text-orange-900">
            Connect your Swiggy account first. Only the organiser logs in; friends join as guests.
          </p>
          <a
            href="/api/mcp/login"
            className="mt-3 inline-block rounded-xl bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600"
          >
            Connect Swiggy
          </a>
        </div>
      )}
    </>
  );
}
