"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, NotebookPen, ArrowUpRight } from "lucide-react";

import type { Note } from "@/lib/notes";
import { grades, planReviews, reviewActivity, type ReviewEvent, type Review } from "@/lib/study-plan";
import { ContextMenu, ContextMenuTrigger, ContextMenuContent, ContextMenuItem } from "@/components/ui/context-menu";
import StudySummary from "./study-summary";
const pad = (n: number) => String(n).padStart(2, "0");
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDate = (s: string) => { const [y,m,d] = s.split("-").map(Number); return new Date(y,m-1,d); };
const fmtLong = (s: string) => new Intl.DateTimeFormat("ja-JP", { month: "long", day: "numeric", weekday: "short" }).format(parseDate(s));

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
      <a href={`/focus?date=${r.source}&view=review`} className="home-review-open" aria-label={`${r.source.slice(0,4)}年{fmtLong(r.source)}のPDFとMarkdownを開く`}>
        <div className="home-review-meta"><time dateTime={r.source}>{r.source.slice(0,4)}年{fmtLong(r.source)}</time><span>{r.step + 1}回目</span></div>
        <p className="home-review-title">{r.preview || "学習ノート"}</p>
        <span className="home-review-open-label"><NotebookPen size={14}/>教材とノートを開く<ArrowUpRight size={14}/></span>
      </a>
      {r.reason && <p className="px-3 pb-2 text-xs text-slate-600">{r.forecast && "仮予定 · "}{r.reason}</p>}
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
  const daysInMonth = new Date(year, month + 1, 0).getDate(), start = new Date(year, month, 1).getDay();
  const cells = Array.from({ length: Math.ceil((start + daysInMonth) / 7) * 7 }, (_, i) => { const day = i - start + 1; return day > 0 && day <= daysInMonth ? dateKey(new Date(year, month, day)) : null; });
  const selectedNote = noteMap.get(selected), selectedReviews = reviews.get(selected) ?? [];
  return <main className="calendar-home min-h-screen bg-[var(--paper)] text-[var(--ink)]">
    {error && <p role="alert" className="mx-auto max-w-[1600px] p-4 text-red-700">{error}</p>}
    <StudySummary cards={cards} selected={selected} times={times} disabled={saving || loading} save={save}/>
    <section className="home-calendar-layout mx-auto grid max-w-[1600px] items-stretch gap-2 p-2 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="calendar-shell blue-surface overflow-hidden rounded-xl border border-[var(--line)] bg-white shadow-sm"><div className="flex items-center justify-between border-b border-[var(--line)] px-3 py-2"><div><h1 className="text-xl font-black tracking-tight">{year}年 {month + 1}月</h1></div><div className="flex gap-2"><button aria-label="前の月" onClick={() => setCursor(new Date(year, month - 1, 1))} className="icon-btn"><ChevronLeft/></button><button onClick={() => { setCursor(new Date()); setSelected(today); }} className="blue-button rounded-xl border border-[var(--line)] px-4 text-sm font-bold">今日</button><button aria-label="次の月" onClick={() => setCursor(new Date(year, month + 1, 1))} className="icon-btn"><ChevronRight/></button></div></div>
        <div className="grid grid-cols-7 border-b border-[var(--line)] bg-[var(--wash)] text-center text-xs font-bold text-[var(--muted-foreground)]">{["日","月","火","水","木","金","土"].map(d => <div key={d} className="py-1.5">{d}</div>)}</div><div className="grid grid-cols-7">{cells.map((key, i) => key ? <div key={key} role="button" aria-pressed={key === selected} tabIndex={0} onClick={() => setSelected(key)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") setSelected(key) }} className={`calendar-cell ${key === selected ? "selected" : ""} ${key === today ? "today" : ""}`}><span className="day-number">{parseDate(key).getDate()}</span><div className="mt-auto space-y-1 text-left">{times.find(t => t.date === key)?.minutes ? <span className="block text-[10px] font-bold">{times.find(t => t.date === key)?.minutes}分</span> : null}{noteMap.has(key) && <ContextMenu><ContextMenuTrigger asChild><a href={`/focus?date=${key}`} onClick={event => event.stopPropagation()} className="block truncate rounded-md bg-[var(--done-soft)] px-1.5 py-1 text-[11px] font-bold text-[var(--done)] hover:ring-1 hover:ring-[var(--done)]">● {noteMap.get(key)?.title || "タイトルなし"}</a></ContextMenuTrigger><ContextMenuContent><ContextMenuItem disabled={saving || loading} className="min-h-11 text-red-700" onSelect={() => { const note = noteMap.get(key); if (note && window.confirm(`${fmtLong(key)}のMarkdownノートを削除しますか？本文・タイトル・画像の関連付けを削除します。PDF・学習時間・復習履歴は残ります。`)) void save({ kind: "note-delete", date: key, updatedAt: note.updatedAt }).catch(() => {}); }}>削除する</ContextMenuItem></ContextMenuContent></ContextMenu>}{activity.some(r => r.scheduled === key && r.status === "done") && <span className="block truncate rounded-md bg-[var(--done-soft)] px-1.5 py-1 text-[11px] font-bold text-[var(--done)]">✓ 復習済 {activity.filter(r => r.scheduled === key && r.status === "done").length}件</span>}{reviews.get(key)?.some(r => r.status === "pending") && <span className="block truncate rounded-md bg-[var(--review-soft)] px-1.5 py-1 text-[11px] font-bold text-[var(--review)]">↻ 復習 {reviews.get(key)?.filter(r => r.status === "pending").length}件</span>}</div></div> : <div key={i} className="calendar-cell empty" />)}</div>{loading && <p className="p-5 text-sm text-[var(--muted-foreground)]">記録を読み込んでいます…</p>}</div>
      <aside className="calendar-sidebar grid content-start gap-2 sm:grid-cols-2 lg:grid-cols-1"><div className="blue-highlight rounded-xl bg-[var(--ink)] p-3 text-white shadow-sm"><div className="flex items-center justify-between gap-2"><h2 className="text-lg font-black">{fmtLong(selected)}</h2>{selectedNote && <span className="text-xs text-white/60">🍅 {selectedNote.pomodoros}</span>}</div>{selectedNote && <p className="mt-1 truncate text-sm text-white/80">{selectedNote.title || "タイトルなし"}</p>}<a href={`/focus?date=${selected}`} className="blue-button mt-2 flex min-h-11 items-center justify-center gap-2 rounded-lg bg-white px-3 text-sm font-bold text-[var(--ink)]"><NotebookPen size={16}/>学習を開く</a></div>
        <div className="home-reviews blue-surface rounded-xl border border-[var(--line)] bg-white p-3"><div className="flex items-center gap-2"><CalendarDays className="text-[var(--review)]" size={19}/><h3 className="font-black">復習</h3></div>
          <details className="shrink-0 text-xs leading-5 text-slate-600">
            <summary className="min-h-11 cursor-pointer py-3 font-bold text-blue-800">復習日はどう決まる？（SM-2方式）</summary>
            <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg bg-blue-50 p-2">
              <p>ノートごとに学習の翌日が初回。「普通」なら次は6日後、その次は15日後です。1年以上前のノートも最長365日間隔で続きます。</p>
              <p>「忘れた」は翌日からやり直し。思い出せたら、初回は6日後、以降は前の間隔に倍率を掛け、端数を切り上げます。</p>
              <p>倍率は2.5から開始。「忘れた」で−0.32、「難しい」で−0.14、「普通」で維持、「簡単」で＋0.1（最低1.3）。</p>
              <p>未記録は今日に繰り越し、実施日から再計算します。仮予定は「普通」を想定。旧「やった」の後は従来の5回目まで元の間隔を引き継ぎ、新しい評価から切り替わります。</p>
            </div>
          </details>
          {selectedReviews.length ? <div className="home-review-list mt-2 max-h-72 space-y-1.5 overflow-y-auto">{selectedReviews.map(reviewCard)}</div> : <p className="mt-2 text-sm leading-5 text-[var(--muted-foreground)]">予定なし</p>}</div>

        {overdue.length > 0 && <details className="home-overdue blue-surface rounded-xl border border-[var(--line)] bg-white p-3"><summary className="cursor-pointer text-sm font-bold">未記録の復習 · {overdue.length}件</summary><div className="home-review-list mt-2 max-h-72 space-y-1.5 overflow-y-auto">{overdue.map(reviewCard)}</div></details>}
      </aside>
    </section>
  </main>
}
