"use client";

import { useEffect, useImperativeHandle, useRef, useState, type ClipboardEvent, type ReactNode, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { Menu, X } from "lucide-react";
import { markdownHeadings } from "@/lib/markdown-headings";
import { editorMarkdown, editorFenceAt, formatNoteCode, noteCodeSource, safeMarkdownHtml } from "@/lib/markdown";
import { separateEditorImages, editorImageSelected, protectEditorImageBoundary } from "@/lib/editor-images";
import { attachImageResizers } from "@/lib/image-resize";
import type { NoteImage } from "@/lib/notes";

export type MarkdownEditorHandle = { prepareSave: () => void };

type Props = {
  ref?: React.Ref<MarkdownEditorHandle>;
  titleControl?: ReactNode;
  value: string;
  imageWidths: Record<string, number>;
  onImageResize: (key: string, width: number) => void;
  onChange: (markdown: string) => void;
  uploadImage: (file: File) => Promise<NoteImage | null>;
};

export function MarkdownEditor({ ref, titleControl, value, imageWidths, onImageResize, onChange, uploadImage }: Props) {
  const preview = useRef<HTMLDivElement>(null);
  const selectedImage = useRef<HTMLImageElement | null>(null);
  const [pasting, setPasting] = useState(false);
  const pasteInFlight = useRef(false);
  const [tocOpen, setTocOpen] = useState(false);
  const tocButton = useRef<HTMLButtonElement>(null);
  const tocPanel = useRef<HTMLElement>(null);
  const jumpTarget = useRef<number | null>(null);
  const headings = markdownHeadings(value);
  const [renderVersion, setRenderVersion] = useState(0);
  const edited = useRef(false);

  useImperativeHandle(ref, () => ({
    prepareSave() {
      const root = preview.current;
      if (!root || pasting || (!edited.current && document.activeElement !== root)) return;
      const markdown = editorMarkdown(root);
      root.blur();
      // The draft may already contain exactly this Markdown. Still replace the
      // browser's temporary formatting with the same markup used on reload.
      flushSync(() => {
        if (markdown !== value) onChange(markdown);
        setRenderVersion(version => version + 1);
      });
    },
  }));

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
      if (document.activeElement !== preview.current || currentMarkdown !== value) {
        preview.current.innerHTML = safeMarkdownHtml(value, document);
        edited.current = false;
      }
      separateEditorImages(preview.current);
      const rendered = Array.from(preview.current.querySelectorAll<HTMLElement>("h1, h2"));
      for (const node of rendered) delete node.dataset.tocIndex;
      let start = 0;
      markdownHeadings(value).forEach((heading, index) => {
        const template = document.createElement("template");
        template.innerHTML = safeMarkdownHtml(heading.source, document);
        const tag = `h${heading.level}`;
        const html = template.content.querySelector(tag)?.innerHTML;
        const found = rendered.findIndex((node, i) => i >= start && node.matches(tag) && !node.closest("blockquote") && node.innerHTML === html);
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
  }, [value, imageWidths, onImageResize, renderVersion]);

  useEffect(() => {
    const root = preview.current;
    if (!root) return;
    function beforeInput(event: Event) {
      const input = event as InputEvent;
      if (input.isComposing || !/^delete.*(?:Backward|Forward)$/.test(input.inputType)) return;
      if (protectEditorImageBoundary(root!, window.getSelection(), input.inputType.endsWith("Backward"))) {
        event.preventDefault(); onChange(editorMarkdown(root!));
      }
    }
    root.addEventListener("beforeinput", beforeInput);
    return () => root.removeEventListener("beforeinput", beforeInput);
  }, [onChange]);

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
    edited.current = true;
    onChange(editorMarkdown(event.currentTarget));
  }

  function renderEditedBlock(block: HTMLElement) {
    const fragment = document.createDocumentFragment();
    fragment.append(block.cloneNode(true));
    const template = document.createElement("template");
    template.innerHTML = safeMarkdownHtml(editorMarkdown(fragment), document);
    return template.content;
  }

  function interpretEnter(event: React.KeyboardEvent<HTMLDivElement>) {
    const selectionNow = window.getSelection();
    if (selectedImage.current && !editorImageSelected(selectedImage.current, selectionNow)) {
      selectedImage.current = null;
      event.currentTarget.querySelectorAll("[data-image-selected]").forEach(node => node.removeAttribute("data-image-selected"));
    }
    const image = selectedImage.current;
    if (image && event.currentTarget.contains(image) && ["Backspace", "Delete", "Enter"].includes(event.key) && !event.nativeEvent.isComposing) {
      event.preventDefault(); event.stopPropagation();
      const frame = image.closest(".resizable-note-image") ?? image;
      let block: Element = frame;
      while (block.parentElement && block.parentElement !== event.currentTarget) block = block.parentElement;
      const paragraph = document.createElement("p"); paragraph.appendChild(document.createElement("br"));
      block.parentNode!.insertBefore(paragraph, block.nextSibling);
      if (event.key !== "Enter") frame.remove();
      selectedImage.current = null;
      event.currentTarget.querySelectorAll("[data-image-selected]").forEach(node => node.removeAttribute("data-image-selected"));
      const caret = document.createRange(); caret.setStart(paragraph, 0); caret.collapse(true);
      const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(caret);
      onChange(editorMarkdown(event.currentTarget));
      return;
    }

    if ((event.key === "Backspace" || event.key === "Delete") && !event.nativeEvent.isComposing
      && protectEditorImageBoundary(event.currentTarget, selectionNow, event.key === "Backspace")) {
      event.preventDefault(); onChange(editorMarkdown(event.currentTarget)); return;
    }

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
        const rendered = renderEditedBlock(block);
        last = rendered.lastChild;
        block.replaceWith(rendered);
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
      const note = pre.querySelector<HTMLElement>("code[data-note-fence]");
      if (note && !after.toString() && !before.toString().endsWith("\n")) {
        const source = noteCodeSource(note);
        const line = source.slice(source.lastIndexOf("\n") + 1);
        const bullet = line.match(/^[ \t]*[-*+][ \t]+/);
        const next = bullet && !line.slice(bullet[0].length).trim()
          ? source.slice(0, -line.length)
          : source + "\n" + (bullet?.[0] ?? "");
        formatNoteCode(note, next);
        range.selectNodeContents(note); range.collapse(false);
        selection.removeAllRanges(); selection.addRange(range);
      } else if (before.toString().endsWith("\n") && !after.toString()) {
        const code = pre.querySelector("code") ?? pre;
        if (note) formatNoteCode(note, noteCodeSource(note).replace(/\n$/, ""));
        else code.textContent = (code.textContent ?? "").replace(/\n$/, "");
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
    if (/^ {0,3}(`{3,}|~{3,})[ \t]*$/.test(text.trimEnd())) {
      const nodes: Node[] = Array.from(root.childNodes);
      const current = nodes.indexOf(block);
      for (let index = 0; index <= current; index++) {
        const fence = editorFenceAt(nodes, index);
        if (!fence || fence.end !== current) continue;
        event.preventDefault();
        const template = document.createElement("template");
        template.innerHTML = safeMarkdownHtml(fence.markdown, document);
        const next = document.createElement("p"); next.appendChild(document.createElement("br"));
        template.content.appendChild(next);
        const replace = document.createRange();
        replace.setStartBefore(nodes[index]); replace.setEndAfter(nodes[current]);
        replace.deleteContents(); replace.insertNode(template.content);
        const caret = document.createRange(); caret.setStart(next, 0); caret.collapse(true);
        selection.removeAllRanges(); selection.addRange(caret);
        onChange(editorMarkdown(root)); return;
      }
    }
    if (!/^(#{1,6} |---+$|[-*] )|\*.+\*/.test(text)) return;
    if (block.querySelector("img")) return;
    const remaining = range.cloneRange();
    remaining.selectNodeContents(block);
    remaining.setStart(range.startContainer, range.startOffset);
    if (remaining.toString()) return;
    // Wait for the closing fence before interpreting individual lines.
    for (let previous = block.previousElementSibling; previous; previous = previous.previousElementSibling) {
      if (previous.matches("pre,ul,ol,table")) break;
      if (/^ {0,3}(`{3,}|~{3,})/.test(previous.textContent ?? "")) return;
    }
    event.preventDefault();
    const rendered = renderEditedBlock(block);
    const next = document.createElement("p"); next.appendChild(document.createElement("br"));
    block.replaceWith(rendered, next);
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
    const marker = document.createElement("span"); marker.dataset.upload = "pending";
    marker.contentEditable = "false"; marker.textContent = "画像を貼り付け中…";
    const insertion = range?.cloneRange() ?? document.createRange();
    if (!range) { insertion.selectNodeContents(element); }
    insertion.collapse(false); insertion.insertNode(marker);
    pasteInFlight.current = true;
    setPasting(true);
    try {
      const images = await Promise.all(files.map(uploadImage));
      const inserted = images.filter((image): image is NoteImage => image !== null);
      if (!inserted.length || !element.contains(marker)) return;
      const fragment = document.createDocumentFragment();
      for (const image of inserted) {
        const node = document.createElement("img"); node.src = image.url; node.alt = image.name; node.contentEditable = "false";
        fragment.appendChild(node);
      }
      marker.replaceWith(fragment);
      separateEditorImages(element);
      const last = inserted.at(-1);
      const image = Array.from(element.querySelectorAll("img")).findLast(node => node.getAttribute("src") === last?.url);
      if (image) {
        const line = image.closest("p") ?? image;
        let next: Node | null = line.nextSibling;
        if (!next) { next = document.createElement("p"); next.appendChild(document.createElement("br")); line.parentNode!.appendChild(next); }
        const caret = document.createRange(); caret.setStart(next, 0); caret.collapse(true);
        selection?.removeAllRanges(); selection?.addRange(caret);
      }
      onChange(editorMarkdown(element));
    } finally {
      marker.remove();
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
        {headings.length ? <ol>{headings.map((heading, index) =>
          <li key={index} data-level={heading.level}>
            <button type="button" onClick={() => jump(index)}>
              <span className="sr-only">{heading.level === 1 ? "大見出し" : "小見出し"} </span>
              {heading.text}
            </button>
          </li>
        )}</ol> : <p>「# 見出し」や「## 小見出し」を追加すると、ここに表示されます。</p>}
      </nav>
    </div>}
    <div className="study-editor-panel" data-state="active">
      <div ref={preview} contentEditable={!pasting} suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="本文" aria-readonly={pasting}
        onClick={event => {
          const target = event.target as HTMLElement;
          if (target.closest(".image-resize-handle")) return;
          const image = target.closest("img") as HTMLImageElement | null;
          selectedImage.current = image;
          event.currentTarget.querySelectorAll("[data-image-selected]").forEach(node => node.removeAttribute("data-image-selected"));
          if (image) {
            image.setAttribute("data-image-selected", "true");
            event.currentTarget.focus({ preventScroll: true });
            const range = document.createRange(); range.selectNode(image.closest(".resizable-note-image") ?? image);
            const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(range);
          }
        }} onInput={editRendered} onKeyDown={interpretEnter} onPaste={onPaste}
        className="note-body markdown-body study-note-preview study-note-editable"/>
    </div>
    {pasting && <p role="status" className="study-editor-hint">画像を貼り付けています…</p>}
  </div>;
}
