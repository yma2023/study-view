"use client";

import { useEffect, useRef, useState, type ClipboardEvent } from "react";
import { markdownImage, safeMarkdownHtml } from "@/lib/markdown";
import { attachImageResizers } from "@/lib/image-resize";
import type { NoteImage } from "@/lib/notes";

type Props = {
  value: string;
  editing: boolean;
  imageWidths: Record<string, number>;
  onImageResize: (key: string, width: number) => void;
  onEdit: () => void;
  onChange: (markdown: string) => void;
  uploadImage: (file: File) => Promise<NoteImage | null>;
};

export function MarkdownEditor({ value, editing, imageWidths, onImageResize, onEdit, onChange, uploadImage }: Props) {
  const preview = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [pasting, setPasting] = useState(false);
  const pasteInFlight = useRef(false);

  useEffect(() => {
    if (!editing && preview.current) {
      const active = document.activeElement as HTMLElement | null;
      const focused = active && preview.current.contains(active) ? { key: active.dataset.resizeKey, edge: active.dataset.resizeEdge } : null;
      preview.current.innerHTML = safeMarkdownHtml(value, document);
      const cleanup = attachImageResizers(preview.current, imageWidths, onImageResize);
      if (focused?.key) {
        Array.from(preview.current.querySelectorAll<HTMLButtonElement>(".image-resize-handle"))
          .find(handle => handle.dataset.resizeKey === focused.key && handle.dataset.resizeEdge === focused.edge)
          ?.focus({ preventScroll: true });
      }
      return cleanup;
    }
  }, [editing, value, imageWidths, onImageResize]);

  useEffect(() => {
    if (editing && input.current) {
      input.current.focus({ preventScroll: true });
      input.current.setSelectionRange(input.current.value.length, input.current.value.length);
    }
  }, [editing]);

  useEffect(() => {
    if (!editing || !input.current) return;
    const element = input.current;
    const resize = () => {
      if (!element.clientWidth) return;
      element.style.height = "auto";
      element.style.height = `${element.scrollHeight}px`;
    };
    resize();
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width === element.clientWidth) return;
      width = element.clientWidth;
      resize();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [editing, value]);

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

  return <div className="markdown-editor study-editor">
    <div className="study-editor-toolbar">
      <span className="study-editor-mode">{editing ? "編集中" : "Markdown"}</span>
      <span className="study-editor-shortcut">{editing ? "Ctrl / ⌘S で整形" : "本文をクリックして編集"}</span>
      {!editing && <button type="button" onClick={onEdit} className="study-edit-button">編集</button>}
    </div>
    {editing ? <textarea ref={input} id="note-content" aria-label="本文" value={value}
      readOnly={pasting} aria-busy={pasting} spellCheck={false}
      placeholder="学んだことを書き留める…"
      className="note-body study-note-source"
      onChange={event => onChange(event.target.value)} onPaste={onPaste}/>
      : <div ref={preview} id="note-content" role="region" tabIndex={0}
        aria-label="本文のMarkdown表示。クリックまたはフォーカスすると編集できます"
        className="note-body markdown-body study-note-preview"
        onFocus={event => { if (event.target === event.currentTarget) onEdit(); }}
        onPointerDown={event => {
          if ((event.target as HTMLElement).closest("a,button,.resizable-note-image")) event.preventDefault();
        }}
        onClick={event => {
          if (!(event.target as HTMLElement).closest("a,button,.resizable-note-image")) onEdit();
        }}/>}
    <p className="study-editor-hint">{pasting ? "画像を貼り付けています…" : editing ? "Markdown対応 · 画像は Ctrl / ⌘V で貼り付け" : "画像の端をドラッグしてサイズを調整"}</p>
  </div>;
}
