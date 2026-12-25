import assert from "node:assert/strict";
import { test } from "node:test";
import { captureReadingPosition, readingScrollTarget, initialReadingState, normalizeReadingState, readReadingState, saveReadingState } from "../lib/pdf-reading-state.ts";

const memoryStorage = () => {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
};

test("reload restores each PDF independently, including zoom, page, offset and panel settings", () => {
  const storage = memoryStorage();
  const saved = { position: { page: 37, top: 0.65, left: 0.4 }, zoom: 160, displayMode: "spread", spreadShifted: true, sidebarOpen: false, filter: "bookmarks" };
  saveReadingState("math", saved, storage);
  saveReadingState("english", { position: { page: 8, top: 0.1, left: 0 }, zoom: 120 }, storage);
  assert.deepEqual(readReadingState("math", storage), saved);
  assert.equal(readReadingState("english", storage).spreadShifted, false);
  assert.equal(readReadingState("english", storage).position.page, 8);
  assert.deepEqual(readReadingState("new-pdf", storage), initialReadingState());
  // Changing settings before the PDF finishes loading must not erase its position.
  saveReadingState("math", { zoom: 150 }, storage);
  assert.deepEqual(readReadingState("math", storage).position, saved.position);
  // Saving a scroll position must likewise preserve the current settings.
  saveReadingState("math", { position: { ...saved.position, page: 38 } }, storage);
  assert.equal(readReadingState("math", storage).zoom, 150);
  assert.equal(readReadingState("math", storage).sidebarOpen, false);
});

test("corrupt or unavailable browser storage does not prevent opening a PDF", () => {
  assert.deepEqual(readReadingState("pdf", { getItem: () => "{broken" }), initialReadingState());
  const denied = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("full"); } };
  assert.deepEqual(readReadingState("pdf", denied), initialReadingState());
  assert.doesNotThrow(() => saveReadingState("pdf", { zoom: 160 }, denied));
  assert.deepEqual(normalizeReadingState({ zoom: Infinity, displayMode: "bad", sidebarOpen: "false", filter: 9,
    position: { page: -3, top: NaN, left: 7 } }), { ...initialReadingState(), position: { page: 1, top: 0, left: 1 } });
  assert.equal(normalizeReadingState({ zoom: 900 }).zoom, 200);
});

test("the same page location is restored after reload, zoom or iPad rotation", () => {
  const before = { scrollTop: 3000, scrollLeft: 120, maxScrollLeft: 300, pageTop: -452,
    pageHeight: 1000, viewportTop: 44, paddingTop: 4 };
  const position = captureReadingPosition(7, before);
  assert.deepEqual(position, { page: 7, top: 0.5, left: 0.4 });
  for (const pageHeight of [700, 1000, 1600]) {
    const after = { ...before, scrollTop: 0, scrollLeft: 0, maxScrollLeft: 500, pageTop: 6000, pageHeight };
    const target = readingScrollTarget(position, after);
    const restored = captureReadingPosition(7, { ...after, scrollTop: target.top, scrollLeft: target.left, pageTop: after.pageTop - target.top });
    assert.deepEqual(restored, position);
  }
  assert.equal(readingScrollTarget(position, { ...before, maxScrollLeft: 0 }).left, 0);
});

test("a centered bookmark retains the selected page even when its top is below the viewport edge", () => {
  const geometry = { scrollTop: 1600, scrollLeft: 0, maxScrollLeft: 0, pageTop: 248,
    pageHeight: 1000, viewportTop: 44, paddingTop: 4 };
  const position = captureReadingPosition(3, geometry);
  assert.equal(position.top, -0.2);
  assert.equal(normalizeReadingState({ position }).position.top, -0.2);
  const target = readingScrollTarget(position, { ...geometry, scrollTop: 0, pageTop: 1848 });
  assert.equal(target.top, 1600);
});
