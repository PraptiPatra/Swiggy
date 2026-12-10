/**
 * SQLite store (better-sqlite3), server-side only. The file lives in
 * .data/squad.db, next to the OAuth token store, and is gitignored.
 *
 * All seven tables from the brief are created here. Phase 1 uses plans,
 * members, bundles, bundle_items and mcp_calls; votes and ledger arrive in
 * Phases 2 and 4.
 */
import Database from "better-sqlite3";
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";

const DB_PATH = process.env.SQUAD_DB_PATH ?? path.join(process.cwd(), ".data", "squad.db");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  occasion TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  area TEXT NOT NULL,
  headcount INTEGER NOT NULL,
  veg_count INTEGER NOT NULL,
  budget_per_head INTEGER NOT NULL,
  vibe TEXT NOT NULL DEFAULT '',
  brief TEXT NOT NULL DEFAULT '',
  surprise_for_member_id TEXT,
  status TEXT NOT NULL DEFAULT 'draft',          -- draft -> voting -> locked -> ordered
  bundles_status TEXT NOT NULL DEFAULT 'idle',   -- idle | running | done | error
  bundles_error TEXT,
  bundles_ms INTEGER,
  bundles_started_at INTEGER,
  share_token TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role TEXT NOT NULL,                            -- organiser | friend | guest_of_honour
  budget_cap INTEGER,                            -- private: never sent to other members
  veg INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS bundles (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  label TEXT NOT NULL,
  style TEXT NOT NULL,
  total_inr INTEGER NOT NULL,
  per_head_inr INTEGER NOT NULL,
  rationale TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS bundle_items (
  id TEXT PRIMARY KEY,
  bundle_id TEXT NOT NULL REFERENCES bundles(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  service TEXT NOT NULL,                         -- food | instamart | dineout | scenes
  swiggy_ids TEXT NOT NULL,                      -- JSON object, every value from a tool response
  name TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  price_inr INTEGER NOT NULL,
  qty INTEGER NOT NULL,
  veg INTEGER NOT NULL DEFAULT 0,
  scheduled_at TEXT NOT NULL,                    -- HH:MM on the plan date
  shared_by TEXT NOT NULL DEFAULT '"all_except_honoree"'
);
CREATE TABLE IF NOT EXISTS votes (
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  bundle_id TEXT NOT NULL REFERENCES bundles(id) ON DELETE CASCADE,
  item_swaps TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (plan_id, member_id)
);
CREATE TABLE IF NOT EXISTS ledger (
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  share_inr INTEGER NOT NULL,
  paid_at INTEGER,
  upi_ref TEXT,
  PRIMARY KEY (plan_id, member_id)
);
CREATE TABLE IF NOT EXISTS mcp_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id TEXT,
  server TEXT NOT NULL,
  tool TEXT NOT NULL,
  args TEXT NOT NULL,
  ok INTEGER NOT NULL,
  latency_ms INTEGER NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS mcp_calls_plan ON mcp_calls(plan_id, id);
`;

// One connection per process; survives Next.js dev hot reloads.
const g = globalThis as unknown as { __squadDb?: Database.Database };

export function db(): Database.Database {
  if (!g.__squadDb) {
    mkdirSync(/*turbopackIgnore: true*/ path.dirname(DB_PATH), { recursive: true });
    const conn = new Database(/*turbopackIgnore: true*/ DB_PATH);
    conn.pragma("journal_mode = WAL");
    conn.pragma("foreign_keys = ON");
    conn.exec(SCHEMA);
    g.__squadDb = conn;
  }
  return g.__squadDb;
}

export function newId(bytes = 9): string {
  return randomBytes(bytes).toString("base64url");
}

/* ----------------------------------------------------------------- types */

export type Service = "food" | "instamart" | "dineout" | "scenes";
export const SERVICES: Service[] = ["dineout", "food", "instamart", "scenes"];

export type Plan = {
  id: string;
  occasion: string;
  date: string;
  time: string;
  area: string;
  headcount: number;
  veg_count: number;
  budget_per_head: number;
  vibe: string;
  brief: string;
  surprise_for_member_id: string | null;
  status: "draft" | "voting" | "locked" | "ordered";
  bundles_status: "idle" | "running" | "done" | "error";
  bundles_error: string | null;
  bundles_ms: number | null;
  bundles_started_at: number | null;
  share_token: string;
  created_at: number;
};

export type Member = {
  id: string;
  plan_id: string;
  name: string;
  role: "organiser" | "friend" | "guest_of_honour";
  budget_cap: number | null;
  veg: number;
  created_at: number;
};

export type BundleItem = {
  id: string;
  bundle_id: string;
  position: number;
  service: Service;
  swiggy_ids: Record<string, string>;
  name: string;
  detail: string;
  price_inr: number;
  qty: number;
  veg: boolean;
  scheduled_at: string;
  shared_by: "all" | "all_except_honoree" | string[];
};

export type Bundle = {
  id: string;
  plan_id: string;
  position: number;
  label: string;
  style: string;
  total_inr: number;
  per_head_inr: number;
  rationale: string;
  items: BundleItem[];
};

export type McpCallRow = {
  id: number;
  plan_id: string | null;
  server: string;
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  latency_ms: number;
  summary: string;
  at: number;
};

/* ----------------------------------------------------------------- plans */

export type NewPlan = Pick<
  Plan,
  "occasion" | "date" | "time" | "area" | "headcount" | "veg_count" | "budget_per_head" | "vibe" | "brief"
> & { organiserName: string; honoreeName?: string };

export function createPlan(input: NewPlan): Plan {
  const id = newId();
  const now = Date.now();
  const conn = db();
  conn.transaction(() => {
    conn
      .prepare(
        `INSERT INTO plans (id, occasion, date, time, area, headcount, veg_count, budget_per_head, vibe, brief, share_token, created_at)
         VALUES (@id, @occasion, @date, @time, @area, @headcount, @veg_count, @budget_per_head, @vibe, @brief, @share_token, @created_at)`,
      )
      .run({ ...input, id, share_token: newId(12), created_at: now });
    conn
      .prepare(`INSERT INTO members (id, plan_id, name, role, created_at) VALUES (?, ?, ?, 'organiser', ?)`)
      .run(newId(), id, input.organiserName, now);
    if (input.honoreeName) {
      const honoreeId = newId();
      conn
        .prepare(`INSERT INTO members (id, plan_id, name, role, created_at) VALUES (?, ?, ?, 'guest_of_honour', ?)`)
        .run(honoreeId, id, input.honoreeName, now);
      conn.prepare(`UPDATE plans SET surprise_for_member_id = ? WHERE id = ?`).run(honoreeId, id);
    }
  })();
  return getPlan(id)!;
}

export function getPlan(id: string): Plan | undefined {
  return db().prepare(`SELECT * FROM plans WHERE id = ?`).get(id) as Plan | undefined;
}

/** Names and roles only: budget caps stay on the server. */
export function getMembersPublic(planId: string): Pick<Member, "id" | "name" | "role">[] {
  return db()
    .prepare(`SELECT id, name, role FROM members WHERE plan_id = ? ORDER BY created_at, rowid`)
    .all(planId) as Pick<Member, "id" | "name" | "role">[];
}

/** Atomically moves bundles_status to running. False if a run is already going. */
export function claimBundleRun(planId: string): boolean {
  const res = db()
    .prepare(
      `UPDATE plans SET bundles_status = 'running', bundles_error = NULL, bundles_ms = NULL, bundles_started_at = ?
       WHERE id = ? AND bundles_status != 'running'`,
    )
    .run(Date.now(), planId);
  return res.changes === 1;
}

export function finishBundleRun(planId: string, outcome: { ok: true; ms: number } | { ok: false; error: string; ms: number }) {
  db()
    .prepare(`UPDATE plans SET bundles_status = ?, bundles_error = ?, bundles_ms = ? WHERE id = ?`)
    .run(outcome.ok ? "done" : "error", outcome.ok ? null : outcome.error, outcome.ms, planId);
}

/** A server restart kills in-flight runs; don't leave plans stuck on "running". */
export function resetStaleRuns(olderThanMs = 5 * 60_000) {
  db()
    .prepare(
      `UPDATE plans SET bundles_status = 'error', bundles_error = 'The run was interrupted. Try again.'
       WHERE bundles_status = 'running' AND bundles_started_at < @cutoff AND id NOT IN (
         SELECT plan_id FROM mcp_calls WHERE plan_id IS NOT NULL AND at > @cutoff
       )`,
    )
    .run({ cutoff: Date.now() - olderThanMs });
}

/* --------------------------------------------------------------- bundles */

export type NewBundle = Omit<Bundle, "id" | "plan_id" | "position" | "items"> & {
  items: Omit<BundleItem, "id" | "bundle_id" | "position">[];
};

export function replaceBundles(planId: string, bundles: NewBundle[]) {
  const conn = db();
  const now = Date.now();
  conn.transaction(() => {
    conn.prepare(`DELETE FROM bundles WHERE plan_id = ?`).run(planId);
    const insBundle = conn.prepare(
      `INSERT INTO bundles (id, plan_id, position, label, style, total_inr, per_head_inr, rationale, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insItem = conn.prepare(
      `INSERT INTO bundle_items (id, bundle_id, position, service, swiggy_ids, name, detail, price_inr, qty, veg, scheduled_at, shared_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    bundles.forEach((b, i) => {
      const bundleId = newId();
      insBundle.run(bundleId, planId, i, b.label, b.style, b.total_inr, b.per_head_inr, b.rationale, now);
      b.items.forEach((it, j) => {
        insItem.run(
          newId(), bundleId, j, it.service, JSON.stringify(it.swiggy_ids), it.name, it.detail,
          it.price_inr, it.qty, it.veg ? 1 : 0, it.scheduled_at, JSON.stringify(it.shared_by),
        );
      });
    });
  })();
}

type BundleItemRow = Omit<BundleItem, "swiggy_ids" | "veg" | "shared_by"> & {
  swiggy_ids: string;
  veg: number;
  shared_by: string;
};

export function getBundles(planId: string): Bundle[] {
  const conn = db();
  const bundles = conn
    .prepare(
      `SELECT id, plan_id, position, label, style, total_inr, per_head_inr, rationale
       FROM bundles WHERE plan_id = ? ORDER BY position`,
    )
    .all(planId) as Omit<Bundle, "items">[];
  const itemsStmt = conn.prepare(`SELECT * FROM bundle_items WHERE bundle_id = ? ORDER BY position`);
  return bundles.map((b) => ({
    ...b,
    items: (itemsStmt.all(b.id) as BundleItemRow[]).map((r) => ({
      ...r,
      swiggy_ids: JSON.parse(r.swiggy_ids) as Record<string, string>,
      veg: r.veg === 1,
      shared_by: JSON.parse(r.shared_by) as BundleItem["shared_by"],
    })),
  }));
}

/* ------------------------------------------------------------- mcp_calls */

const PII_KEYS = /phone|mobile|address_?line|addressline|receiver|email|name_of_receiver/i;

/** Strips personal data from logged args (Swiggy's data and compliance guidance). */
export function redactArgs(args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args)) {
    if (PII_KEYS.test(k)) out[k] = "[redacted]";
    else if (v && typeof v === "object" && !Array.isArray(v)) out[k] = redactArgs(v as Record<string, unknown>);
    else out[k] = v;
  }
  return out;
}

export function logMcpCall(row: Omit<McpCallRow, "id" | "at">) {
  db()
    .prepare(
      `INSERT INTO mcp_calls (plan_id, server, tool, args, ok, latency_ms, summary, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(row.plan_id, row.server, row.tool, JSON.stringify(redactArgs(row.args)), row.ok ? 1 : 0, row.latency_ms, row.summary, Date.now());
}

export function getMcpCalls(planId: string, afterId = 0): McpCallRow[] {
  type Row = Omit<McpCallRow, "args" | "ok"> & { args: string; ok: number };
  return (
    db()
      .prepare(`SELECT * FROM mcp_calls WHERE plan_id = ? AND id > ? ORDER BY id`)
      .all(planId, afterId) as Row[]
  ).map((r) => ({ ...r, args: JSON.parse(r.args), ok: r.ok === 1 }));
}
