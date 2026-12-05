"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Bookmark, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, FilePlus2, LoaderCircle, Minus, Pencil, Plus, Trash2 } from "lucide-react";
import type { StudyMenuOptions } from "@/features/study/study-navigation";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import PdfViewer, { type PdfViewerHandle } from "./pdf-viewer";
import { clampPage, type PagePosition } from "@/lib/pdf-position";
import { adjacentPdfPage, type PdfDisplayMode } from "@/lib/pdf-layout";
import { initialReadingState, readReadingState, saveReadingState } from "@/lib/pdf-reading-state";
import { uploadPdf } from "@/lib/pdf-upload";
import { bookmarkLabel, type ChapterBookmark } from "@/lib/bookmarks";

type PdfDoc = { id: string; name: string; size: number; createdAt: string; markCount: number };
type Mark = { id: string; page: number; x: number; y: number; count: number; createdAt: string; updatedAt: string };
const grades = [1, 2, 3, 4, 5] as const;
const xLabel = (count: number) => "X".repeat(count);

export default function StudyViewer({ initialDocumentId, onDocumentChange, renderMenu }: {
  renderMenu: (options: StudyMenuOptions) => ReactNode;
  initialDocumentId: string | null;
  onDocumentChange: (id: string | null) => void;
}) {
  const preferredDocument = useRef(initialDocumentId);
  const [documentsLoaded, setDocumentsLoaded] = useState(false);
  const [docs, setDocs] = useState<PdfDoc[]>([]), [activeId, setActiveId] = useState<string | null>(null), [marks, setMarks] = useState<Mark[]>([]);
  const [deletingMarks, setDeletingMarks] = useState<string[]>([]);
  const [pageCount, setPageCount] = useState(0), [selectedMark, setSelectedMark] = useState<string | null>(null);
  const [page, setPage] = useState(1), [pageInput, setPageInput] = useState("1"), [filter, setFilter] = useState<number | null | "bookmarks">(null), [zoom, setZoom] = useState(100);
  const [bookmarks, setBookmarks] = useState<ChapterBookmark[]>([]);
  const [selectedBookmark, setSelectedBookmark] = useState<string | null>(null);
  const [bookmarkDraft, setBookmarkDraft] = useState<(PagePosition & { id?: string; label: string }) | null>(null);
  const [savingBookmark, setSavingBookmark] = useState(false), [bookmarkError, setBookmarkError] = useState("");
  const [uploading, setUploading] = useState(false), [uploadProgress, setUploadProgress] = useState(0), [sidebarOpen, setSidebarOpen] = useState(true);
  const [spread, setSpread] = useState(false);
  const [resumePosition, setResumePosition] = useState(() => initialReadingState().position);
  const [displayMode, setDisplayMode] = useState<PdfDisplayMode>("auto");
  const [status, setStatus] = useState("PDFを読み込んで学習を始めましょう");
  const [uploadError, setUploadError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null), viewerRef = useRef<PdfViewerHandle>(null);
  const resultListRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!sidebarOpen || bookmarkDraft) return;
    resultListRef.current?.querySelector('[aria-current="location"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selectedBookmark, selectedMark, filter, sidebarOpen, bookmarkDraft]);
  const activeIdRef = useRef(activeId);
  useEffect(() => { activeIdRef.current = activeId; }, [activeId]);
  const [stateDocumentId, setStateDocumentId] = useState(activeId);
  if (stateDocumentId !== activeId) {
    setStateDocumentId(activeId);
    setDeletingMarks([]); setMarks([]); setPageCount(0); setSelectedMark(null); setSpread(false);
    const saved = activeId ? readReadingState(activeId) : initialReadingState();
    setResumePosition(saved.position); setZoom(saved.zoom); setDisplayMode(saved.displayMode);
    setPage(saved.position.page); setPageInput(String(saved.position.page)); setFilter(saved.filter); setSidebarOpen(saved.sidebarOpen);
    setBookmarks([]); setSelectedBookmark(null); setBookmarkDraft(null); setSavingBookmark(false); setBookmarkError("");
  }
  useEffect(() => {
    if (activeId) saveReadingState(activeId, { zoom, displayMode, sidebarOpen, filter });
  }, [activeId, zoom, displayMode, sidebarOpen, filter]);

  const activeDoc = docs.find((doc) => doc.id === activeId) ?? null;
  const filteredMarks = useMemo(() => marks.filter((m) => filter === null || m.count === filter).sort((a,b) => a.page-b.page || a.y-b.y), [marks, filter]);
  const sortedBookmarks = useMemo(() => [...bookmarks].sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x), [bookmarks]);

  const refreshDocuments = useCallback(async () => {
    const response = await fetch("/api/documents");
    if (!response.ok) throw new Error("PDF一覧を読み込めませんでした");
    const data = await response.json() as { documents: PdfDoc[] };
    setDocs(data.documents);
    setActiveId((current) => current && data.documents.some((doc) => doc.id === current) ? current : data.documents.find(doc => doc.id === preferredDocument.current)?.id ?? data.documents[0]?.id ?? null);
    setDocumentsLoaded(true);
  }, []);
  useEffect(() => {
    if (documentsLoaded) onDocumentChange(activeId);
  }, [documentsLoaded, activeId, onDocumentChange]);

  useEffect(() => {
    Promise.resolve().then(refreshDocuments).catch((error) => setStatus(error.message));
  }, [refreshDocuments]);
  useEffect(() => {
    const lifecycle = new AbortController();
    if (!activeId) return;
    void (async () => {
      try {
        const response = await fetch(`/api/documents/${activeId}/marks`, { signal: lifecycle.signal });
        if (!response.ok) throw new Error("マークを読み込めませんでした");
        const data = await response.json() as { marks: Mark[] };
        if (!lifecycle.signal.aborted) setMarks((current) => [
          ...data.marks.filter((saved) => !current.some((mark) => mark.id === saved.id)), ...current,
        ]);
      } catch {
        if (!lifecycle.signal.aborted) setStatus("マークを読み込めませんでした");
      }
    })();
    return () => lifecycle.abort();
  }, [activeId]);

  useEffect(() => {
    if (!activeId) return;
    const lifecycle = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/documents/${activeId}/bookmarks`, { signal: lifecycle.signal });
        if (!response.ok) throw new Error("しおりを読み込めませんでした");
        const data = await response.json() as { bookmarks: ChapterBookmark[] };
        if (!lifecycle.signal.aborted) setBookmarks((current) => [
          ...data.bookmarks.filter((saved) => !current.some((item) => item.id === saved.id)), ...current,
        ]);
      } catch {
        if (!lifecycle.signal.aborted) setBookmarkError("しおりを読み込めませんでした。画面を再読み込みしてください。");
      }
    })();
    return () => lifecycle.abort();
  }, [activeId]);

  useEffect(() => {
    const context = (document as Document & { modelContext?: { registerTool: (tool: unknown, options?: unknown) => void } }).modelContext;
    if (!context?.registerTool) return;
    const lifecycle = new AbortController();
    try { context.registerTool({ name: "show_mistakes_by_count", title: "間違い回数で絞り込む", description: "現在の教材を、指定したXの数だけに絞り込みます。", inputSchema: { type:"object", properties:{ count:{ type:"integer", minimum:1, maximum:5 } }, required:["count"], additionalProperties:false }, annotations:{ readOnlyHint:true, untrustedContentHint:false }, execute(input: unknown) { const count=Number((input as {count?:number}).count); if(!Number.isInteger(count)||count<1||count>5) throw new Error("countは1〜5で指定してください"); setFilter(count); setSidebarOpen(true); return {count,matches:marks.filter((m)=>m.count===count).length}; } }, {signal:lifecycle.signal}); } catch {}
    return () => lifecycle.abort();
  }, [marks]);

  async function upload(file: File) {
    if (uploading) return;
    setUploadError("");
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) { setUploadError("PDFファイルを選んでください"); return; }
    setUploading(true); setUploadProgress(0); setStatus(`${file.name} を保存しています…`);
    try {
      const document = await uploadPdf(file, setUploadProgress);
      setDocs((current) => [document, ...current.filter((doc) => doc.id !== document.id)]);
      setActiveId(document.id);
      setStatus("保存しました。PDFを読み込んでいます…");
    }
    catch(error){
      const message = error instanceof Error ? error.message : "アップロードに失敗しました";
      setUploadError(message); setStatus(message);
    }
    finally{ window.setTimeout(()=>{setUploading(false);setUploadProgress(0)},450); }
  }
  async function addMark(position: PagePosition) {
    if (!activeId) return;
    const documentId = activeId;
    try {
      const response = await fetch(`/api/documents/${documentId}/marks`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(position),
      });
      if (!response.ok) throw new Error("Xを保存できませんでした");
      const data = await response.json() as { mark: Mark };
      // Ignore results for a document that was switched while saving.
      if (activeIdRef.current !== documentId) return;
      setMarks((current) => [...current, data.mark]);
      setSelectedMark(data.mark.id);
      setStatus(`${position.page}ページに X を記録しました`);
    } catch {
      if (activeIdRef.current === documentId) setStatus("Xを保存できませんでした");
    }
  }
  async function cycleMark(mark:Mark,backwards=false){const next=backwards?mark.count-1:mark.count+1;if(next<1||next>5)return;const response=await fetch(`/api/documents/${activeId}/marks/${mark.id}`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({count:next})});if(response.ok)setMarks((current)=>current.map((item)=>item.id===mark.id?{...item,count:next}:item));}
  async function removeMark(id: string) {
    if (!activeId || deletingMarks.includes(id)) return;
    const documentId = activeId;
    setDeletingMarks(current => [...current, id]);
    try {
      const response = await fetch(`/api/documents/${documentId}/marks/${id}`, { method: "DELETE" });
      if (!response.ok) throw new Error();
      if (activeIdRef.current !== documentId) return;
      setMarks(current => current.filter(mark => mark.id !== id));
      setSelectedMark(current => current === id ? null : current);
      setStatus("X印を削除しました");
    } catch {
      if (activeIdRef.current === documentId) setStatus("X印を削除できませんでした。もう一度お試しください。");
    } finally {
      if (activeIdRef.current === documentId) setDeletingMarks(current => current.filter(item => item !== id));
    }
  }
  async function removeDocument(){if(!activeDoc||!window.confirm(`「${activeDoc.name}」とすべてのX・しおりを削除しますか？`))return;const response=await fetch(`/api/documents/${activeDoc.id}`,{method:"DELETE"});if(response.ok){setActiveId(null);await refreshDocuments();setStatus("PDFを削除しました")}}
  function chooseFilter(next: typeof filter) {
    setFilter(next); setBookmarkDraft(null);
    setStatus(next === "bookmarks" ? "PDF上をクリックすると、章のしおりを置けます" : "PDF上をクリックするとXを置けます");
  }
  function startBookmark(position: PagePosition) {
    if (!activeId || savingBookmark) return;
    setBookmarkDraft({ ...position, label: `第${bookmarks.length + 1}章` });
    setBookmarkError(""); setSidebarOpen(true);
  }
  async function saveBookmark() {
    if (!activeId || !bookmarkDraft || savingBookmark) return;
    const label = bookmarkLabel(bookmarkDraft.label);
    if (!label) { setBookmarkError("名前は1〜80文字で入力してください"); return; }
    const documentId = activeId, draft = bookmarkDraft;
    setSavingBookmark(true); setBookmarkError("");
    try {
      const response = await fetch(`/api/documents/${documentId}/bookmarks${draft.id ? `/${draft.id}` : ""}`, {
        method: draft.id ? "PATCH" : "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...draft, label }),
      });
      if (!response.ok) throw new Error("しおりを保存できませんでした");
      const data = await response.json() as { bookmark?: ChapterBookmark };
      if (activeIdRef.current !== documentId) return;
      const saved = draft.id ? { ...draft, id: draft.id, label } : data.bookmark!;
      setBookmarks((current) => [...current.filter((item) => item.id !== saved.id), saved]);
      setSelectedBookmark(saved.id); setBookmarkDraft(null); setStatus(`「${label}」を保存しました`);
    } catch {
      if (activeIdRef.current === documentId) setBookmarkError("しおりを保存できませんでした。もう一度お試しください。");
    } finally {
      if (activeIdRef.current === documentId) setSavingBookmark(false);
    }
  }
  async function removeBookmark(bookmark: ChapterBookmark) {
    const documentId = activeId;
    try {
      const response = await fetch(`/api/documents/${documentId}/bookmarks/${bookmark.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error();
      if (activeIdRef.current !== documentId) return;
      setBookmarks((current) => current.filter((item) => item.id !== bookmark.id));
      if (bookmarkDraft?.id === bookmark.id) setBookmarkDraft(null);
      if (selectedBookmark === bookmark.id) setSelectedBookmark(null);
      setBookmarkError(""); setStatus(`「${bookmark.label}」を削除しました`);
    } catch {
      if (activeIdRef.current === documentId) setBookmarkError("しおりを削除できませんでした");
    }
  }
  function goToBookmark(bookmark: ChapterBookmark) {
    if (!pageCount) return;
    if (bookmark.page > pageCount) { setBookmarkError("このしおりのページはPDFにありません"); return; }
    setSelectedBookmark(bookmark.id); setSelectedMark(null); updatePage(bookmark.page); viewerRef.current?.goTo(bookmark.page, bookmark);
    setStatus(bookmark.label);
  }
  function updatePage(next: number) { setPage(next); setPageInput(String(next)); }
  function goToPage(next: number) {
    if (!pageCount) return;
    const safe = clampPage(next, pageCount);
    setSelectedMark(null); setSelectedBookmark(null); updatePage(safe); viewerRef.current?.goTo(safe);
  }
  function goToMark(mark: Mark) {
    if (!pageCount) return;
    if (mark.page > pageCount) { setStatus("このXのページはPDFにありません。削除して付け直してください"); return; }
    setSelectedMark(mark.id); setSelectedBookmark(null); updatePage(mark.page); viewerRef.current?.goTo(mark.page, mark);
  }
  function nextReview(direction: number) {
    if (filter === "bookmarks") {
      const index = sortedBookmarks.findIndex((item) => item.id === selectedBookmark);
      const next = index < 0 ? (direction > 0 ? 0 : sortedBookmarks.length - 1)
        : (index + direction + sortedBookmarks.length) % sortedBookmarks.length;
      if (sortedBookmarks[next]) goToBookmark(sortedBookmarks[next]);
      return;
    }
    const index = filteredMarks.findIndex((mark) => mark.id === selectedMark);
    const next = index < 0 ? (direction > 0 ? 0 : filteredMarks.length - 1)
      : (index + direction + filteredMarks.length) % filteredMarks.length;
    if (filteredMarks[next]) goToMark(filteredMarks[next]);
  }

  return <section aria-label="PDFビューア" className="pdf-workspace app-shell">
    <input ref={fileRef} hidden type="file" accept="application/pdf,.pdf" disabled={uploading} onChange={(event)=>{
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (file) void upload(file);
    }}/>
    <div className={`workspace ${sidebarOpen ? "review-open" : ""}`} data-editing-bookmark={bookmarkDraft !== null}>
      <section className="viewer-section">
        <div className="viewer-toolbar">
          {renderMenu({
            displayControls: <>
              <p className="study-menu-field">PDFページ</p>
              <div className="study-menu-options" role="group" aria-label="ページの表示方法">
                {([{ value: "auto", label: "自動" }, { value: "single", label: "1ページ" }, { value: "spread", label: "見開き" }] as const).map(({ value, label }) =>
                  <button key={value} type="button" aria-pressed={displayMode === value} onClick={() => setDisplayMode(value)}>{label}</button>)}
              </div>
            </>,
            fileActions: <>
              <button type="button" className="study-menu-action" disabled={uploading} onClick={()=>fileRef.current?.click()}><FilePlus2/>PDFを追加</button>
              {activeDoc && <button type="button" className="study-menu-action destructive" onClick={removeDocument}><Trash2/>このPDFを削除</button>}
            </>,
          })}
          <select className="document-picker" aria-label="PDFを選択" value={activeId ?? ""}
            disabled={!docs.length} onChange={(event) => setActiveId(event.target.value)} title={activeDoc?.name}>
            {!docs.length && <option value="">PDFを追加</option>}
            {docs.map((doc) => <option key={doc.id} value={doc.id}>{doc.name}</option>)}
          </select>
          <div className="page-control">
            <Button variant="ghost" size="icon" className="page-step" aria-label={spread ? "前の見開き" : "前のページ"} onClick={()=>goToPage(adjacentPdfPage(page,pageCount,-1,spread))} disabled={!pageCount || page<=(spread ? 2 : 1)}><ChevronLeft/></Button>
            <label><input aria-label="ページ番号" value={pageInput} inputMode="numeric" disabled={!pageCount} onChange={(e)=>setPageInput(e.target.value)} onBlur={()=>goToPage(Number(pageInput))} onKeyDown={(e)=>e.key==="Enter"&&goToPage(Number(pageInput))}/><span>/ {pageCount || "—"}</span></label>
            <Button variant="ghost" size="icon" className="page-step" aria-label={spread ? "次の見開き" : "次のページ"} onClick={()=>goToPage(adjacentPdfPage(page,pageCount,1,spread))} disabled={!pageCount || (spread ? page-(page-1)%2+2>pageCount : page===pageCount)}><ChevronRight/></Button>
          </div>
          <Button variant="ghost" size="icon" className={`review-toggle ${sidebarOpen ? "active" : ""}`} onClick={()=>setSidebarOpen((value)=>!value)} aria-label={sidebarOpen ? "しおり・復習パネルを閉じる" : "しおり・復習パネルを開く"} aria-expanded={sidebarOpen} aria-controls="review-panel" title="しおり・復習"><Bookmark size={18}/></Button>
        </div>
        {uploading && <div className="upload-progress"><LoaderCircle className="spin" size={18}/><span>PDFを保存中</span><Progress value={uploadProgress}/></div>}
        {uploadError && <div className="upload-error" role="alert">{uploadError}</div>}
        {activeDoc ? <div className="pdf-canvas-area">
      <PdfViewer key={activeId} ref={viewerRef} url={`/api/documents/${activeId}/file`} name={activeDoc.name}
        initialPosition={resumePosition} onPositionChange={position => {
          if (activeId) saveReadingState(activeId, { position });
        }} zoom={zoom} fullscreen={false} displayMode={displayMode} onLoad={(pages) => {
          setPageCount(pages); setStatus("PDF上をクリックするとXを置けます");
        }} onError={setStatus} onSpreadChange={setSpread} onPageChange={updatePage}
        onPlaceMark={filter === "bookmarks" ? startBookmark : addMark}
        renderMarks={(pageNumber) => <>
          {marks.filter((mark) => mark.page === pageNumber).map((mark) =>
          <button key={mark.id} className={`mark mark-${mark.count} ${selectedMark === mark.id ? "selected" : ""}`}
            style={{ left: `${mark.x * 100}%`, top: `${mark.y * 100}%` }}
            aria-label={`${mark.page}ページ、間違い${mark.count}回`}
            onClick={(event) => { event.stopPropagation(); setSelectedMark(mark.id); void cycleMark(mark, event.shiftKey); }}
            onContextMenu={(event) => { event.preventDefault(); void removeMark(mark.id); }}
            title="クリックで増やす・Shift+クリックで減らす・右クリックで削除">{xLabel(mark.count)}</button>)}
          {bookmarks.filter((item) => item.page === pageNumber).map((item) =>
            <button key={item.id} className={`pdf-bookmark ${selectedBookmark === item.id ? "selected" : ""}`}
              style={{ left: `${item.x * 100}%`, top: `${item.y * 100}%` }} title={item.label}
              aria-label={`しおり：${item.label}`}
              onClick={(event) => { event.stopPropagation(); chooseFilter("bookmarks"); setSidebarOpen(true); goToBookmark(item); }}>
              <Bookmark size={24} aria-hidden="true"/>
            </button>)}
        </>} />
        <div className="pdf-zoom-overlay" role="group" aria-label="PDFの拡大・縮小">
          <button type="button" aria-label="縮小" disabled={zoom <= 50} onClick={() => setZoom(value => Math.max(50,value-10))}><Minus/></button>
          <button type="button" className="zoom-reset" aria-label={`現在${zoom}%。100%に戻す`} title="100%に戻す" onClick={() => setZoom(100)}>{zoom}%</button>
          <button type="button" aria-label="拡大" disabled={zoom >= 200} onClick={() => setZoom(value => Math.min(200,value+10))}><Plus/></button>
        </div>
      </div>:<div className="empty-state" onDragOver={(e)=>e.preventDefault()} onDrop={(e)=>{e.preventDefault();const file=e.dataTransfer.files[0];if(file)upload(file)}}><div className="empty-visual"><span>X</span><span>XX</span><span>XXX</span></div><p className="eyebrow">YOUR STUDY PDF</p><h1>間違えた場所を、<br/>次の得点源に。</h1><p>PDFを置いて、間違えた問題をクリック。<br/>間違えるたびXが増え、苦手だけをすぐ復習できます。</p><Button size="lg" onClick={()=>fileRef.current?.click()}><FilePlus2/>最初のPDFを読み込む</Button><small>またはPDFをここにドロップ</small></div>}<div className="statusbar" data-error={/失敗|できません|保存でき|ありません。削除/.test(status)} aria-live="polite"><span>{status}</span></div></section>
      <aside id="review-panel" className="review-panel" hidden={!sidebarOpen} aria-label="復習リスト">
        <div className="review-inner">
          <div className="grade-filters" role="group" aria-label="間違えた回数で絞り込み">
            <button className={`bookmark-filter ${filter === "bookmarks" ? "active" : ""}`}
              aria-pressed={filter === "bookmarks"} aria-label="章のしおり" title="章のしおり"
              onClick={() => chooseFilter("bookmarks")}><Bookmark size={22} aria-hidden="true"/></button>
            {filter === "bookmarks" && <button className="bookmark-add" aria-label="このページにしおりを追加" title="このページにしおりを追加" disabled={!pageCount || savingBookmark}
              onClick={() => startBookmark({ page, x: 0.04, y: 0.04 })}><Plus size={18}/></button>}
            <button className={filter === null ? "active" : ""} aria-pressed={filter === null}
              aria-label="すべてのX印" onClick={() => chooseFilter(null)}>ALL</button>
            {grades.map((count) => <button key={count} className={`grade-${count} ${filter === count ? "active" : ""}`}
              aria-pressed={filter === count} aria-label={`間違い${count}回で絞り込み`}
              onClick={() => chooseFilter(count)}><span>{xLabel(count)}</span></button>)}
          </div>
          <div ref={resultListRef} className="result-list">
            {filter === "bookmarks" ? <>
              {bookmarkDraft && <form className="bookmark-editor" onSubmit={(event) => { event.preventDefault(); void saveBookmark(); }}>
                <label htmlFor="bookmark-name">{bookmarkDraft.page}ページのしおり</label>
                <input key={`${bookmarkDraft.id ?? "new"}-${bookmarkDraft.page}-${bookmarkDraft.x}-${bookmarkDraft.y}`}
                  id="bookmark-name" autoFocus maxLength={80} placeholder="第1章" value={bookmarkDraft.label}
                  disabled={savingBookmark} onFocus={(event) => event.currentTarget.select()}
                  onChange={(event) => setBookmarkDraft({ ...bookmarkDraft, label: event.target.value })}/>
                <div><button type="button" disabled={savingBookmark} onClick={() => setBookmarkDraft(null)}>取消</button>
                  <button type="submit" disabled={savingBookmark || !bookmarkDraft.label.trim()}>{savingBookmark ? "保存中…" : "保存"}</button></div>
              </form>}
              {bookmarkError && <p className="bookmark-error" role="alert">{bookmarkError}</p>}
              {sortedBookmarks.map((item) => <div key={item.id} className={`bookmark-row ${selectedBookmark === item.id ? "current" : ""}`}>
                <button className="bookmark-link" aria-current={selectedBookmark === item.id ? "location" : undefined}
                  aria-label={`${item.label}、${item.page}ページへ移動`} onClick={() => goToBookmark(item)}>
                  <span title={item.label}>{item.label}</span><small>{item.page}p</small>
                </button>
                <div className="bookmark-actions">
                  <button aria-label={`${item.label}の名前を変更`} title="名前を変更" disabled={savingBookmark}
                    onClick={() => { setBookmarkDraft({ ...item }); setBookmarkError(""); }}><Pencil size={16}/></button>
                  <button aria-label={`${item.label}のしおりを削除`} title="しおりを削除" disabled={savingBookmark}
                    onClick={() => void removeBookmark(item)}><Trash2 size={16}/></button>
                </div>
              </div>)}
              {!sortedBookmarks.length && !bookmarkDraft && <div className="no-results">PDF上をクリックして<br/>章のしおりを追加</div>}
            </> : <>{filteredMarks.map((mark) => <div key={mark.id} className={`result-row ${selectedMark === mark.id ? "current" : ""}`}>
              <button className="result-item"
                aria-label={`${mark.page}ページ、間違い${mark.count}回のX印へ移動`}
                aria-current={selectedMark === mark.id ? "location" : undefined} onClick={() => goToMark(mark)}>
                <span>{mark.page}p</span><span className="result-x" aria-hidden="true">{xLabel(mark.count)}</span>
              </button>
              <button className="result-delete" aria-label={`${mark.page}ページ、間違い${mark.count}回のX印を削除`} title="X印を削除"
                disabled={deletingMarks.includes(mark.id)} onClick={() => void removeMark(mark.id)}><Trash2 size={16}/></button>
            </div>)}
            {!filteredMarks.length && <div className="no-results">{!activeDoc ? "PDFを開いてください" : "X印はありません"}</div>}</>}
          </div>
          {(filter === "bookmarks" ? sortedBookmarks.length > 0 : filteredMarks.length > 0) && <nav className="review-nav" aria-label={filter === "bookmarks" ? "しおりの移動" : "X印の移動"}>
            <Button variant="ghost" size="icon" aria-label={filter === "bookmarks" ? "前のしおり" : "前のX印"} title="前へ" onClick={() => nextReview(-1)}><ChevronUp/></Button>
            <Button variant="ghost" size="icon" aria-label={filter === "bookmarks" ? "次のしおり" : "次のX印"} title="次へ" onClick={() => nextReview(1)}><ChevronDown/></Button>
          </nav>}
        </div>
      </aside>
    </div>
  </section>;
}
