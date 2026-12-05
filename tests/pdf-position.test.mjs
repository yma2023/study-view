import assert from "node:assert/strict";
import { test } from "node:test";
import { clampPage, pagePosition } from "../lib/pdf-position.ts";

test("the same question keeps its page-relative position after scrolling and zooming", () => {
  const saved = { page: 3, x: 0.35, y: 0.72 };
  // Different viewport positions, page sizes, and scroll offsets.
  for (const rect of [
    { left: 230, top: 110, width: 600, height: 840 },
    { left: 230, top: -430, width: 600, height: 840 },
    { left: -80, top: -920, width: 900, height: 1260 },
    { left: 14, top: 160, width: 280, height: 392 },
  ]) {
    const actual = pagePosition(3, rect.left + saved.x * rect.width,
      rect.top + saved.y * rect.height, rect);
    assert.equal(actual.page, 3);
    assert.ok(Math.abs(actual.x - saved.x) < 1e-10);
    assert.ok(Math.abs(actual.y - saved.y) < 1e-10);
  }
});

test("marks on different pages have independent coordinates", () => {
  assert.deepEqual(pagePosition(2, 300, 500, { left: 100, top: 100, width: 400, height: 800 }),
    { page: 2, x: 0.5, y: 0.5 });
  assert.deepEqual(pagePosition(7, 300, 500, { left: 100, top: 300, width: 800, height: 400 }),
    { page: 7, x: 0.25, y: 0.5 });
});

test("page navigation stays within the actual PDF page count", () => {
  for (const input of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(clampPage(input, 8), 1);
  assert.equal(clampPage(100, 8), 8);
  assert.equal(clampPage(3.9, 8), 3);
});
