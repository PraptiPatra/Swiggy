import assert from "node:assert/strict";
import { test } from "node:test";
import { callTool, readToolData, SideEffectBlockedError } from "./mcp";
import { DOCUMENTED_TOOLS, NEEDED_TOOLS, READ_ONLY_TOOLS, SERVER_NAMES } from "./mcp-catalog";

test("prefers structuredContent", () => {
  const out = readToolData({
    content: [{ type: "text", text: "Found 2 saved addresses" }],
    structuredContent: { addresses: [{ id: "a" }] },
  });
  assert.equal(out.ok, true);
  assert.equal(out.source, "structuredContent");
  assert.deepEqual(out.data, { addresses: [{ id: "a" }] });
});

test("falls back to the JSON envelope and keeps fields next to data", () => {
  const out = readToolData({
    content: [{ type: "text", text: JSON.stringify({ success: true, data: { events: [1] }, latitude: 12.9, longitude: 77.6 }) }],
  });
  assert.equal(out.source, "envelope");
  assert.deepEqual(out.data, { latitude: 12.9, longitude: 77.6, events: [1] });
  assert.deepEqual(out.envelopeExtras, { latitude: 12.9, longitude: 77.6 });
});

test("never parses a prose summary", () => {
  const out = readToolData({ content: [{ type: "text", text: "Found 24 saved addresses (page 1 of 3)" }] });
  assert.equal(out.ok, false);
  assert.equal(out.source, "none");
});

test("reports errors from isError and from failed envelopes", () => {
  assert.equal(readToolData({ isError: true, content: [{ type: "text", text: "Restaurant closed" }] }).error, "Restaurant closed");
  const env = readToolData({ content: [], structuredContent: { success: false, error: { message: "Address not serviceable" } } });
  assert.equal(env.ok, false);
  assert.equal(env.error, "Address not serviceable");
});

test("side-effect tools are refused before any network call", async () => {
  for (const [server, tool] of [["food", "place_food_order"], ["im", "checkout"], ["dineout", "book_table"], ["food", "update_food_cart"], ["scenes", "some_new_tool"]] as const) {
    await assert.rejects(callTool(server, tool, {}), SideEffectBlockedError);
  }
});

test("catalog: read-only and needed tools are all documented", () => {
  for (const server of SERVER_NAMES) {
    for (const tool of READ_ONLY_TOOLS[server]) assert.ok(DOCUMENTED_TOOLS[server].includes(tool), `${server}.${tool}`);
    for (const tool of Object.keys(NEEDED_TOOLS[server])) assert.ok(DOCUMENTED_TOOLS[server].includes(tool), `${server}.${tool}`);
  }
  assert.deepEqual(SERVER_NAMES.map((s) => DOCUMENTED_TOOLS[s].length), [20, 16, 11, 15]);
});
