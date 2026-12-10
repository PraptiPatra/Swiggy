# Swiggy MCP capabilities: Phase 0 findings

Written 10 Dec 2026 from two sources:

- **Swiggy's published reference** at `mcp.swiggy.com/builders/docs` (server
  pages, per-tool pages, Authenticate, Read tool results, Data & compliance).
- **Live checks run without a login**: OAuth discovery, dynamic client
  registration and the authorize redirect.

Every tool call needs the organiser's Swiggy login (phone + OTP), so the live
tool list and the sample responses are produced on your machine:

| Command | Writes |
| --- | --- |
| `npm run mcp:dump-tools` | `docs/mcp-tools/<server>.json` (full live schemas) and `docs/mcp-tools/live-vs-docs.md` (live vs this doc, plus every timing and party-size parameter) |
| `npm run mcp:smoke` | `docs/mcp-samples/<server>__<tool>.json` (raw `structuredContent`, PII redacted) and `docs/mcp-samples/README.md` (one line per call) |

Swiggy says `tools/list` can differ per user (fewer tools, or beta ones). If the
live output disagrees with this file, the live output wins. Update this file at
the checkpoint.

## Verified live (no login needed)

| Check | Result |
| --- | --- |
| `POST /food` without a token | `401` with `WWW-Authenticate: Bearer resource_metadata=…` |
| Protected resource metadata | One resource, `https://mcp.swiggy.com`, one auth server, `https://mcp.swiggy.com/auth`. **One login covers all four servers.** |
| Auth server metadata | `authorization_code` + `refresh_token`, PKCE `S256` only, public clients (`token_endpoint_auth_method: none`) allowed |
| Dynamic client registration from `lib/mcp-auth.ts` | Accepted with redirect `http://localhost:3000/api/mcp/callback`. Swiggy returns the shared public client id `swiggy-mcp`. |
| `/auth/authorize` with our PKCE request | `302` to Swiggy's phone + OTP page |
| Callback with a wrong `state` | Rejected by our code before any token exchange |

Documented token lifetimes: access token 5 days, refresh gives 30 days, the
refresh token rotates on every refresh. The MCP SDK refreshes on a `401`;
`lib/mcp-auth.ts` stores the rotated token.

## Tools per server (published reference: 20 + 16 + 11 + 15 = 62)

**N** = Squad Planner needs it. **S** = side effect: `lib/mcp.ts` refuses it
unless the confirm step passes `allowSideEffects`. Any tool that is not on the
read-only list in `lib/mcp-catalog.ts`, including new live tools, counts as S.

### Food · `mcp.swiggy.com/food` (20)

| Tool | | Notes |
| --- | --- | --- |
| `get_addresses` | N | Saved addresses: `id`, `addressLine`, `phoneNumber`, `addressCategory`. Pages of 10. `resolution.defaultAddressId` picks one. **No coordinates.** |
| `search_restaurants` | N | `query` + `addressId` (or lat/lng). Returns `restaurants[]` (`costForTwo`, `veg`, `deliveryTimeMinutes`, `availabilityStatus`) and `dishes[]` (`price`, `isVeg`, `restaurantId`). |
| `search_menu` | N | Dish search, e.g. "eggless cake". |
| `get_restaurant_menu` | N | Paginated menu of one restaurant, for item swaps. |
| `get_food_cart` | N | Read before and after every change. |
| `update_food_cart` | N, S | `restaurantId` + items. **One restaurant per cart:** a different `restaurantId` silently replaces the whole cart. |
| `flush_food_cart` | N, S | Needs an explicit confirm. |
| `place_food_order` | N, S | Parameters: `addressId` (required, saved address), `paymentMethod`, `intentApp`, `generateUPIQR`, `noteToRestaurant`. **No time or schedule parameter.** Cash/COD and Swiggy Money place the order immediately; UPI returns `PENDING_PAYMENT`. |
| `get_food_orders`, `get_food_order_details`, `get_food_delivery_status`, `track_food_order` | N | Status. Check these before any retry. Day-of tracking (Nice). |
| `fetch_food_coupons` | | Read-only, not needed. |
| `apply_food_coupon` | S | Not needed. |
| `check_payment_status`, `confirm_order`, `get_payment_options` | S | Real payment stage. Out of scope. |
| `create_address`, `delete_address` | S | Changes the organiser's account. See the address question below. |
| `report_error` | S | Builds an error report for Swiggy. |

### Instamart · `mcp.swiggy.com/im` (16)

| Tool | | Notes |
| --- | --- | --- |
| `get_addresses` | N | Same shape as Food. The smoke run checks that the IDs match Food's. |
| `search_products` | N | `query` + `addressId`. Products carry `variations[]` with `spinId`, `skuId`, `price.offerPrice`, `isInStockAndAvailable`, `sla`. |
| `your_go_to_items` | | Read-only, not needed. |
| `get_cart` | N | Cart plus bill breakdown (fees appear only here). |
| `update_cart` | N, S | **Replaces the whole cart** with the list you send. The address parameter is `selectedAddressId`, not `addressId`. |
| `clear_cart` | N, S | Needs an explicit confirm. |
| `checkout` | N, S | Parameters: `addressId` (required), `paymentMethod`, `intentApp`, `generateUPIQR`, `confirmDuplicate`. **No time or schedule parameter.** Never set `confirmDuplicate` on our own. |
| `get_orders`, `get_delivery_status`, `track_order` | N | Status. |
| `check_payment_status`, `confirm_order`, `get_payment_options` | S | Out of scope. |
| `create_address`, `delete_address`, `report_error` | S | |

### Dineout · `mcp.swiggy.com/dineout` (11)

| Tool | | Notes |
| --- | --- | --- |
| `search_restaurants_dineout` | N | `query` (one term: cuisine, kind of place or vibe) + **required `latitude`/`longitude`**. **No party-size filter.** Returns `costForTwo`, `offers`, `availableDeals`, and echoes the coordinates. |
| `get_restaurant_details` | N | |
| `get_available_slots` | N | `restaurantId`, `date` (YYYY-MM-DD), lat/lng. Up to 7 days of slots: `slotId`, `displayTime`, `reservationTime`, `availableInventory`, `isFree`, `deals[]` (`itemId`, `isFree`, `bookingPrice`). |
| `book_table` | N, S | `restaurantId`, `slotId`, `itemId`, `reservationTime`, **`guestCount` 1-20**, lat/lng. Free deals book in one step; paid prebook deals need `create_cart` + UPI. |
| `create_cart` | S | Paid prebook deals only. We plan with free slots. |
| `get_booking_status` | N | Check before any retry. |
| `render_restaurants_dineout` | S | Returns a UI widget. We render our own cards. |
| `check_payment_status`, `confirm_order`, `get_payment_options`, `report_error` | S | |

### Scenes · `mcp.swiggy.com/scenes` (15)

| Tool | | Notes |
| --- | --- | --- |
| `get_saved_locations` | N | Same saved addresses, ranked. |
| `discover_events` | N | `addressId` or lat/lng. Returns `events[]` (`eventId`, `eventName`, `venueName`, `area`, `date`, `price` as a string) and genre `collectionChips`. Echoes the resolved coordinates **next to `data` in the envelope**, not in `structuredContent`. |
| `get_events_collection`, `search_events` | | Genre chips, artist search. |
| `get_event_details`, `get_event_venue_info`, `list_event_shows` | N | Event → venue → show times. |
| `get_event_cart`, `get_event_booking_status` | | Read-only. |
| `create_event_cart`, `place_event_order` | S | Paid tickets, real UPI. |
| `check_payment_status`, `confirm_order`, `get_payment_options`, `report_error` | S | |

## What the brief assumes that the servers don't support

| Brief assumption | What the docs say | Proposed handling |
| --- | --- | --- |
| Cake reaches the restaurant at 9:15pm, decor at 7pm (**scheduled delivery**) | Neither `place_food_order` nor `checkout` has a time parameter. Orders go out immediately. | Brief's fallback: a server-side timer places each order at `scheduled_at` minus the delivery ETA (Phase 3), labelled "simulated" in the demo. `dump-tools` re-checks the live schemas for any time parameter. |
| **Deliver to a non-saved address** (the restaurant) | Both order tools need a saved `addressId`. `create_address` could save the restaurant's address, but it changes the organiser's account and needs a receiver name and phone. Whether the restaurant accepts an outside cake is a real-world question. | **Your decision.** Default: deliver to the host's saved address (the brief's fallback). |
| Dineout search **"for 8 people"** | No party size on search or slots. `guestCount` (1-20) exists only on `book_table`. `availableInventory` per slot isn't documented as seats. | Plan with a free evening slot. The smoke run prints slot inventory so we can judge. Seats are only confirmed at booking. |
| Planning by **area** ("Koramangala") | Dineout needs coordinates; `get_addresses` has none. | Take coordinates from a tool response: Scenes `discover_events` and Dineout search both echo them. Swiggy's own Dineout tool description also lists area coordinates (e.g. Koramangala 12.9352, 77.6245). Never geocode address text. |
| **Scenes availability** | The tools exist; city coverage isn't documented. | **Your decision** after the smoke run: if `discover_events` is thin near campus, Scenes becomes a mocked "concept" card. |
| Several Food items from different places | **One restaurant per Food cart.** | At most one Food restaurant per bundle (the bakery). Snacks and drinks go on Instamart. |
| Bundle prices from search | Search prices are display prices. Taxes, delivery and platform fees appear only in the cart. | As the brief says: price bundles from search, then show the server's cart total next to ours on confirm (Phase 3). |
| Logging full MCP calls to `mcp_calls` and fixtures | Swiggy's Data & compliance page: treat all tool data as PII (DPDP 2023), don't persist it longer than needed, log only what debugging needs. | `mcp_calls` stores tool name, redacted args, ok and latency. Samples and fixtures go through `lib/redact.ts`. Swiggy also asks for a Data Processing Agreement before production if LLM inference runs outside India; fine for a localhost prototype, worth one line in the deck. |

## Rules the code already follows

- **Read `structuredContent`.** Food and Instamart always send it. Dineout and
  Scenes can omit it; then the first text block is a `{ success, data, … }`
  envelope, which Swiggy documents as the fallback. Prose in `content` is never
  parsed. (`readToolData` in `lib/mcp.ts`, unit-tested.)
- **No invented IDs.** The smoke test takes every `addressId`, `restaurantId`
  and coordinate from an earlier response or from `.env.local`.
- **Confirm before side effects.** `callTool` refuses every tool not on the
  read-only list unless the caller passes `allowSideEffects`. Nothing in Phase 0
  passes it. (Unit-tested for `place_food_order`, `checkout`, `book_table`,
  `update_food_cart` and an unknown tool.)
- **No auto-retry of side-effect tools.** Read-only calls get one retry on a
  fresh session if the transport drops.
- **Tokens stay server-side** in `.data/swiggy-oauth.json` (gitignored, mode
  600). No route returns them.

## Checkpoint answers (fill in after your live run)

- [ ] Logged in with my phone + OTP: yes / no
- [ ] `docs/mcp-tools/live-vs-docs.md`: live counts match 20 / 16 / 11 / 15? Differences:
- [ ] Any time, schedule or party-size parameter in the live order tools? (listed at the end of each server in `live-vs-docs.md`)
- [ ] Samples show my campus area and restaurants I recognise: yes / no
- [ ] Scenes works near campus: yes → real card / no → mocked "concept" card
- [ ] Cake destination: host's saved address / create the restaurant's address on confirm
- [ ] Scheduling: app timer (expected: no scheduled orders)
- [ ] Stack: keep Next.js + TypeScript + Tailwind + Claude + MCP SDK, or change? Database: Supabase / SQLite + polling
