"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Bundle, McpCallRow, Plan, Service } from "@/lib/db";

type RunState = {
  status: Plan["bundles_status"];
  error: string | null;
  ms: number | null;
  bundles: Bundle[];
  calls: McpCallRow[];
};

const SERVICE_STYLE: Record<Service, { label: string; className: string }> = {
  dineout: { label: "Dineout", className: "bg-rose-50 text-rose-700 ring-rose-200" },
  food: { label: "Food", className: "bg-orange-50 text-orange-700 ring-orange-200" },
  instamart: { label: "Instamart", className: "bg-violet-50 text-violet-700 ring-violet-200" },
  scenes: { label: "Scenes", className: "bg-sky-50 text-sky-700 ring-sky-200" },
};
const SERVER_TO_SERVICE: Record<string, Service> = { food: "food", im: "instamart", dineout: "dineout", scenes: "scenes" };

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export function BundlesView({ planId, budget, initial }: { planId: string; budget: number; initial: RunState }) {
  const router = useRouter();
  // A plan that has never run starts straight away, so it opens in the running state.
  const [status, setStatus] = useState<RunState["status"]>(initial.status === "idle" ? "running" : initial.status);
  const [error, setError] = useState(initial.error);
  const [calls, setCalls] = useState(initial.calls);
  const [startedAt, setStartedAt] = useState<number | null>(() => (initial.status === "idle" || initial.status === "running" ? Date.now() : null));
  const lastCallId = useRef(initial.calls.at(-1)?.id ?? 0);

  /** Starts a copilot run. Resolves to an error message, or null once it is running. */
  const kickOff = useCallback(async (): Promise<string | null> => {
    const res = await fetch(`/api/plans/${planId}/bundles`, { method: "POST" }).catch(() => null);
    if (res?.ok) return null;
    return (await res?.json().catch(() => null))?.error ?? "Couldn't start the copilot.";
  }, [planId]);

  const onKickOff = useCallback((err: string | null) => {
    if (!err) return;
    setStatus("error");
    setError(err);
  }, []);

  function regenerate() {
    setCalls([]);
    lastCallId.current = Number.MAX_SAFE_INTEGER; // ignore old calls until the first poll resets it
    setError(null);
    setStatus("running");
    setStartedAt(Date.now());
    void kickOff().then(onKickOff);
  }

  // Start automatically the first time the page opens.
  useEffect(() => {
    if (initial.status === "idle") void kickOff().then(onKickOff);
  }, [initial.status, kickOff, onKickOff]);

  // Poll while the copilot runs.
  useEffect(() => {
    if (status !== "running") return;
    let stop = false;
    const tick = async () => {
      const after = lastCallId.current === Number.MAX_SAFE_INTEGER ? 0 : lastCallId.current;
      const res = await fetch(`/api/plans/${planId}/status?after=${after}`, { cache: "no-store" }).catch(() => null);
      if (stop || !res?.ok) return;
      const s = (await res.json()) as { bundles_status: RunState["status"]; bundles_error: string | null; calls: McpCallRow[] };
      if (lastCallId.current === Number.MAX_SAFE_INTEGER) {
        // After a regenerate, only show calls made since it started.
        const since = startedAt ?? Date.now();
        s.calls = s.calls.filter((c) => c.at >= since - 1000);
        lastCallId.current = 0;
      }
      if (s.calls.length) {
        lastCallId.current = Math.max(lastCallId.current, ...s.calls.map((c) => c.id));
        setCalls((prev) => [...prev, ...s.calls]);
      }
      // "idle" means the start request hasn't landed yet: keep polling.
      if (s.bundles_status === "done" || s.bundles_status === "error") {
        setStatus(s.bundles_status);
        setError(s.bundles_error);
        router.refresh();
      }
    };
    const timer = setInterval(tick, 1000);
    void tick();
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [status, planId, router, startedAt]);

  const running = status === "running";
  const bundles = running ? [] : initial.bundles;

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
      <section>
        {running && <Generating startedAt={startedAt} />}
        {status === "error" && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <p className="font-semibold">The copilot couldn&apos;t finish.</p>
            <p className="mt-1 whitespace-pre-wrap">{error}</p>
            {error?.includes("Not logged in") && (
              <a href="/api/mcp/login" className="mt-2 inline-block font-semibold underline">Connect Swiggy</a>
            )}
          </div>
        )}
        {bundles.length > 0 && (
          <>
            <div className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-2 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0">
              {bundles.map((b) => (
                <BundleCard key={b.id} bundle={b} budget={budget} />
              ))}
            </div>
            {initial.ms !== null && (
              <p className="mt-3 text-xs text-zinc-500">Planned in {(initial.ms / 1000).toFixed(1)}s from live Swiggy data.</p>
            )}
          </>
        )}
        {!running && (
          <button
            type="button"
            onClick={regenerate}
            className="mt-4 rounded-xl border border-zinc-300 px-4 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-50"
          >
            {bundles.length ? "Regenerate plans" : "Try again"}
          </button>
        )}
      </section>

      <LivePanel calls={calls} running={running} />
    </div>
  );
}

function Generating({ startedAt }: { startedAt: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const secs = startedAt ? Math.max(0, (now - startedAt) / 1000) : 0;
  return (
    <div>
      <p className="text-sm text-zinc-600">
        The copilot is searching Dineout, Food and Instamart… <span className="tabular-nums">{secs.toFixed(0)}s</span>
      </p>
      <div className="-mx-5 mt-3 flex gap-4 overflow-hidden px-5 md:mx-0 md:grid md:grid-cols-3 md:px-0">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-72 w-[80%] shrink-0 animate-pulse rounded-2xl bg-zinc-100 md:w-auto" />
        ))}
      </div>
    </div>
  );
}

function BundleCard({ bundle, budget }: { bundle: Bundle; budget: number }) {
  const [open, setOpen] = useState(false);
  const services = [...new Set(bundle.items.map((i) => i.service))];
  const items = [...bundle.items].sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));

  return (
    <article className="flex w-[85%] shrink-0 snap-center flex-col rounded-2xl border border-zinc-200 p-4 shadow-sm md:w-auto">
      <h2 className="text-lg font-bold leading-snug">{bundle.label}</h2>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
        <span className="whitespace-nowrap">
          <span className="text-2xl font-bold">{inr(bundle.per_head_inr)}</span>
          <span className="ml-1 text-sm text-zinc-500">/ head</span>
        </span>
        <span className="ml-auto whitespace-nowrap text-sm text-zinc-600">{inr(bundle.total_inr)} total</span>
      </div>
      <p className={`mt-1 text-xs ${bundle.per_head_inr <= budget ? "text-green-700" : "text-amber-700"}`}>
        {bundle.per_head_inr <= budget ? `Within ${inr(budget)}/head` : `Just over ${inr(budget)}/head`}
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {services.map((s) => (
          <Badge key={s} service={s} />
        ))}
      </div>
      <p className="mt-3 text-sm text-zinc-700">{bundle.rationale}</p>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="mt-3 self-start text-sm font-semibold text-orange-600"
        aria-expanded={open}
      >
        {open ? "Hide items" : `See ${bundle.items.length} items`}
      </button>
      {open && (
        <ul className="mt-2 divide-y divide-zinc-100 text-sm">
          {items.map((it) => (
            <li key={it.id} className="flex gap-3 py-2">
              <span className="w-11 shrink-0 tabular-nums text-zinc-500">{it.scheduled_at}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-sm border ${it.veg ? "border-green-600 bg-green-500" : "border-red-600 bg-red-500"}`} title={it.veg ? "Veg" : "Non-veg"} />
                  <span className="truncate font-medium">{it.name}</span>
                </span>
                <span className="block truncate text-xs text-zinc-500">
                  {SERVICE_STYLE[it.service].label}
                  {it.detail && ` · ${it.detail}`}
                </span>
              </span>
              <span className="shrink-0 text-right tabular-nums">
                {inr(it.price_inr * it.qty)}
                {it.qty > 1 && <span className="block text-xs text-zinc-500">{it.qty} × {inr(it.price_inr)}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

function Badge({ service }: { service: Service }) {
  const s = SERVICE_STYLE[service];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${s.className}`}>{s.label}</span>;
}

function LivePanel({ calls, running }: { calls: McpCallRow[]; running: boolean }) {
  return (
    <aside className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <span className={`h-2 w-2 rounded-full ${running ? "animate-pulse bg-green-500" : "bg-zinc-400"}`} />
        Live from Swiggy
        <span className="ml-auto font-normal text-zinc-500">{calls.length} calls</span>
      </h2>
      {calls.length === 0 ? (
        <p className="mt-3 text-xs text-zinc-500">{running ? "Waiting for the first call…" : "No calls yet."}</p>
      ) : (
        <ol className="mt-3 max-h-[480px] space-y-2 overflow-y-auto text-xs">
          {calls.map((c) => {
            const service = SERVER_TO_SERVICE[c.server];
            const query = ["query", "searchQuery", "keyword", "date"].map((k) => c.args[k]).find((v) => typeof v === "string");
            return (
              <li key={c.id} className="rounded-lg bg-white p-2 ring-1 ring-zinc-200">
                <div className="flex items-center gap-1.5">
                  {service ? <Badge service={service} /> : <span>{c.server}</span>}
                  <code className="truncate font-mono text-[11px] text-zinc-800">{c.tool}</code>
                  <span className="ml-auto tabular-nums text-zinc-500">{c.latency_ms}ms</span>
                  <span className={c.ok ? "text-green-600" : "text-red-600"}>{c.ok ? "✓" : "✕"}</span>
                </div>
                {(query || c.summary) && (
                  <p className="mt-1 truncate text-zinc-500">
                    {query && <>“{String(query)}” · </>}
                    {c.summary}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </aside>
  );
}
