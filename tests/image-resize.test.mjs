import assert from "node:assert/strict";
import test from "node:test";
import { boundedImageWidth, imageWidthKey } from "../lib/image-resize.ts";

test("image widths fit the memo panel, remain usable, and store integer pixels", () => {
  assert.equal(boundedImageWidth(300.7, 500), 301);
  assert.equal(boundedImageWidth(900, 420), 420);
  assert.equal(boundedImageWidth(-200, 420), 48);
  assert.equal(boundedImageWidth(10000, 10000), 4096);
});

test("repeated copies of an image can retain different sizes", () => {
  const src = "/api/images?key=example";
  const widths = { [imageWidthKey(src, 0)]: 120, [imageWidthKey(src, 1)]: 360 };
  assert.equal(widths[imageWidthKey(src, 0)], 120);
  assert.equal(widths[imageWidthKey(src, 1)], 360);
  assert.notEqual(imageWidthKey(src, 0), imageWidthKey("https://example.com/image.png", 0));
});

// EventTarget supplies real listener dispatch and AbortSignal cleanup; geometry
// stands in for layout so pointer interactions can run without a browser server.
test("image dragging previews locally, saves on release, and cancels safely", async () => {
  const { attachImageResizers } = await import("../lib/image-resize.ts");
  class Element extends EventTarget {
    style = {};
    dataset = {};
    attributes = {};
    children = [];
    classes = new Set();
    classList = { add: value => this.classes.add(value), remove: value => this.classes.delete(value) };
    captures = new Set();
    clientWidth = 420;
    appendChild(child) { child.parentElement = this; this.children.push(child); }
    getAttribute(key) { return this.attributes[key] ?? null; }
    setAttribute(key, value) { this.attributes[key] = value; }
    getBoundingClientRect() {
      const width = Math.min(400, parseFloat(this.style.width ?? this.parentElement?.style.width ?? "300"));
      return { width, height: width / 2 };
    }
    replaceWith(frame) { frame.parentElement = this.parentElement; }
    focus() {}
    setPointerCapture(id) { this.captures.add(id); }
    hasPointerCapture(id) { return this.captures.has(id); }
    releasePointerCapture(id) { this.captures.delete(id); }
  }
  const root = new Element();
  const image = new Element();
  image.naturalWidth = 300; image.naturalHeight = 150;
  image.alt = "図";
  image.attributes.src = "/api/images?key=example";
  image.parentElement = root;
  root.ownerDocument = { createElement: () => new Element() };
  root.querySelectorAll = () => [image];
  const originalStyle = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () => ({ paddingLeft: "10px", paddingRight: "10px" });
  let cleanup;
  try {
    const saved = [];
    cleanup = attachImageResizers(root, {}, (key, width) => saved.push([key, width]));
    const frame = image.parentElement;
    const right = frame.children.find(child => child.dataset.resizeEdge === "right");
    const corner = frame.children.find(child => child.dataset.resizeEdge === "corner");
    const dispatch = (target, type, props = {}) => target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }),
      { pointerId: 1, isPrimary: true, button: 0, clientX: 0, clientY: 0, ...props }));
    dispatch(right, "pointerdown");
    dispatch(right, "pointermove", { clientX: -50 });
    assert.equal(frame.style.width, "200px");
    assert.equal(saved.length, 0, "moving must not save intermediate sizes");
    dispatch(right, "pointerup", { clientX: -50 });
    assert.deepEqual(saved, [[imageWidthKey(image.attributes.src, 0), 200]]);
    dispatch(corner, "pointerdown");
    dispatch(corner, "pointermove", { clientY: 50 });
    assert.equal(frame.style.width, "300px", "vertical corner drag preserves the aspect ratio");
    dispatch(corner, "pointercancel");
    assert.equal(frame.style.width, "200px");
    assert.equal(saved.length, 1);
    dispatch(right, "pointerdown");
    dispatch(right, "pointermove", { clientX: 1000 });
    assert.equal(frame.style.width, "400px", "dragging stays within the memo width");
    dispatch(right, "pointerup");
    cleanup();
    dispatch(right, "keydown", { key: "ArrowLeft" });
    assert.equal(saved.length, 2, "unmounting removes all listeners");
  } finally {
    cleanup?.();
    if (originalStyle === undefined) delete globalThis.getComputedStyle;
    else globalThis.getComputedStyle = originalStyle;
  }
});
