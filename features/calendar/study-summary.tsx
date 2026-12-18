"use client";
import { useEffect, useState } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { ChevronLeft, ChevronRight, Pencil, Plus } from "lucide-react";
import { Dialog } from "radix-ui";
type Card = { id: string; title: string; content: string };
type Props = { cards: Card[]; selected: string; times: { date: string; minutes: number }[]; disabled: boolean; save: (body: object) => Promise<void> };
export default function StudySummary({ cards, selected, times, disabled, save }: Props) {
  const total = times.reduce((sum, t) => sum + t.minutes, 0), target = 365 * 60;
  const daily = times.find(t => t.date === selected)?.minutes ?? 0;
  return <section className="mx-auto grid max-w-[1600px] grid-cols-1 items-stretch gap-2 px-2 pt-2 lg:grid-cols-[minmax(280px,1fr)_minmax(0,2fr)]">
    <div className="blue-surface min-w-0 rounded-xl border border-[var(--line)] bg-white p-3"><div className="flex flex-wrap items-baseline justify-between gap-x-2"><h2 className="text-sm font-bold">目標 365時間</h2><p className="text-lg font-black">{Math.floor(total / 60)}時間{total % 60}分 <span className="text-xs font-normal text-[var(--muted-foreground)]">{(total / target * 100).toFixed(1)}%</span></p></div><progress aria-label="365時間への進捗" className="mt-1 block h-1.5 w-full accent-[var(--done)]" max={target} value={Math.min(total, target)}/><p className="mt-1 text-xs text-[var(--muted-foreground)]">{total >= target ? "目標達成！" : `あと${Math.floor((target - total) / 60)}時間${(target - total) % 60}分`}</p><TimeEntry key={`${selected}:${daily}`} selected={selected} daily={daily} disabled={disabled} save={save}/></div>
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
  { id: "review-schedule", title: "復習日はどう決まる？（SM-2方式）", content: "ノートごとに学習の翌日が初回。「普通」なら次は6日後、その次は15日後です。1年以上前のノートも最長365日間隔で続きます。\n\n「忘れた」は翌日からやり直し。思い出せたら、初回は6日後、以降は前の間隔に倍率を掛け、端数を切り上げます。\n\n倍率は2.5から開始。「忘れた」で−0.32、「難しい」で−0.14、「普通」で維持、「簡単」で＋0.1（最低1.3）。\n\n未記録は今日に繰り越し、実施日から再計算します。仮予定は「普通」を想定。旧「やった」の後は従来の5回目まで元の間隔を引き継ぎ、新しい評価から切り替わります。" },
];
function CardRail({ cards, disabled, save }: Pick<Props, "cards" | "disabled" | "save">) {
  const [viewport, carousel] = useEmblaCarousel({
    loop: true, align: (_, width) => width * 0.18,
    breakpoints: { "(prefers-reduced-motion: reduce)": { duration: 0 } },
  });
  const [editing, setEditing] = useState<Card | null>(null);
  const [error, setError] = useState("");
  const visible = [...defaults.map(card => cards.find(c => c.id === card.id) ?? card),
    ...cards.filter(card => !defaults.some(c => c.id === card.id))];

  useEffect(() => {
    if (!carousel) return;
    function highlight() {
      if (!carousel) return;
      const slides = carousel.slideNodes();
      const count = Math.round(carousel.rootNode().clientWidth / slides[0].offsetWidth - .36);
      slides.forEach((slide, i) => {
        const active = (i - carousel.selectedScrollSnap() + slides.length) % slides.length < count;
        slide.toggleAttribute("inert", !active);
        slide.classList.toggle("current", active);
      });
    }
    highlight();
    carousel.on("select", highlight).on("reInit", highlight);
    return () => { carousel.off("select", highlight).off("reInit", highlight); };
  }, [carousel]);

  function edit(card: Card) {
    setError("");
    setEditing(card);
  }

  return <section className="study-deck" aria-label="学習カード">
    <div ref={viewport} className="overflow-hidden">
      <div className="flex touch-pan-y">
        {visible.map((card, index) => <div key={card.id} className="deck-slide">
          <article>
            <header>
              <small>{String(index + 1).padStart(2, "0")}</small>
              <h2 className="truncate">{card.title}</h2>
              <button disabled={disabled} aria-label={card.title + "を編集"} onClick={() => edit(card)}>
                <Pencil size={15}/>
              </button>
            </header>
            <p tabIndex={0}>{card.content}</p>
          </article>
        </div>)}
      </div>
    </div>
    <button className="deck-arrow left-0" aria-label="前のカード" onClick={() => carousel?.scrollPrev()}><ChevronLeft/></button>
    <button className="deck-arrow right-0" aria-label="次のカード" onClick={() => carousel?.scrollNext()}><ChevronRight/></button>
    <button className="deck-add" title="カードを追加" aria-label="カードを追加" disabled={disabled}
      onClick={() => edit({ id: crypto.getRandomValues(new Uint32Array(4)).join("-"), title: "", content: "" })}>
      <Plus size={19}/>
    </button>
    <Dialog.Root open={!!editing} onOpenChange={open => { if (!open && !disabled) setEditing(null); }}>
      {editing && <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-950/40"/>
        <Dialog.Content aria-describedby={undefined} className="fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[min(92vw,480px)] -translate-1/2 overflow-auto rounded-2xl bg-white p-5 shadow-xl"
          onInteractOutside={e => e.preventDefault()}>
          <Dialog.Title className="mb-3 font-bold">{visible.some(c => c.id === editing.id) ? "カードを編集" : "カードを追加"}</Dialog.Title>
          <form className="grid gap-3" onSubmit={async e => {
            e.preventDefault();
            try {
              await save({ kind: "card", ...editing });
              setEditing(null);
              if (!visible.some(c => c.id === editing.id)) requestAnimationFrame(() => {
                carousel?.reInit();
                carousel?.scrollTo(visible.length);
              });
            } catch { setError("保存できませんでした。もう一度保存してください。"); }
          }}>
            <label className="grid gap-1 text-sm">タイトル
              <input required disabled={disabled} maxLength={100} value={editing.title}
                onChange={e => setEditing({ ...editing, title: e.target.value })} className="min-h-11 rounded-lg border p-2 text-base"/>
            </label>
            <label className="grid gap-1 text-sm">内容
              <textarea disabled={disabled} maxLength={5000} rows={5} value={editing.content}
                onChange={e => setEditing({ ...editing, content: e.target.value })} className="rounded-lg border p-2 text-base"/>
            </label>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <Dialog.Close disabled={disabled} type="button" className="blue-button min-h-11 rounded-lg px-4">キャンセル</Dialog.Close>
              <button disabled={disabled || !editing.title.trim()} className="blue-primary min-h-11 rounded-lg px-4">保存</button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>}
    </Dialog.Root>
  </section>;
}
