"use client";
import { useRef, useState } from "react";
type Card = { id: string; title: string; content: string };
type Props = { cards: Card[]; selected: string; times: { date: string; minutes: number }[]; disabled: boolean; save: (body: object) => Promise<void> };
export default function StudySummary({ cards, selected, times, disabled, save }: Props) {
  const total = times.reduce((sum, t) => sum + t.minutes, 0), target = 365 * 60;
  const daily = times.find(t => t.date === selected)?.minutes ?? 0;
  return <section className="mx-auto grid max-w-[1600px] items-stretch gap-2 px-2 pt-2 lg:grid-cols-[minmax(280px,1fr)_minmax(0,2fr)]">
    <div className="blue-surface min-w-0 rounded-xl border border-[var(--line)] bg-white p-3"><div className="flex flex-wrap items-baseline justify-between gap-x-2"><h2 className="text-sm font-bold">365時間</h2><p className="text-lg font-black">{Math.floor(total / 60)}時間{total % 60}分 <span className="text-xs font-normal text-[var(--muted-foreground)]">{(total / target * 100).toFixed(1)}%</span></p></div><progress aria-label="365時間への進捗" className="mt-1 block h-1.5 w-full accent-[var(--done)]" max={target} value={Math.min(total, target)}/><p className="mt-1 text-xs text-[var(--muted-foreground)]">{total >= target ? "目標達成！" : `あと${Math.floor((target - total) / 60)}時間${(target - total) % 60}分`}</p><TimeEntry key={`${selected}:${daily}`} selected={selected} daily={daily} disabled={disabled} save={save}/></div>
    <CardRail cards={cards} disabled={disabled} save={save}/>
  </section>;

}
function localToday() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
function TimeEntry({ selected, daily, disabled, save }: { selected: string; daily: number; disabled: boolean; save: Props["save"] }) {
  const [minutes, setMinutes] = useState(String(daily));
  const [saved, setSaved] = useState(false);
  return <form className="mt-2 flex flex-wrap items-center gap-1.5" onSubmit={e => { e.preventDefault(); void save({ kind: "time", date: selected, baseMinutes: daily, minutes: Number(minutes) }).then(() => setSaved(true)).catch(() => {}); }}><label className="text-xs font-bold" htmlFor="study-minutes">{selected.slice(5).replace("-", "/")} 合計</label><input id="study-minutes" type="number" inputMode="numeric" min="0" max="1440" step="1" required value={minutes} onChange={e => { setMinutes(e.target.value); setSaved(false); }} className="min-h-11 w-20 rounded-lg border border-[var(--line)] px-2 text-base"/><span className="text-xs">分</span><button disabled={disabled || selected > localToday()} className="blue-primary min-h-11 rounded-lg bg-[var(--ink)] px-3 text-xs font-bold text-white disabled:opacity-40">保存</button><span aria-live="polite" className="text-xs">{saved ? "保存済み" : ""}</span></form>;
}

const defaults: Card[] = [
  { id: "habit", title: "意志力に頼らない仕組み", content: "☕ コーヒーを入れたら教材を開く\n🚃 電車に乗ったら単語帳を開く\n🌙 寝る前にStudy-viewを開く" },
  { id: "bored", title: "飽きた時の事前の行動", content: "やる気がある　60分\n普通　30分\n飽きてきた　15分\n本当にやりたくない　5分" },
  { id: "weekday", title: "平日の勉強時間の目安", content: "45分／日\n365時間を1年で目指す場合の目安。\n平日5日 × 45分 ＋ 休日2日 × 100分" },
  { id: "weekend", title: "休日の勉強時間の目安", content: "100分／日\n週に合計7時間5分。52週で約368時間。\n自分の予定に合わせて調整しよう。" },
];
function CardRail({ cards, disabled, save }: Pick<Props, "cards" | "disabled" | "save">) {
  const rail = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState<Card | null>(null);
  const [error, setError] = useState("");
  const visible = [...defaults.map(card => cards.find(c => c.id === card.id) ?? card), ...cards.filter(card => !defaults.some(c => c.id === card.id))];
  return <div className="min-w-0">
    <div className="mb-1 flex items-center justify-between gap-2"><p className="text-xs">学習のカード</p><div className="flex gap-1"><button type="button" aria-label="前のカード" className="blue-button min-h-11 min-w-11 rounded-lg" onClick={() => rail.current?.scrollBy({ left: -320, behavior: "auto" })}>←</button><button type="button" aria-label="次のカード" className="blue-button min-h-11 min-w-11 rounded-lg" onClick={() => rail.current?.scrollBy({ left: 320, behavior: "auto" })}>→</button><button type="button" disabled={disabled} className="blue-button min-h-11 rounded-lg px-3 text-sm" onClick={() => { setError(""); setEditing({ id: crypto.randomUUID(), title: "", content: "" }); }}>＋ カードを追加</button></div></div>
    <div ref={rail} className="flex snap-x snap-mandatory gap-2 overflow-x-auto p-1 pb-3" aria-label="学習カード一覧" tabIndex={0}>
      {visible.map(card => <article key={card.id} className="blue-surface w-[300px] max-w-[85vw] shrink-0 snap-start rounded-xl border border-[var(--line)] bg-white p-3"><div className="flex items-start justify-between gap-2"><h2 className="text-sm font-bold break-words">{card.title}</h2><button type="button" disabled={disabled} aria-label={`${card.title}を編集`} className="blue-button min-h-11 shrink-0 rounded-lg px-3 text-xs" onClick={() => { setError(""); setEditing({ ...card }); }}>編集</button></div><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">{card.content}</p></article>)}
    </div>
    {editing && <div className="blue-surface mt-2 rounded-xl border p-3"><form onSubmit={e => { e.preventDefault(); setError(""); void save({ kind: "card", ...editing }).then(() => setEditing(null)).catch(() => setError("保存できませんでした。内容を残しています。もう一度保存してください。")); }} className="grid gap-2"><label className="grid gap-1 text-sm">タイトル<input autoFocus required maxLength={100} value={editing.title} onChange={e => setEditing({ ...editing, title: e.target.value })} className="min-h-11 rounded-lg border p-2 text-base"/></label><label className="grid gap-1 text-sm">内容<textarea maxLength={5000} rows={5} value={editing.content} onChange={e => setEditing({ ...editing, content: e.target.value })} className="rounded-lg border p-2 text-base"/></label>{error && <p role="alert" className="text-sm text-red-700">{error}</p>}<div className="flex gap-2"><button disabled={disabled || !editing.title.trim()} className="blue-primary min-h-11 rounded-lg px-4">保存</button><button type="button" disabled={disabled} className="blue-button min-h-11 rounded-lg px-4" onClick={() => setEditing(null)}>キャンセル</button></div></form></div>}
  </div>;
}
