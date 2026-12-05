import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";

test("unified migrations keep daily notes and safely detach a deleted PDF", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("PRAGMA foreign_keys=ON");
    db.exec(readFileSync(new URL("../drizzle/0000_wandering_bulldozer.sql", import.meta.url), "utf8"));
    db.exec("INSERT INTO daily_notes(date, content, pomodoros, updated_at) VALUES ('2026-11-08', '学習の記録', 4, '2026-11-08')");
    db.exec(readFileSync(new URL("../drizzle/0001_first_puck.sql", import.meta.url), "utf8"));
    db.exec(readFileSync(new URL("../drizzle/0002_classy_black_tom.sql", import.meta.url), "utf8"));
    db.exec(readFileSync(new URL("../drizzle/0003_orange_texas_twister.sql", import.meta.url), "utf8"));
    assert.equal(db.prepare("SELECT image_widths FROM daily_notes").get().image_widths, "{}");
    assert.equal(db.prepare("SELECT content FROM daily_notes").get().content, "学習の記録");
    db.exec("INSERT INTO documents VALUES ('pdf-1', '教材.pdf', 10, 'pdf-1', '2026-11-08')");
    db.exec("UPDATE daily_notes SET document_id='pdf-1'");
    assert.equal(db.prepare("SELECT document_id FROM daily_notes").get().document_id, "pdf-1");
    db.exec("DELETE FROM documents WHERE id='pdf-1'");
    const note = db.prepare("SELECT * FROM daily_notes").get();
    assert.equal(note.document_id, null);
    assert.equal(note.content, "学習の記録");
    assert.equal(note.pomodoros, 4);
    assert.throws(() => db.exec("UPDATE daily_notes SET document_id='missing'"), /FOREIGN KEY/);
  } finally { db.close(); }
});

test("daily note API restores its PDF and timer updates preserve the note and PDF", async () => {
  const { default: ts } = await import("typescript");
  const { drizzle } = await import("drizzle-orm/sqlite-proxy");
  const load = async (file, replacements = []) => {
    let source = readFileSync(new URL(file, import.meta.url), "utf8");
    for (const [from, to] of replacements) source = source.replace(from, to);
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
    });
    return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
  };
  const schema = await load("../db/schema.ts", [
    ['"drizzle-orm/sqlite-core"', JSON.stringify(import.meta.resolve("drizzle-orm/sqlite-core"))],
  ]);
  const { normalizeNote } = await load("../lib/notes.ts");
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  for (const file of ["0000_wandering_bulldozer", "0001_first_puck", "0002_classy_black_tom", "0003_orange_texas_twister"])
    db.exec(readFileSync(new URL(`../drizzle/${file}.sql`, import.meta.url), "utf8"));
  db.exec("INSERT INTO documents VALUES ('pdf-1', '教材.pdf', 10, 'pdf-1', '2026-11-08')");
  const proxy = drizzle(async (sql, params, method) => {
    const statement = db.prepare(sql);
    if (method === "run") { statement.run(...params); return { rows: [] }; }
    statement.setReturnArrays(true);
    return { rows: method === "get" ? statement.get(...params) : statement.all(...params) };
  });
  globalThis.__studyApiTest = { getDb: () => proxy, dailyNotes: schema.dailyNotes, normalizeNote };
  try {
    const { GET, POST } = await load("../app/api/notes/route.ts", [
      ['"drizzle-orm"', JSON.stringify(import.meta.resolve("drizzle-orm"))],
      ['"zod"', JSON.stringify(import.meta.resolve("zod"))],
      ['import { getDb } from "@/db";', 'const { getDb } = globalThis.__studyApiTest;'],
      ['import { dailyNotes } from "@/db/schema";', 'const { dailyNotes } = globalThis.__studyApiTest;'],
      ['import { normalizeNote, type NoteImage } from "@/lib/notes";', 'const { normalizeNote } = globalThis.__studyApiTest;'],
    ]);
    const post = body => POST(new Request("https://test/api/notes", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }));
    assert.equal((await post({ date: "2026-11-08", title: "第8回", content: "学んだこと", documentId: "pdf-1" })).status, 200);
    const imageWidths = { '["/api/images?key=test",0]': 240, '["/api/images?key=test",1]': 360 };
    assert.equal((await post({ date: "2026-11-08", imageWidths })).status, 200);
    assert.equal((await post({ date: "2026-11-08", pomodorosDelta: 1 })).status, 200);
    const { note } = await (await GET(new Request("https://test/api/notes?date=2026-11-08"))).json();
    assert.equal(note.documentId, "pdf-1");
    assert.equal(note.title, "第8回");
    assert.equal(note.content, "学んだこと");
    assert.equal(note.pomodoros, 1);
    assert.deepEqual(note.imageWidths, imageWidths);
    for (const width of [-1, 0, 47, 4097, 250.5, "240"]) {
      assert.equal((await post({ date: "2026-11-08", imageWidths: { image: width } })).status, 400);
    }
    const baseline = (await (await GET(new Request("https://test/api/notes?date=2026-11-08"))).json()).note.updatedAt;
    assert.equal((await post({ date: "2026-11-08", title: "同期の変更", baseUpdatedAt: baseline })).status, 200);
    assert.equal((await post({ date: "2026-11-08", content: "上書きしない", baseUpdatedAt: "old" })).status, 409);
    assert.equal((await post({ date: "2026-11-08", content: "新規扱いで上書きしない", baseUpdatedAt: null })).status, 409);
    assert.equal(db.prepare("SELECT content FROM daily_notes").get().content, "学んだこと");
    assert.equal((await post({ date: "2026-11-09", content: "端末で新規作成", baseUpdatedAt: null })).status, 200);
    await post({ date: "2026-11-08", documentId: null });
    assert.equal(db.prepare("SELECT document_id FROM daily_notes").get().document_id, null);
  } finally {
    delete globalThis.__studyApiTest;
    db.close();
  }
});
