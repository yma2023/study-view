import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import ts from "typescript";

test("Markdown editor presents a single always-editable rendered document", async () => {
  let source = readFileSync(new URL("../components/markdown-editor.tsx", import.meta.url), "utf8")
    .replace('"@/lib/markdown-headings"', JSON.stringify(new URL("../lib/markdown-headings.ts", import.meta.url).href))
    .replace('"lucide-react"', JSON.stringify(import.meta.resolve("lucide-react")))
    .replace('"react-dom"', JSON.stringify(import.meta.resolve("react-dom")))
    .replace('"react"', JSON.stringify(import.meta.resolve("react")))
    .replace('"radix-ui"', JSON.stringify(import.meta.resolve("radix-ui")))
    .replace('import { editorMarkdown, editorFenceAt, formatNoteCode, noteCodeSource, safeMarkdownHtml } from "@/lib/markdown";', 'const editorFenceAt = () => null; const editorMarkdown = () => ""; const markdownImage = () => ""; const safeMarkdownHtml = () => "";')
    .replace('"@/lib/editor-images"', JSON.stringify(new URL("../lib/editor-images.ts", import.meta.url).href))
    .replace('import { attachImageResizers } from "@/lib/image-resize";', 'const attachImageResizers = () => () => {};');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022, jsx: ts.JsxEmit.ReactJSX } });
  const code = outputText.replace('"react/jsx-runtime"', JSON.stringify(import.meta.resolve("react/jsx-runtime")));
  const { MarkdownEditor } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  const html = renderToStaticMarkup(createElement(MarkdownEditor, {
    value: "# 最新の本文\n\n編集内容", imageWidths: {}, titleControl: createElement("input", { "aria-label": "ノートのタイトル" }),
    onImageResize() {}, onChange() {}, uploadImage: async () => null,
  }));
  assert.doesNotMatch(html, /role="tablist"|>編集</);
  assert.match(html, /contentEditable="true"/);
  assert.match(html, /role="textbox"/);
  assert.match(html, /Markdownの目次/);
});
