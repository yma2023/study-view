export const grades = [
  { status: "again", label: "忘れた", delta: -32 },
  { status: "hard", label: "難しい", delta: -14 },
  { status: "good", label: "普通", delta: 0 },
  { status: "easy", label: "簡単", delta: 10 },
] as const;
type Grade = typeof grades[number]["status"];
export type ReviewEvent = { id: string; source: string; step: number; scheduled: string; status: Grade | "done" | "missed" | "pending"; nextDate: string };
export type Review = { id: string; source: string; step: number; scheduled: string; preview: string; grade?: Grade; forecast?: boolean; choices?: { status: Grade; label: string; days: number }[]; status: "pending" | "done" | "missed" };
// SM-2 quality 2/3/4/5. Store ease in hundredths to avoid rounding drift.
function advance(interval: number, ease: number, grade: typeof grades[number]) {
  const factor = Math.max(130, ease + grade.delta);
  const days = grade.status === "again" ? 1 : interval === 1 ? 6
    : Math.min(365, Math.ceil(interval * factor / 100));
  return { days, factor };
}

function outcome(status: ReviewEvent["status"]) {
  const grade = grades.find(g => g.status === status)?.status;
  return { grade, status: status === "missed" || status === "pending" ? status : "done" as const };
}

export function addDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function weeklyStudyTime(sunday: string, times: { date: string; minutes: number }[]) {
  const monday = addDays(sunday, -6);
  const total = times.reduce((sum, entry) =>
    entry.date >= monday && entry.date <= sunday ? sum + entry.minutes : sum, 0);
  return { monday, hours: Math.floor(total / 60), minutes: total % 60 };
}

export function validDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
export function planReviews(notes: { date: string; title: string }[], events: ReviewEvent[], today?: string): Review[] {
  const history = new Map(events.filter(e => e.status !== "pending").map(e => [e.id, e]));
  const result: Review[] = [];
  for (const note of notes) {
    let previous = note.date;
    let interval = 1;
    let ease = 250;
    let forecasts = 0;
    // Only bound speculative dates. Replay all recorded rounds, including old five-step plans.
    for (let step = 0; forecasts < 10; step++) {
      let scheduled = addDays(previous, interval);
      for (;;) {
        const id = `${note.date}:${step}:${scheduled}`;
        const event = history.get(id);
        const due = !event && today && scheduled < today ? today : scheduled;
        const choices = grades.map(g => ({ status: g.status, label: g.label, days: advance(interval, ease, g).days }));
        result.push({ id, source: note.date, step, scheduled: due, preview: note.title || "タイトルなし",
          ...outcome(event?.status ?? "pending"), choices, forecast: forecasts > 0 });
        if (event?.status === "missed") {
          scheduled = event.nextDate;
          continue;
        }
        previous = event?.nextDate ?? due;
        if (!event) forecasts++;
        const grade = grades.find(g => g.status === event?.status) ?? grades[2];
        const next = advance(interval, ease, grade);
        ease = next.factor;
        const legacy = event?.status === "done" ? [2, 4, 7, 16][step] : undefined;
        interval = legacy ?? next.days;
        break;
      }
    }
  }
  return result;
}

// Recorded activity belongs to the action day, independently of recalculated plans.
export function reviewActivity(notes: { date: string; title: string }[], events: ReviewEvent[]): Review[] {
  const titles = new Map(notes.map(note => [note.date, note.title]));
  return events.filter(event => event.status !== "pending").map(event => ({
    id: event.id, source: event.source, step: event.step,
    scheduled: event.status === "missed" ? addDays(event.nextDate, -1) : event.nextDate,
    preview: titles.get(event.source) || "学習ノート", ...outcome(event.status),
  }));
}
