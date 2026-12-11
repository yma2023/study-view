export type ReviewEvent = { id: string; source: string; step: number; scheduled: string; status: "done" | "missed" | "pending"; nextDate: string };
export type Review = { id: string; source: string; step: number; scheduled: string; preview: string; status: "pending" | "done" | "missed" };
export const reviewGaps = [1, 3, 7, 14, 30];
export function addDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function validDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
export function planReviews(notes: { date: string; title: string }[], events: ReviewEvent[], today?: string): Review[] {
  const history = new Map(events.filter(e => e.status !== "pending").map(e => [e.id, e]));
  const result: Review[] = [];
  for (const note of notes) {
    let previous = note.date;
    for (let step = 0; step < reviewGaps.length; step++) {
      let scheduled = addDays(previous, reviewGaps[step] - (reviewGaps[step - 1] ?? 0));
      for (;;) {
        const id = `${note.date}:${step}:${scheduled}`;
        const event = history.get(id);
        // Keep the original ID so completion still records against the original schedule.
        const due = !event && today && scheduled < today ? today : scheduled;
        result.push({ id, source: note.date, step, scheduled: due, preview: note.title || "タイトルなし", status: event?.status ?? "pending" });
        if (!event) { previous = due; break; }
        if (event.status === "done") { previous = event.nextDate; break; }
        scheduled = event.nextDate;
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
    preview: titles.get(event.source) || "学習ノート", status: event.status,
  }));
}
