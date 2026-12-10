# Squad Planner

An AI copilot that turns a student group's celebration into one plan, one shared
view and one fair split, using Swiggy Food, Instamart, Dineout and Scenes over
the Swiggy MCP servers. The full brief is in
[`docs/Squad Planner prototype brief.pdf`](docs/Squad%20Planner%20prototype%20brief.pdf).

**Localhost only.** Swiggy allows unapproved builders on `http://localhost`, and
the competition forbids public deployment. Nothing is ordered or booked without
a human tap.

## Build phases

| Phase | Dates | Scope | Status |
| --- | --- | --- | --- |
| 0 · MCP spike | 10 Dec | OAuth, tool dumps, smoke test, capabilities doc | **built: run the checkpoint** |
| 1 · Brief and bundles | 11-12 Dec | Screens 1-2, copilot, 3 bundles | |
| 2 · Group room | 13-14 Dec | Screen 3, private caps, votes, rebalance | |
| 3 · Plan board and carts | 15-16 Dec | Screens 4 and 6, real carts | |
| 4 · Split and pay to lock | 17-18 Dec | Screen 5, `lib/split.ts`, simulated UPI | |
| 5 · Polish and safety net | 19-20 Dec | Fixtures fallback, seed, Done screen | |

## Setup

Needs Node 20 or later.

```bash
npm install
```

Optional: copy the example env file if you want to change the port or the smoke test inputs.

```bash
cp .env.example .env.local
```

## Phase 0: connect to Swiggy MCP

Run these on your own machine: the login opens your browser and redirects to `localhost:3000`.

1. **Log in** with your Swiggy phone number and OTP. Stop `npm run dev` first,
   because the login script listens on port 3000.

   ```bash
   npm run mcp:login
   ```

   Or start the app with `npm run dev`, open <http://localhost:3000> and click
   **Connect Swiggy**. Either way the token is saved to `.data/swiggy-oauth.json`
   (gitignored). It never leaves the server.

2. **Dump every tool schema** to `docs/mcp-tools/<server>.json`, plus a report
   comparing them with the published reference:

   ```bash
   npm run mcp:dump-tools
   ```

3. **Run the read-only smoke test.** It uses your default saved address:

   ```bash
   npm run mcp:smoke
   ```

   It calls `get_addresses` on Food and Instamart, a Food restaurant search
   ("cake") and dish search ("eggless cake"), an Instamart search for "balloons",
   Scenes saved locations and events, a Dineout search, and next Saturday's slots
   at the first Dineout result. Raw `structuredContent` goes to
   `docs/mcp-samples/`, with a one-line summary per call in `docs/mcp-samples/README.md`.
   To test another area, set `SMOKE_ADDRESS_ID` or `SMOKE_LAT`/`SMOKE_LNG` in `.env.local`.

4. Read [`docs/mcp-capabilities.md`](docs/mcp-capabilities.md) and fill in the
   checkpoint answers at the end.

Addresses, phone numbers and your coordinates are redacted from the samples.
Look through `docs/mcp-samples/` before committing it anyway.

## Checks

```bash
npm test
```

```bash
npm run lint
```

```bash
npm run typecheck
```

## Layout

```
lib/mcp-auth.ts        OAuth 2.1 + PKCE provider for the MCP SDK; token store in .data/
lib/mcp.ts             One MCP client per server, side-effect guard, result reader
lib/mcp-catalog.ts     Server URLs, documented tools, read-only list, tools we need
lib/redact.ts          Strips PII before anything is written to disk
app/page.tsx           Phase 0 status page: connect, check all four servers
app/api/mcp/*          login, callback, status, tools routes
scripts/login.ts       CLI login (phone + OTP in the browser)
scripts/dump-tools.ts  tools/list -> docs/mcp-tools/
scripts/smoke.ts       read-only live calls -> docs/mcp-samples/
docs/                  brief, capabilities, tool schemas, samples
```

## Rules for the whole build

- **The LLM plans, code does the maths.** Splits, totals and budget checks are deterministic, unit-tested code.
- **Never invent IDs.** Every `addressId`, `restaurantId` or product ID comes from an earlier tool response.
- **Human confirm before any order, booking, cart change or address change.** `lib/mcp.ts` refuses every tool that isn't on the read-only list unless the caller passes `allowSideEffects: true`.
- **No auto-retry of order or booking tools.** Check status first.
