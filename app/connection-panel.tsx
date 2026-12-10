"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

type Status = { loggedIn: boolean; expiresAt?: number; canRefresh: boolean; redirectUrl: string };
type ServerResult =
  | { server: string; ok: true; count: number; documented: number; tools: string[]; latencyMs: number }
  | { server: string; ok: false; error: string };

const LABELS: Record<string, string> = { food: "Food", im: "Instamart", dineout: "Dineout", scenes: "Scenes" };

export function ConnectionPanel() {
  const params = useSearchParams();
  const [status, setStatus] = useState<Status | null>(null);
  const [servers, setServers] = useState<ServerResult[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(params.get("error"));

  useEffect(() => {
    fetch("/api/mcp/status").then((r) => r.json()).then(setStatus, () => setError("Couldn't read the login status."));
  }, []);

  const checkTools = useCallback(async () => {
    setChecking(true);
    setError(null);
    try {
      const res = await fetch("/api/mcp/tools");
      const body = await res.json();
      if (res.status === 401) {
        setStatus((s) => (s ? { ...s, loggedIn: false } : s));
        setError("Swiggy session expired. Connect again.");
      } else setServers(body.servers);
    } catch {
      setError("The tool check failed. Is the dev server running?");
    } finally {
      setChecking(false);
    }
  }, []);

  return (
    <section className="mt-8 space-y-4">
      <div className="rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800">
        {!status ? (
          <p className="text-sm text-zinc-500">Checking login…</p>
        ) : status.loggedIn ? (
          <>
            <p className="font-medium">
              <span className="mr-2 inline-block size-2 rounded-full bg-green-500" />
              Connected to Swiggy
            </p>
            <p className="mt-1 text-sm text-zinc-500">
              {status.expiresAt ? `Token valid until ${new Date(status.expiresAt).toLocaleString()}.` : "Token saved."}{" "}
              {status.canRefresh ? "It refreshes automatically." : ""}
            </p>
            <div className="mt-4 flex gap-3">
              <button
                onClick={checkTools}
                disabled={checking}
                className="rounded-full bg-swiggy px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {checking ? "Checking servers…" : "Check all four servers"}
              </button>
              <a href="/api/mcp/login" className="rounded-full border border-zinc-300 px-4 py-2 text-sm dark:border-zinc-700">
                Log in again
              </a>
            </div>
          </>
        ) : (
          <>
            <p className="font-medium">Not connected</p>
            <p className="mt-1 text-sm text-zinc-500">
              You&apos;ll log in on Swiggy&apos;s page with your phone number and an OTP. The token stays on this machine.
            </p>
            <a
              href="/api/mcp/login"
              className="mt-4 inline-block rounded-full bg-swiggy px-4 py-2 text-sm font-semibold text-white"
            >
              Connect Swiggy
            </a>
          </>
        )}
        {params.get("connected") && status?.loggedIn && !servers && (
          <p className="mt-3 text-sm text-green-700 dark:text-green-400">Logged in. Now check the servers.</p>
        )}
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      </div>

      {servers && (
        <ul className="grid grid-cols-2 gap-3">
          {servers.map((s) => (
            <li key={s.server} className="rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800">
              <p className="text-sm font-semibold">{LABELS[s.server] ?? s.server}</p>
              {s.ok ? (
                <>
                  <p className="mt-1 text-2xl font-semibold">
                    {s.count}
                    <span className="text-sm font-normal text-zinc-500"> tools · docs say {s.documented}</span>
                  </p>
                  <p className="text-xs text-zinc-500">{s.latencyMs} ms</p>
                </>
              ) : (
                <p className="mt-1 text-sm text-red-600">{s.error}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
