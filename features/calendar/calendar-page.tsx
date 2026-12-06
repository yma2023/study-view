"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, NotebookPen } from "lucide-react";

import type { Note } from "@/lib/notes";
import { planReviews, type ReviewEvent, type Review } from "@/lib/study-plan";
import StudySummary from "./study-summary";
const pad = (n: number) => String(n).padStart(2, "0");
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDate = (s: string) => { const [y,m,d] = s.split("-").map(Number); return new Date(y,m-1,d); };
const fmtLong = (s: string) => new Intl.DateTimeFormat("ja-JP", { month: "long", day: "numeric", weekday: "short" }).format(parseDate(s));

export default function Home() {
  const today = dateKey(new Date());
  const [cursor, setCursor] = useState(new Date());
  const [selected, setSelected] = useState(today);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<ReviewEvent[]>([]);
  const [times, setTimes] = useState<{ date: string; minutes: number }[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  async function load() {
    const response = await fetch("/api/study", { cache: "no-store" });
    if (!response.ok) throw new Error("学習記録を読み込めませんでした。再読み込みしてください。");
    const data = await response.json() as { notes: Note[]; events: ReviewEvent[]; times: { date: string; minutes: number }[] };
    setNotes(data.notes); setEvents(data.events); setTimes(data.times);
  }
  useEffect(() => {
    const refresh = () => { load().catch(e => setError(e.message)).finally(() => setLoading(false)); };
    refresh();
    window.addEventListener("focus", refresh);
    const visibility = () => { if (!document.hidden) refresh(); };
    document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", visibility); };
  }, []);
  async function save(body: object) {
    setSaving(true); setError("");
    try {
      const response = await fetch("/api/study", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) throw new Error((await response.json() as { error?: string }).error || "保存できませんでした");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "保存できませんでした"); throw e; }
    finally { setSaving(false); }
  }
  const noteMap = useMemo(() => new Map(notes.map(n => [n.date, n])), [notes]);
  const reviews = useMemo(() => {
    const map = new Map<string, Review[]>();
    for (const review of planReviews(notes, events)) {
      const list = map.get(review.scheduled) ?? []; list.push(review); map.set(review.scheduled, list);
    }
    return map;
  }, [notes, events]);
  const overdue = [...reviews.values()].flat().filter(r => r.status === "pending" && r.scheduled < today);
  function reviewCard(r: Review) {
    return <div key={r.id} className="blue-inset rounded-lg bg-[var(--review-soft)] p-2">
      <a href={`/focus?date=${r.source}`} className="block"><p className="text-xs font-bold text-[var(--review)]">{fmtLong(r.source)} の復習 · {r.step + 1}回目</p><p className="mt-1 truncate text-sm">{r.preview}</p></a>
      <a href={`/focus?date=${r.source}&view=review`} aria-label={`${fmtLong(r.source)}のPDFとMarkdownを開く`} className="blue-button mt-1.5 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-bold"><NotebookPen size={16}/>PDF・Markdownを開く</a>
      {r.scheduled < today && r.status === "pending" && <p className="mt-1 text-xs">予定日：{r.scheduled}</p>}
      {r.status === "pending" ? <div className="mt-1.5 flex flex-wrap gap-1.5">{(["done", "missed"] as const).map(status => <button key={status} disabled={saving || loading || r.scheduled > today || [...reviews.values()].flat().some(other => other.source === r.source && other.step < r.step && other.status === "pending")} onClick={() => void save({ kind: "review", source: r.source, step: r.step, scheduled: r.scheduled, status, today }).catch(() => {})} className={`${status === "done" ? "blue-primary" : "blue-button"} min-h-11 rounded-lg px-3 text-sm font-bold disabled:opacity-40`}>{status === "done" ? "やった" : "やらなかった"}</button>)}</div> : <p className="mt-2 text-sm font-bold">{r.status === "done" ? "✓ 実施済み" : "未実施 → 繰り越し"}</p>}
    </div>;
  }
  const year = cursor.getFullYear(), month = cursor.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate(), start = new Date(year, month, 1).getDay();
  const cells = Array.from({ length: Math.ceil((start + daysInMonth) / 7) * 7 }, (_, i) => { const day = i - start + 1; return day > 0 && day <= daysInMonth ? dateKey(new Date(year, month, day)) : null; });
  const selectedNote = noteMap.get(selected), selectedReviews = reviews.get(selected) ?? [];
  return <main className="calendar-home min-h-screen bg-[var(--paper)] text-[var(--ink)]">
    {error && <p role="alert" className="mx-auto max-w-[1600px] p-4 text-red-700">{error}</p>}
    <StudySummary selected={selected} times={times} disabled={saving || loading} save={save}/>
    <section className="home-calendar-layout mx-auto grid max-w-[1600px] items-stretch gap-2 p-2 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="calendar-shell blue-surface overflow-hidden rounded-xl border border-[var(--line)] bg-white shadow-sm"><div className="flex items-center justify-between border-b border-[var(--line)] px-3 py-2"><div><h1 className="text-xl font-black tracking-tight">{year}年 {month + 1}月</h1></div><div className="flex gap-2"><button aria-label="前の月" onClick={() => setCursor(new Date(year, month - 1, 1))} className="icon-btn"><ChevronLeft/></button><button onClick={() => { setCursor(new Date()); setSelected(today); }} className="blue-button rounded-xl border border-[var(--line)] px-4 text-sm font-bold">今日</button><button aria-label="次の月" onClick={() => setCursor(new Date(year, month + 1, 1))} className="icon-btn"><ChevronRight/></button></div></div>
        <div className="grid grid-cols-7 border-b border-[var(--line)] bg-[var(--wash)] text-center text-xs font-bold text-[var(--muted-foreground)]">{["日","月","火","水","木","金","土"].map(d => <div key={d} className="py-1.5">{d}</div>)}</div><div className="grid grid-cols-7">{cells.map((key, i) => key ? <div key={key} role="button" aria-pressed={key === selected} tabIndex={0} onClick={() => setSelected(key)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") setSelected(key) }} className={`calendar-cell ${key === selected ? "selected" : ""} ${key === today ? "today" : ""}`}><span className="day-number">{parseDate(key).getDate()}</span><div className="mt-auto space-y-1 text-left">{times.find(t => t.date === key)?.minutes ? <span className="block text-[10px] font-bold">{times.find(t => t.date === key)?.minutes}分</span> : null}{noteMap.has(key) && <a href={`/focus?date=${key}`} onClick={event => event.stopPropagation()} className="block truncate rounded-md bg-[var(--done-soft)] px-1.5 py-1 text-[11px] font-bold text-[var(--done)] hover:ring-1 hover:ring-[var(--done)]">● {noteMap.get(key)?.title || "タイトルなし"}</a>}{reviews.get(key)?.some(r => r.status === "pending") && <span className="block truncate rounded-md bg-[var(--review-soft)] px-1.5 py-1 text-[11px] font-bold text-[var(--review)]">↻ 復習 {reviews.get(key)?.filter(r => r.status === "pending").length}件</span>}</div></div> : <div key={i} className="calendar-cell empty" />)}</div>{loading && <p className="p-5 text-sm text-[var(--muted-foreground)]">記録を読み込んでいます…</p>}</div>
      <aside className="calendar-sidebar grid content-start gap-2 sm:grid-cols-2 lg:grid-cols-1"><div className="blue-highlight rounded-xl bg-[var(--ink)] p-3 text-white shadow-sm"><div className="flex items-center justify-between gap-2"><h2 className="text-lg font-black">{fmtLong(selected)}</h2>{selectedNote && <span className="text-xs text-white/60">🍅 {selectedNote.pomodoros}</span>}</div>{selectedNote && <p className="mt-1 truncate text-sm text-white/80">{selectedNote.title || "タイトルなし"}</p>}<a href={`/focus?date=${selected}`} className="blue-button mt-2 flex min-h-11 items-center justify-center gap-2 rounded-lg bg-white px-3 text-sm font-bold text-[var(--ink)]"><NotebookPen size={16}/>学習を開く</a></div>
        <div className="home-reviews blue-surface rounded-xl border border-[var(--line)] bg-white p-3"><div className="flex items-center gap-2"><CalendarDays className="text-[var(--review)]" size={19}/><h3 className="font-black">復習</h3></div>{selectedReviews.length ? <div className="home-review-list mt-2 max-h-72 space-y-1.5 overflow-y-auto">{selectedReviews.map(reviewCard)}</div> : <p className="mt-2 text-sm leading-5 text-[var(--muted-foreground)]">予定なし</p>}</div>
        {overdue.length > 0 && <details className="home-overdue blue-surface rounded-xl border border-[var(--line)] bg-white p-3"><summary className="cursor-pointer text-sm font-bold">未記録の復習 · {overdue.length}件</summary><div className="home-review-list mt-2 max-h-72 space-y-1.5 overflow-y-auto">{overdue.map(reviewCard)}</div></details>}
      </aside>
    </section>
  </main>
}
