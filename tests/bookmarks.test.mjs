import assert from "node:assert/strict";
import { test } from "node:test";
import { bookmarkInput, bookmarkLabel } from "../lib/bookmarks.ts";

test("chapter bookmarks preserve page-relative positions and trim names", () => {
  assert.deepEqual(bookmarkInput({ page: 42, x: 0.15, y: 0.65, label: "  第2章 微分  " }),
    { page: 42, x: 0.15, y: 0.65, label: "第2章 微分" });
  assert.deepEqual(bookmarkInput({ page: 1, x: 0, y: 1, label: "序章" }),
    { page: 1, x: 0, y: 1, label: "序章" });
});

test("invalid positions and missing names cannot be saved", () => {
  const valid = { page: 1, x: 0.2, y: 0.3, label: "第1章" };
  for (const value of [null, {}, { ...valid, page: 0 }, { ...valid, page: 1.5 },
    { ...valid, page: "1" }, { ...valid, x: -0.1 }, { ...valid, y: 1.1 },
    { ...valid, x: NaN }, { ...valid, y: Infinity }, { ...valid, label: "  " }]) {
    assert.equal(bookmarkInput(value), null);
  }
});

test("renaming uses the same nonempty 80-character limit", () => {
  assert.equal(bookmarkLabel(" 第3章 "), "第3章");
  assert.equal(bookmarkLabel("章".repeat(80)), "章".repeat(80));
  assert.equal(bookmarkLabel("章".repeat(81)), null);
  assert.equal(bookmarkLabel("\n "), null);
  assert.equal(bookmarkLabel(1), null);
});
