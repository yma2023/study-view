import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { dailyNotes, reviewHistory, studyTimes, studyCards } from "@/db/schema";
import { normalizeNote } from "@/lib/notes";
import { addDays, planReviews, validDate } from "@/lib/study-plan";

export async function GET() {
  try {
    const db = getDb();
    const [notes, events, times, cards] = await Promise.all([db.select().from(dailyNotes), db.select().from(reviewHistory), db.select().from(studyTimes), db.select().from(studyCards)]);
    return Response.json({ notes: notes.map(normalizeNote).filter(n => n.title || n.content || n.images.length || n.documentId), events, times, cards }, { headers: { "Cache-Control": "no-store" } });
  } catch { return Response.json({ error: "学習記録を読み込めませんでした" }, { status: 500 }); }
}
const date = z.string().refine(validDate);
const input = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("card"), id: z.string().min(1).max(100), title: z.string().trim().min(1).max(100), content: z.string().max(5000) }),
  z.object({ kind: z.literal("note-delete"), date, updatedAt: z.string().min(1) }),
  z.object({ kind: z.literal("review-update"), id: z.string().min(1), status: z.enum(["again", "hard", "good", "easy", "done", "missed", "pending"]) }),
  z.object({ kind: z.literal("time"), date, minutes: z.number().int().min(0).max(1440), baseMinutes: z.number().int().min(0).max(1440) }),
  z.object({ kind: z.literal("review"), source: date, step: z.number().int().min(0), scheduled: date, status: z.enum(["again", "hard", "good", "easy", "done", "missed"]), today: date }),
]);
export async function POST(request: Request) {
  try {
    const parsed = input.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "入力内容を確認してください" }, { status: 400 });
    const body = parsed.data, db = getDb();
    if (body.kind === "card") {
      await db.insert(studyCards).values({ id: body.id, title: body.title, content: body.content }).onConflictDoUpdate({ target: studyCards.id, set: { title: body.title, content: body.content } });
    } else if (body.kind === "note-delete") {
      const deleted = await db.delete(dailyNotes).where(and(eq(dailyNotes.date, body.date), eq(dailyNotes.updatedAt, body.updatedAt))).returning();
      if (!deleted.length) return Response.json({ error: "ノートが更新されています。再読み込みして確認してください" }, { status: 409 });
    } else if (body.kind === "review-update") {
      const [event] = await db.select().from(reviewHistory).where(eq(reviewHistory.id, body.id));
      if (!event) return Response.json({ error: "記録が見つかりません" }, { status: 404 });
      const actionDate = event.status === "missed" ? addDays(event.nextDate, -1) : event.nextDate;
      await db.update(reviewHistory).set({ status: body.status, nextDate: body.status === "missed" ? addDays(actionDate, 1) : actionDate }).where(eq(reviewHistory.id, body.id));
    } else if (body.kind === "time") {
      const [saved] = await db.insert(studyTimes).values({ date: body.date, minutes: body.minutes }).onConflictDoUpdate({ target: studyTimes.date, set: { minutes: body.minutes }, setWhere: eq(studyTimes.minutes, body.baseMinutes) }).returning();
      if (!saved) return Response.json({ error: "別の画面で更新されています。再読み込みしてください" }, { status: 409 });
    } else {
      if (body.scheduled > body.today) return Response.json({ error: "未来の復習はまだ記録できません" }, { status: 400 });
      const [note] = await db.select().from(dailyNotes).where(eq(dailyNotes.date, body.source));
      if (!note) return Response.json({ error: "学習記録が見つかりません" }, { status: 404 });
      const events = await db.select().from(reviewHistory).where(eq(reviewHistory.source, body.source));
      const id = `${body.source}:${body.step}:${body.scheduled}`;
      const plan = planReviews([normalizeNote(note)], events);
      if (plan.some(r => r.step < body.step && r.status === "pending") || !plan.some(r => r.id === id && r.status === "pending")) return Response.json({ error: "予定が更新されています。再読み込みしてください" }, { status: 409 });
      const [saved] = await db.insert(reviewHistory).values({ id, source: body.source, step: body.step, scheduled: body.scheduled, status: body.status, nextDate: body.status === "missed" ? addDays(body.today, 1) : body.today }).onConflictDoUpdate({ target: reviewHistory.id, set: { status: body.status, nextDate: body.status === "missed" ? addDays(body.today, 1) : body.today }, setWhere: eq(reviewHistory.status, "pending") }).returning();
      if (!saved) return Response.json({ error: "記録済みです。再読み込みしてください" }, { status: 409 });
    }
    return Response.json({ ok: true });
  } catch { return Response.json({ error: "保存できませんでした。もう一度お試しください" }, { status: 500 }); }
}
