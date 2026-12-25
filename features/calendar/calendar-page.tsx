"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChartNoAxesColumn, ChevronLeft, ChevronRight, NotebookPen } from "lucide-react";

import { Popover } from "radix-ui";
import type { Note } from "@/lib/notes";
import { weeklyStudyTime, grades, planReviews, reviewActivity, type ReviewEvent, type Review } from "@/lib/study-plan";
import { ContextMenu, ContextMenuTrigger, ContextMenuContent, ContextMenuItem } from "@/components/ui/context-menu";
import StudySummary from "./study-summary";
const pad = (n: number) => String(n).padStart(2, "0");
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDate = (s: string) => { const [y,m,d] = s.split("-").map(Number); return new Date(y,m-1,d); };
const fmtLong = (s: string) => new Intl.DateTimeFormat("ja-JP", { month: "long", day: "numeric", weekday: "short" }).format(parseDate(s));

function WeeklyTotal({ sunday, times, loading }: {
  sunday: string;
  times: { date: string; minutes: number }[];
  loading: boolean;
}) {
  const { monday, hours, minutes } = weeklyStudyTime(sunday, times);
  const range = `${fmtLong(monday)}〜${fmtLong(sunday)}`;
  return <Popover.Root>
    <Popover.Trigger type="button" className="week-summary" disabled={loading}
      aria-label={`${range}の学習時間を表示`} title="この週の学習時間">
      <ChartNoAxesColumn size={16} strokeWidth={2.4} aria-hidden="true"/>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content side="top" align="end" sideOffset={5} collisionPadding={8}
        aria-label="週間学習時間" className="z-50 rounded-xl border border-blue-100 bg-white px-5 py-4 text-center shadow-lg">
        <p className="text-xs font-medium text-slate-600">{range}</p>
        <p className="mt-1 text-sm font-bold text-blue-800">週間学習時間</p>
        <p className="text-2xl font-black tabular-nums text-blue-950">{hours}時間{minutes}分</p>
        <Popover.Arrow className="fill-white"/>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}

export default function Home() {
  const [today, setToday] = useState(() => dateKey(new Date()));
  const [cursor, setCursor] = useState(new Date());
  const [selected, setSelected] = useState(today);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<ReviewEvent[]>([]);
  const [times, setTimes] = useState<{ date: string; minutes: number }[]>([]);
  const [cards, setCards] = useState<{ id: string; title: string; content: string }[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  async function load() {
    const response = await fetch("/api/study", { cache: "no-store" });
    if (!response.ok) throw new Error("学習記録を読み込めませんでした。再読み込みしてください。");
    const data = await response.json() as { cards: { id: string; title: string; content: string }[]; notes: Note[]; events: ReviewEvent[]; times: { date: string; minutes: number }[] };
    setCards(data.cards); setNotes(data.notes); setEvents(data.events); setTimes(data.times);
  }
  useEffect(() => {
    const refresh = () => { setToday(dateKey(new Date())); load().catch(e => setError(e.message)).finally(() => setLoading(false)); };
    refresh();
    const midnightCheck = window.setInterval(() => setToday(dateKey(new Date())), 1000);
    window.addEventListener("focus", refresh);
    const visibility = () => { if (!document.hidden) refresh(); };
    document.addEventListener("visibilitychange", visibility);
    return () => { window.clearInterval(midnightCheck); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", visibility); };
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
    for (const review of [...planReviews(notes, events, today).filter(r => r.status === "pending"), ...reviewActivity(notes, events)]) {
      const list = map.get(review.scheduled) ?? []; list.push(review); map.set(review.scheduled, list);
    }
    return map;
  }, [notes, events, today]);
  const overdue = [...reviews.values()].flat().filter(r => r.status === "pending" && r.scheduled < today);
  const activity = useMemo(() => reviewActivity(notes, events), [notes, events]);
  function reviewCard(r: Review) {
    return <div key={r.id} className="home-review-card">
      <div className="home-review-meta"><time dateTime={r.source}>{r.source.slice(0,4)}年{fmtLong(r.source)}</time><span>{r.step + 1}回目</span></div>
      <a href={`/focus?date=${r.source}&view=review`} className="home-review-open">
        {r.preview || "学習ノート"}
      </a>
      {r.status === "pending" ? (
        !r.forecast && r.scheduled <= today && <div className="home-review-actions home-grades">
          {r.choices?.map(({ status, label, days }) => (
            <button key={status} disabled={saving || loading} className="home-review-done"
              onClick={() => void save({ kind: "review", source: r.source, step: r.step, scheduled: r.id.split(":")[2], status, today }).catch(() => {})}>
              {label}<span className="block text-xs">{days}日後</span>
            </button>
          ))}
        </div>
      ) : <div className="home-review-actions">
        <span className="home-review-result">{r.status === "done" ? "復習済" : "未実施"} {grades.find(g => g.status === r.grade)?.label}</span>
        <details className="home-review-edit"><summary>記録を変更</summary><div>
          {[...grades, { status: "missed", label: "未実施" }, { status: "pending", label: "未記録に戻す" }].map(option =>
            <button key={option.status} disabled={saving || loading || (r.grade ?? r.status) === option.status}
              onClick={() => void save({ kind: "review-update", id: r.id, status: option.status }).catch(() => {})}>{option.label}</button>)}
        </div></details>
      </div>}
    </div>;
  }
  const year = cursor.getFullYear(), month = cursor.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate(), start = (new Date(year, month, 1).getDay() + 6) % 7;
  const cells = Array.from({ length: Math.ceil((start + daysInMonth) / 7) * 7 }, (_, i) => { const day = i - start + 1; return day > 0 && day <= daysInMonth ? dateKey(new Date(year, month, day)) : null; });
  const selectedNote = noteMap.get(selected), selectedReviews = reviews.get(selected) ?? [];
  return <main className="calendar-home min-h-screen bg-[var(--paper)] text-[var(--ink)]">
    {error && <p role="alert" className="mx-auto max-w-[1600px] p-4 text-red-700">{error}</p>}
    <StudySummary cards={cards} selected={selected} times={times} disabled={saving || loading} save={save}/>
    <section className="home-calendar-layout mx-auto grid max-w-[1600px] items-stretch gap-2 p-2 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="calendar-shell blue-surface overflow-hidden rounded-xl border border-[var(--line)] bg-white shadow-sm"><div className="flex items-center justify-between border-b border-[var(--line)] px-3 py-2"><div><h1 className="text-xl font-black tracking-tight">{year}年 {month + 1}月</h1></div><div className="flex gap-2"><button aria-label="前の月" onClick={() => setCursor(new Date(year, month - 1, 1))} className="icon-btn"><ChevronLeft/></button><button onClick={() => { setCursor(new Date()); setSelected(today); }} className="blue-button rounded-xl border border-[var(--line)] px-4 text-sm font-bold">今日</button><button aria-label="次の月" onClick={() => setCursor(new Date(year, month + 1, 1))} className="icon-btn"><ChevronRight/></button></div></div>
        <div className="grid grid-cols-7 border-b border-[var(--line)] bg-[var(--wash)] text-center text-xs font-bold text-[var(--muted-foreground)]">{["月","火","水","木","金","土","日"].map(d => <div key={d} className="py-1.5">{d}</div>)}</div><div className="calendar-days grid grid-cols-7 auto-rows-fr">{cells.map((key, i) => key ? <div key={key} className={`calendar-cell ${key === selected ? "selected" : ""} ${key === today ? "today" : ""}`}>
          <button type="button" className="absolute inset-0" aria-label={fmtLong(key)} aria-pressed={key === selected} onClick={() => setSelected(key)}/>
          <div className="calendar-date flex items-start justify-between">
            <span className="day-number">{parseDate(key).getDate()}</span>
            {i % 7 === 6 && <WeeklyTotal sunday={key} times={times} loading={loading}/>}
          </div>
          <div className="mt-auto min-w-0 space-y-0.5 text-left">{times.find(t => t.date === key)?.minutes ? <span className="block text-[10px] font-bold">{times.find(t => t.date === key)?.minutes}分</span> : null}{noteMap.has(key) && <ContextMenu><ContextMenuTrigger asChild><a href={`/focus?date=${key}`} onClick={event => event.stopPropagation()} className="relative block truncate rounded-md bg-[var(--done-soft)] px-1.5 py-1 text-[11px] font-bold text-[var(--done)] hover:ring-1 hover:ring-[var(--done)]">● {noteMap.get(key)?.title || "タイトルなし"}</a></ContextMenuTrigger><ContextMenuContent><ContextMenuItem disabled={saving || loading} className="min-h-11 text-red-700" onSelect={() => { const note = noteMap.get(key); if (note && window.confirm(`${fmtLong(key)}のMarkdownノートを削除しますか？本文・タイトル・画像の関連付けを削除します。PDF・学習時間・復習履歴は残ります。`)) void save({ kind: "note-delete", date: key, updatedAt: note.updatedAt }).catch(() => {}); }}>削除する</ContextMenuItem></ContextMenuContent></ContextMenu>}{activity.some(r => r.scheduled === key && r.status === "done") && <span className="block truncate rounded-md bg-[var(--done-soft)] px-1.5 py-1 text-[11px] font-bold text-[var(--done)]">✓ 復習済 {activity.filter(r => r.scheduled === key && r.status === "done").length}件</span>}{reviews.get(key)?.some(r => r.status === "pending") && <span className="block truncate rounded-md bg-[var(--review-soft)] px-1.5 py-1 text-[11px] font-bold text-[var(--review)]">↻ 復習 {reviews.get(key)?.filter(r => r.status === "pending").length}件</span>}</div></div> : <div key={i} className="calendar-cell empty" />)}</div>{loading && <p className="p-5 text-sm text-[var(--muted-foreground)]">記録を読み込んでいます…</p>}</div>
      <aside className="calendar-sidebar grid content-start gap-2 sm:grid-cols-2 lg:grid-cols-1"><div className="blue-highlight rounded-xl bg-[var(--ink)] p-3 text-white shadow-sm"><div className="flex items-center justify-between gap-2"><h2 className="text-lg font-black">{fmtLong(selected)}</h2>{selectedNote && <span className="text-xs text-white/60">🍅 {selectedNote.pomodoros}</span>}</div>{selectedNote && <p className="mt-1 truncate text-sm text-white/80">{selectedNote.title || "タイトルなし"}</p>}<a href={`/focus?date=${selected}`} className="blue-button mt-2 flex min-h-11 items-center justify-center gap-2 rounded-lg bg-white px-3 text-sm font-bold text-[var(--ink)]"><NotebookPen size={16}/>学習を開く</a></div>
        <div className="home-reviews blue-surface rounded-xl border border-[var(--line)] bg-white p-3"><div className="flex items-center gap-2"><CalendarDays className="text-[var(--review)]" size={19}/><h3 className="font-black">復習</h3></div>
          {selectedReviews.length ? <div className="home-review-list mt-2 max-h-72 space-y-1.5 overflow-y-auto">{selectedReviews.map(reviewCard)}</div> : <p className="mt-2 text-sm leading-5 text-[var(--muted-foreground)]">予定なし</p>}</div>

        {overdue.length > 0 && <details className="home-overdue blue-surface rounded-xl border border-[var(--line)] bg-white p-3"><summary className="cursor-pointer text-sm font-bold">未記録の復習 · {overdue.length}件</summary><div className="home-review-list mt-2 max-h-72 space-y-1.5 overflow-y-auto">{overdue.map(reviewCard)}</div></details>}
      </aside>
    </section>
  </main>
}
