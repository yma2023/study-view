import showdown from "@/vendor/showdown";
import type { NoteImage } from "@/lib/notes";

const converter = new showdown.Converter({
  tables: true, strikethrough: true, ghCodeBlocks: true,
  simpleLineBreaks: true, noHeaderId: true, literalMidWordUnderscores: true, requireSpaceBeforeHeadingText: true,
});

export const renderMarkdown = (markdown: string, markNoteFences = false) => {
  let fence: { character: string; length: number; start: number } | null = null;
  const lines = markdown.split("\n");
  lines.forEach((line, index) => {
    const marker = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (marker) {
      const run = marker[1];
      if (!fence) {
        fence = { character: run[0], length: run.length, start: index };
      } else if (run[0] === fence.character && run.length >= fence.length && !line.slice(marker[0].length).trim()) {
        if (markNoteFences && lines[fence.start].trim() === "```") lines[fence.start] = "```study-note-fence";
        fence = null;
      }
      return;
    }
    if (fence || /^(?: {4}|\t)/.test(line)) return;
    lines[index] = line.replace(/^(\s{0,3}\d+)\.(?=\s)/, "$1\\.");
  });
  return converter.makeHtml(lines.join("\n"));
};

export function markdownImage(image: NoteImage) {
  const alt = image.name.replace(/\\/g, "\\\\").replace(/([\[\]])/g, "\\$1").replace(/[\r\n]/g, " ");
  return `![${alt}](${image.url})`;
}

export function withLegacyImages(content: string, images: NoteImage[]) {
  const missing = images.filter(image => !content.includes(image.url));
  return [content, ...missing.map(markdownImage)].filter(Boolean).join("\n\n");
}

export function safeMarkdownUrl(value: string, image = false) {
  if (/^[\u0000-\u0020]*[a-z][a-z0-9+.-]*:/i.test(value)) {
    return /^(https?:|mailto:)/i.test(value) && (!image || /^https?:/i.test(value));
  }
  return !/[\u0000-\u001f\u007f]/.test(value) && !value.startsWith("//") && !value.includes("\\");
}

// Markdown may contain raw HTML. Only keep the elements and attributes the editor supports.
export function safeMarkdownHtml(markdown: string, document: Document) {
  const template = document.createElement("template");
  template.innerHTML = renderMarkdown(markdown, true);
  const allowed = new Set(["P", "BR", "H1", "H2", "H3", "H4", "H5", "H6", "STRONG", "B", "EM", "I", "U", "DEL", "S", "CODE", "PRE", "BLOCKQUOTE", "UL", "OL", "LI", "A", "IMG", "HR", "TABLE", "THEAD", "TBODY", "TR", "TH", "TD"]);
  const blocked = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "SVG", "MATH", "FORM", "INPUT", "BUTTON", "TEMPLATE"]);
  for (const element of Array.from(template.content.querySelectorAll("*"))) {
    if (blocked.has(element.tagName)) { element.remove(); continue; }
    if (!allowed.has(element.tagName)) { element.replaceWith(...Array.from(element.childNodes)); continue; }
    const language = element.tagName === "CODE" ? element.className.match(/(?:^|\s)(language-[\w+-]+)(?=\s|$)/)?.[1] : undefined;
    for (const attribute of Array.from(element.attributes)) {
      const keep = (element.tagName === "IMG" && ["src", "alt", "title"].includes(attribute.name)) ||
        (element.tagName === "A" && ["href", "title"].includes(attribute.name)) ||
        (element.tagName === "CODE" && attribute.name === "class" && !!language) ||
        (element.tagName === "OL" && attribute.name === "start" && /^\d+$/.test(attribute.value));
      if (!keep) element.removeAttribute(attribute.name);
    }
    if (language) element.setAttribute("class", language);
    if (element.tagName === "IMG") {
      if (!safeMarkdownUrl(element.getAttribute("src") ?? "", true)) element.remove();
      else element.setAttribute("contenteditable", "false");
    }
    if (element.tagName === "A" && !safeMarkdownUrl(element.getAttribute("href") ?? "")) element.removeAttribute("href");
  }
  // Applying the same format via selection and Markdown should toggle off in one step.
  for (const node of template.content.querySelectorAll("strong, b, em, i, u")) {
    const selector = node.matches("strong,b") ? "strong,b" : node.matches("em,i") ? "em,i" : "u";
    if (node.parentElement?.closest(selector)) node.replaceWith(...Array.from(node.childNodes));
  }
  for (const code of template.content.querySelectorAll<HTMLElement>("pre > code.language-study-note-fence")) {
    code.removeAttribute("class");
    code.dataset.noteFence = "";
    formatNoteCode(code, (code.textContent ?? "").replace(/\n$/, ""));
  }
  return template.innerHTML;
}

// Only construct the three supported inline elements. Other tags, attributes
// and links in a note fence remain literal text.
function appendNoteInline(parent: DocumentFragment | HTMLElement, source: string, depth = 0) {
  if (depth >= 8) { parent.append(source); return; }
  const pattern = /<(strong|em|u)>(.+?)<\/\1>|(?<![\\*])(\*\*|\*)(?![\s*])(.+?)(?<![\s*])\3(?!\*)/g;
  let start = 0;
  for (const match of source.matchAll(pattern)) {
    const tag = match[1] ?? (match[3] === "**" ? "strong" : "em");
    const element = parent.ownerDocument.createElement(tag);
    appendNoteInline(element, match[2] ?? match[4], depth + 1);
    parent.append(source.slice(start, match.index), element);
    start = match.index + match[0].length;
  }
  parent.append(source.slice(start));
}

export function formatNoteCode(code: HTMLElement, source: string) {
  const doc = code.ownerDocument;
  const fragment = doc.createDocumentFragment();
  for (const [index, line] of source.split("\n").entries()) {
    if (index) fragment.append("\n");
    const bullet = line.match(/^([ \t]*)([-*+])([ \t]+)/);
    let start = 0;
    if (bullet) {
      const marker = doc.createElement("span");
      marker.dataset.bullet = bullet[2];
      marker.textContent = "•";
      fragment.append(bullet[1], marker, bullet[3]);
      start = bullet[0].length;
    }
    appendNoteInline(fragment, line.slice(start));
  }
  code.replaceChildren(fragment);
}

export function noteCodeSource(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? "";
  const el = node as HTMLElement;
  if (el.tagName === "BR") return "\n";
  const text = Array.from(node.childNodes).map(noteCodeSource).join("");
  if (el.tagName === "SPAN" && el.hasAttribute("data-bullet")) return text.replace("•", el.getAttribute("data-bullet")!);
  if (!text.trim()) return text;
  const formats = inlineFormats(el);
  if (formats.length === 1 && formats[0] === "strong" && !/[*<>\n]/.test(text)
      && !el.previousSibling?.textContent?.endsWith("*") && !el.nextSibling?.textContent?.startsWith("*")
      && !el.previousSibling?.nodeName.match(/^(B|STRONG)$/) && !el.nextSibling?.nodeName.match(/^(B|STRONG)$/)) {
    return "**" + text + "**";
  }
  return wrapFormats(text, formats);
}

/** Read visible editable lines without carrying bold/italic into Markdown syntax. */
function editorLineText(node: Node): string {
  if (node.nodeType === 3) return (node.textContent ?? "").replace(/\u00a0/g, " ");
  const element = node as HTMLElement;
  if (element.tagName === "BR") return "\n";
  if (element.classList?.contains("image-resize-handle")) return "";
  return Array.from(node.childNodes).map(child => {
    const text = editorLineText(child);
    return child.nodeType === 1 && /^(P|DIV)$/.test((child as HTMLElement).tagName) ? text + "\n" : text;
  }).join("");
}

export function editorFenceAt(nodes: Node[], start: number) {
  const lines: string[] = [];
  let opening: RegExpMatchArray | null = null;
  for (let end = start; end < nodes.length; end++) {
    const node = nodes[end] as HTMLElement;
    if (end > start && node.nodeType === 3 && /^[\t\r\n ]*$/.test(node.textContent ?? "") && /[\r\n]/.test(node.textContent ?? "")) continue;
    if (node.nodeType === 1 && (/^(PRE|UL|OL|TABLE)$/.test(node.tagName) || node.querySelector("img"))) return null;
    const plain = editorLineText(node);
    const formatLine: boolean = opening?.[0].trim() === "```" && !/^ {0,3}`{3,}[ \t]*$/.test(plain.trimEnd());
    const current: string[] = (formatLine ? noteCodeSource(node).replace(/\u00a0/g, " ") : plain).split("\n");
    // A placeholder BR is one empty editable line, not two code lines.
    if (current.length === 2 && current.every(line => !line)) current.pop();
    for (let index = 0; index < current.length; index++) {
      const line = current[index];
      if (!opening) {
        opening = line.match(/^ {0,3}(`{3,}|~{3,})([^`~]*)$/);
        if (!opening) return null;
        lines.push(line); continue;
      }
      const closing = line.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
      if (closing && closing[1][0] === opening[1][0] && closing[1].length >= opening[1].length) {
        if (current.slice(index + 1).some(value => value.trim())) return null;
        lines.push(line);
        return { end, markdown: lines.join("\n") };
      }
      lines.push(line);
    }
  }
  return null;
}

// Browsers use either tags or inline styles for the same editing commands.
// Only translate known styles, never copy a style attribute into the note.
function inlineFormats(el: HTMLElement) {
  const formats: ("strong" | "em" | "u")[] = [];
  const style = el.style;
  if (/^(STRONG|B)$/.test(el.tagName) || style?.fontWeight === "bold" || Number(style?.fontWeight) >= 600) formats.push("strong");
  if (/^(EM|I)$/.test(el.tagName) || style?.fontStyle === "italic") formats.push("em");
  if (el.tagName === "U" || style?.textDecorationLine?.includes("underline") || style?.textDecoration?.includes("underline")) formats.push("u");
  return formats;
}

function wrapFormats(text: string, formats: ReturnType<typeof inlineFormats>) {
  return formats.reduceRight((body, format) => `<${format}>${body}</${format}>`, text);
}

// Serialize browser editing markup without collapsing code indentation or empty paragraphs.
export function editorMarkdown(root: Node, interpretInline = true): string {
  const escapeText = (text: string) => text.replace(/\\/g, "\\\\").replace(interpretInline ? /([\[\]<>])/g : /([`*_[\]<>~])/g, "\\$1").replace(/\u00a0/g, " ");
  const children = (node: Node): string => Array.from(node.childNodes).map(child => serialize(child, node.childNodes.length > 1 || (node as HTMLElement).tagName === "SPAN")).join("");
  // Browsers can leave empty formatting at the caret (including around pasted
  // images). Empty/whitespace-only emphasis becomes literal Markdown markers;
  // surrounding whitespace must also stay outside the delimiters.
  const emphasis = (text: string, delimiter: string): string => {
    const content = text.trim();
    if (!content) return text;
    const leading = text.slice(0, text.length - text.trimStart().length);
    const trailing = text.slice(text.trimEnd().length);
    return `${leading}${delimiter}${content}${delimiter}${trailing}`;
  };
  const serialize = (node: Node, hasSiblings = false): string => {
    if (node.nodeType === 3) {
      const text = node.textContent ?? "";
      // HTML indentation between block elements is not a user-entered line break.
      if (/^[\t\r\n ]*$/.test(text) && /[\r\n]/.test(text)) return "";
      return escapeText(text);
    }
    if (node.nodeType !== 1) return "";
    const el = node as HTMLElement;
    if (el.hasAttribute("data-upload") || el.classList?.contains("image-resize-handle")) return "";
    const tag = el.tagName.toLowerCase();
    if (tag === "pre") {
      const code = el.querySelector("code");
      const text = code?.hasAttribute("data-note-fence") ? noteCodeSource(code) : (code ?? el).textContent ?? "";
      const language = code?.className.match(/language-([\w+-]+)/)?.[1] ?? "";
      const fence = "`".repeat(Math.max(3, ...Array.from(text.matchAll(/^ {0,3}(`+)[ \t]*$/gm), match => match[1].length + 1)));
      return `${fence}${language}\n${text}\n${fence}\n\n`;
    }
    if (tag === "img") return markdownImage({ url: el.getAttribute("src") ?? "", name: el.getAttribute("alt") ?? "画像" });
    if (tag === "br") return "\n";
    if (tag === "hr") return "\n---\n\n";
    if (tag === "code") {
      const text = el.textContent ?? "";
      const fence = "`".repeat(Math.max(1, ...Array.from(text.matchAll(/`+/g), match => match[0].length + 1)));
      const pad = text.startsWith("`") || text.endsWith("`") ? " " : "";
      return `${fence}${pad}${text}${pad}${fence}`;
    }
    if ((tag === "p" || tag === "div") && !el.querySelector("img") && /^ {0,3}(?:-[ \t]*){3,}$/.test(editorLineText(el).trimEnd())) return "---\n\n";
    const text = children(el);
    if (/^h[1-6]$/.test(tag)) return `${"#".repeat(Number(tag[1]))} ${text.trimEnd()}\n\n`;
    if (/^(strong|b|em|i|u|span)$/.test(tag)) {
      const formats = inlineFormats(el);
      if (!text.trim() || !formats.length) return text;
      // Adjacent or nested Markdown delimiters can join into a different run
      // of stars. Use unambiguous inline tags for mixed formatting instead.
      if (!hasSiblings && formats.length === 1 && formats[0] !== "u" && !/[*_<>\n]/.test(text)) {
        return emphasis(text, formats[0] === "strong" ? "**" : "*");
      }
      return wrapFormats(text, formats);
    }
    if (tag === "del" || tag === "s") return emphasis(text, "~~");
    if (tag === "a") {
      const href = el.getAttribute("href");
      return href && safeMarkdownUrl(href) ? `[${text}](<${href.replace(/>/g, "%3E")}>)` : text;
    }
    if (tag === "blockquote") return `${text.trimEnd().split("\n").map(line => `> ${line}`).join("\n")}\n\n`;
    if (tag === "ul" || tag === "ol") {
      const start = Number(el.getAttribute("start")) || 1;
      return Array.from(el.children).map((item, index) => {
        const itemText = children(item).replace(/\n+$/, "");
        const prefix = tag === "ol" ? `${start + index}. ` : "- ";
        return prefix + itemText.split("\n").join(`\n${" ".repeat(prefix.length)}`);
      }).join("\n") + "\n\n";
    }
    if (tag === "table") {
      const rows = Array.from(el.querySelectorAll("tr")).map(row => Array.from(row.children).map(cell => children(cell).trim().replace(/\|/g, "\\|").replace(/\n/g, "<br>")));
      if (!rows.length) return "";
      const row = (cells: string[]) => `| ${cells.join(" | ")} |`;
      return [row(rows[0]), row(rows[0].map(() => "---")), ...rows.slice(1).map(row)].join("\n") + "\n\n";
    }
    if (tag === "p" || tag === "div") return !text || text === "\n" ? "<p><br></p>\n\n" : `${text}\n\n`;
    return text;
  };
  const nodes = Array.from(root.childNodes);
  let markdown = "";
  for (let index = 0; index < nodes.length; index++) {
    const fence = editorFenceAt(nodes, index);
    if (fence) { markdown += fence.markdown + "\n\n"; index = fence.end; }
    else markdown += serialize(nodes[index], nodes.length > 1);
  }
  return markdown.replace(/\n{1,2}$/, "");
}
