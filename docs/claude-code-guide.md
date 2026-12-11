# Building a project with Claude Code and MCP

A practical guide to building an app with Claude Code, from an empty folder to a
working product, using the Model Context Protocol (MCP) along the way. The
examples come from this repo (Squad Planner on the Swiggy MCP servers), but each
step works for any new project.

---

## 0. Three different jobs MCP can do

Keep these apart, because each one is set up differently:

| # | MCP is... | Who calls the tools | Example in this repo | Set up with |
| --- | --- | --- | --- | --- |
| A | **a tool for Claude Code while you build** | Claude Code, in your terminal | Claude reads live Swiggy tool schemas, drives a browser, opens PRs | `claude mcp add`, `.mcp.json` |
| B | **a data source for your app** (your app is the MCP *client*) | Your server code at runtime | `lib/mcp.ts` calls Swiggy Food, Instamart, Dineout and Scenes | `@modelcontextprotocol/sdk` client |
| C | **something your project offers** (your app is the MCP *server*) | Claude, or any other MCP client | Optional: offer your own `plan_split` tool to other agents | `@modelcontextprotocol/sdk` server |

Most projects need A and B. C is optional.

---

## 1. Install and open the project

```bash
curl -fsSL https://claude.ai/install.sh | bash
```

(or `npm install -g @anthropic-ai/claude-code`)

```bash
cd ~/code/my-project
```

```bash
claude
```

Log in when it asks. Commands you'll use all the time inside a session:

| Command / key | What it does |
| --- | --- |
| `Shift+Tab` | Cycle modes: normal → auto-accept edits → **plan mode** |
| `/init` | Write a first `CLAUDE.md` from the codebase |
| `/mcp` | List MCP servers, their status, and log in to OAuth servers |
| `/clear` | Start fresh context (use it between unrelated tasks) |
| `/compact` | Summarise a long conversation to free up context |
| `/code-review`, `/security-review` | Review the current diff |
| `Esc` / `Esc Esc` | Interrupt / rewind to an earlier message |
| `!cmd` | Run a shell command yourself without leaving the session |
| `@path/to/file` | Pull a file into the prompt |

---

## 2. Give Claude a memory of the project: `CLAUDE.md`

Claude Code reads `CLAUDE.md` at the repo root at the start of every session.
It is the most valuable file you'll write. Run `/init` for a first draft, then
edit it by hand. Keep it short and specific: rules, commands, layout, and gotchas.

Claude Code reads `CLAUDE.md`, not `AGENTS.md`. This repo already has an
`AGENTS.md` that `next dev` rewrites, so import it rather than copying it:

```markdown
# Squad Planner

@AGENTS.md
@README.md

## Commands
- `npm run dev`: app on http://localhost:3000 (never run it with `npm run mcp:login` at the same time)
- `npm test`: unit tests (tsx --test lib/*.test.ts)
- `npm run typecheck`, `npm run lint`: run both before every commit

## Rules
- The LLM plans, code does the maths. Totals, splits and budgets live in tested code in lib/.
- Never invent IDs: every addressId, restaurantId or spinId comes from an earlier tool response.
- Side-effect tools (order, book, cart clear, address change) need `allowSideEffects: true`,
  and only the confirm screen passes it, after a human tap.
- lib/mcp.ts is server-only. Never import it from a client component.
- Read node_modules/next/dist/docs/ before using a Next.js API: this is Next 16.

## Layout
lib/ = logic (unit tested) · app/ = UI and API routes · scripts/ = CLI tools · docs/ = MCP findings
```

You can also keep `CLAUDE.md` files in subfolders (for example `lib/CLAUDE.md`)
for rules that apply only there, and put personal ones in `~/.claude/CLAUDE.md`.

---

## 3. Job A: connect MCP servers to Claude Code

### 3.1 Add servers

```bash
claude mcp add --transport http swiggy-food https://mcp.swiggy.com/food
```

```bash
claude mcp add --transport http swiggy-im https://mcp.swiggy.com/im
```

```bash
claude mcp add --transport http swiggy-dineout https://mcp.swiggy.com/dineout
```

```bash
claude mcp add --transport http swiggy-scenes https://mcp.swiggy.com/scenes
```

Then run `/mcp` inside Claude Code and choose each server to log in (phone + OTP
in your browser). Claude Code keeps the token, and it is separate from the one
your app keeps in `.data/swiggy-oauth.json`.

Other servers that pay off on almost any web project:

```bash
claude mcp add playwright -- npx @playwright/mcp@latest
```

```bash
claude mcp add --transport http github https://api.githubcopilot.com/mcp/
```

```bash
claude mcp add --transport http context7 https://mcp.context7.com/mcp
```

- **Playwright**: Claude opens your app, clicks through screens and reads the console.
- **GitHub**: issues, PRs and reviews (or just let Claude use the `gh` CLI).
- **Context7**: current library docs, which helps with fast-moving APIs like Next 16.

`--transport stdio` (the default, with the command after `--`) is for servers
that run locally as a process; `--transport http` is for remote servers.

### 3.2 Choose a scope

| Scope | Flag | Stored in | Use for |
| --- | --- | --- | --- |
| local (default) | `--scope local` | your user config, this project only | experiments, anything with personal tokens |
| project | `--scope project` | `.mcp.json` in the repo (committed) | servers every teammate should have |
| user | `--scope user` | your user config, all projects | Playwright, Context7 |

A committed `.mcp.json` looks like this (no secrets in it: OAuth happens per user
through `/mcp`):

```json
{
  "mcpServers": {
    "swiggy-food":    { "type": "http", "url": "https://mcp.swiggy.com/food" },
    "swiggy-im":      { "type": "http", "url": "https://mcp.swiggy.com/im" },
    "swiggy-dineout": { "type": "http", "url": "https://mcp.swiggy.com/dineout" },
    "swiggy-scenes":  { "type": "http", "url": "https://mcp.swiggy.com/scenes" },
    "playwright":     { "type": "stdio", "command": "npx", "args": ["@playwright/mcp@latest"] }
  }
}
```

For a server that needs an API key, reference an environment variable:
`"headers": { "Authorization": "Bearer ${MY_API_KEY}" }`.

### 3.3 Put guardrails on the tools Claude can call

A real food-ordering account is connected, so block anything that spends money
or changes data. MCP tools are named `mcp__<server>__<tool>`. In
`.claude/settings.json` (committed):

```json
{
  "permissions": {
    "allow": [
      "mcp__swiggy-food__search_restaurants",
      "mcp__swiggy-food__search_menu",
      "mcp__swiggy-food__get_restaurant_menu",
      "mcp__swiggy-food__get_addresses",
      "mcp__swiggy-im__search_products",
      "Bash(npm test)",
      "Bash(npm run typecheck)",
      "Bash(npm run lint)"
    ],
    "deny": [
      "mcp__swiggy-food__place_food_order",
      "mcp__swiggy-food__confirm_order",
      "mcp__swiggy-food__flush_food_cart",
      "mcp__swiggy-food__create_address",
      "mcp__swiggy-food__delete_address",
      "mcp__swiggy-im__checkout",
      "mcp__swiggy-im__clear_cart",
      "mcp__swiggy-dineout__book_table",
      "mcp__swiggy-scenes__place_event_order",
      "Read(./.data/**)",
      "Read(./.env.local)"
    ]
  }
}
```

Check the exact tool names with `/mcp` or `docs/mcp-tools/*.json` before you rely
on them. `deny` always wins over `allow`.

### 3.4 How to use the connected servers while building

Good prompts once the servers are connected:

- "Use swiggy-food `search_menu` for 'eggless cake' near my default address and
  show me the raw response. Then update the zod schema in `lib/bundles.ts` so it
  matches the real fields."
- "Compare the live `tools/list` of swiggy-im with `docs/mcp-capabilities.md` and
  list every difference."
- "Start `npm run dev`, open http://localhost:3000 with Playwright, fill the
  brief, press Plan it and tell me what the console logs."

This is the main win of Job A: Claude writes code against **real** responses
instead of guessing schemas.

---

## 4. The build loop (repeat for every feature)

Split the project into phases small enough to finish in one or two sessions (as
in the README's phase table). For each phase:

1. **Fresh context.** `/clear`, or start a new session.
2. **Plan mode.** `Shift+Tab` until it says plan mode, then:

   > Read README.md and docs/mcp-capabilities.md. We're building Phase 2: the
   > group room (Screen 3): private budget caps per member, votes on bundles,
   > rebalance. Propose a plan: DB changes in lib/db.ts, new lib/ functions with
   > their tests, routes, and components. Don't write code yet. Ask me about
   > anything unclear.

3. **Push back on the plan.** Cut scope, fix wrong assumptions, then approve it.
4. **Tests first for logic.** "Write the tests for `lib/rebalance.ts` first, run
   them, watch them fail, then implement."
5. **Implement**, letting Claude run `npm test`, `npm run typecheck` and
   `npm run lint` itself.
6. **See it working**: "Run the app and walk through Screen 3 with Playwright as
   two different members."
7. **Review**: `/code-review`, then fix what it finds.
8. **Commit and PR**: "Commit this as 'Phase 2: group room' and open a draft PR."
9. **Update memory**: "Add anything we learned this phase to CLAUDE.md."

Prompting habits that matter most:

- Point at files and examples: "Follow the pattern in `lib/bundles.ts`."
- Say what done looks like: "Done means `npm test` passes and the page shows
  three bundles."
- Give it a way to check itself: tests, a script, a screenshot.
- Interrupt early (`Esc`) when it goes the wrong way. It's cheaper than undoing.

---

## 5. Job B: your app as an MCP client

`lib/mcp.ts` is a reusable template. The pieces, in the order to build them:

### 5.1 Spike first (Phase 0)

Before any UI, write three scripts and let Claude run them:

| Script | Does | Here |
| --- | --- | --- |
| login | OAuth 2.1 + PKCE, save tokens server-side | `scripts/login.ts` |
| dump-tools | `tools/list` → JSON on disk | `scripts/dump-tools.ts` |
| smoke | read-only calls → saved sample responses | `scripts/smoke.ts` |

Then write a capabilities doc (`docs/mcp-capabilities.md`) from the real output.
Every later phase reads it.

### 5.2 The client

```ts
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const transport = new StreamableHTTPClientTransport(new URL("https://mcp.example.com/api"), {
  authProvider, // an OAuthClientProvider that loads and saves tokens server-side
});
const client = new Client({ name: "my-app", version: "0.1.0" });
await client.connect(transport);

const { tools } = await client.listTools();
const result = await client.callTool({ name: "search_menu", arguments: { query: "cake" } });
// Prefer result.structuredContent; fall back to result.content text
```

The SDK does OAuth discovery, dynamic client registration, PKCE and token
refresh when you give it an `OAuthClientProvider`. See `lib/mcp.ts` for a full
file-backed one.

### 5.3 Rules worth copying from this repo

- **Server-side only.** Tokens never reach the browser.
- **One session per server**, cached and reused.
- **A side-effect guard**: a set of tool names that throw unless the caller
  passes `allowSideEffects: true`.
- **Log every call** (tool, args, duration, ok/error) to a table, like
  `mcp_calls`. You'll debug from it all the time.
- **Never trust IDs from the LLM**: check each one against IDs a tool actually
  returned this session (`lib/bundles.ts`).
- **No automatic retries of order or booking tools.** Check status first.
- **Fixtures fallback**: save real responses so the app and the tests run offline.

### 5.4 Connecting an LLM to the MCP tools

`lib/copilot.ts` runs a function-calling loop: give the model the read-only
tool schemas, run each tool call through `callTool`, send the result back, and
finish when the model calls a `submit_*` tool whose input is checked with zod.
The same shape works for any model. If you use Claude, the Claude API can
also connect to a remote MCP server directly with the MCP connector, so you
skip the proxy loop. That only fits when you're happy for the API to hold the
token and you don't need your own guard on each call.

---

## 6. Job C (optional): your own MCP server

Wrap your project's own logic (for example the fair-split maths) as tools that
Claude Code, Claude Desktop or other agents can call:

```ts
// scripts/mcp-server.ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { splitBill } from "../lib/split";

const server = new McpServer({ name: "squad-planner", version: "0.1.0" });

server.registerTool(
  "split_bill",
  {
    description: "Split a total fairly between members, respecting each member's cap.",
    inputSchema: {
      totalPaise: z.number().int().positive(),
      members: z.array(z.object({ id: z.string(), capPaise: z.number().int().nonnegative() })),
    },
  },
  async ({ totalPaise, members }) => {
    const shares = splitBill(totalPaise, members);
    return {
      content: [{ type: "text", text: JSON.stringify(shares) }],
      structuredContent: { shares },
    };
  },
);

await server.connect(new StdioServerTransport());
```

Test it with the MCP Inspector, then register it with Claude Code:

```bash
npx @modelcontextprotocol/inspector npx tsx scripts/mcp-server.ts
```

```bash
claude mcp add squad-planner -- npx tsx scripts/mcp-server.ts
```

For a remote server, use `StreamableHTTPServerTransport` behind a route such as
`app/api/mcp/route.ts`, and add auth before you expose it anywhere.

---

## 7. Make Claude Code fit the project

All of these live in `.claude/` and can be committed so teammates get them too.

### Skills (repeatable workflows): `.claude/skills/<name>/SKILL.md`

```markdown
---
name: mcp-checkpoint
description: Re-dump Swiggy MCP tool schemas, run the smoke test and update docs/mcp-capabilities.md. Use when the user asks to check the MCP servers or after Swiggy changes its tools.
---
1. Run `npm run mcp:dump-tools`. If it says not logged in, stop and ask me to run `npm run mcp:login`.
2. Run `npm run mcp:smoke`.
3. Diff docs/mcp-tools/*.json against docs/mcp-capabilities.md and update the doc.
4. Check docs/mcp-samples/ for personal data before suggesting a commit.
```

Run it with `/mcp-checkpoint`, or Claude picks it up when the description matches.

### Subagents (focused helpers): `.claude/agents/<name>.md`

```markdown
---
name: money-reviewer
description: Reviews any change touching totals, splits, budgets or payments. Use after editing lib/bundles.ts or lib/split.ts.
tools: Read, Grep, Glob, Bash
---
Check that all money is integer paise, rounding is deterministic and tested,
no LLM output is trusted for amounts, and every side-effect MCP call sits
behind a human confirm. Report problems with file:line. Don't edit files.
```

### Hooks (automatic checks): `.claude/settings.json`

Type-check after every edit, so Claude sees errors right away:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [{ "type": "command", "command": "npx tsc --noEmit 2>&1 | head -20" }]
      }
    ]
  }
}
```

A `PreToolUse` hook with matcher `mcp__.*` can log, or block, every MCP call
Claude makes. It's useful as a second guard next to the `deny` list.

---

## 8. Working at speed

- **Parallel work**: run separate Claude Code sessions in separate git
  worktrees (`git worktree add ../sp-phase3 -b phase-3`), one per phase or screen.
- **Cloud sessions** (claude.ai/code): good for long tasks you don't need to
  watch. They clone from GitHub, so push first. Localhost-only OAuth flows
  (like Swiggy's) need your own machine.
- **Headless runs** for scripts or CI:

  ```bash
  claude -p "Run npm test and summarise any failures" --allowedTools "Bash(npm test)"
  ```

- **Context hygiene**: one task per session. Use `/clear` between tasks and
  write long-lived knowledge into `CLAUDE.md` or `docs/`, not the chat.

---

## 9. Checklist for a new project

- [ ] `claude` installed; repo created and pushed to GitHub
- [ ] `CLAUDE.md` with commands, rules and layout (import `AGENTS.md` if there is one)
- [ ] MCP servers added (`.mcp.json` for shared ones); OAuth done with `/mcp`
- [ ] `.claude/settings.json`: read-only tools allowed, side-effect tools denied, secrets unreadable
- [ ] Phase 0 spike: login, dump-tools, smoke scripts; capabilities doc from real output
- [ ] App MCP client: server-only, side-effect guard, call log, ID checks
- [ ] Logic in `lib/` with unit tests; the LLM never does the maths
- [ ] Phase loop: plan mode → tests → implement → run → `/code-review` → commit/PR → update `CLAUDE.md`
- [ ] Skills, subagents and hooks for anything you do more than twice

## Common pitfalls

| Symptom | Cause / fix |
| --- | --- |
| `/mcp` shows a server as failed | Wrong transport (`http` vs `stdio`), or the URL needs auth: select it in `/mcp` to log in |
| Claude guesses response fields | Make it call the tool (Job A) or read `docs/mcp-samples/` first |
| OAuth redirect fails | The redirect URL must match the registered one exactly (`SWIGGY_REDIRECT_URL`); nothing else may be on port 3000 |
| Claude uses old Next.js APIs | Point it at `node_modules/next/dist/docs/` or use Context7 |
| Session drifts after a long time | `/compact` or `/clear`, and move the learnings into `CLAUDE.md` |
| Tool calls are slow or many | Show only the tools a feature needs, and cache read results per session |
