import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import * as plan from "../lib/study-plan.ts";
import { normalizeNote } from "../lib/notes.ts";
test("study API persists time, rejects stale edits, and records reviews once in order", async () => {
  const { default: ts } = await import("typescript");
  const { drizzle } = await import("drizzle-orm/sqlite-proxy");
  const load = async (path, replacements = []) => {
    let source = readFileSync(new URL(path, import.meta.url), "utf8");
    for (const [from, to] of replacements) source = source.replace(from, to);
    const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } });
    return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
  };
  const schema = await load("../db/schema.ts", [['"drizzle-orm/sqlite-core"', JSON.stringify(import.meta.resolve("drizzle-orm/sqlite-core"))]]);
  const db = new DatabaseSync(":memory:");
  for (const file of readdirSync(new URL("../drizzle", import.meta.url)).filter(f => f.endsWith(".sql")).sort()) db.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  db.exec("INSERT INTO daily_notes(date,title,content,updated_at) VALUES ('2026-12-01','単語','本文','2026-12-01')");
  const proxy = drizzle(async (sql, params, method) => {
    const stmt = db.prepare(sql);
    if (method === "run") { stmt.run(...params); return { rows: [] }; }
    stmt.setReturnArrays(true);
    return { rows: method === "get" ? stmt.get(...params) : stmt.all(...params) };
  });
  globalThis.__studyTest = { getDb: () => proxy, ...schema, ...plan, normalizeNote };
  try {
    const api = await load("../app/api/study/route.ts", [
      ['"drizzle-orm"', JSON.stringify(import.meta.resolve("drizzle-orm"))],
      ['"zod"', JSON.stringify(import.meta.resolve("zod"))],
      ['import { getDb } from "@/db";', 'const { getDb } = globalThis.__studyTest;'],
      ['import { dailyNotes, reviewHistory, studyTimes, studyCards } from "@/db/schema";', 'const { dailyNotes, reviewHistory, studyTimes, studyCards } = globalThis.__studyTest;'],
      ['import { normalizeNote } from "@/lib/notes";', 'const { normalizeNote } = globalThis.__studyTest;'],
      ['import { addDays, planReviews, validDate } from "@/lib/study-plan";', 'const { addDays, planReviews, validDate } = globalThis.__studyTest;'],
    ]);
    const post = body => api.POST(new Request("https://test/api/study", { method: "POST", body: JSON.stringify(body) }));
    const card = { kind: "card", id: "habit", title: "習慣", content: "教材を開く" };
    assert.equal((await post(card)).status, 200);
    assert.equal((await post({ ...card, content: "朝に5分" })).status, 200);
    assert.equal((await post({ ...card, title: " " })).status, 400);
    assert.equal((await post({ ...card, content: "a".repeat(5001) })).status, 400);
    assert.deepEqual((await (await api.GET()).json()).cards, [{ id: "habit", title: "習慣", content: "朝に5分" }]);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM study_times").get().count, 0);
    const time = { kind: "time", date: "2026-12-05", baseMinutes: 0, minutes: 60 };
    assert.equal((await post(time)).status, 200);
    assert.equal((await post({ ...time, minutes: 5 })).status, 409);
    assert.equal((await post({ ...time, baseMinutes: 60, minutes: 75 })).status, 200);
    for (const minutes of [-1, 1441, 1.5]) assert.equal((await post({ ...time, minutes })).status, 400);
    assert.equal((await post({ ...time, date: "2026-02-30" })).status, 400);
    const review = { kind: "review", source: "2026-12-01", step: 0, scheduled: "2026-12-02", today: "2026-12-05", status: "missed" };
    assert.equal((await post({ ...review, step: 1, scheduled: "2026-12-04" })).status, 409);
    assert.equal((await post(review)).status, 200);
    assert.equal((await post(review)).status, 409);
    assert.equal((await post({ ...review, scheduled: "2026-12-06", today: "2026-12-06", status: "done" })).status, 200);
    const response = await (await api.GET()).json();
    assert.equal(response.times[0].minutes, 75);
    assert.equal(response.events.length, 2);
    assert.equal(response.notes[0].content, "本文");
    const update = status => post({ kind: "review-update", id: response.events[0].id, status });
    assert.equal((await update("done")).status, 200);
    let history = (await (await api.GET()).json()).events;
    assert.equal(history[0].nextDate, "2026-12-05");
    assert.equal((await update("missed")).status, 200);
    history = (await (await api.GET()).json()).events;
    assert.equal(history[0].nextDate, "2026-12-06");
    assert.equal((await update("pending")).status, 200);
    history = (await (await api.GET()).json()).events;
    assert.equal(plan.planReviews([{ date: "2026-12-01", title: "単語" }], history)[0].status, "pending");
    assert.equal((await post({ ...review, status: "done" })).status, 200);
    assert.equal((await post({ ...review, status: "done" })).status, 409);
    for (let step = 1; step <= 6; step++) {
      const records = (await (await api.GET()).json()).events;
      const due = plan.planReviews(response.notes, records).find(r => r.status === "pending");
      assert.equal(due.step, step);
      assert.equal((await post({ ...review, step, scheduled: due.scheduled, today: due.scheduled, status: "good" })).status, 200);
    }
    const remove = updatedAt => post({ kind: "note-delete", date: "2026-12-01", updatedAt });
    assert.equal((await remove("stale")).status, 409);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM daily_notes").get().count, 1);
    assert.equal((await remove("2026-12-01")).status, 200);
    const afterDelete = await (await api.GET()).json();
    assert.equal(afterDelete.notes.length, 0);
    assert.equal(afterDelete.events.length, 8);
    assert.equal(afterDelete.times[0].minutes, 75);
  } finally { db.close(); delete globalThis.__studyTest; }
});
