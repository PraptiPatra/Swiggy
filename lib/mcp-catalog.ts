import type { ServerName } from "./mcp";

/**
 * Tool names from Swiggy's published reference
 * (mcp.swiggy.com/builders/docs/reference, read 9 Dec 2026: 62 tools).
 * scripts/dump-tools.ts compares the live tools/list against this, because
 * Swiggy notes tools/list can differ per signed-in user.
 */
export const DOCUMENTED_TOOLS: Record<ServerName, string[]> = {
  food: [
    "apply_food_coupon", "check_payment_status", "confirm_order", "create_address",
    "delete_address", "fetch_food_coupons", "flush_food_cart", "get_addresses",
    "get_food_cart", "get_food_delivery_status", "get_food_order_details", "get_food_orders",
    "get_payment_options", "get_restaurant_menu", "place_food_order", "report_error",
    "search_menu", "search_restaurants", "track_food_order", "update_food_cart",
  ],
  im: [
    "check_payment_status", "checkout", "clear_cart", "confirm_order", "create_address",
    "delete_address", "get_addresses", "get_cart", "get_delivery_status", "get_orders",
    "get_payment_options", "report_error", "search_products", "track_order", "update_cart",
    "your_go_to_items",
  ],
  dineout: [
    "book_table", "check_payment_status", "confirm_order", "create_cart", "get_available_slots",
    "get_booking_status", "get_payment_options", "get_restaurant_details",
    "render_restaurants_dineout", "report_error", "search_restaurants_dineout",
  ],
  scenes: [
    "check_payment_status", "confirm_order", "create_event_cart", "discover_events",
    "get_event_booking_status", "get_event_cart", "get_event_details", "get_event_venue_info",
    "get_events_collection", "get_payment_options", "get_saved_locations", "list_event_shows",
    "place_event_order", "report_error", "search_events",
  ],
};

/** The tools Squad Planner plans to use, by phase. */
export const NEEDED_TOOLS: Record<ServerName, string[]> = {
  food: [
    "get_addresses", "search_restaurants", "search_menu", "get_restaurant_menu",
    "get_food_cart", "update_food_cart", "flush_food_cart", "place_food_order",
    "get_food_orders", "get_food_delivery_status",
  ],
  im: ["get_addresses", "search_products", "get_cart", "update_cart", "clear_cart", "checkout", "get_orders", "get_delivery_status"],
  dineout: ["search_restaurants_dineout", "get_restaurant_details", "get_available_slots", "book_table", "get_booking_status"],
  scenes: ["get_saved_locations", "discover_events", "get_event_details", "list_event_shows", "create_event_cart", "place_event_order", "get_event_booking_status"],
};
