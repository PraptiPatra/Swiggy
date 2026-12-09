import { Suspense } from "react";
import { SERVER_NAMES, SERVERS, isLoggedIn, listAllTools } from "@/lib/mcp";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-5 py-10">
      <p className="text-sm font-semibold uppercase tracking-wide text-orange-600">Phase 0 · MCP spike</p>
      <h1 className="mt-1 text-3xl font-bold">Squad Planner</h1>
      <p className="mt-2 text-zinc-600">One plan, one room, one fair split.</p>

      <Suspense fallback={<StatusSkeleton />}>
        <Connection searchParams={searchParams} />
      </Suspense>

      <p className="mt-6 text-xs text-zinc-500">
        Runs on localhost only. Order, checkout and booking tools are blocked in this phase.
      </p>
    </main>
  );
}

function StatusSkeleton() {
  return <div className="mt-8 h-40 animate-pulse rounded-2xl bg-zinc-100" />;
}

async function Connection({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const params = await searchParams;
  const login = typeof params.login === "string" ? params.login : undefined;
  const reason = typeof params.reason === "string" ? params.reason : undefined;

  const status = (await isLoggedIn())
    ? await Promise.all(
        SERVER_NAMES.map(async (s) => {
          try {
            return { s, ok: true, detail: `${(await listAllTools(s)).length} tools` };
          } catch (e) {
            return { s, ok: false, detail: (e as Error).message };
          }
        }),
      )
    : null;

  return (
    <>
      {login === "ok" && <p className="mt-6 rounded-lg bg-green-50 p-3 text-green-800">Logged in to Swiggy.</p>}
      {login === "error" && (
        <p className="mt-6 rounded-lg bg-red-50 p-3 text-red-800">Login failed: {reason ?? "unknown error"}</p>
      )}

      <section className="mt-8 rounded-2xl border border-zinc-200 p-5">
        <h2 className="font-semibold">Swiggy MCP connection</h2>
        {status === null ? (
          <>
            <p className="mt-2 text-sm text-zinc-600">
              Only the organiser connects a Swiggy account. Log in with your phone number and OTP.
            </p>
            <a
              href="/api/mcp/login"
              className="mt-4 inline-block rounded-xl bg-orange-500 px-4 py-2.5 font-semibold text-white hover:bg-orange-600"
            >
              Connect Swiggy
            </a>
          </>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {status.map(({ s, ok, detail }) => (
              <li key={s} className="flex items-center justify-between gap-3">
                <span>
                  <span className={ok ? "text-green-600" : "text-red-600"}>●</span>{" "}
                  <span className="font-medium">{s}</span>{" "}
                  <span className="text-zinc-500">{SERVERS[s].replace("https://", "")}</span>
                </span>
                <span className={ok ? "text-zinc-700" : "text-red-700"}>{detail}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
