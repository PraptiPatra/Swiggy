import assert from "node:assert/strict";
import { test } from "node:test";
import { redact, redactText } from "./redact";

test("saved addresses keep only id, tag and area", () => {
  const out = redact({
    addresses: [
      { id: "addr_1", addressLine: "Room 12, Hostel B", addressCategory: "Home", area: "Koramangala", lat: 12.93, phoneNumber: "9876543210" },
    ],
    resolution: { defaultAddressId: "addr_1" },
  });
  assert.deepEqual(out, {
    addresses: [
      { id: "addr_1", addressLine: "[redacted]", addressCategory: "Home", area: "Koramangala", lat: "[redacted]", phoneNumber: "[redacted]" },
    ],
    resolution: { defaultAddressId: "addr_1" },
  });
});

test("restaurant data survives, top-level coordinates don't", () => {
  const out = redact({
    latitude: 12.93,
    longitude: 77.62,
    restaurants: [{ id: "r1", name: "Theobroma", costForTwo: 400, latitude: 12.9, longitude: 77.6 }],
  });
  assert.deepEqual(out, {
    latitude: "[redacted]",
    longitude: "[redacted]",
    restaurants: [{ id: "r1", name: "Theobroma", costForTwo: 400, latitude: 12.9, longitude: 77.6 }],
  });
});

test("free text loses coordinates and phone numbers", () => {
  assert.equal(
    redactText("Location context: latitude=12.9352, longitude=77.6245. Call +91 98765 43210."),
    "Location context: latitude=[redacted], longitude=[redacted]. Call [redacted].",
  );
  assert.equal(redactText("Cake costs 450 and serves 8"), "Cake costs 450 and serves 8");
});
