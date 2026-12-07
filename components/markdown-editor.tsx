"use client";

import { useEffect, useRef, useState, type ClipboardEvent, type ReactNode, type FormEvent } from "react";
import { Menu, X } from "lucide-react";
import { markdownHeadings } from "@/lib/markdown-headings";
import { editorMarkdown, markdownImage, safeMarkdownHtml } from "@/lib/markdown";
import { attachImageResizers } from "@/lib/image-resize";
import type { NoteImage } from "@/lib/notes";

type Props = {
  titleControl?: ReactNode;
  value: string;
  imageWidths: Record<string, number>;
  onImageResize: (key: string, width: number) => void;
  onChange: (markdown: string) => void;
  uploadImage: (file: File) => Promise<NoteImage | null>;
};

export function MarkdownEditor({ titleControl, value, imageWidths, onImageResize, onChange, uploadImage }: Props) {
  const preview = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLDivElement>(null);
  const [pasting, setPasting] = useState(false);
  const pasteInFlight = useRef(false);
  const [tocOpen, setTocOpen] = useState(false);
  const tocButton = useRef<HTMLButtonElement>(null);
  const tocPanel = useRef<HTMLElement>(null);
  const jumpTarget = useRef<number | null>(null);
  const headings = markdownHeadings(value);

  useEffect(() => {
    if (tocOpen) tocPanel.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [tocOpen]);

  function jump(index: number) {
    jumpTarget.current = index;
    setTocOpen(false);
    scrollToHeading();
  }
  function scrollToHeading() {
    if (jumpTarget.current === null || !preview.current) return;
    const target = preview.current.querySelector<HTMLElement>(`[data-toc-index="${jumpTarget.current}"]`);
    const panel = preview.current.parentElement;
    jumpTarget.current = null;
    if (target && panel) {
      panel.scrollTop += target.getBoundingClientRect().top - panel.getBoundingClientRect().top - 12;
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
  }

  useEffect(() => {
    if (preview.current) {
      const active = document.activeElement as HTMLElement | null;
      const focused = active && preview.current.contains(active) ? { key: active.dataset.resizeKey, edge: active.dataset.resizeEdge } : null;
      const currentMarkdown = editorMarkdown(preview.current);
      if (document.activeElement !== preview.current || currentMarkdown !== value) preview.current.innerHTML = safeMarkdownHtml(value, document);
      const rendered = Array.from(preview.current.querySelectorAll("h1"));
      let start = 0;
      markdownHeadings(value).forEach((heading, index) => {
        const template = document.createElement("template");
        template.innerHTML = safeMarkdownHtml(heading.source, document);
        const html = template.content.querySelector("h1")?.innerHTML;
        const found = rendered.findIndex((node, i) => i >= start && node.innerHTML === html);
        if (found >= 0) { rendered[found].dataset.tocIndex = String(index); start = found + 1; }
      });
      scrollToHeading();
      const cleanup = attachImageResizers(preview.current, imageWidths, onImageResize);
      if (focused?.key) {
        Array.from(preview.current.querySelectorAll<HTMLButtonElement>(".image-resize-handle"))
          .find(handle => handle.dataset.resizeKey === focused.key && handle.dataset.resizeEdge === focused.edge)
          ?.focus({ preventScroll: true });
      }
      return cleanup;
    }
  }, [value, imageWidths, onImageResize]);

  function insertBlankParagraph() {
    const root = preview.current;
    if (!root) return;
    const selection = window.getSelection();
    let block: Node | null = selection?.anchorNode ?? null;
    if (!block || !root.contains(block) || block === root) block = root.lastChild;
    while (block?.parentNode && block.parentNode !== root) block = block.parentNode;
    const paragraph = document.createElement("p");
    paragraph.appendChild(document.createElement("br"));
    root.insertBefore(paragraph, block?.nextSibling ?? null);
    root.focus({ preventScroll: true });
    const caret = document.createRange(); caret.setStart(paragraph, 0); caret.collapse(true);
    selection?.removeAllRanges(); selection?.addRange(caret);
    onChange(editorMarkdown(root));
    paragraph.scrollIntoView({ block: "nearest" });
  }

  function editRendered(event: FormEvent<HTMLDivElement>) {
    if ((event.nativeEvent as InputEvent).isComposing) return;
    onChange(editorMarkdown(event.currentTarget));
  }

  function interpretEnter(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Backspace" && !event.nativeEvent.isComposing) {
      const root = event.currentTarget;
      const selection = window.getSelection();
      if (selection?.isCollapsed && selection.rangeCount) {
        const range = selection.getRangeAt(0);
        const anchor = range.startContainer.nodeType === 1 ? range.startContainer as HTMLElement : range.startContainer.parentElement;
        const item = anchor?.closest("li");
        if (item && root.contains(item)) {
          const before = range.cloneRange(); before.selectNodeContents(item); before.setEnd(range.startContainer, range.startOffset);
          if (!before.toString() && !before.cloneContents().querySelector("img,br")) {
            event.preventDefault();
            const list = item.parentElement!;
            const tail = list.cloneNode(false) as HTMLElement;
            while (item.nextSibling) tail.appendChild(item.nextSibling);
            const paragraph = document.createElement("p");
            while (item.firstChild) paragraph.appendChild(item.firstChild);
            if (!paragraph.childNodes.length) paragraph.appendChild(document.createElement("br"));
            list.parentNode!.insertBefore(paragraph, list.nextSibling);
            if (tail.childNodes.length) paragraph.parentNode!.insertBefore(tail, paragraph.nextSibling);
            item.remove();
            if (!list.children.length) list.remove();
            range.setStart(paragraph, 0); range.collapse(true);
            selection.removeAllRanges(); selection.addRange(range);
            onChange(editorMarkdown(root));
            return;
          }
        }
      }
    }
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    const root = event.currentTarget;
    const selection = window.getSelection();
    if (!selection?.rangeCount) return;
    if (!selection.isCollapsed) {
      event.preventDefault();
      const selected = selection.getRangeAt(0);
      let last: Node | null = null;
      for (const block of Array.from(root.children) as HTMLElement[]) {
        if (!selected.intersectsNode(block) || block.matches("pre,ul,ol,table") || block.querySelector("img")) continue;
        const text = block.innerText;
        const template = document.createElement("template");
        template.innerHTML = safeMarkdownHtml(text, document);
        last = template.content.lastChild;
        block.replaceWith(template.content);
      }
      if (last) {
        const caret = document.createRange(); caret.selectNodeContents(last); caret.collapse(false);
        selection.removeAllRanges(); selection.addRange(caret);
        onChange(editorMarkdown(root));
      }
      return;
    }
    const range = selection.getRangeAt(0);
    const anchor = range.startContainer.nodeType === 1 ? range.startContainer as HTMLElement : range.startContainer.parentElement;
    const pre = anchor?.closest("pre");
    if (pre && root.contains(pre)) {
      event.preventDefault();
      const before = range.cloneRange(); before.selectNodeContents(pre); before.setEnd(range.startContainer, range.startOffset);
      const after = range.cloneRange(); after.selectNodeContents(pre); after.setStart(range.startContainer, range.startOffset);
      if (before.toString().endsWith("\n") && !after.toString()) {
        const code = pre.querySelector("code") ?? pre;
        code.textContent = (code.textContent ?? "").replace(/\n$/, "");
        const next = document.createElement("p"); next.appendChild(document.createElement("br"));
        pre.parentNode!.insertBefore(next, pre.nextSibling);
        range.setStart(next, 0); range.collapse(true);
        selection.removeAllRanges(); selection.addRange(range);
        next.scrollIntoView({ block: "nearest" });
      } else {
        const newline = document.createTextNode("\n");
        range.insertNode(newline); range.setStartAfter(newline); range.collapse(true);
        selection.removeAllRanges(); selection.addRange(range);
      }
      onChange(editorMarkdown(root));
      return;
    }
    const item = anchor?.closest("li");
    if (item && root.contains(item) && !item.textContent?.trim() && !item.querySelector("img,ul,ol")) {
      event.preventDefault();
      const list = item.parentElement!;
      const next = document.createElement("p"); next.appendChild(document.createElement("br"));
      // Split at the empty item, preserving any following items.
      const tail = list.cloneNode(false) as HTMLElement;
      while (item.nextSibling) tail.appendChild(item.nextSibling);
      list.parentNode!.insertBefore(next, list.nextSibling);
      if (tail.childNodes.length) next.parentNode!.insertBefore(tail, next.nextSibling);
      item.remove();
      if (!list.children.length) list.remove();
      const caret = document.createRange(); caret.setStart(next, 0); caret.collapse(true);
      selection.removeAllRanges(); selection.addRange(caret);
      onChange(editorMarkdown(root));
      next.scrollIntoView({ block: "nearest" });
      return;
    }
    let block = range.startContainer.nodeType === 1 ? range.startContainer as HTMLElement : range.startContainer.parentElement;
    while (block && block.parentElement !== root) block = block.parentElement;
    if (block === root && range.startContainer.nodeType === 3) {
      const node = range.startContainer;
      block = document.createElement("p");
      root.insertBefore(block, node);
      block.appendChild(node);
    }
    if (!block || block === root || block.matches("pre,ul,ol,table")) return;
    const text = block.innerText;
    if (!/^(#{1,6} |---+$|[-*] )|\*\*.+\*\*/.test(text)) return;
    event.preventDefault();
    const template = document.createElement("template");
    template.innerHTML = safeMarkdownHtml(text, document);
    const next = document.createElement("p"); next.appendChild(document.createElement("br"));
    block.replaceWith(template.content, next);
    const caret = document.createRange(); caret.setStart(next, 0); caret.collapse(true);
    selection.removeAllRanges(); selection.addRange(caret);
    onChange(editorMarkdown(root));
    next.scrollIntoView({ block: "nearest" });
  }

  const onPaste = async (event: ClipboardEvent<HTMLDivElement>) => {
    const files = Array.from(event.clipboardData.items)
      .filter(item => item.kind === "file" && item.type.startsWith("image/"))
      .map(item => item.getAsFile()).filter((file): file is File => !!file);
    // Ordinary text is pasted verbatim, including Markdown syntax.
    if (!files.length) return;
    event.preventDefault();
    if (pasteInFlight.current) return;
    const element = event.currentTarget;
    const selection = window.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    const start = range?.startOffset ?? element.childNodes.length, end = range?.endOffset ?? start;
    const original = editorMarkdown(element);
    pasteInFlight.current = true;
    setPasting(true);
    try {
      const images = await Promise.all(files.map(uploadImage));
      const inserted = images.filter((image): image is NoteImage => image !== null).map(markdownImage);
      if (!inserted.length) return;
      // Retain selected text if any image fails, so a failed paste cannot erase it.
      if (images.some(image => image === null)) inserted.unshift(original.slice(start, end));
      const replacement = inserted.filter(Boolean).join("\n\n");
      const text = original.slice(0, start) + replacement + original.slice(end);
      onChange(text);
      if (input.current) input.current.innerHTML = safeMarkdownHtml(text, document);
    } finally {
      pasteInFlight.current = false;
      setPasting(false);
    }
  };

  return <div className="markdown-editor study-editor">
    <div className="study-editor-toolbar study-editor-heading">
      <button ref={tocButton} type="button" className="study-toc-toggle" aria-label="Markdownの目次" aria-expanded={tocOpen} aria-controls="markdown-toc" onClick={() => setTocOpen(open => !open)}><Menu size={20}/></button>
      {titleControl}
      <button type="button" className="study-note-save" disabled={pasting} onMouseDown={event => event.preventDefault()} onClick={insertBlankParagraph}>空行を挿入</button>
    </div>
    {tocOpen && <div className="study-toc-overlay" onKeyDown={event => { if (event.key === "Escape") { setTocOpen(false); tocButton.current?.focus(); } }}>
      <button type="button" className="study-toc-backdrop" aria-label="目次を閉じる" onClick={() => { setTocOpen(false); tocButton.current?.focus(); }}/>
      <nav ref={tocPanel} id="markdown-toc" className="study-toc-panel" aria-label="Markdownの目次">
        <div className="study-toc-heading"><strong>目次</strong><button type="button" aria-label="目次を閉じる" onClick={() => { setTocOpen(false); tocButton.current?.focus(); }}><X size={18}/></button></div>
        {headings.length ? <ol>{headings.map((heading, index) => <li key={index}><button type="button" onClick={() => jump(index)}>{heading.text}</button></li>)}</ol> : <p>「# 見出し」を追加すると、ここに表示されます。</p>}
      </nav>
    </div>}
    <div className="study-editor-panel" data-state="active">
      <div ref={preview} contentEditable={!pasting} suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="本文" aria-readonly={pasting}
        onInput={editRendered} onKeyDown={interpretEnter} onPaste={onPaste}
        className="note-body markdown-body study-note-preview study-note-editable"/>
    </div>
    {pasting && <p role="status" className="study-editor-hint">画像を貼り付けています…</p>}
  </div>;
}
