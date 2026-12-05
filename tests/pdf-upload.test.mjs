import assert from "node:assert/strict";
import { test } from "node:test";
import { PDF_UPLOAD_PART_SIZE, uploadPdf } from "../lib/pdf-upload.ts";

const json = (value, status = 200) => Response.json(value, { status });
const fakePdf = (size) => ({
  name: "教材.pdf", size,
  slice: (start, end) => ({ size: Math.min(end, size) - start }),
});

test("PDFs over 75MB are sent in bounded parts and opened only after saving", async () => {
  const file = fakePdf(81 * 1024 * 1024);
  const sizes = [], progress = [];
  const document = { id: "document", name: file.name, size: file.size };
  const result = await uploadPdf(file, (value) => progress.push(value), async (url, options) => {
    if (url === "/api/documents") return json({ id: "document", uploadId: "session" });
    if (options.method === "PUT") {
      sizes.push(options.body.size);
      assert.ok(options.body.size <= PDF_UPLOAD_PART_SIZE);
      assert.equal(Number(new URL(url, "http://localhost").searchParams.get("partNumber")), sizes.length);
      return json({ partNumber: sizes.length, etag: `part-${sizes.length}` });
    }
    assert.equal(options.method, "POST");
    const body = JSON.parse(options.body);
    assert.equal(body.parts.length, 11);
    assert.equal(body.size, file.size);
    assert.ok(progress.at(-1) < 100);
    return json({ document }, 201);
  });
  assert.deepEqual(result, document);
  assert.equal(sizes.reduce((sum, size) => sum + size, 0), file.size);
  assert.equal(progress.at(-1), 100);
});

test("failed parts abort the upload without completing it or masking the error", async () => {
  const methods = [];
  await assert.rejects(uploadPdf(fakePdf(PDF_UPLOAD_PART_SIZE + 1), () => {}, async (url, options) => {
    if (url === "/api/documents") return json({ id: "document", uploadId: "session" });
    methods.push(options.method);
    if (options.method === "DELETE") throw new Error("cleanup failed");
    return json({ error: "送信エラー" }, 503);
  }), /送信エラー/);
  assert.deepEqual(methods, ["PUT", "DELETE"]);
});

test("finalization failures also release unfinished uploads", async () => {
  const methods = [];
  await assert.rejects(uploadPdf(fakePdf(1024), () => {}, async (url, options) => {
    if (url === "/api/documents") return json({ id: "document", uploadId: "session" });
    methods.push(options.method);
    if (options.method === "PUT") return json({ partNumber: 1, etag: "part" });
    if (options.method === "POST") return new Response("Service unavailable", { status: 503 });
    return json({ ok: true });
  }), /PDFを保存できませんでした/);
  assert.deepEqual(methods, ["PUT", "POST", "DELETE"]);
});
