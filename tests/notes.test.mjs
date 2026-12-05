import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function loadTs(path, transform = source => source) {
  const source = transform(await readFile(new URL(path, import.meta.url), "utf8"));
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}

const { normalizeNote } = await loadTs("../lib/notes.ts");

test("legacy notes retain their first line as title and all remaining body text", () => {
  const result = normalizeNote({ title: null, content: "第８回\n学習内容\n\n次にやること", pomodoros: 3 });
  assert.equal(result.title, "第８回");
  assert.equal(result.content, "学習内容\n\n次にやること");
  assert.equal(result.pomodoros, 3);
  assert.equal(normalizeNote({ title: null, content: "第８回\r\n本文" }).title, "第８回");
});

test("an explicitly empty title never consumes the first line of the body", () => {
  const note = { title: "", content: "本文の先頭行\n２行目" };
  assert.deepEqual(normalizeNote(note), note);
});

test("single-line and empty legacy notes migrate without losing text", () => {
  assert.deepEqual(normalizeNote({ title: null, content: "第８回" }), { title: "第８回", content: "" });
  assert.deepEqual(normalizeNote({ title: null, content: "" }), { title: "", content: "" });
});

test("pasted image uploads can be fetched again and invalid uploads are rejected", async () => {
  const objects = new Map();
  globalThis.__noteImageTestEnv = { BUCKET: {
    async put(key, stream, metadata) {
      objects.set(key, { bytes: await new Response(stream).arrayBuffer(), ...metadata });
    },
    async get(key) {
      const object = objects.get(key);
      return object ? { body: object.bytes, httpMetadata: object.httpMetadata } : null;
    },
  } };
  try {
    const { GET, POST } = await loadTs("../app/api/images/route.ts", source =>
      source.replace('import { env } from "cloudflare:workers";', "const env = globalThis.__noteImageTestEnv;"));
    const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j0RkAAAAASUVORK5CYII=", "base64");
    const form = new FormData();
    form.append("image", new File([image], "pasted.png", { type: "image/png" }));
    const uploaded = await POST(new Request("https://test/api/images", { method: "POST", body: form }));
    assert.equal(uploaded.status, 200);
    const result = await uploaded.json();
    assert.match(result.image.url, /^\/api\/images\?key=[a-f0-9-]{36}$/);
    const fetched = await GET(new Request(`https://test${result.image.url}`));
    assert.equal(fetched.headers.get("content-type"), "image/png");
    assert.deepEqual(Buffer.from(await fetched.arrayBuffer()), image);
    const invalid = new FormData();
    invalid.append("image", new File(["<svg/>"], "unsafe.svg", { type: "image/svg+xml" }));
    assert.equal((await POST(new Request("https://test/api/images", { method: "POST", body: invalid }))).status, 400);
    assert.equal((await GET(new Request("https://test/api/images?key=missing"))).status, 404);
    const tooBig = new FormData();
    tooBig.append("image", new File([new Uint8Array(10 * 1024 * 1024 + 1)], "large.png", { type: "image/png" }));
    assert.equal((await POST(new Request("https://test/api/images", { method: "POST", body: tooBig }))).status, 413);
  } finally { delete globalThis.__noteImageTestEnv; }
});
