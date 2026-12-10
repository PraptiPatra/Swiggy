# Swiggy MCP capabilities: Phase 0 findings

**Status:** written 9 Dec 2026 from Swiggy's published reference
(`mcp.swiggy.com/builders/docs`) and live checks of the auth endpoints. Every
tool server requires login, so the live parts are filled in by running
`npm run mcp:dump-tools` and `npm run mcp:smoke` after `npm run mcp:login`:

- `docs/mcp-tools/<server>.json` holds the live `tools/list` schemas.
- `docs/mcp-tools/live-vs-docs.md` diffs the live list against this document.
- `docs/mcp-samples/` holds raw `structuredContent` from the smoke run.

Where the live results disagree with this file, the live results win. Update this
file at the checkpoint.

## Verified live (no login needed)

| Check | Result |
| --- | --- |
| `POST /food`, `/im`, `/dineout`, `/scenes` without a token | `401` + `WWW-Authenticate: Bearer resource_metadata=…`. All four servers exist. |
| Protected resource metadata | One resource, `https://mcp.swiggy.com`, one auth server, `https://mcp.swiggy.com/auth` |
| Auth server metadata | `authorization_code` + `refresh_token`, PKCE `S256` only, `token_endpoint_auth_method: none` allowed |
| Dynamic client registration (`POST /auth/register`) with `http://localhost:3000/api/mcp/callback` | Accepted; returns a `client_id` |
| `/auth/authorize` with our PKCE request | Redirects to Swiggy's "Log in or sign up" phone + OTP page |

**One login covers all four servers.** The token is user-level for the resource
`https://mcp.swiggy.com`, so `lib/mcp.ts` keeps a single token store and opens
four MCP sessions with it. Access tokens last 5 days, refresh is supported, and
refresh tokens rotate. The SDK refreshes automatically on a 401.

## Tools per server (published reference: 62 tools)

Legend: **N** = Squad Planner needs it · **S** = side effect, blocked in
`lib/mcp.ts` unless the confirm screen passes `allowSideEffects`.

### Food: `mcp.swiggy.com/food` (20)

| Tool | Use | Notes |
| --- | --- | --- |
| `get_addresses` | N | Saved addresses: `id`, `addressLine`, `phoneNumber`, tag. **No lat/lng.** Pages of 10. |
| `search_restaurants` | N | `query` + `addressId` (or lat/lng). Returns restaurants and dishes, `veg` flag, `costForTwo`, ETA. |
| `search_menu` | N | Dish search (e.g. "eggless cake"). Dishes carry `restaurantId`, `price`, `isVeg`. |
| `get_restaurant_menu` | N | Paginated menu for one restaurant. |
| `get_food_cart` | N | Read before and after every change (brief rule). |
| `update_food_cart` | N, S | `restaurantId` + `cartItems`. **The cart holds one restaurant;** adding from another flushes it. |
| `flush_food_cart` | N, S | Needs explicit confirm. |
| `place_food_order` | N, S | `addressId` required. **Immediate delivery only.** UPI returns `PENDING_PAYMENT`. |
| `get_food_orders`, `get_food_order_details`, `get_food_delivery_status`, `track_food_order` | N (status) | Day-of tracking (Nice). Check these before retrying any order. |
| `check_payment_status`, `confirm_order`, `get_payment_options` | S | Real UPI payment stage. Out of scope (demo stops at confirm). |
| `fetch_food_coupons`, `apply_food_coupon` | - | Not needed. |
| `create_address`, `delete_address` | S | See the address question below. |
| `report_error` | - | Builds an error report for Swiggy. |

### Instamart: `mcp.swiggy.com/im` (16)

| Tool | Use | Notes |
| --- | --- | --- |
| `get_addresses` | N | Same account addresses as Food (the smoke run checks the IDs match). |
| `search_products` | N | `query` + `addressId`. Products have `variations[]` with `spinId`, `price.offerPrice`, `inStock`. |
| `your_go_to_items` | - | Not needed. |
| `get_cart` | N | Includes the bill breakdown and `unserviceableItems`. |
| `update_cart` | N, S | **Replaces the whole cart** with the list you send. |
| `clear_cart` | N, S | Needs explicit confirm. |
| `checkout` | N, S | `addressId` required, **no scheduling parameter.** Never set `confirmDuplicate` on our own. |
| `get_orders`, `get_delivery_status`, `track_order` | N (status) | |
| `check_payment_status`, `confirm_order`, `get_payment_options` | S | Out of scope. |
| `create_address`, `delete_address`, `report_error` | S / - | |

### Dineout: `mcp.swiggy.com/dineout` (11)

| Tool | Use | Notes |
| --- | --- | --- |
| `search_restaurants_dineout` | N | `query` (one term: cuisine, area, vibe) + **required `latitude`/`longitude`.** No party-size filter. Returns `costForTwo`, offers, deals. |
| `get_restaurant_details` | N | |
| `get_available_slots` | N | `restaurantId`, `date`, lat/lng. Returns up to 7 days of slots with `slotId`, `reservationTime`, `availableInventory`, `deals[]` (free or paid). |
| `book_table` | N, S | `guestCount` **1-20**, so 8 fits. Free reservations need no payment. Paid prebook deals need `create_cart` + UPI. |
| `create_cart` | S | Paid prebook deals only. Plan for free slots instead. |
| `get_booking_status` | N | Check before any retry. |
| `render_restaurants_dineout` | - | Widget UI. Not needed (we render our own cards). |
| `check_payment_status`, `confirm_order`, `get_payment_options`, `report_error` | S / - | |

### Scenes: `mcp.swiggy.com/scenes` (15)

| Tool | Use | Notes |
| --- | --- | --- |
| `get_saved_locations` | N | Same saved addresses, ranked. |
| `discover_events` | N | `addressId` or lat/lng. Returns `eventName`, `venueName`, `area`, `date`, `price` (a string). With `addressId`, the resolved coordinates appear **only in the `content` text** ("Location context: latitude=…, longitude=…"). |
| `get_events_collection`, `search_events` | - | Genre chips / artist search. |
| `get_event_details`, `get_event_venue_info`, `list_event_shows` | N | Booking path: event → venue → shows. |
| `create_event_cart`, `place_event_order`, `get_event_cart` | S | Paid tickets, real UPI. |
| `get_event_booking_status` | N (status) | |
| `check_payment_status`, `confirm_order`, `get_payment_options`, `report_error` | S / - | |

## What the brief assumes that is NOT supported

| Brief assumption | Reality (published docs) | Proposed handling |
| --- | --- | --- |
| Cake reaches the restaurant at 9:15pm ("scheduled delivery") | **No scheduling.** Food's docs say `place_food_order` is immediate delivery only in v1; Instamart `checkout` has no time parameter either. | The fallback the brief already has: a server-side timer places the order at `scheduled_at` minus 45 min (Phase 3), shown as "simulated" in the demo. Decor: same timer, about 7:00pm minus the Instamart ETA. |
| Deliver the cake to the restaurant | Orders need a **saved** `addressId`. `create_address` can add the restaurant as a new saved address (category `OTHER`, receiver name and phone), but it changes the organiser's account, so it needs a confirm. Whether the restaurant accepts outside cakes is a real-world question. | **Your decision.** Default: deliver to the host's saved address (brief's fallback). Option: create the restaurant address on confirm. |
| Dineout search "for 8 people" | No party size on search or slots. `guestCount` (1-20) is only on `book_table`. `availableInventory` per slot is not documented as seats. | Plan with any free slot; the smoke run shows slot inventory so we can judge. Real check only at booking time. |
| Area-based planning ("Koramangala") | Dineout needs lat/lng, which `get_addresses` doesn't return. | Get coordinates from a tool response: Scenes `discover_events` (Location context), or the lat/lng that Dineout search echoes back. Never geocode by hand or guess. |
| Scenes availability | The tools exist; city coverage is not documented. | **Your decision** after the smoke run: if `discover_events` returns thin or no results near campus, use a mocked "concept" card. |
| Bundle prices from search | Search prices are display-only; the docs say to use cart totals for checkout. | Matches the brief: price bundles from search, then show the server's cart total next to ours on confirm (Phase 3). Taxes, delivery and platform fees appear only in the cart. |
| Several Food items from different places | **The Food cart holds one restaurant at a time.** | Each bundle has at most one Food restaurant (the bakery). Snacks go on Instamart. |
| Logging full calls to `mcp_calls`, fixtures | Swiggy's data and compliance page: treat addresses and phone numbers as PII, don't persist them longer than needed, don't log full bodies in plaintext. | Phase 1 logs tool name, args with PII stripped, ok and latency. Phase 5 fixtures record search and menu responses only. Address samples here are already redacted. |

## Other rules the code follows

- Read `structuredContent`. Dineout and Scenes can omit it; then the `{ success, data }` envelope is in the first text block. `lib/mcp.ts` reads that only as a fallback, and marks it `fromEnvelope`.
- On a rate limit the gateway returns `429` + `Retry-After` (JSON-RPC `-32000`). Phase 1's parallel bundle searches should honour it.
- No auto-retry of order or booking tools. Check status first with `get_food_orders`, `get_booking_status`, and so on.
- `lib/mcp.ts` refuses every side-effect tool unless called with `{ allowSideEffects: true }`. Phase 0 never passes it.

## Checkpoint answers (fill in after the live run)

- [ ] Logged in with my phone + OTP: yes / no
- [ ] `live-vs-docs.md`: live tool counts match 20 / 16 / 11 / 15? Differences:
- [ ] Samples show my campus area and restaurants I recognise: yes / no
- [ ] Scenes works near campus: yes → real card / no → mocked "concept" card
- [ ] Cake destination: host's saved address / create the restaurant address on confirm
- [ ] Scheduling: app timer (confirmed: no scheduled orders)
- [ ] Stack: keep Next.js + TS + Tailwind + Claude + MCP SDK; DB = Supabase / SQLite + polling
