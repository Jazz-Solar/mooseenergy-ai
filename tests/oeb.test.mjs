import assert from "node:assert/strict";
import { test } from "node:test";
import { summarize, evidenceCsv } from "../admin/oeb.js";
test("Current roster deduplicates locations, separates stale and integrated assets and protects the export", () => {
  const d = {
    systems: [
      { name: "PRIVATE", id: "a", links: 9, days: 1, kwh: 0, integrated: true },
      { id: "b", links: 1, days: 0, integrated: true },
      { id: "c", links: 0, days: 0 },
    ],
    records: [
      ...["a", "b", "c"].map((subject, i) => ({
        kind: "asset",
        code: "A" + i,
        subject,
        location: "L1",
        enabled: true,
        live: i < 2,
      })),
      {
        kind: "member",
        name: "PRIVATE",
        code: "PRIVATE",
        trained: "2026-01-01",
        active: true,
        enabled: false,
      },
      { kind: "provider", code: "T1", qualified: false, enabled: true },
    ],
    at: "2026-12-31",
    month: "2026-12-01",
    bookings: [],
    surveys: 2,
    rating: 4.5,
  };
  assert.deepEqual(
    summarize(d).targets.map((t) => t[1]),
    [1, 2, 0, 0, 0],
  );
  const csv = evidenceCsv(d, "=fixture");
  assert.doesNotMatch(csv, /PRIVATE|4\.5/);
  assert.match(csv, /"'=fixture"/);
  assert.match(csv, /"0","kWh"/);
});
