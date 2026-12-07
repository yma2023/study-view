import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import * as plan from "../lib/study-plan.ts";
import { normalizeNote } from "../lib/notes.ts";
test("pomodoro completion atomically adds study time once and preserves notes", async () => {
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
  globalThis.__pomodoroTest = { getDb: () => proxy, ...schema, ...plan, normalizeNote };
  try {
    const api = await load("../app/api/pomodoros/route.ts", [
      ['"drizzle-orm"', JSON.stringify(import.meta.resolve("drizzle-orm"))],
      ['"zod"', JSON.stringify(import.meta.resolve("zod"))],
      ['import { getDb } from "@/db";', 'const { getDb } = globalThis.__pomodoroTest;'],
      ['import { dailyNotes, pomodoroSessions } from "@/db/schema";', 'const { dailyNotes, pomodoroSessions } = globalThis.__pomodoroTest;'],
      ['import { normalizeNote } from "@/lib/notes";', 'const { normalizeNote } = globalThis.__pomodoroTest;'],
      ['import { validDate } from "@/lib/study-plan";', 'const { validDate } = globalThis.__pomodoroTest;'],
    ]);
    const post = body => api.POST(new Request("https://test/api/study", { method: "POST", body: JSON.stringify(body) }));
    const session = { id: "12345678-1234-4234-8234-123456789abc", date: "2026-12-01", minutes: 25 };
    db.exec("INSERT INTO study_times(date, minutes) VALUES ('2026-12-01', 60)");
    assert.equal((await post(session)).status, 200);
    assert.equal((await post(session)).status, 200);
    const note = db.prepare("SELECT * FROM daily_notes WHERE date = ?").get(session.date);
    assert.equal(note.pomodoros, 1);
    assert.equal(note.content, "本文");
    assert.equal(note.title, "単語");
    assert.equal(note.updated_at, "2026-12-01", "timer does not create a false note editing conflict");
    assert.equal(db.prepare("SELECT minutes FROM study_times WHERE date = ?").get(session.date).minutes, 85);
    assert.equal((await post({ ...session, id: "22345678-1234-4234-8234-123456789abc" })).status, 200);
    assert.equal((await post({ ...session, id: "32345678-1234-4234-8234-123456789abc", date: "2026-12-02" })).status, 200);
    assert.equal(db.prepare("SELECT SUM(minutes) AS total FROM study_times").get().total, 135);
    assert.equal(db.prepare("SELECT pomodoros FROM daily_notes WHERE date = '2026-12-02'").get().pomodoros, 1);
    for (const change of [{ minutes: 0 }, { minutes: 26 }, { minutes: 1.5 }, { minutes: -25 }, { date: "2026-02-30" }, { id: "invalid" }]) {
      assert.equal((await post({ ...session, ...change })).status, 400);
    }
    const partial = { ...session, id: "52345678-1234-4234-8234-123456789abc", minutes: 7 };
    assert.equal((await post(partial)).status, 200);
    assert.equal((await post(partial)).status, 200);
    assert.equal(db.prepare("SELECT minutes FROM study_times WHERE date = '2026-12-01'").get().minutes, 117);
    assert.equal(db.prepare("SELECT pomodoros FROM daily_notes WHERE date = '2026-12-01'").get().pomodoros, 2);
    db.exec("UPDATE study_times SET minutes = 1440 WHERE date = '2026-12-01'");
    assert.equal((await post({ ...session, id: "42345678-1234-4234-8234-123456789abc" })).status, 500);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM pomodoro_sessions").get().count, 4, "failed additions roll back their session too");
    assert.equal(db.prepare("SELECT pomodoros FROM daily_notes WHERE date = '2026-12-01'").get().pomodoros, 2);

  } finally { db.close(); delete globalThis.__pomodoroTest; }
});
