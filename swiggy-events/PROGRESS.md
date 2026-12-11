# Swiggy Events: progress log

## Status

| Phase | Status |
| --- | --- |
| 0 · Setup, MCP, guardrails | **built: waiting on Checkpoint 0** |
| 1 · Seed data | |
| 2 · Shared state + app shell | |
| 3 · Three surfaces (3A organiser, 3B restaurant, 3C attendee, 3D HQ) | |
| 4 · Simulation engine | |
| 5 · Scripted demo mode | |
| 6 · Polish, screenshots, deploy | |

## Phase 0: done

- Next.js 16.5.1 (App Router, `src/`), TypeScript, Tailwind 4, ESLint, in `swiggy-events/` inside the Swiggy repo.
- Installed zustand, framer-motion, lucide-react, plus shadcn's base: radix-ui, class-variance-authority, clsx, tailwind-merge, `cn()`.
- `.mcp.json` (project scope): swiggy-food, swiggy-scenes (HTTP) and playwright.
- `CLAUDE.md`: Swiggy docs pointers + MCP safety rules + an explicit allowlist of read-only tool names.
- Smoke test against `llms.txt`: Food 20 tools, Instamart 16, Dineout 11, Scenes 15 (62 total).
  Of these, only 3 Food and 6 Scenes tools are read-only and relevant to us.

## Decisions made on your behalf

- **Location:** `swiggy-events/` folder in the existing Swiggy repo, not a new repo (the cloud session can only push here). Squad Planner is untouched.
- **shadcn/ui:** the `shadcn` CLI fetches from ui.shadcn.com, which this session's network blocks. Components get hand-written in shadcn's style instead; same result, same packages.
- **Context7 MCP:** skipped. Its host is blocked here, and the installed Next.js ships its own docs in `node_modules/next/dist/docs/`.
- **Playwright:** a Chromium is pre-installed in the cloud session, so screenshots can be scripted directly even if the Playwright MCP isn't approved.

## Open questions for you

1. Builders Club access: prod, staging, or none (fictional seed data)?
2. Demo venue: campus, area/pincode, city, fest name.
3. Any stack changes?
4. **Deploy:** the guide's Phase 6 deploys to Vercel, but the Squad Planner README says the competition forbids public deployment. Which rule applies to this entry?

## Human to-do

- [ ] Apply for / confirm Swiggy Builders Club access; complete OAuth when asked.
- [ ] Pick the demo venue/area and fest name.
- [ ] Interviews: 10–15 restaurants that have done stalls, 5–10 that declined, 8–12 fest F&B organisers, 4–6 non-fest organisers, 150+ attendee survey.
- [ ] Collect artefacts: stall brochures, vendor rate sheets, anonymised WhatsApp threads, settlement sheets.
- [ ] Concierge pilot at your fest (Google Form, shared sheet, QR order form + WhatsApp "ready" message).
- [ ] Replace assumed numbers in `src/config/assumptions.ts` with research numbers.
- [ ] Rewrite demo captions and slide copy in your own voice.

## Explainers for judges

- **Why MCP data is cached, not live:** every Swiggy MCP call acts on a real logged-in account, so we pull restaurants and menus once, save them to `/data/raw/`, and the app only reads those files. Nothing in the demo can touch a real order.
