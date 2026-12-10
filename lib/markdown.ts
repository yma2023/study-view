import showdown from "@/vendor/showdown";
import type { NoteImage } from "@/lib/notes";

const converter = new showdown.Converter({
  tables: true, strikethrough: true, ghCodeBlocks: true,
  simpleLineBreaks: true, noHeaderId: true, literalMidWordUnderscores: true, requireSpaceBeforeHeadingText: true,
});

export const renderMarkdown = (markdown: string) => {
  let fence: { character: string; length: number } | null = null;
  const literalNumbers = markdown.split("\n").map(line => {
    const marker = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (marker) {
      const run = marker[1];
      if (!fence) fence = { character: run[0], length: run.length };
      else if (run[0] === fence.character && run.length >= fence.length && !line.slice(marker[0].length).trim()) fence = null;
      return line;
    }
    if (fence || /^(?: {4}|\t)/.test(line)) return line;
    return line.replace(/^(\s{0,3}\d+)\.(?=\s)/, "$1\\.");
  }).join("\n");
  return converter.makeHtml(literalNumbers);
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
  template.innerHTML = renderMarkdown(markdown);
  const allowed = new Set(["P", "BR", "H1", "H2", "H3", "H4", "H5", "H6", "STRONG", "B", "EM", "I", "DEL", "S", "CODE", "PRE", "BLOCKQUOTE", "UL", "OL", "LI", "A", "IMG", "HR", "TABLE", "THEAD", "TBODY", "TR", "TH", "TD"]);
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
  return template.innerHTML;
}

// Serialize browser editing markup without collapsing code indentation or empty paragraphs.
export function editorMarkdown(root: Node): string {
  const escapeText = (text: string) => text.replace(/\\/g, "\\\\").replace(/([`*_[\]<>~])/g, "\\$1").replace(/\u00a0/g, " ");
  const children = (node: Node): string => Array.from(node.childNodes).map(child => serialize(child)).join("");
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
  const serialize = (node: Node): string => {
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
      const text = (code ?? el).textContent ?? "";
      const language = code?.className.match(/language-([\w+-]+)/)?.[1] ?? "";
      const fence = "`".repeat(Math.max(3, ...Array.from(text.matchAll(/`+/g), match => match[0].length + 1)));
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
    const text = children(el);
    if (/^h[1-6]$/.test(tag)) return `${"#".repeat(Number(tag[1]))} ${text.trimEnd()}\n\n`;
    if (tag === "strong" || tag === "b") return emphasis(text, "**");
    if (tag === "em" || tag === "i") return emphasis(text, "*");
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
  return children(root).replace(/\n{1,2}$/, "");
}
