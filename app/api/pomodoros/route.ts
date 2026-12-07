import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { dailyNotes, pomodoroSessions } from "@/db/schema";
import { validDate } from "@/lib/study-plan";
import { normalizeNote } from "@/lib/notes";

const input = z.object({
  id: z.string().uuid(), date: z.string().refine(validDate), minutes: z.number().int().min(1).max(25),
});

export async function POST(request: Request) {
  try {
    const parsed = input.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "完了記録の形式が不正です" }, { status: 400 });
    const db = getDb(), body = parsed.data;
    // The trigger and session insert are one atomic statement, including on retries.
    await db.insert(pomodoroSessions).values({ ...body, completedAt: new Date().toISOString() }).onConflictDoNothing();
    const [note] = await db.select().from(dailyNotes).where(eq(dailyNotes.date, body.date));
    const sessions = await db.select().from(pomodoroSessions).where(eq(pomodoroSessions.date, body.date));
    return Response.json({ note: note ? normalizeNote(note) : null, pomodoros: sessions.filter(s => s.minutes === 25).length });
  } catch {
    return Response.json({ error: "学習時間を保存できませんでした（1日の上限は1440分です）。再試行してください" }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get("date") ?? "";
  if (!validDate(date)) return Response.json({ error: "日付が不正です" }, { status: 400 });
  try {
    const sessions = await getDb().select().from(pomodoroSessions).where(eq(pomodoroSessions.date, date));
    return Response.json({ pomodoros: sessions.filter(s => s.minutes === 25).length });
  } catch { return Response.json({ error: "回数を読み込めませんでした" }, { status: 500 }); }
}
