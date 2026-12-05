import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { dailyNotes } from "@/db/schema";
import { z } from "zod";
import { normalizeNote, type NoteImage } from "@/lib/notes";

export async function GET(request: Request) {
  try {
    const date = new URL(request.url).searchParams.get("date");
    const db = getDb();
    if (date) {
      const [note] = await db.select().from(dailyNotes).where(eq(dailyNotes.date, date)).limit(1);
      return Response.json({ note: note ? normalizeNote(note) : null });
    }
    const notes = await db.select().from(dailyNotes).orderBy(desc(dailyNotes.date)).limit(400);
    return Response.json({ notes: notes.map(normalizeNote) });
  } catch {
    return Response.json({ error: "記録を読み込めませんでした" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const parsed = z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      baseUpdatedAt: z.string().nullable().optional(),
      title: z.string().regex(/^[^\r\n]*$/).optional(),
      content: z.string().optional(),
      documentId: z.string().min(1).max(128).nullable().optional(),
      images: z.array(z.object({
        url: z.string().regex(/^\/api\/images\?key=[a-f0-9-]{36}$/),
        name: z.string(),
      })).optional(),
      imageWidths: z.record(z.string().max(4096), z.number().int().min(48).max(4096)).optional(),
      pomodorosDelta: z.literal(1).optional(),
    }).safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "記録の形式が不正です" }, { status: 400 });
    const body = parsed.data;
    const updatedAt = new Date().toISOString();
    const changes = {
      ...(body.documentId !== undefined ? { documentId: body.documentId } : {}),
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.content !== undefined ? { content: body.content } : {}),
      ...(body.images !== undefined ? { images: body.images as NoteImage[] } : {}),
      ...(body.imageWidths !== undefined ? { imageWidths: body.imageWidths } : {}),
      ...(body.pomodorosDelta === 1 ? { pomodoros: sql`${dailyNotes.pomodoros} + 1` } : {}),
      updatedAt,
    };
    const insert = getDb().insert(dailyNotes).values({
      date: body.date, documentId: body.documentId ?? null, title: body.title ?? null, content: body.content ?? "",
      images: body.images ?? [], imageWidths: body.imageWidths ?? {}, pomodoros: body.pomodorosDelta ?? 0, updatedAt,
    });
    const [note] = body.baseUpdatedAt === null
      ? await insert.onConflictDoNothing({ target: dailyNotes.date }).returning()
      : await insert.onConflictDoUpdate({ target: dailyNotes.date, set: changes,
          ...(body.baseUpdatedAt !== undefined ? { setWhere: eq(dailyNotes.updatedAt, body.baseUpdatedAt) } : {}),
        }).returning();
    if (!note) return Response.json({ error: "Mac側にも変更があります。端末の変更は保持されています" }, { status: 409 });
    return Response.json({ note: normalizeNote(note) });
  } catch {
    return Response.json({ error: "保存できませんでした" }, { status: 500 });
  }
}
