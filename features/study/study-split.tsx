"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { StudyLayout } from "./study-navigation";

const limit = (value: number) => Math.min(80, Math.max(20, Math.round(value)));
const storageKey = (stacked: boolean) => `study-view:pdf-share:${stacked ? "height" : "width"}`;

export function StudySplit({ layout, children: [pdf, note] }: {
  layout: StudyLayout;
  children: [ReactNode, ReactNode];
}) {
  const [stacked, setStacked] = useState(false);
  const [share, setShare] = useState(50);
  const drag = useRef<{ id: number; start: number; size: number; share: number } | null>(null);

  useEffect(() => {
    const query = matchMedia("(max-width:900px) and (orientation:portrait), (max-width:700px)");
    function restore() {
      drag.current = null;
      setStacked(query.matches);
      let saved = 50;
      try { saved = Number(localStorage.getItem(storageKey(query.matches)) ?? 50); } catch {}
      setShare(Number.isFinite(saved) ? limit(saved) : 50);
    }
    restore();
    query.addEventListener("change", restore);
    return () => query.removeEventListener("change", restore);
  }, []);

  function commit(value: number) {
    const next = limit(value);
    setShare(next);
    try { localStorage.setItem(storageKey(stacked), String(next)); } catch {}
  }

  const style = { "--pdf-share": `${share}fr`, "--note-share": `${100 - share}fr` } as CSSProperties;
  return <div className="study-split" data-layout={layout} style={style}>
    {pdf}
    <div className="study-divider" role="separator" tabIndex={0}
      aria-label="PDFとノートの境界" aria-orientation={stacked ? "horizontal" : "vertical"}
      aria-valuemin={20} aria-valuemax={80} aria-valuenow={share} aria-valuetext={`PDF ${share}%`}
      title="ドラッグで調整・ダブルクリックで半分に戻す"
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0 || drag.current) return;
        event.preventDefault();
        const bar = event.currentTarget;
        const parent = bar.parentElement!;
        const size = stacked ? parent.clientHeight - bar.offsetHeight : parent.clientWidth - bar.offsetWidth;
        bar.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, start: stacked ? event.clientY : event.clientX, size, share };
      }}
      onPointerMove={event => {
        const origin = drag.current;
        if (!origin || origin.id !== event.pointerId) return;
        const delta = (stacked ? event.clientY : event.clientX) - origin.start;
        setShare(limit(origin.share + delta * 100 / origin.size));
      }}
      onLostPointerCapture={event => {
        if (drag.current?.id !== event.pointerId) return;
        drag.current = null;
        commit(share);
      }}
      onDoubleClick={() => commit(50)}
      onKeyDown={event => {
        if (event.key === (stacked ? "ArrowDown" : "ArrowRight")) commit(share + 5);
        else if (event.key === (stacked ? "ArrowUp" : "ArrowLeft")) commit(share - 5);
        else if (event.key === "Enter") commit(50);
        else return;
        event.preventDefault();
        event.stopPropagation();
      }}
    />
    {note}
  </div>;
}
