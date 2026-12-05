"use client";

import {
  forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState,
  type ReactNode,
} from "react";
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist";
import { clampPage, pagePosition, type PagePosition } from "@/lib/pdf-position";
import { captureReadingPosition, readingScrollTarget, type ReadingPosition } from "@/lib/pdf-reading-state";
import { pdfLayout, type PdfDisplayMode } from "@/lib/pdf-layout";

export type PdfViewerHandle = {
  goTo: (page: number, position?: { x: number; y: number }) => void;
};

type Props = {
  url: string;
  name: string;
  initialPosition: ReadingPosition;
  onPositionChange: (position: ReadingPosition) => void;
  zoom: number;
  fullscreen: boolean;
  displayMode: PdfDisplayMode;
  onLoad: (pages: number) => void;
  onError: (message: string) => void;
  onPageChange: (page: number) => void;
  onSpreadChange: (spread: boolean) => void;
  onPlaceMark: (position: PagePosition) => void;
  renderMarks: (page: number) => ReactNode;
};

function PdfPage({ pdfPage, width, scrollRoot, onPlaceMark, children }: {
  pdfPage: PDFPageProxy;
  width: number;
  scrollRoot: HTMLDivElement;
  onPlaceMark: Props["onPlaceMark"];
  children: ReactNode;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [nearby, setNearby] = useState(false);
  const [paintedWidth, setPaintedWidth] = useState(0);
  const [error, setError] = useState("");
  const original = pdfPage.getViewport({ scale: 1 });
  const height = width * original.height / original.width;
  const ready = nearby && paintedWidth === width;

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const observer = new IntersectionObserver(([entry]) => {
      setNearby(entry.isIntersecting);
      if (!entry.isIntersecting) setPaintedWidth(0);
    }, {
      root: scrollRoot, rootMargin: "800px",
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [scrollRoot]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!nearby) {
      // Release off-screen pixel buffers; page geometry and marks stay mounted.
      canvas.width = canvas.height = 0;
      return;
    }
    let cancelled = false;
    const viewport = pdfPage.getViewport({ scale: width / original.width });
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.ceil(viewport.width * ratio);
    canvas.height = Math.ceil(viewport.height * ratio);
    const context = canvas.getContext("2d");
    if (!context) return;
    const task: RenderTask = pdfPage.render({
      canvas, canvasContext: context, viewport,
      transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
    });
    task.promise.then(() => {
      if (!cancelled) { setPaintedWidth(width); setError(""); }
    }).catch((problem: Error) => {
      if (!cancelled && problem.name !== "RenderingCancelledException") {
        setError("このページを表示できませんでした");
      }
    });
    return () => { cancelled = true; task.cancel(); };
  }, [pdfPage, width, nearby, original.width]);

  return <div className="pdf-page-group">
    <div ref={frameRef} className="paper-stage" data-pdf-page={pdfPage.pageNumber}
      style={{ width, height }} aria-label={`${pdfPage.pageNumber}ページ`}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%" }} aria-hidden="true" />
      {!ready && <div className="pdf-page-loading" role="status">{error || "ページを読み込み中…"}</div>}
      <div className="mark-layer" aria-label={`${pdfPage.pageNumber}ページのマーク`}
        onClick={(event) => {
          if (!ready || event.target !== event.currentTarget) return;
          onPlaceMark(pagePosition(pdfPage.pageNumber, event.clientX, event.clientY,
            event.currentTarget.getBoundingClientRect()));
        }}>
        {children}
      </div>
    </div>
  </div>;
}

const PdfViewer = forwardRef<PdfViewerHandle, Props>(function PdfViewer({
  url, name, initialPosition, onPositionChange, zoom, fullscreen, displayMode, onLoad, onError, onPageChange, onSpreadChange, onPlaceMark, renderMarks,
}, ref) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollRoot, setScrollRoot] = useState<HTMLDivElement | null>(null);
  const attachRoot = useCallback((element: HTMLDivElement | null) => {
    scrollRef.current = element;
    setScrollRoot(element);
  }, []);
  const [pages, setPages] = useState<PDFPageProxy[]>([]);
  const [measured, setMeasured] = useState(false);
  const restored = useRef(false);
  const position = useRef(initialPosition);
  const [size, setSize] = useState({ width: 600, height: 800 });
  const [error, setError] = useState("");
  const callbacks = useRef({ onLoad, onError, onPageChange, onPositionChange });
  const currentPage = useRef(initialPosition.page);
  const animation = useRef(0);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dimensions = pages.map((page) => page.getViewport({ scale: 1 }));
  const layout = pdfLayout({ ...size, pageWidth: Math.max(1, ...dimensions.map((page) => page.width)),
    pageHeight: Math.max(1, ...dimensions.map((page) => page.height)), pageCount: pages.length, zoom, fullscreen, mode: displayMode });
  const rows: PDFPageProxy[][] = [];
  const columns = layout.spread ? 2 : 1;
  for (let index = 0; index < pages.length; index += columns) rows.push(pages.slice(index, index + columns));

  useLayoutEffect(() => { callbacks.current = { onLoad, onError, onPageChange, onPositionChange }; }, [onLoad, onError, onPageChange, onPositionChange]);
  useEffect(() => { onSpreadChange(layout.spread); }, [layout.spread, onSpreadChange]);

  const geometry = (root: HTMLDivElement, element: HTMLElement) => ({
    scrollTop: root.scrollTop, scrollLeft: root.scrollLeft, maxScrollLeft: root.scrollWidth - root.clientWidth,
    pageTop: element.getBoundingClientRect().top, pageHeight: element.getBoundingClientRect().height,
    viewportTop: root.getBoundingClientRect().top, paddingTop: parseFloat(getComputedStyle(root).paddingTop) || 0,
  });

  const reportPosition = useCallback(() => {
    const root = scrollRef.current;
    if (!restored.current || !root || !root.clientWidth || !root.clientHeight) return;
    const rootRect = root.getBoundingClientRect();
    const probe = rootRect.top + (parseFloat(getComputedStyle(root).paddingTop) || 0) + 1;
    const elements = Array.from(root.querySelectorAll<HTMLElement>("[data-pdf-page]"));
    const candidates = elements.filter(element => element.getBoundingClientRect().bottom >= probe
      && element.getBoundingClientRect().top < rootRect.bottom);
    // Keep the selected right-hand page when both pages of a spread are visible.
    const visible = candidates.find(element => Number(element.dataset.pdfPage) === currentPage.current)
      ?? candidates[0] ?? elements.at(-1);
    const next = Number(visible?.dataset.pdfPage);
    if (!visible || !next) return;
    if (next !== currentPage.current) {
      currentPage.current = next;
      callbacks.current.onPageChange(next);
    }
    position.current = captureReadingPosition(next, geometry(root, visible));
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => callbacks.current.onPositionChange(position.current), 150);
  }, []);

  useLayoutEffect(() => {
    const root = scrollRef.current;
    if (!pages.length || !measured || !root?.clientWidth || !root.clientHeight) return;
    const target = clampPage(position.current.page, pages.length);
    const element = root.querySelector<HTMLElement>(`[data-pdf-page="${target}"]`);
    if (!element) return;
    currentPage.current = target;
    position.current = { ...position.current, page: target };
    root.scrollTo({ ...readingScrollTarget(position.current, geometry(root, element)), behavior: "instant" });
    restored.current = true;
    callbacks.current.onPageChange(target);
    // Persist the clamped page, never the temporary page 1 used during loading.
    callbacks.current.onPositionChange(position.current);
  }, [pages, measured, size, layout.spread, layout.scale]);

  useEffect(() => {
    const flush = () => {
      cancelAnimationFrame(animation.current);
      reportPosition();
      clearTimeout(saveTimer.current);
      if (restored.current) callbacks.current.onPositionChange(position.current);
    };
    const onVisibility = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      clearTimeout(saveTimer.current);
      if (restored.current) callbacks.current.onPositionChange(position.current);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
    };
  }, [reportPosition]);

  useEffect(() => {
    let cancelled = false;
    let task: ReturnType<typeof import("pdfjs-dist")["getDocument"]> | undefined;
    void (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        if (cancelled) return;
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
        const options = { cMapUrl: "/pdfjs/cmaps/", cMapPacked: true,
          standardFontDataUrl: "/pdfjs/standard_fonts/", wasmUrl: "/pdfjs/wasm/" };
        const source = new URL(url, window.location.href);
        source.searchParams.set("pdf-read", "range-v3");
        task = pdfjs.getDocument({ ...options, url: source.href, disableStream: true, disableAutoFetch: true, rangeChunkSize: 1024 * 1024 });
        let pdf: PDFDocumentProxy;
        try {
          pdf = await task.promise;
        } catch (error) {
          if (cancelled || !(error instanceof Error) || error.name !== "InvalidPDFException") throw error;
          await task.destroy().catch(() => {});
          if (cancelled) return;
          callbacks.current.onError("PDF全体を読み直しています。大きいPDFは時間がかかります…");
          source.searchParams.set("pdf-read", "full-v3");
          task = pdfjs.getDocument({ ...options, url: source.href, disableRange: true, disableStream: false });
          pdf = await task.promise;
        }
        // Load each page's actual size/rotation. No bitmaps are rendered here.
        const loaded = await Promise.all(Array.from({ length: pdf.numPages }, (_, index) => pdf.getPage(index + 1)));
        if (cancelled) return;
        setPages(loaded);
        callbacks.current.onLoad(pdf.numPages);
      } catch (problem) {
        if (!cancelled) {
          console.error("PDFの読み込みに失敗しました", problem);
          const message = problem instanceof Error && problem.name === "PasswordException"
            ? "パスワード付きPDFは表示できません。解除したPDFを追加してください。"
            : problem instanceof Error && problem.name === "InvalidPDFException"
              ? "PDFの内容を読み取れませんでした。ファイルが破損していないか確認してください。"
              : "PDFを読み込めませんでした。教材を選び直してください。";
          setError(message);
          callbacks.current.onError(message);
        }
      }
    })();
    return () => { cancelled = true; void task?.destroy().catch(() => {}); };
  }, [url]);

  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    const observer = new ResizeObserver(() => {
      // Switching to the note keeps the PDF mounted. A hidden panel has no
      // usable dimensions; retain its layout until it becomes visible again.
      if (!root.clientWidth || !root.clientHeight) return;
      const style = getComputedStyle(root);
      setMeasured(true);
      setSize({
        width: Math.max(1, root.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)),
        height: Math.max(1, root.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)),
      });
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  useImperativeHandle(ref, () => ({
    goTo(page, position) {
      const root = scrollRef.current;
      if (!root || !pages.length) return;
      const target = clampPage(page, pages.length);
      const element = root.querySelector<HTMLElement>(`[data-pdf-page="${target}"]`);
      if (!element) return;
      const rootRect = root.getBoundingClientRect(), rect = element.getBoundingClientRect();
      // Move immediately so scroll events cannot report an intermediate page
      // and undo the requested page number while an animation is in progress.
      currentPage.current = target;
      root.scrollTo({
        top: root.scrollTop + rect.top - rootRect.top + (position ? position.y * rect.height - root.clientHeight / 2 : -12),
        left: position ? root.scrollLeft + rect.left - rootRect.left + position.x * rect.width - root.clientWidth / 2 : root.scrollLeft,
        behavior: "instant",
      });
      callbacks.current.onPageChange(target);
      // Navigation can be followed immediately by locking the iPad.
      reportPosition();
    },
  }), [pages, reportPosition]);

  useEffect(() => () => cancelAnimationFrame(animation.current), []);

  return <div className="pdf-scroll" ref={attachRoot} aria-label={name} onScroll={() => {
    cancelAnimationFrame(animation.current);
    animation.current = requestAnimationFrame(reportPosition);
  }}>
    {error ? <div className="pdf-message" role="alert">{error}</div> : !pages.length
      ? <div className="pdf-message" role="status">PDFを読み込み中…</div>
      : scrollRoot && rows.map((row) => <div className={`pdf-row ${layout.spread ? "spread" : ""}`} key={row[0].pageNumber}>
        {row.map((pdfPage) => <PdfPage key={pdfPage.pageNumber} pdfPage={pdfPage}
          width={pdfPage.getViewport({ scale: 1 }).width * layout.scale}
          scrollRoot={scrollRoot} onPlaceMark={onPlaceMark}>{renderMarks(pdfPage.pageNumber)}</PdfPage>)}
      </div>)}
  </div>;
});

export default PdfViewer;
