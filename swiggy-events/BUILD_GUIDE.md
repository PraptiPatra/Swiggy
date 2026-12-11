# Swiggy Events — Prototype Build Guide for Claude Code

> Paste this whole file into Claude Code as your first message (or save it as `BUILD_GUIDE.md` in an empty project folder and tell Claude Code: "Read BUILD_GUIDE.md and start Phase 0").

---

## 0. How we work together (read first, follow throughout)

You are building a pitch-competition prototype with me. I am the product owner; you are the engineer. I want to stay involved in every meaningful decision.

**Rules of engagement**

1. **Work in phases.** Each phase below ends with a **🛑 CHECKPOINT**. At every checkpoint: stop, summarise what you built in ≤10 bullets, tell me exactly how to see it (URL / command), list any decisions you made on my behalf, and ask the checkpoint questions. Do not start the next phase until I reply "go" (or give changes).
2. **Ask, don't assume, on product decisions.** Naming, copy, numbers shown to users, flows, what to cut. Technical choices inside the stack below you may make yourself — just list them at the checkpoint.
3. **Keep a running log.** Maintain `PROGRESS.md` at the repo root: phase, what's done, what's next, open questions for me, decisions made. Update it at every checkpoint.
4. **Teach as you go.** When you introduce something non-obvious (state sync, geofence simulation, wait-time maths), add a 2–3 line explanation in `PROGRESS.md` so I can explain it to judges.
5. **Small commits.** `git init` at the start; commit after each working step with a clear message.
6. **Never place real orders.** See the MCP safety rules in Phase 0. This is non-negotiable.
7. **When stuck for more than two attempts on the same error, stop and tell me** what you tried, rather than looping.

---

## 1. Product context (so you understand what we're building)

**Swiggy Events turns any gathering into a temporary food court on the Swiggy app.**

- **Origin story:** As college-fest organisers, we spent weeks walking into restaurants to convince them to set up stalls. Every restaurant we chased was already on Swiggy — menu, ratings, prep times and FSSAI licence on file — and every attendee had Swiggy on their phone. We were rebuilding a marketplace by hand.
- **Scope:** College fests are the launch market and the story, but the product is event-agnostic: concerts, garba / Durga Puja / Ganesh pandals, marathons, expos, flea markets.
- **Core primitive — the Event Zone:** a temporary, geofenced storefront inside Swiggy, tied to one venue and date range.

**Three surfaces + Scenes**

| Surface | User | Job |
|---|---|---|
| Organiser Console (web) | Fest committee / event organiser | Post event → review restaurant applicants → confirm stalls → watch live sales → post-event settlement |
| Pop-up Opportunities (partner app tab) | Restaurant | See nearby events with a Swiggy demand estimate → apply in one tap with existing menu → run the live order queue |
| Event Zone (consumer app) | Attendee | At the venue: order instantly from any stall, see live wait time, pay once across stalls, get a pickup notification with a token |
| Scenes listing (consumer app) | Attendee, pre-event | Event is listed on Swiggy Scenes with its food line-up (who's coming, menus, price ranges) |

**The four moments (the demo story)**

1. **Post** — organiser creates the event.
2. **Match** — restaurants apply; organiser compares and confirms; Swiggy flags cuisine gaps.
3. **List on Scenes + order live** — event appears on Scenes with its food court; at the venue, attendees order instantly, see a wait time, get notified when ready. No pre-ordering days ahead; no standing in queues.
4. **Settle** — automatic split (vendor payout, organiser revenue share, Swiggy commission), vendor reliability score, and attendees get a "order from this restaurant for delivery" offer.

**What we deliberately do NOT build:** catering, bulk orders, Dineout group dining, drag-and-drop stall-layout designer, a generic chatbot.

---

## 2. Tech stack (default — tell me at Checkpoint 0 if you'd change anything)

- **Next.js (App Router) + TypeScript + Tailwind CSS**
- **Zustand** for state, synced across browser tabs with **BroadcastChannel** + `localStorage` persistence, so I can open Organiser, Restaurant and Attendee views in three windows side by side and watch them update live. No backend needed; deployable to Vercel.
- **shadcn/ui** for components, **lucide-react** for icons, **framer-motion** for small transitions (notification slide-ins, ticking counters).
- Seed data in `/data/*.json`, generated from Swiggy MCP where possible (Phase 1).
- Attendee and Restaurant views render inside a **phone frame** (390×844) on desktop so they read as mobile apps in screenshots.

---

## Phase 0 — Setup, MCP servers and guardrails

### 0.1 Project

```bash
mkdir swiggy-events && cd swiggy-events
git init
npx create-next-app@latest . --ts --tailwind --app --eslint --src-dir --import-alias "@/*"
npx shadcn@latest init
npm i zustand framer-motion lucide-react
```

### 0.2 MCP servers to connect

**a) Swiggy Builders Club MCP (real restaurant + menu data, Scenes reference)**

Swiggy exposes MCP servers over streamable HTTP with OAuth 2.1 + PKCE. Endpoints:

- Food: `https://mcp.swiggy.com/food` (restaurant discovery, menus, ordering, tracking)
- Dineout: `https://mcp.swiggy.com/dineout`
- Scenes: `https://mcp.swiggy.com/scenes`
- Instamart: `https://mcp.swiggy.com/im` (not needed for this build)

Add to Claude Code (HTTP transport):

```bash
claude mcp add --transport http swiggy-food https://mcp.swiggy.com/food
claude mcp add --transport http swiggy-scenes https://mcp.swiggy.com/scenes
```

Then run `/mcp` inside Claude Code and complete the OAuth login in the browser. **I (the human) must do the OAuth step — pause and ask me to.**

If `--transport http` fails, fall back to the bridge:

```bash
claude mcp add swiggy-food -- npx mcp-remote https://mcp.swiggy.com/food
```

Note: Builders Club access may be application-based; if a staging endpoint was issued to me (`mcp-staging.swiggy.com/{server}`), prefer staging. Ask me which I have.

**b) Swiggy docs for you (the coding agent)** — add this to `CLAUDE.md` at the repo root:

```markdown
## Swiggy Builders Club
Before writing code or calling tools against Swiggy MCP, check the official docs:
- Index: https://mcp.swiggy.com/builders/llms.txt
- Full text: https://mcp.swiggy.com/builders/llms-full.txt
- Any docs page as markdown: append `.md` to a https://mcp.swiggy.com/builders/docs/... URL
- Tool schemas: /docs/reference/{food,instamart,dineout,scenes}
Verify tool names, parameters, error codes, rate limits and auth against these docs. Never guess.
```

Smoke test: fetch `llms.txt` and tell me how many tools each server exposes.

**c) Playwright MCP (so you can see and screenshot the prototype)**

```bash
claude mcp add playwright -- npx @playwright/mcp@latest
```

Use it to open `localhost:3000`, check layouts, and export slide-ready screenshots in Phase 6.

**d) Optional — Context7 (up-to-date library docs for Next.js / shadcn / Zustand)**

```bash
claude mcp add --transport http context7 https://mcp.context7.com/mcp
```

### 0.3 🔒 MCP safety rules — copy these into `CLAUDE.md` too

```markdown
## Swiggy MCP safety
- READ-ONLY USE ONLY. Allowed: restaurant search, restaurant/menu retrieval, Scenes event listing/lookup.
- NEVER call any tool that adds to cart, places, modifies, cancels or pays for an order or booking
  (e.g. anything like place_food_order, update_cart, book_table). These act on the human's real account.
- If a task seems to need a write tool, STOP and ask the human.
- Cache every MCP response to /data/raw/*.json so the app never calls MCP at runtime.
- The prototype UI simulates ordering, payment and settlement entirely in local state.
```

### 🛑 CHECKPOINT 0
Show me: `claude mcp list` output, the smoke-test answer, the `CLAUDE.md` contents.
Ask me:
1. Do I have Builders Club access (prod or staging), or should we use fictional seed data?
2. Which campus/venue + city should the demo be set at? (Default: a fictional "Spring Fest" at my college; I'll give the area/pincode.)
3. Any stack changes?

---

## Phase 1 — Seed data

**Goal:** realistic restaurants and menus near the chosen campus, cached locally.

1. Using Swiggy Food MCP (read-only), search restaurants near the venue across these cuisines: momos/Asian, pizza/fast food, North Indian, South Indian, rolls/street food, shakes/beverages, desserts/ice cream, biryani. Target ~25 restaurants.
2. For each, pull the menu and keep 6–10 items that work at a stall (portable, under ₹300).
3. Save raw responses to `/data/raw/`, and a cleaned file `/data/restaurants.json`:

```ts
type Restaurant = {
  id: string; name: string; cuisine: string[];
  rating: number; avgPrepMins: number; priceBand: [number, number];
  vegOnly: boolean; fssaiVerified: true; // assumed for listed restaurants
  distanceKm: number; imageUrl?: string;
  menu: { id: string; name: string; price: number; veg: boolean; prepMins: number }[];
};
```

4. Add simulated event-specific fields per restaurant (clearly marked as simulated in code comments): `declaredCapacityPerHour` (40–150), `pastEvents` (0–6), `reliabilityScore` (0–100).
5. **Fallback:** if no MCP access, generate 25 fictional restaurants with plausible Indian names, menus and prices. No real brand names in fictional mode.
6. Create `/data/events.json` with the demo event (Spring Fest: 5,000 footfall/day, 2 days, 15 stalls, veg-heavy, budget ₹80–200/meal, open 11:00–23:00) plus 3 other event types for the Pop-up feed (a garba night, a 10K run, a weekend flea market) to show the product is event-agnostic.

### 🛑 CHECKPOINT 1
Show me a table of the 25 restaurants (name, cuisine, rating, price band, capacity). Ask:
1. Any restaurants to swap/remove?
2. Are the menu prices realistic for my campus crowd?
3. Approve the 4 events in the feed?

---

## Phase 2 — Shared state + app shell

1. **Store** (`src/store/events.ts`) with Zustand, persisted to `localStorage`, broadcast via `BroadcastChannel('swiggy-events')` so every open tab updates live.

```ts
type EventStatus = 'draft' | 'open_for_applications' | 'confirmed' | 'live' | 'ended';
type Event = { id; name; type; venue; dates; footfallPerDay; stallCount; requirements: string[];
  stallFee: number; revenueSharePct: number; status: EventStatus; geofence: { lat; lng; radiusM } };
type Application = { id; eventId; restaurantId; menuItemIds: string[]; capacityPerHour;
  status: 'applied' | 'confirmed' | 'waitlisted' | 'rejected'; appliedAt };
type Order = { id; eventId; attendeeId; lines: { restaurantId; itemId; qty }[]; total;
  perStall: { restaurantId; token: string; status: 'queued'|'preparing'|'ready'|'picked_up';
              etaMins: number; placedAt; readyAt? }[] };
type Notification = { id; audience: 'attendee'|'restaurant'|'organiser'; targetId; text; at; read };
```

2. **Shell / role switcher**: top bar with 4 tabs — `Organiser`, `Restaurant`, `Attendee`, `Swiggy HQ` — plus a **Demo controls** drawer (see Phase 5). Each view also has its own route (`/organiser`, `/restaurant`, `/attendee`, `/hq`) so I can open them in separate windows.
3. Visual language: Swiggy-inspired orange (#FC8019), white, dark grey; rounded cards; Inter or similar. Footer on every screen: *"Concept prototype for a student competition. Not affiliated with or endorsed by Swiggy."* Do not use Swiggy's actual logo file — use a text wordmark.

### 🛑 CHECKPOINT 2
Open 3 windows side by side, change something in one, show it updates in the others. Ask: does the look feel right? Any naming changes (Event Zone / Pop-up Opportunities / Scenes)?

---

## Phase 3 — The three surfaces

Build in this order. After each sub-phase, do a mini-checkpoint (screenshot via Playwright + 3 bullets) and wait for my OK.

### 3A. Organiser Console (`/organiser`)

- **Create event** form: name, type (fest / concert / pandal / run / expo / market), venue, dates, footfall, stall count, stall fee, revenue share %, requirement chips (veg-heavy, budget meals, late-night, Jain options).
- **Suggested mix** card after creation: recommended cuisine split for the stall count. Simple rule-based logic (document it): spread across categories, ≥40% stalls with a meal under ₹150 if "budget" chip, ≥1 dessert + ≥1 beverage, cap any cuisine at 25%.
- **Applicants** table: restaurant, cuisine, rating, avg prep, declared capacity/hr, price band, reliability score, FSSAI badge, status. Sort/filter. Confirm / Waitlist / Reject.
- **Gap flags** live above the table: "No dessert stall yet", "Total capacity 1,100 meals/hr vs expected peak 1,500".
- **Go Live** button → status `live`, Event Zone appears for attendees.
- **Live dashboard** (when live): orders/min, GMV, per-stall queue length + current wait, a "bottleneck" highlight on stalls with wait > 20 min.
- **End event → Settlement report**: per-stall sales, organiser revenue share, Swiggy commission, vendor payout, no-shows.

### 3B. Restaurant — Pop-up Opportunities (`/restaurant`, phone frame)

- Restaurant picker at top (demo convenience: "Viewing as: The Momo Co.").
- **Opportunities feed**: cards for each open event — name, type, distance, dates, footfall, stall fee, and **"Swiggy estimate: ₹X–Y sales per stall/day"** with an info tooltip explaining it's illustrative.
  - Estimate formula (document it, keep it editable in `/src/lib/estimate.ts`):
    `perStallDaily = footfallPerDay × purchaseRate(0.6) × avgTicket(restaurant.priceBand midpoint) × cuisineDemandWeight / stallCount`, shown as a ±20% range.
  - If the event is on Scenes: show "2,140 ticket holders have viewed menus on Scenes" (simulated count).
- **Apply** sheet: pre-filled menu (toggle items), capacity/hr slider, "Licence & documents: on file ✓". One tap submit.
- **Status** per application: Applied → Confirmed (with a notification) → Live.
- **Live order queue** (when event is live): incoming tickets with token, items, timer; buttons `Start` → `Mark ready`. Marking ready triggers the attendee's pickup notification. Show today's sales.

### 3C. Attendee — Scenes listing + Event Zone (`/attendee`, phone frame)

- **Swiggy home mock** with a Scenes entry point. **Scenes event page** for Spring Fest: banner, dates, ticket CTA (non-functional), and a **"Food at this event"** section listing confirmed stalls with cuisine, price range and a peek at menus. Updates live as the organiser confirms stalls.
- **Geofence**: a demo toggle "📍 Simulate: I'm at the venue". When on (and event is live), the home screen shows a sticky banner **"You're at Spring Fest — order from 15 stalls, skip the queues."**
- **Event Zone**: search, cuisine filter chips, stall cards each showing **live wait time** (e.g., "~8 min"), a "Busy" tag when > 20 min, and a simple zone label (A/B/C) instead of a map.
- **Multi-stall cart**: add from several stalls, one payment (simulated "Pay ₹347" → success). Checkout shows per-stall ETA.
- **Order tracking**: per-stall cards — Queued → Preparing → Ready, with token numbers.
- **Pickup notification**: when a restaurant marks ready, a push-style banner slides in: *"Your Paneer Momos are ready at Stall A1 · Token 042"*. Also an in-app notifications list.
- **Post-event**: an offer card "Loved The Momo Co.? 20% off your next delivery."

**Wait-time model** (`/src/lib/waitTime.ts`, documented):
```
waitMins(stall) = ceil( itemsAhead / (capacityPerHour / 60) ) + avgPrepMins
```
`itemsAhead` = sum of qty in that stall's queued + preparing tickets. Recompute on every order/state change.

### 3D. Swiggy HQ view (`/hq`) — small, for the economics slide

- Cards: Event Zone GMV, orders, Swiggy commission (default 8%, editable), stall-fee facilitation (default 3%), new users (attendees whose first Swiggy order was here — simulated), repeat-delivery offers sent.
- Mini table of events by type with GMV — shows event-agnostic scale.
- An **assumptions panel** with editable inputs and the caption "All figures illustrative."

### 🛑 CHECKPOINT 3
Walk me through the full four moments end-to-end in three windows. Ask:
1. Which screen feels weakest?
2. Is anything confusing to a judge seeing it for 30 seconds?
3. Anything to cut to keep the demo under 3 minutes?

---

## Phase 4 — Simulation engine

So the live dashboard looks alive during the demo without me clicking 200 times:

- `Demo controls` drawer: **Speed** (1×, 5×, 20×), **Simulated attendees** (0–500), **Start rush** / **Stop**, **Auto-prepare** toggle (restaurants auto-advance tickets at their capacity), **Reset demo**.
- Generator places realistic orders (weighted toward popular, cheaper items; more at lunch/dinner hours).
- My manual orders in the Attendee view must still work alongside simulated ones and be visually distinguishable in the restaurant queue ("You").

### 🛑 CHECKPOINT 4
Show a 20× rush: queues grow, wait times rise, one stall gets flagged as a bottleneck, notifications fire. Ask whether the numbers look believable.

---

## Phase 5 — Scripted demo mode

Add a **"Play demo"** button (Demo controls) that runs the 3-minute story step by step, with a caption bar at the bottom explaining each step, pausing for me to press → between steps:

1. Organiser posts Spring Fest (form auto-fills).
2. Restaurant sees it in Pop-up Opportunities with the estimate → applies in one tap.
3. Organiser sees the applicant + "No dessert stall yet" → confirms; event appears on Scenes with its food line-up.
4. Go Live. Attendee is "at the venue" → banner → orders from two stalls → pays once → sees "Ready in ~12 min".
5. Restaurant marks ready → attendee gets the pickup notification with token.
6. Rush at 20× → organiser dashboard lights up.
7. End event → settlement split + reliability score + "312 attendees received your delivery offer".

### 🛑 CHECKPOINT 5
Run the full script once while I watch. Ask me to edit the caption copy (I'll rewrite it in my own voice).

---

## Phase 6 — Polish, screenshots, deploy

1. Responsive check, empty states, loading states, no console errors (use Playwright MCP to verify).
2. **Slide assets**: using Playwright MCP, export 1920×1080 PNGs into `/exports/`:
   - `01-scenes-food-lineup.png`, `02-popup-opportunity-estimate.png`, `03-organiser-applicants-gapflag.png`,
     `04-event-zone-waittimes.png`, `05-pickup-notification.png`, `06-live-dashboard-bottleneck.png`, `07-settlement.png`, `08-hq-economics.png`
   - Also a side-by-side composite of the 3 phone/desktop views for the Journey slide.
3. **Deploy** to Vercel (`npx vercel`) — ask me before deploying; I'll log in.
4. Write `README.md`: what it is, how to run, how to play the demo, what's real (MCP-sourced menus) vs simulated (payments, geofence, settlement, Scenes counts).

### 🛑 CHECKPOINT 6 (final)
Give me: deployed URL, list of exports, README. Ask what I want changed before the submission.

---

## 3. My (the human's) tasks in parallel — remind me at checkpoints

Track these in `PROGRESS.md` under "Human to-do" and nudge me at each checkpoint:

- [ ] Apply for / confirm Swiggy Builders Club access; complete OAuth when asked.
- [ ] Pick the demo venue/area and fest name.
- [ ] Interviews: 10–15 restaurants that have done stalls, 5–10 that declined, 8–12 fest F&B organisers, 4–6 non-fest organisers (garba, run, flea market), 150+ attendee survey.
- [ ] Collect artefacts: stall brochures, vendor rate sheets, anonymised WhatsApp threads, settlement sheets.
- [ ] Concierge pilot at my fest: Google Form for vendor applications, shared sheet as the console, QR order form + WhatsApp "ready" message as the Event Zone. Measure vendors approached vs signed, % attendees ordering via QR, time in line vs regular counter, vendor willingness to pay.
- [ ] Replace assumed numbers in the app (estimate formula, commission %, footfall) with my research numbers — Claude Code should make these all configurable in one file: `/src/config/assumptions.ts`.
- [ ] Rewrite demo captions and slide copy in my own voice.

When I share research numbers, update `/src/config/assumptions.ts` and tell me which screens changed.

---

## 4. Definition of done

- Three windows (Organiser, Restaurant, Attendee) update each other live.
- The four moments run end-to-end, manually and via "Play demo", in under 3 minutes.
- Scenes listing shows the event's food line-up; Event Zone shows live wait times; pickup notification fires on "Mark ready".
- All numbers come from `/src/config/assumptions.ts` or `/data/*.json`, and the UI labels simulated figures as illustrative.
- No Swiggy MCP write tool was ever called.
- 8 slide-ready exports + deployed URL + README.

**Start now with Phase 0. Remember: stop at every 🛑 CHECKPOINT and wait for me.**
