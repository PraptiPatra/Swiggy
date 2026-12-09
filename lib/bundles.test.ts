import { test } from "node:test";
import assert from "node:assert/strict";
import { bundleTotal, collectIds, payers, perHead, validateSubmission, type PlanFacts } from "./bundles";

const hero: PlanFacts = { headcount: 8, budget_per_head: 600, hasHonoree: true };

// IDs as if returned by tool calls in this session.
const seen = collectIds({
  restaurants: [{ restaurantId: "r-bakery", items: [{ itemId: "i-cake", price: 650 }] }, { restaurantId: 4411 }],
  products: [{ variations: [{ spinId: "spin-balloon" }, { spinId: "spin-candle" }] }],
  dineout: [{ restaurantId: "d-toit", slots: [{ slotId: "s-2000" }] }],
  events: [{ eventId: "e-standup" }],
});

const cake = {
  service: "food", name: "Eggless chocolate truffle cake", detail: "Bakery", price_inr: 650, qty: 1, veg: true,
  scheduled_at: "21:15", swiggy_ids: [{ field: "restaurantId", value: "r-bakery" }, { field: "itemId", value: "i-cake" }],
};
const balloons = {
  service: "instamart", name: "Balloons", detail: "pack of 50", price_inr: 199, qty: 1, veg: true,
  scheduled_at: "19:00", swiggy_ids: [{ field: "spinId", value: "spin-balloon" }],
};
const table = {
  service: "dineout", name: "Table for 8", detail: "Toit", price_inr: 400, qty: 8, veg: false,
  scheduled_at: "20:00", swiggy_ids: [{ field: "restaurantId", value: "d-toit" }, { field: "slotId", value: "s-2000" }],
};
const dinner = {
  service: "food", name: "Paneer biryani", detail: "Bakery", price_inr: 250, qty: 8, veg: true,
  scheduled_at: "20:00", swiggy_ids: [{ field: "restaurantId", value: "r-bakery" }, { field: "itemId", value: "i-cake" }],
};
const show = {
  service: "scenes", name: "Stand-up night", detail: "", price_inr: 299, qty: 7, veg: true,
  scheduled_at: "20:00", swiggy_ids: [{ field: "eventId", value: "e-standup" }],
};

const good = () => ({
  bundles: [
    { style: "big_night", label: "Big night", rationale: "Laughs then cake.", items: [show, cake, balloons] },
    { style: "chill_dineout", label: "Chill Dineout", rationale: "Easy dinner.", items: [table, cake, balloons] },
    { style: "hostel_party", label: "Hostel party", rationale: "Cheap and loud.", items: [dinner, balloons] },
  ],
});

test("payers excludes the guest of honour", () => {
  assert.equal(payers(hero), 7);
  assert.equal(payers({ ...hero, hasHonoree: false }), 8);
  assert.equal(payers({ headcount: 1, budget_per_head: 1, hasHonoree: true }), 1);
});

test("totals and per-head are whole rupees, rounded up", () => {
  assert.equal(bundleTotal([table, cake, balloons]), 3200 + 650 + 199);
  assert.equal(perHead(4049, hero), 579); // 4049 / 7 = 578.4
  assert.ok(perHead(4049, hero) * payers(hero) >= 4049);
});

test("collectIds includes numbers as strings", () => {
  assert.ok(seen.has("4411"));
  assert.ok(seen.has("r-bakery"));
});

test("a valid submission is accepted, ordered, and costed by code", () => {
  const r = validateSubmission(good(), hero, seen);
  assert.ok(r.ok, !r.ok ? r.errors.join("\n") : "");
  assert.deepEqual(r.bundles.map((b) => b.style), ["chill_dineout", "hostel_party", "big_night"]);
  const chill = r.bundles[0];
  assert.equal(chill.total_inr, 4049);
  assert.equal(chill.per_head_inr, 579);
  assert.deepEqual(chill.items[0].swiggy_ids, { restaurantId: "d-toit", slotId: "s-2000" });
});

test("invented IDs are rejected", () => {
  const s = good();
  s.bundles[0].items[1] = { ...cake, swiggy_ids: [{ field: "itemId", value: "made-up" }] };
  const r = validateSubmission(s, hero, seen);
  assert.ok(!r.ok);
  assert.match(r.errors.join(), /made-up/);
});

test("over-budget bundles are rejected", () => {
  const s = good();
  s.bundles[1].items[0] = { ...table, price_inr: 700 };
  const r = validateSubmission(s, hero, seen);
  assert.ok(!r.ok);
  assert.match(r.errors.join(), /over the ₹600 budget/);
});

test("style rules: hostel party has no Dineout, one of each style", () => {
  const s = good();
  s.bundles[2].items.push(table);
  s.bundles[0].style = "chill_dineout";
  const r = validateSubmission(s, hero, seen);
  assert.ok(!r.ok);
  assert.match(r.errors.join(), /no Dineout/);
  assert.match(r.errors.join(), /exactly one "big_night"/);
});

test("Food items from two restaurants are rejected", () => {
  const s = good();
  s.bundles[2].items.push({ ...cake, swiggy_ids: [{ field: "restaurantId", value: "4411" }] });
  const r = validateSubmission(s, { ...hero, budget_per_head: 2000 }, seen);
  assert.ok(!r.ok);
  assert.match(r.errors.join(), /Food cart holds one/);
});

test("schema errors are reported with paths", () => {
  const r = validateSubmission({ bundles: [{ style: "x" }] }, hero, seen);
  assert.ok(!r.ok);
  assert.ok(r.errors.length > 0);
});
