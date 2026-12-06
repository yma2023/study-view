import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import ts from "typescript";

test("both Markdown tab bodies stay mounted so effects have their DOM after each switch", async () => {
  let source = readFileSync(new URL("../components/markdown-editor.tsx", import.meta.url), "utf8")
    .replace('"@/lib/markdown-headings"', JSON.stringify(new URL("../lib/markdown-headings.ts", import.meta.url).href))
    .replace('"lucide-react"', JSON.stringify(import.meta.resolve("lucide-react")))
    .replace('"react"', JSON.stringify(import.meta.resolve("react")))
    .replace('"radix-ui"', JSON.stringify(import.meta.resolve("radix-ui")))
    .replace('import { markdownImage, safeMarkdownHtml } from "@/lib/markdown";', 'const markdownImage = () => ""; const safeMarkdownHtml = () => "";')
    .replace('import { attachImageResizers } from "@/lib/image-resize";', 'const attachImageResizers = () => () => {};');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022, jsx: ts.JsxEmit.ReactJSX } });
  const code = outputText.replace('"react/jsx-runtime"', JSON.stringify(import.meta.resolve("react/jsx-runtime")));
  const { MarkdownEditor } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  for (const editing of [false, true, false]) {
    const html = renderToStaticMarkup(createElement(MarkdownEditor, {
      value: "# 最新の本文\n\n編集内容", editing, imageWidths: {}, titleControl: createElement("input", { "aria-label": "ノートのタイトル" }),
      onModeChange() {}, onImageResize() {}, onChange() {}, uploadImage: async () => null,
    }));
    const starts = [...html.matchAll(/<div([^>]*role="tabpanel"[^>]*)>/g)];
    const panels = starts.map((match, index) => [match[0], match[1], html.slice(match.index, starts[index + 1]?.index ?? html.length)]);
    assert.ok(html.indexOf('aria-label="ノートのタイトル"') < html.indexOf('role="tablist"'));
    assert.doesNotMatch(html, /Ctrl|⌘S/);
    assert.equal(panels.length, 2);
    assert.match(panels[0][2], /<textarea[\s\S]*最新の本文/);
    assert.match(panels[1][2], /aria-label="本文のMarkdown表示"/);
    assert.equal(/hidden=""/.test(panels[0][1]), !editing);
    assert.equal(/hidden=""/.test(panels[1][1]), editing);
  }
});
