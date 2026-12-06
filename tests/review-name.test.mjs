import test from "node:test";
import assert from "node:assert/strict";
import { reviewName } from "../lib/review-name.ts";
test("review names allow up to three visible characters including composed Japanese", () => {
  for (const name of ["復習", "重要点", "123", "か\u3099く", "👨‍👩‍👧‍👦復習"]) assert.equal(reviewName(name), name);
  assert.equal(reviewName(" 復習 "), "復習");
  for (const name of ["", "   ", "重要事項", "1234", "a\nb", null, 123]) assert.equal(reviewName(name), null);
});
