# Squad Planner

An AI copilot that turns a student group's celebration into one plan, one shared
view and one fair split, using Swiggy Food, Instamart, Dineout and Scenes over
the Swiggy MCP servers.

**Localhost only.** Swiggy allows unapproved builders on `http://localhost`, and
the competition forbids public deployment. Nothing is ordered or booked without
a human tap.

## Build phases

| Phase | Dates | Scope | Status |
| --- | --- | --- | --- |
| 0 · MCP spike | 10 Dec | OAuth, tool dumps, smoke test, capabilities doc | done |
| 1 · Brief and bundles | 11-12 Dec | Screens 1-2, copilot, 3 bundles | **built: run the checkpoint** |
| 2 · Group room | 13-14 Dec | Screen 3, private caps, votes, rebalance | |
| 3 · Plan board and carts | 15-16 Dec | Screens 4 and 6, real carts | |
| 4 · Split and pay to lock | 17-18 Dec | Screen 5, `lib/split.ts`, simulated UPI | |
| 5 · Polish and safety net | 19-20 Dec | Fixtures fallback, seed, Done screen | |

## Setup

Needs Node 20+.

```bash
npm install
```

```bash
cp .env.example .env.local
```

## Phase 1: brief and bundles

1. Put your Gemini key in `.env.local` as `GEMINI_API_KEY=...`
   (from <https://aistudio.google.com/apikey>).
2. Start the app and open <http://localhost:3000>:

   ```bash
   npm run dev
   ```

3. Connect Swiggy if the banner asks, fill the brief (it starts with the hero
   scenario) and tap **Plan it**. The bundles page starts the copilot and fills the
   "Live from Swiggy" panel as the calls happen.

How it works:

- `lib/copilot.ts` runs a Gemini function-calling loop (`gemini-3.8-flash` by default). Its tools are the read-only Swiggy
  search tools (Food, Instamart, Dineout, Scenes), proxied server-side; every
  call is logged to `mcp_calls`. Order, cart and booking tools are never exposed.
- Gemini finishes by calling `submit_bundles`. `lib/bundles.ts` validates the
  submission with zod, rejects any ID that no tool returned this session, enforces
  the bundle styles and the one-restaurant Food cart, and computes totals and
  per-head cost itself. Bundles over budget are rejected. On failure the copilot
  gets the errors and one more try.
- Data lives in SQLite at `.data/squad.db` (gitignored). Delete the file to start fresh.
- `COPILOT_THINKING=minimal` in `.env.local` makes runs faster if they take longer than 25 seconds;
  `medium` or `high` gives better plans if they are poor.

```bash
npm test
```

## Phase 0: connect to Swiggy MCP

1. **Log in** with your Swiggy phone number and OTP. This opens your browser and
   waits for the redirect on `localhost:3000`, so don't run `npm run dev` at the same time:

   ```bash
   npm run mcp:login
   ```

   Or start the app and click **Connect Swiggy** on <http://localhost:3000>.
   The token is saved to `.data/swiggy-oauth.json`. It stays on the server and is gitignored.

2. **Dump every tool schema** to `docs/mcp-tools/<server>.json`, and diff it
   against the published reference in `docs/mcp-tools/live-vs-docs.md`:

   ```bash
   npm run mcp:dump-tools
   ```

3. **Run the read-only smoke test.** It uses your default saved address and saves
   raw `structuredContent` to `docs/mcp-samples/`:

   ```bash
   npm run mcp:smoke
   ```

   It calls Food addresses, a restaurant search ("cake"), an Instamart search for
   "balloons", Scenes events near you, and a Dineout search plus next Saturday's
   slots. To test a different area, set `SMOKE_ADDRESS_ID` or
   `SMOKE_LAT`/`SMOKE_LNG` in `.env.local`.

4. Read [`docs/mcp-capabilities.md`](docs/mcp-capabilities.md) and fill in its checkpoint answers.

Before committing `docs/mcp-samples/`, check it for personal data. Address
fields and phone numbers are redacted automatically.

## Layout

```
lib/mcp.ts            MCP client: OAuth 2.1 + PKCE, one session per server, side-effect guard
lib/mcp-catalog.ts    Documented tool names, and the ones Squad Planner needs
lib/copilot.ts        Gemini function-calling loop over the Swiggy search tools
lib/bundles.ts        Bundle schema, ID checks, totals and per-head maths (unit-tested)
lib/db.ts             SQLite: plans, members, bundles, bundle_items, votes, ledger, mcp_calls
app/page.tsx          Screen 1 · Brief
app/plan/[id]/        Screen 2 · Bundles + "Live from Swiggy" panel
app/api/plans/*       start the copilot, poll its status
scripts/login.ts      CLI login (phone + OTP in browser)
scripts/dump-tools.ts tools/list → docs/mcp-tools/
scripts/smoke.ts      read-only live calls → docs/mcp-samples/
app/api/mcp/*         login, callback, status routes
docs/                 capabilities, tool schemas, samples
```

## Rules for the whole build

- **The LLM plans, code does the maths.** Splits, totals and budget checks are deterministic, unit-tested code.
- **Never invent IDs.** Every `addressId`, `restaurantId` or product ID comes from an earlier tool response.
- **Human confirm before any order, booking, cart clear or address change.** `lib/mcp.ts` blocks those tools unless the caller passes `allowSideEffects: true`.
- **No auto-retry of order or booking tools.** Check status first.
