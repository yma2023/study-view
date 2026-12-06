"use client";

import { useEffect, useRef, useState, type ClipboardEvent, type ReactNode } from "react";
import { Menu, X } from "lucide-react";
import { markdownHeadings } from "@/lib/markdown-headings";
import { Tabs as TabsPrimitive } from "radix-ui";
import { markdownImage, safeMarkdownHtml } from "@/lib/markdown";
import { attachImageResizers } from "@/lib/image-resize";
import type { NoteImage } from "@/lib/notes";

type Props = {
  titleControl?: ReactNode;
  value: string;
  editing: boolean;
  imageWidths: Record<string, number>;
  onImageResize: (key: string, width: number) => void;
  onModeChange: (editing: boolean) => void;
  onChange: (markdown: string) => void;
  uploadImage: (file: File) => Promise<NoteImage | null>;
};

export function MarkdownEditor({ titleControl, value, editing, imageWidths, onImageResize, onModeChange, onChange, uploadImage }: Props) {
  const preview = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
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
    if (editing) onModeChange(false);
    else scrollToHeading();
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
    if (!editing && preview.current) {
      const active = document.activeElement as HTMLElement | null;
      const focused = active && preview.current.contains(active) ? { key: active.dataset.resizeKey, edge: active.dataset.resizeEdge } : null;
      preview.current.innerHTML = safeMarkdownHtml(value, document);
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
  }, [editing, value, imageWidths, onImageResize]);

  const onPaste = async (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(event.clipboardData.items)
      .filter(item => item.kind === "file" && item.type.startsWith("image/"))
      .map(item => item.getAsFile()).filter((file): file is File => !!file);
    // Ordinary text is pasted verbatim, including Markdown syntax.
    if (!files.length) return;
    event.preventDefault();
    if (pasteInFlight.current) return;
    const element = event.currentTarget;
    const start = element.selectionStart, end = element.selectionEnd;
    const original = element.value;
    pasteInFlight.current = true;
    setPasting(true);
    try {
      const images = await Promise.all(files.map(uploadImage));
      const inserted = images.filter((image): image is NoteImage => image !== null).map(markdownImage);
      if (!inserted.length) return;
      // Retain selected text if any image fails, so a failed paste cannot erase it.
      if (images.some(image => image === null)) inserted.unshift(original.slice(start, end));
      const replacement = inserted.filter(Boolean).join("\n\n");
      onChange(original.slice(0, start) + replacement + original.slice(end));
      requestAnimationFrame(() => {
        input.current?.focus();
        input.current?.setSelectionRange(start + replacement.length, start + replacement.length);
      });
    } finally {
      pasteInFlight.current = false;
      setPasting(false);
    }
  };

  return <TabsPrimitive.Root className="markdown-editor study-editor" data-editing={editing} value={editing ? "edit" : "preview"} onValueChange={mode => onModeChange(mode === "edit")}>
    <div className="study-editor-toolbar study-editor-heading">
      <button ref={tocButton} type="button" className="study-toc-toggle" aria-label="Markdownの目次" aria-expanded={tocOpen} aria-controls="markdown-toc" onClick={() => setTocOpen(open => !open)}><Menu size={20}/></button>
      {titleControl}
      <TabsPrimitive.List className="study-editor-tabs" aria-label="ノートの表示モード">
        <TabsPrimitive.Trigger value="edit" disabled={pasting}>編集</TabsPrimitive.Trigger>
        <TabsPrimitive.Trigger value="preview" disabled={pasting}>表示</TabsPrimitive.Trigger>
      </TabsPrimitive.List>
    </div>
    {tocOpen && <div className="study-toc-overlay" onKeyDown={event => { if (event.key === "Escape") { setTocOpen(false); tocButton.current?.focus(); } }}>
      <button type="button" className="study-toc-backdrop" aria-label="目次を閉じる" onClick={() => { setTocOpen(false); tocButton.current?.focus(); }}/>
      <nav ref={tocPanel} id="markdown-toc" className="study-toc-panel" aria-label="Markdownの目次">
        <div className="study-toc-heading"><strong>目次</strong><button type="button" aria-label="目次を閉じる" onClick={() => { setTocOpen(false); tocButton.current?.focus(); }}><X size={18}/></button></div>
        {headings.length ? <ol>{headings.map((heading, index) => <li key={index}><button type="button" onClick={() => jump(index)}>{heading.text}</button></li>)}</ol> : <p>「# 見出し」を追加すると、ここに表示されます。</p>}
      </nav>
    </div>}
    <TabsPrimitive.Content value="edit" forceMount hidden={!editing} className="study-editor-panel">
      <textarea ref={input} id="note-content" aria-label="本文" value={value}
        readOnly={pasting} aria-busy={pasting} spellCheck={false}
        placeholder="学んだことを書き留める…（**文字**で太字）"
        className="note-body study-note-source"
        onChange={event => onChange(event.target.value)} onPaste={onPaste}/>
    </TabsPrimitive.Content>
    <TabsPrimitive.Content value="preview" forceMount hidden={editing} className="study-editor-panel">
      <div ref={preview} role="region" aria-label="本文のMarkdown表示"
        className="note-body markdown-body study-note-preview"/>
    </TabsPrimitive.Content>
    {pasting && <p role="status" className="study-editor-hint">画像を貼り付けています…</p>}
  </TabsPrimitive.Root>;
}
