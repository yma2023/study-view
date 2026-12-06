import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import ts from "typescript";
import { reviewName } from "../lib/review-name.ts";

test("bookmark and X names persist independently of legacy labels and X counts", async () => {
  const db = new DatabaseSync(":memory:");
  for (const file of readdirSync(new URL("../drizzle", import.meta.url)).filter(f => f.endsWith(".sql")).sort()) db.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  db.exec("INSERT INTO documents VALUES('doc','PDF',1,'key','now'); INSERT INTO bookmarks(id,document_id,label,page,x,y) VALUES('b','doc','古い長い名称',1,0,0); INSERT INTO marks(id,document_id,page,x,y,created_at,updated_at) VALUES('m','doc',1,0,0,'now','now')");
  globalThis.__reviewApi = { reviewName, env: { DB: { prepare(sql) { return { bind(...args) { return { async run() { return { meta: { changes: db.prepare(sql).run(...args).changes } }; } }; } }; } } } };
  try {
    for (const [kind, key, id] of [["bookmarks", "bookmarkId", "b"], ["marks", "markId", "m"]]) {
      const source = readFileSync(new URL(`../app/api/documents/[id]/${kind}/[${key}]/route.ts`, import.meta.url), "utf8")
        .replace('import { env } from "cloudflare:workers";', 'const {env,reviewName}=globalThis.__reviewApi;')
        .replace('import { reviewName } from "@/lib/review-name";', '')
        .replace('import { NextResponse } from "next/server";', 'const NextResponse=Response;');
      const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } });
      const api = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
      const patch = (body, doc = "doc") => api.PATCH(new Request("https://test", { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ id: doc, [key]: id }) });
      assert.equal((await patch({ label: "重要点" })).status, 200);
      assert.equal(db.prepare(`SELECT name FROM ${kind}`).get().name, "重要点");
      assert.equal((await patch({ label: "四文字名" })).status, 400);
      assert.equal((await patch({ label: "別名" }, "other-doc")).status, 404);
      assert.equal(db.prepare(`SELECT name FROM ${kind}`).get().name, "重要点");
      if (kind === "marks") { assert.equal((await patch({ count: 3 })).status, 200); assert.equal(db.prepare('SELECT name FROM marks').get().name, "重要点"); }
    }
    assert.equal(db.prepare('SELECT label FROM bookmarks').get().label, "古い長い名称");
  } finally { db.close(); delete globalThis.__reviewApi; }
});
