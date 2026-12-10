// What Swiggy's published reference says each server offers (62 tools,
// mcp.swiggy.com/builders/docs/reference, read 10 Dec 2026), and how Squad
// Planner treats each tool. The live tools/list wins over this file:
// scripts/dump-tools.ts diffs the two.

export const SERVERS = {
  food: "https://mcp.swiggy.com/food",
  im: "https://mcp.swiggy.com/im",
  dineout: "https://mcp.swiggy.com/dineout",
  scenes: "https://mcp.swiggy.com/scenes",
} as const;

export type ServerName = keyof typeof SERVERS;
export const SERVER_NAMES = Object.keys(SERVERS) as ServerName[];

export const SERVER_LABELS: Record<ServerName, string> = {
  food: "Swiggy Food",
  im: "Instamart",
  dineout: "Dineout",
  scenes: "Scenes",
};

const PAYMENT_AND_SUPPORT = ["check_payment_status", "confirm_order", "get_payment_options", "report_error"];

export const DOCUMENTED_TOOLS: Record<ServerName, string[]> = {
  food: [
    "create_address", "delete_address", "get_addresses", "get_restaurant_menu", "search_menu",
    "search_restaurants", "apply_food_coupon", "fetch_food_coupons", "flush_food_cart",
    "get_food_cart", "update_food_cart", "place_food_order", "get_food_delivery_status",
    "get_food_order_details", "get_food_orders", "track_food_order", ...PAYMENT_AND_SUPPORT,
  ],
  im: [
    "create_address", "delete_address", "get_addresses", "search_products", "your_go_to_items",
    "clear_cart", "get_cart", "update_cart", "checkout", "get_delivery_status", "get_orders",
    "track_order", ...PAYMENT_AND_SUPPORT,
  ],
  dineout: [
    "get_restaurant_details", "render_restaurants_dineout", "search_restaurants_dineout",
    "book_table", "create_cart", "get_available_slots", "get_booking_status", ...PAYMENT_AND_SUPPORT,
  ],
  scenes: [
    "discover_events", "get_event_details", "get_event_venue_info", "get_events_collection",
    "get_saved_locations", "search_events", "create_event_cart", "get_event_cart",
    "list_event_shows", "get_event_booking_status", "place_event_order", ...PAYMENT_AND_SUPPORT,
  ],
};

/**
 * Tools that only read. Everything else, including any tool the live server
 * adds that isn't listed here, counts as a side effect and is refused unless
 * the caller passes allowSideEffects (only the human confirm step will).
 */
export const READ_ONLY_TOOLS: Record<ServerName, ReadonlySet<string>> = {
  food: new Set([
    "get_addresses", "search_restaurants", "search_menu", "get_restaurant_menu", "get_food_cart",
    "fetch_food_coupons", "get_food_orders", "get_food_order_details", "get_food_delivery_status",
    "track_food_order",
  ]),
  im: new Set([
    "get_addresses", "search_products", "your_go_to_items", "get_cart", "get_orders",
    "get_delivery_status", "track_order",
  ]),
  dineout: new Set([
    "search_restaurants_dineout", "get_restaurant_details", "get_available_slots",
    "get_booking_status",
  ]),
  scenes: new Set([
    "get_saved_locations", "discover_events", "get_events_collection", "search_events",
    "get_event_details", "get_event_venue_info", "list_event_shows", "get_event_cart",
    "get_event_booking_status",
  ]),
};

export function isReadOnlyTool(server: ServerName, tool: string): boolean {
  return READ_ONLY_TOOLS[server].has(tool);
}

/** The tools Squad Planner plans to use, and for what. */
export const NEEDED_TOOLS: Record<ServerName, Record<string, string>> = {
  food: {
    get_addresses: "Organiser's saved addresses; every addressId comes from here",
    search_restaurants: "Find a bakery near the area",
    search_menu: "Find the cake (e.g. 'eggless cake')",
    get_restaurant_menu: "Item swaps within the chosen bakery",
    get_food_cart: "Read the cart before and after every change, and before ordering",
    update_food_cart: "Build the real cart on confirm (one restaurant per cart)",
    flush_food_cart: "Clear a stale cart, only after a human confirm",
    place_food_order: "Order the cake, only after a human confirm (behind DEMO_STOP_BEFORE_ORDER)",
    get_food_orders: "Check status before any retry; day-of tracking",
    track_food_order: "Day-of tracking (Nice)",
  },
  im: {
    get_addresses: "Same account addresses as Food",
    search_products: "Balloons, candles, banner, snacks",
    get_cart: "Read the cart and the bill breakdown",
    update_cart: "Build the real cart on confirm (replaces the whole cart)",
    clear_cart: "Clear a stale cart, only after a human confirm",
    checkout: "Order the decor, only after a human confirm",
    get_orders: "Check status before any retry",
    track_order: "Day-of tracking (Nice)",
  },
  dineout: {
    search_restaurants_dineout: "Find the dinner venue",
    get_restaurant_details: "Venue details for the bundle card",
    get_available_slots: "Free 8pm slot on the date",
    book_table: "Reserve, only after a human confirm",
    get_booking_status: "Check status before any retry",
  },
  scenes: {
    get_saved_locations: "Location for event discovery",
    discover_events: "'Big night' bundle events; also echoes the coordinates Dineout needs",
    get_event_details: "Venue and price for the bundle card",
    list_event_shows: "Show times for the timeline",
  },
};
