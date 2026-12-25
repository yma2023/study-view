import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = (await readFile(new URL("../lib/markdown.ts", import.meta.url), "utf8"))
  .replace('"@/vendor/showdown"', JSON.stringify(new URL("../vendor/showdown.js", import.meta.url).href));
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
const { renderMarkdown, markdownImage, withLegacyImages, safeMarkdownUrl, editorMarkdown } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

const image = { url: "/api/images?key=12345678-1234-1234-1234-123456789abc", name: "貼り付けた画像.png" };

test("Markdown renders headings, emphasis, lists, quotes, links, and language code fences", () => {
  const html = renderMarkdown('# 大見出し\n\n## 小見出し\n\n**太字** と *斜体* と ~~削除~~ と `code`\n\n- 項目\n- 次\n\n> 引用\n\n[リンク](https://example.com)\n\n```js\nconst x = "<script>";\n  x;\n```');
  for (const pattern of [/<h1>大見出し<\/h1>/, /<h2>小見出し<\/h2>/, /<strong>太字<\/strong>/, /<em>斜体<\/em>/, /<del>削除<\/del>/, /<code>code<\/code>/, /<ul>/, /<blockquote>/, /href="https:\/\/example.com"/, /<pre><code class="js language-js">/, /&lt;script&gt;/, /\n  x;/]) assert.match(html, pattern);
  assert.doesNotMatch(renderMarkdown("#スペースなし"), /<h1/);
});

test("legacy images are included once, after existing body text", () => {
  const migrated = withLegacyImages("以前の本文", [image]);
  assert.equal(migrated, `以前の本文\n\n${markdownImage(image)}`);
  assert.equal(withLegacyImages(migrated, [image]), migrated);
  assert.match(renderMarkdown(markdownImage({ ...image, name: "画[像]\\1.png" })), /<img /);
});

test("active URL schemes are rejected while stored images and normal links are allowed", () => {
  for (const url of ["javascript:alert(1)", " Javascript:alert(1)", "java\nscript:alert(1)", "data:text/html,<script>", "//example.com", "\\\\example.com"]) assert.equal(safeMarkdownUrl(url), false, url);
  assert.equal(safeMarkdownUrl(image.url, true), true);
  assert.equal(safeMarkdownUrl("https://example.com/image.png", true), true);
  assert.equal(safeMarkdownUrl("mailto:hello@example.com"), true);
  assert.equal(safeMarkdownUrl("mailto:hello@example.com", true), false);
});

// Minimal DOM nodes exercise serialization independently of any browser or server.
const text = value => ({ nodeType: 3, textContent: value, childNodes: [] });
function el(tag, childNodes = [], attributes = {}) {
  const node = {
    nodeType: 1, tagName: tag.toUpperCase(), childNodes,
    get textContent() { return childNodes.map(child => child.textContent ?? "").join(""); },
    get children() { return childNodes.filter(child => child.nodeType === 1); },
    get className() { return attributes.class ?? ""; },
    hasAttribute: name => name in attributes,
    getAttribute: name => attributes[name] ?? null,
    querySelector: selector => node.querySelectorAll(selector)[0] ?? null,
    querySelectorAll: selector => childNodes.flatMap(child => child.nodeType === 1 ? [...(child.tagName.toLowerCase() === selector ? [child] : []), ...child.querySelectorAll(selector)] : []),
  };
  return node;
}

test("saving and reopening keeps an image between the surrounding text", () => {
  const body = el("div", [el("p", [text("前の文章"), el("img", [], { src: image.url, alt: image.name }), text("後の文章")])]);
  const markdown = editorMarkdown(body);
  assert.equal(markdown, `前の文章${markdownImage(image)}後の文章`);
  const html = renderMarkdown(markdown);
  assert.ok(html.indexOf("前の文章") < html.indexOf("<img"));
  assert.ok(html.indexOf("<img") < html.indexOf("後の文章"));
});

test("unfinished image uploads are never serialized into saved Markdown", () => {
  const body = el("div", [el("p", [text("前"), el("span", [text("画像を貼り付け中…")], { "data-upload": "pending" }), text("後")])]);
  assert.equal(editorMarkdown(body), "前後");
});

test("pasted images beside empty browser formatting do not introduce emphasis markers", () => {
  for (const tag of ["strong", "b", "em", "i", "del", "s"]) {
    const body = el("div", [el("p", [
      el(tag),
      el("img", [], { src: image.url, alt: image.name }),
      el(tag, [text("\u00a0")]),
      el(tag, [el("span", [text("画像を貼り付け中…")], { "data-upload": "pending" })]),
    ])]);
    assert.equal(editorMarkdown(body), `${markdownImage(image)} `, tag);
  }
});

test("formatting keeps boundary whitespace outside Markdown delimiters", () => {
  const markdown = editorMarkdown(el("div", [el("p", [el("strong", [text(" 太字\u00a0")])])]));
  assert.equal(markdown, " **太字** ");
  assert.match(renderMarkdown(markdown), /<strong>太字<\/strong>/);
  const formattedImage = editorMarkdown(el("div", [el("strong", [el("img", [], { src: image.url, alt: image.name })])]));
  assert.equal(formattedImage, `**${markdownImage(image)}**`);
});

test("code serialization preserves indentation, blank lines, language, and nested fences", () => {
  const code = "  first\n\n```\n    last\n";
  const markdown = editorMarkdown(el("div", [el("pre", [el("code", [text(code)], { class: "language-js" })])]));
  assert.equal(markdown, `\`\`\`\`js\n${code}\n\`\`\`\``);
  const html = renderMarkdown(markdown);
  assert.match(html, /language-js/);
  assert.match(html, /  first\n\n```\n    last/);
});

test("headings, bold text, numbered lists and tables survive serialization", () => {
  const body = el("div", [el("h2", [text("見出し")]), el("p", [el("strong", [text("太字")])]), el("ol", [el("li", [text("ひとつ")]), el("li", [text("ふたつ")])], { start: "3" }), el("table", [el("thead", [el("tr", [el("th", [text("列")])])]), el("tbody", [el("tr", [el("td", [text("値")])])])])]);
  const markdown = editorMarkdown(body);
  assert.match(markdown, /^## 見出し/);
  assert.match(markdown, /\*\*太字\*\*/);
  assert.match(markdown, /3\. ひとつ\n4\. ふたつ/);
  assert.match(markdown, /\| 列 \|\n\| --- \|\n\| 値 \|/);
});

test("explicit empty paragraphs survive Markdown rendering", () => {
  const markdown = editorMarkdown(el("div", [el("p", [text("前")]), el("p", [el("br")]), el("p", [text("後")])]));
  assert.match(markdown, /前\n\n<p><br><\/p>\n\n後/);
  assert.match(renderMarkdown(markdown), /<p><br><\/p>/);
});

test("numbered lines remain ordinary text while bullet lists and code are preserved", () => {
  const html = renderMarkdown("1. A\n2. B\n\n- 項目\n\n```\n1. code\n```");
  assert.doesNotMatch(html, /<ol>/);
  assert.match(html, /1\. A/);
  assert.match(html, /<ul>/);
  assert.match(html, /1\. code/);
});


test("typed fences across editable paragraphs become code without inherited bold or lost indentation", () => {
  const body = el("div", [
    el("p", [el("strong", [text("```js")])]),
    el("p", [el("strong", [text("  const a = 1;")])]),
    el("p", [el("br")]),
    el("p", [text("    a;")]),
    el("p", [text("```")]),
    el("p", [text("後の文章")]),
  ]);
  const markdown = editorMarkdown(body);
  assert.equal(markdown, "```js\n  const a = 1;\n\n    a;\n```\n\n後の文章");
  const html = renderMarkdown(markdown);
  assert.match(html, /<pre><code class="js language-js">/);
  assert.match(html, /  const a = 1;\n\n    a;/);
  assert.doesNotMatch(html, /<strong>/);
});

test("pasted multiline fences and tilde fences render, incomplete fences remain literal", () => {
  for (const marker of ["```", "~~~~"]) {
    const markdown = editorMarkdown(el("div", [el("p", [text(`${marker}\n  code\n${marker}`)])]));
    assert.match(renderMarkdown(markdown), /<pre><code>  code/);
  }
  assert.doesNotMatch(renderMarkdown(editorMarkdown(el("div", [el("p", [text("```")]), el("p", [text("まだ入力中")])]))), /<pre>/);
});

test("a separator typed with inherited bold becomes a rule and preserves surrounding bold", () => {
  const markdown = editorMarkdown(el("div", [el("p", [el("strong", [text("太字の文章")])]), el("p", [el("strong", [text("---")])]), el("p", [text("後")])]));
  assert.match(markdown, /\*\*太字の文章\*\*\n\n---\n\n後/);
  assert.match(renderMarkdown(markdown), /<hr/);
  assert.match(renderMarkdown(markdown), /<strong>太字の文章<\/strong>/);
  const code = editorMarkdown(el("div", [el("pre", [el("code", [text("---")])])]));
  assert.doesNotMatch(renderMarkdown(code), /<hr/);
});

test("explicit save interprets inline markers but keeps escapes inside code untouched", () => {
  const body = el("div", [el("p", [text("**太字**")]), el("pre", [el("code", [text("\\* literal and `code`")])])]);
  const markdown = editorMarkdown(body, true);
  assert.match(renderMarkdown(markdown), /<strong>太字<\/strong>/);
  assert.ok(markdown.includes("\\* literal and `code`"));
});

test("only closed, unlabelled triple backticks opt into note formatting", () => {
  const source = ['```', '- **重要**', '```', '', '```js', '- **literal**', '```', '', '~~~', '- **literal**', '~~~', '', '```', '途中'].join('\n');
  const html = renderMarkdown(source, true);
  assert.equal(html.match(/language-study-note-fence/g)?.length, 1);
  assert.match(html, /language-js">- \*\*literal\*\*/);
  assert.match(html, /<pre><code>- \*\*literal\*\*/);
  assert.doesNotMatch(html, /```study-note-fence/);
});

test("formatted note fences retain bullet markers, indentation, bold and literal characters after editing", () => {
  const marker = value => el("span", [text("•")], { "data-bullet": value });
  const code = el("code", [
    marker("-"), text(" "), el("strong", [text("重要")]), text("\n  "),
    marker("*"), text(" 次\n\n"), marker("+"), text(" <tag> \\*そのまま"),
  ], { "data-note-fence": "" });
  const root = el("div", [el("pre", [code])]);
  for (const explicit of [true, false]) {
    assert.equal(editorMarkdown(root, explicit), "```\n- **重要**\n  * 次\n\n+ <tag> \\*そのまま\n```");
  }
});

test("selection formats survive next to typed Markdown during automatic and explicit saves", () => {
  const body = el("div", [el("p", [
    text("**重要** "), el("b", [text("太字")]), el("i", [text("斜体")]),
    el("u", [el("b", [text("下線")])]),
  ])]);
  const saved = editorMarkdown(body);
  assert.equal(saved, editorMarkdown(body, true));
  assert.equal(renderMarkdown(saved), "<p><strong>重要</strong> <strong>太字</strong><em>斜体</em><u><strong>下線</strong></u></p>");
});

test("browser CSS formatting stores only supported styles, including underline", () => {
  const span = el("span", [text("選択")]);
  span.style = { fontWeight: "700", fontStyle: "italic", textDecorationLine: "underline", color: "red" };
  assert.equal(editorMarkdown(el("div", [el("p", [span])])), "<strong><em><u>選択</u></em></strong>");
});

test("selection formats inside note fences preserve bullets and do not affect labelled code", () => {
  const word = el("u", [el("i", [el("b", [text("語句")])])]);
  const note = el("code", [text("- "), word], { "data-note-fence": "" });
  const literal = el("code", [word], { class: "language-js" });
  assert.equal(editorMarkdown(el("div", [el("pre", [note]), el("pre", [literal])])),
    "```\n- <u><em>**語句**</em></u>\n```\n\n```js\n語句\n```");
});

test("selection formatting applied before closing a typed note fence is retained", () => {
  const body = el("div", [
    el("p", [text("```")]),
    el("p", [text("- **重要** "), el("u", [text("下線")])]),
    el("p", [el("b", [text("```")])]),
  ]);
  assert.equal(editorMarkdown(body), "```\n- **重要** <u>下線</u>\n```");
});
