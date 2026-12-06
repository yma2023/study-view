"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Save } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import StudyViewer from "@/features/pdf/study-viewer";
import { StudyNavigation, type StudyLayout, type StudyMenuOptions } from "./study-navigation";
import { CompactTimer } from "@/components/compact-timer";
import type { Note, NoteImage } from "@/lib/notes";
import { MarkdownEditor } from "@/components/markdown-editor";
import { withLegacyImages } from "@/lib/markdown";

const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
type Draft = { title: string; content: string; images: NoteImage[]; imageWidths: Record<string, number>; documentId: string | null };

export default function FocusPage() {
  const params = useSearchParams();
  const date = params.get("date") || keyOf(new Date());
  return <main className="study-page focus-bg"><FocusNote key={date} date={date} noteView={params.get("view") === "note"}/></main>;
}

function FocusNote({ date, noteView }: { date: string; noteView: boolean }) {
  const router = useRouter();
  const [layout, setLayout] = useState<StudyLayout>(noteView ? "note" : "split");
  useEffect(() => {
    if (noteView) { setLayout("note"); return; }
    try {
      const saved = localStorage.getItem("study-view:layout:v1");
      if (saved === "split" || saved === "pdf" || saved === "note") setLayout(saved);
    } catch {}
  }, [noteView]);
  const changeLayout = (next: StudyLayout) => {
    setLayout(next);
    try { localStorage.setItem("study-view:layout:v1", next); } catch {}
  };
  const [draft, setDraft] = useState<Draft>({ title: "", content: "", images: [], imageWidths: {}, documentId: null });
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(true);
  const [status, setStatus] = useState("読み込み中…");
  const [error, setError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [uploading, setUploading] = useState(0);
  const queue = useRef(Promise.resolve());
  const savedDraft = useRef("");
  const latestDraft = useRef(draft);
  latestDraft.current = draft;

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/notes?date=${date}`, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const data = await response.json() as { note: Note | null };
      const loaded = { title: data.note?.title ?? "", content: withLegacyImages(data.note?.content ?? "", data.note?.images ?? []), images: [], imageWidths: data.note?.imageWidths ?? {}, documentId: data.note?.documentId ?? null };
      savedDraft.current = JSON.stringify(loaded);
      setDraft(loaded);
      setEditing(!loaded.content);
      setReady(true);
      setStatus("自動保存");
    }).catch(() => { if (!controller.signal.aborted) setError("記録を読み込めませんでした。再読み込みしてください。"); });
    return () => controller.abort();
  }, [date]);

  const save = useCallback(() => {
    if (!ready || uploading) return Promise.resolve(false);
    const snapshot = JSON.stringify(latestDraft.current);
    setStatus("保存中…");
    const task = queue.current.then(async () => {
      const response = await fetch("/api/notes", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ date, ...JSON.parse(snapshot) }),
      });
      if (!response.ok) throw new Error();
      const saved = await response.json() as { local?: boolean };
      savedDraft.current = snapshot;
      setError("");
      setStatus(JSON.stringify(latestDraft.current) === snapshot ? (saved.local ? "端末に保存済み" : "保存済み") : "未保存");
      return true;
    }).catch(() => { setStatus("未保存"); setError("保存できませんでした。保存ボタンで再試行してください。"); return false; });
    queue.current = task.then(() => {});
    return task;
  }, [date, ready, uploading]);

  useEffect(() => {
    if (!ready || uploading || JSON.stringify(draft) === savedDraft.current) return;
    setStatus("未保存");
    const id = setTimeout(() => {
      if (JSON.stringify(latestDraft.current) !== savedDraft.current) void save();
    }, 3000);
    return () => clearTimeout(id);
  }, [draft, ready, save, uploading]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (!event.isComposing) void save();
      }
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (uploading || (ready && JSON.stringify(latestDraft.current) !== savedDraft.current)) event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [save, ready, uploading]);

  const selectDocument = useCallback((documentId: string | null) => {
    setDraft(current => current.documentId === documentId ? current : { ...current, documentId });
  }, []);

  const resizeImage = useCallback((key: string, width: number) => {
    setDraft(current => ({ ...current, imageWidths: { ...current.imageWidths, [key]: width } }));
  }, []);

  const uploadImage = async (file: File): Promise<NoteImage | null> => {
    setUploadError("");
    setUploading(count => count + 1);
    try {
      const form = new FormData(); form.append("image", file);
      const response = await fetch("/api/images", { method: "POST", body: form });
      const data = await response.json() as { image: NoteImage; error?: string };
      if (!response.ok) throw new Error(data.error);
      return data.image;
    } catch (cause) {
      setUploadError(cause instanceof Error ? cause.message : "画像を貼り付けられませんでした");
      return null;
    } finally { setUploading(count => count - 1); }
  };

  const backToCalendar = () => {
    if (uploading) return;
    if (ready && JSON.stringify(latestDraft.current) !== savedDraft.current) {
      void save().then(ok => { if (ok) router.push("/"); });
    } else router.push("/");
  };
  const renderMenu = (options: StudyMenuOptions = {}) =>
    <StudyNavigation layout={layout} onLayout={changeLayout} onBack={backToCalendar} {...options}/>;

  const titleControl = <><label htmlFor="note-title" className="sr-only">ノートのタイトル</label>
        <input id="note-title" value={draft.title} onChange={event => setDraft(current => ({ ...current, title: event.target.value }))}
          disabled={!ready} placeholder="無題のノート" className="study-note-title"/></>;

  return <>
    {layout === "note" && <header className="study-note-header">{renderMenu()}<span>学習ノート</span></header>}
    <div className="study-split" data-layout={layout}>
      <section className="study-pdf-panel" aria-label="学習用PDF">
        {ready ? <StudyViewer initialDocumentId={draft.documentId} onDocumentChange={selectDocument} renderMenu={renderMenu}/> : <><header className="study-note-header">{renderMenu()}</header><p className="p-6 text-sm" role="status">{error || "学習画面を読み込んでいます…"}</p></>}
      </section>
    <section className="study-note-panel" aria-label="学習ノート">
      <div className="note-card study-note-paper">
        <div className="study-note-controls">
          <time dateTime={date} className="study-note-date">{date.replaceAll("-", " / ")}</time>
          <CompactTimer/>
          <button type="button" disabled={!ready || uploading > 0 || status === "保存中…"}
            onClick={() => { void save(); }} className="study-note-save"
            title="ノートを保存">
            {status.endsWith("保存済み") ? <Check size={14}/> : <Save size={14}/>}
            <span role="status" aria-live="polite">{status === "保存中…" ? "保存中…" : status.endsWith("保存済み") ? status : "保存"}</span>
          </button>
        </div>
        {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
        {ready ? <MarkdownEditor titleControl={titleControl} value={draft.content} imageWidths={draft.imageWidths} onImageResize={resizeImage} editing={editing} onModeChange={setEditing} onChange={content => setDraft(current => ({ ...current, content, images: [] }))} uploadImage={uploadImage}/> : <>{titleControl}<div className="note-body py-6 text-sm text-[var(--muted-foreground)]">本文を読み込んでいます…</div></>}
        {uploading > 0 && <p role="status" className="mt-3 text-sm text-[var(--muted-foreground)]">画像を貼り付けています…</p>}
        {uploadError && <p role="alert" className="mt-3 text-sm text-red-600">{uploadError}</p>}
      </div>
    </section>
    </div>
  </>;
}
