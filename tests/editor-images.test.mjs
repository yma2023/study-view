import test from "node:test";
import assert from "node:assert/strict";
import { editorImageSelected, protectEditorImageBoundary } from "../lib/editor-images.ts";

test("an earlier image click is not a selection after caret movement or a text selection", () => {
  const parent = { childNodes: [] };
  const frame = { parentNode: parent };
  parent.childNodes.push(frame);
  const image = { closest: () => frame };
  const range = { startContainer: parent, endContainer: parent, startOffset: 0, endOffset: 1 };
  const selection = { rangeCount: 1, isCollapsed: false, getRangeAt: () => range };
  assert.equal(editorImageSelected(image, selection), true);
  assert.equal(editorImageSelected(image, { ...selection, isCollapsed: true }), false);
  assert.equal(editorImageSelected(image, { ...selection, getRangeAt: () => ({ ...range, endOffset: 2 }) }), false);
  assert.equal(editorImageSelected(image, null), false);
});

function boundaryFixture(backward, empty = true) {
  const image = { nodeType: 1, matches: () => false, querySelector: () => ({}), parentNode: null };
  const caretNode = { nodeType: 3, textContent: empty ? "" : "文章", parentNode: null };
  const block = { nodeType: 1, textContent: caretNode.textContent, childNodes: [caretNode], querySelector: () => null, previousSibling: backward ? image : null, nextSibling: backward ? null : image, parentNode: null };
  const position = {};
  let removed = false, selected;
  const root = {
    childNodes: backward ? [image, block] : [block, image],
    contains: () => true,
    removeChild(node) { assert.equal(node, block); removed = true; },
    ownerDocument: { createRange: () => ({ setStartAfter(node) { position.after = node; }, setStartBefore(node) { position.before = node; }, collapse() {} }) },
  };
  block.parentNode = image.parentNode = root; caretNode.parentNode = block;
  const fragment = { textContent: "", querySelector: () => null };
  const edge = { selectNodeContents() {}, setEnd() {}, setStart() {}, cloneContents: () => fragment };
  const range = { startContainer: caretNode, startOffset: 0, cloneRange: () => edge };
  const selection = { rangeCount: 1, isCollapsed: true, getRangeAt: () => range, removeAllRanges() {}, addRange(value) { selected = value; } };
  return { root, selection, image, block, range, fragment, position, get removed() { return removed; }, get selected() { return selected; } };
}

test("Backspace after an image and Delete before it remove only the blank line", () => {
  for (const backward of [true, false]) {
    const fixture = boundaryFixture(backward);
    assert.equal(protectEditorImageBoundary(fixture.root, fixture.selection, backward), true);
    assert.equal(fixture.removed, true);
    assert.equal(fixture.position[backward ? "after" : "before"], fixture.image);
    assert.ok(fixture.selected);
  }
});

test("deletion inside text stays native, and image-adjacent nonempty text is never removed", () => {
  const fixture = boundaryFixture(true, false);
  assert.equal(protectEditorImageBoundary(fixture.root, fixture.selection, true), true);
  assert.equal(fixture.removed, false);
  fixture.fragment.textContent = "文";
  assert.equal(protectEditorImageBoundary(fixture.root, fixture.selection, true), false);
  assert.equal(protectEditorImageBoundary(fixture.root, { ...fixture.selection, isCollapsed: false }, true), false);
});

test("a caret immediately outside an image line is protected from repeated deletion", () => {
  const fixture = boundaryFixture(true);
  fixture.range.startContainer = fixture.root;
  fixture.range.startOffset = 1;
  assert.equal(protectEditorImageBoundary(fixture.root, fixture.selection, true), true);
  assert.equal(fixture.removed, false);
});

test("deleting from the image line removes a neighboring empty paragraph, never the image line", () => {
  for (const backward of [true, false]) {
    const fixture = boundaryFixture(backward);
    fixture.block.querySelector = () => ({});
    fixture.image.querySelector = () => null;
    fixture.image.matches = selector => selector === "p,div";
    fixture.image.textContent = "";
    let removed;
    fixture.root.removeChild = node => { removed = node; };
    assert.equal(protectEditorImageBoundary(fixture.root, fixture.selection, backward), true);
    assert.equal(removed, fixture.image, "the neighboring blank paragraph is removed");
    assert.notEqual(removed, fixture.block, "the current image paragraph is retained");
  }
});
