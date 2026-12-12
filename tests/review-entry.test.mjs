import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

test("review action menu deletes only on selection and blocks duplicate requests", async () => {
  const states = [], refs = [], menuChanges = [];
  let cursor = 0, refCursor = 0, calls = 0, opens = 0, resolveDelete;
  let request = () => new Promise(resolve => { resolveDelete = resolve; });
  globalThis.__reviewEntryTest = {
    useState(initial) {
      const i = cursor++;
      if (!(i in states)) states[i] = initial;
      return [states[i], value => { states[i] = value; }];
    },
    useRef(initial) { const i = refCursor++; return refs[i] ??= { current: initial }; },
  };
  let source = readFileSync(new URL("../features/pdf/review-entry.tsx", import.meta.url), "utf8")
    .replace('import { useRef, useState } from "react";', 'const { useRef, useState } = globalThis.__reviewEntryTest;')
    .replace('import { MoreHorizontal } from "lucide-react";', 'const MoreHorizontal = "icon";')
    .replace('import { moveReviewFocus } from "@/lib/review-keyboard";', `import { moveReviewFocus } from ${JSON.stringify(new URL("../lib/review-keyboard.ts", import.meta.url).href)};`)
    .replace('import { reviewName } from "@/lib/review-name";', 'const reviewName = value => value.trim().length >= 1 && value.trim().length <= 3 ? value.trim() : null;')
    .replace('import { Popover } from "radix-ui";', 'const Popover = { Root: "popover", Anchor: "anchor", Trigger: "trigger", Portal: "portal", Content: "content", Arrow: "arrow" };');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022, jsx: ts.JsxEmit.ReactJSX } });
  const code = outputText.replace('"react/jsx-runtime"', JSON.stringify(import.meta.resolve("react/jsx-runtime")));
  try {
    const { ReviewEntry } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
    const render = () => { cursor = 0; refCursor = 0; return ReviewEntry({ page: 12, number: 1, label: "しおり1（12p）", active: true, onMenuOpenChange(open) { menuChanges.push(open); }, onOpen() { opens++; }, onDelete: () => { calls++; return request(); } }); };
    const nodes = node => !node || typeof node !== "object" ? [] : [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)];
    const confirm = tree => nodes(tree).find(n => n.props?.className === "review-delete-confirm");
    const cancel = tree => nodes(tree).find(n => n.type === "button" && n.props.children === "閉じる");
    let tree = render();
    nodes(tree).find(n => n.props?.className === "review-entry-link").props.onClick();
    tree = render();
    assert.equal(opens, 0, "selecting a card must not navigate");
    const menu = nodes(tree).find(n => n.props?.className === "review-entry-menu");
    assert.equal(menu.props.children[0].props.children, "開く");
    menu.props.children[0].props.onClick();
    assert.equal(opens, 1, "only the Open action navigates");
    tree = render();
    tree.props.onOpenChange(true);
    tree = render();
    assert.equal(tree.props.open, true);
    assert.equal(calls, 0, "opening the popup must not delete anything");
    cancel(tree).props.onClick();
    tree = render();
    assert.equal(tree.props.open, false);
    assert.equal(calls, 0);
    tree.props.onOpenChange(true);
    tree = render();
    confirm(tree).props.onClick();
    confirm(tree).props.onClick();
    assert.equal(calls, 1);
    tree.props.onOpenChange(false);
    tree = render();
    assert.equal(tree.props.open, true, "busy popup stays open");
    assert.equal(confirm(tree).props.disabled, true);
    resolveDelete(true);
    await new Promise(setImmediate);
    tree = render();
    assert.equal(tree.props.open, false);
    request = async () => false;
    tree.props.onOpenChange(true);
    tree = render();
    confirm(tree).props.onClick();
    await new Promise(setImmediate);
    tree = render();
    assert.equal(tree.props.open, true, "failed delete must retain the popup for retry");
    assert.ok(nodes(tree).some(n => n.props?.role === "alert"));
    assert.equal(confirm(tree).props.disabled, false);
    assert.deepEqual(menuChanges, [true, false, true, false, true, false, true], "parent tracks menu lifetime without closing during a request");
  } finally { delete globalThis.__reviewEntryTest; }
});
