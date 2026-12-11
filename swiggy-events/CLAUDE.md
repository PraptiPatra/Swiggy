@AGENTS.md

# Swiggy Events: prototype

Build guide: `BUILD_GUIDE.md`. Running log: `PROGRESS.md`. Stop at every CHECKPOINT and wait for the product owner.

## Swiggy Builders Club
Before writing code or calling tools against Swiggy MCP, check the official docs:
- Index: https://mcp.swiggy.com/builders/llms.txt
- Full text: https://mcp.swiggy.com/builders/llms-full.txt
- Any docs page as markdown: append `.md` to a https://mcp.swiggy.com/builders/docs/... URL
- Tool schemas: /docs/reference/{food,instamart,dineout,scenes}
Verify tool names, parameters, error codes, rate limits and auth against these docs. Never guess.

## Swiggy MCP safety
- READ-ONLY USE ONLY. Allowed: restaurant search, restaurant/menu retrieval, Scenes event listing/lookup.
- NEVER call any tool that adds to cart, places, modifies, cancels or pays for an order or booking
  (e.g. anything like place_food_order, update_cart, book_table). These act on the human's real account.
- If a task seems to need a write tool, STOP and ask the human.
- Cache every MCP response to /data/raw/*.json so the app never calls MCP at runtime.
- The prototype UI simulates ordering, payment and settlement entirely in local state.

Allowed tools, by name (from the published reference, Dec 2026):
- Food: `search_restaurants`, `search_menu`, `get_restaurant_menu`
- Scenes: `discover_events`, `search_events`, `get_events_collection`, `get_event_details`, `get_event_venue_info`, `list_event_shows`

Everything else (carts, coupons, addresses, orders, payments, bookings) is off-limits.

## Project notes
- shadcn/ui: the CLI can't reach ui.shadcn.com from the cloud session, so components are written by hand
  into `src/components/ui/` on top of `radix-ui`, `class-variance-authority` and `cn()` in `src/lib/utils.ts`.
- Branding: text wordmark only, no Swiggy logo file. Footer on every screen:
  "Concept prototype for a student competition. Not affiliated with or endorsed by Swiggy."
