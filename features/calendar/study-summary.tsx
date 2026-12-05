"use client";
import { useState } from "react";
const choices = [{ label: "やる気がある", minutes: 60 }, { label: "普通", minutes: 30 }, { label: "飽きてきた", minutes: 15 }, { label: "本当にやりたくない", minutes: 5 }];
type Props = { selected: string; times: { date: string; minutes: number }[]; disabled: boolean; save: (body: object) => Promise<void> };
export default function StudySummary({ selected, times, disabled, save }: Props) {
  const total = times.reduce((sum, t) => sum + t.minutes, 0), target = 365 * 60;
  const daily = times.find(t => t.date === selected)?.minutes ?? 0;
  return <section className="mx-auto grid max-w-[1600px] items-stretch gap-2 px-2 pt-2 sm:grid-cols-2 lg:grid-cols-[1.1fr_1fr_1.1fr]">
    <div className="blue-surface min-w-0 rounded-xl border border-[var(--line)] bg-white p-3"><div className="flex flex-wrap items-baseline justify-between gap-x-2"><h2 className="text-sm font-bold">365時間</h2><p className="text-lg font-black">{Math.floor(total / 60)}時間{total % 60}分 <span className="text-xs font-normal text-[var(--muted-foreground)]">{(total / target * 100).toFixed(1)}%</span></p></div><progress aria-label="365時間への進捗" className="mt-1 block h-1.5 w-full accent-[var(--done)]" max={target} value={Math.min(total, target)}/><p className="mt-1 text-xs text-[var(--muted-foreground)]">{total >= target ? "目標達成！" : `あと${Math.floor((target - total) / 60)}時間${(target - total) % 60}分`}</p><TimeEntry key={`${selected}:${daily}`} selected={selected} daily={daily} disabled={disabled} save={save}/></div>
    <div className="blue-surface rounded-xl border border-[var(--line)] bg-white p-3"><h2 className="text-sm font-bold">意志力に頼らない仕組み</h2><ul className="mt-2 space-y-1 text-sm leading-5"><li>☕ コーヒーを入れたら教材を開く</li><li>🚃 電車に乗ったら単語帳を開く</li><li>🌙 寝る前にStudy-viewを開く</li></ul></div>
    <div className="blue-surface rounded-xl border border-[var(--line)] bg-white p-3 sm:col-span-2 lg:col-span-1"><h2 className="text-sm font-bold">飽きた時の事前の行動</h2><div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-2">{choices.map(c => <button key={c.minutes} aria-label={`${c.label}：${c.minutes}分を記録`} disabled={disabled || daily + c.minutes > 1440 || selected > localToday()} onClick={() => void save({ kind: "time", date: selected, baseMinutes: daily, minutes: daily + c.minutes }).catch(() => {})} className="blue-button habit-choice flex min-h-11 items-center justify-between gap-1 rounded-lg bg-[var(--wash)] px-2 text-left text-xs disabled:opacity-40"><span>{c.label}</span><strong className="shrink-0 text-sm">+{c.minutes}分</strong></button>)}</div></div>
  </section>;

}
function localToday() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
function TimeEntry({ selected, daily, disabled, save }: { selected: string; daily: number; disabled: boolean; save: Props["save"] }) {
  const [minutes, setMinutes] = useState(String(daily));
  const [saved, setSaved] = useState(false);
  return <form className="mt-2 flex flex-wrap items-center gap-1.5" onSubmit={e => { e.preventDefault(); void save({ kind: "time", date: selected, baseMinutes: daily, minutes: Number(minutes) }).then(() => setSaved(true)).catch(() => {}); }}><label className="text-xs font-bold" htmlFor="study-minutes">{selected.slice(5).replace("-", "/")} 合計</label><input id="study-minutes" type="number" inputMode="numeric" min="0" max="1440" step="1" required value={minutes} onChange={e => { setMinutes(e.target.value); setSaved(false); }} className="min-h-11 w-20 rounded-lg border border-[var(--line)] px-2 text-base"/><span className="text-xs">分</span><button disabled={disabled || selected > localToday()} className="blue-primary min-h-11 rounded-lg bg-[var(--ink)] px-3 text-xs font-bold text-white disabled:opacity-40">保存</button><span aria-live="polite" className="text-xs">{saved ? "保存済み" : ""}</span></form>;
}
