import test from "node:test";
import assert from "node:assert/strict";
import { moveReviewFocus } from "../lib/review-keyboard.ts";

test("review keyboard wraps focus, skips disabled actions, and scrolls the chosen card into view", () => {
  let focused, scrolled;
  const button = disabled => ({ disabled, focus() { focused = this; }, scrollIntoView() { scrolled = this; } });
  const a = button(false), disabled = button(true), b = button(false);
  const root = { querySelectorAll: () => [a, disabled, b] };
  moveReviewFocus(root, "button", a, 1);
  assert.equal(focused, b);
  assert.equal(scrolled, b);
  moveReviewFocus(root, "button", b, 1);
  assert.equal(focused, a);
  moveReviewFocus(root, "button", a, -1);
  assert.equal(focused, b);
  moveReviewFocus({ querySelectorAll: () => [] }, "button", null, 1);
});
