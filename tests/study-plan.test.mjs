import test from "node:test";
import assert from "node:assert/strict";
import { reviewActivity, planReviews, addDays, validDate } from "../lib/study-plan.ts";
const notes = [{ date: "2026-12-01", title: "単語" }];
test("initial plan preserves the existing 1/3/7/14/30 day schedule", () => {
  assert.deepEqual(planReviews(notes, []).map(r => r.scheduled), ["2026-12-02", "2026-12-04", "2026-12-08", "2026-12-15", "2026-12-31"]);
});
test("missed review remains in history and postpones remaining reviews", () => {
  const events = [{ id: "2026-12-01:0:2026-12-02", source: "2026-12-01", step: 0, scheduled: "2026-12-02", status: "missed", nextDate: "2026-12-06" }];
  let plan = planReviews(notes, events);
  assert.equal(plan[0].status, "missed");
  assert.deepEqual(plan.filter(r => r.status === "pending").map(r => r.scheduled), ["2026-12-06", "2026-12-08", "2026-12-12", "2026-12-19", "2027-01-04"]);
  events.push({ id: "2026-12-01:0:2026-12-06", source: "2026-12-01", step: 0, scheduled: "2026-12-06", status: "missed", nextDate: "2026-12-07" });
  plan = planReviews(notes, events);
  assert.equal(plan.filter(r => r.status === "missed").length, 2);
  assert.equal(plan.find(r => r.status === "pending").scheduled, "2026-12-07");
});
test("late completion shifts remaining dates from the actual completion day", () => {
  const plan = planReviews(notes, [{ id: "2026-12-01:0:2026-12-02", source: "2026-12-01", step: 0, scheduled: "2026-12-02", status: "done", nextDate: "2026-12-05" }]);
  assert.equal(plan[0].status, "done");
  assert.equal(plan[1].scheduled, "2026-12-07");
});
test("calendar arithmetic handles leap years and rejects impossible dates", () => {
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(validDate("2026-02-30"), false);
  assert.equal(validDate("2028-02-29"), true);
});
test("uncompleted reviews roll over to today and shift the following schedule", () => {
  const result = planReviews(notes, [], "2026-12-07");
  assert.deepEqual(result.map(r => r.scheduled), ["2026-12-07", "2026-12-09", "2026-12-13", "2026-12-20", "2027-01-05"]);
  assert.equal(result[0].id, "2026-12-01:0:2026-12-02");
  const restored = planReviews(notes, [{ id: result[0].id, source: notes[0].date, step: 0, scheduled: "2026-12-02", status: "pending", nextDate: "2026-12-07" }], "2026-12-07");
  assert.deepEqual(restored, result);
});

test("activity retains late completions on action dates even after plans change or notes are deleted", () => {
  const events = [
    { id: "2026-12-01:0:2026-12-02", source: "2026-12-01", step: 0, scheduled: "2026-12-02", status: "done", nextDate: "2026-12-05" },
    { id: "2026-12-01:1:2026-12-07", source: "2026-12-01", step: 1, scheduled: "2026-12-07", status: "done", nextDate: "2026-12-08" },
  ];
  assert.deepEqual(reviewActivity(notes, events).map(r => r.scheduled), ["2026-12-05", "2026-12-08"]);
  assert.equal(reviewActivity([], events).length, 2);
  const changed = [{ ...events[0], status: "pending" }, events[1]];
  assert.equal(reviewActivity(notes, changed).length, 1);
  assert.equal(reviewActivity(notes, changed)[0].id, events[1].id);
});
