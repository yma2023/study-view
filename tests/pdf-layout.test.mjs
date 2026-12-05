import assert from "node:assert/strict";
import { test } from "node:test";
import { adjacentPdfPage, pdfLayout } from "../lib/pdf-layout.ts";

const portrait = { width: 1440, height: 900, pageWidth: 595, pageHeight: 842,
  pageCount: 5, zoom: 100, fullscreen: true };

test("fullscreen uses two pages when they fit, and falls back to one after zooming", () => {
  const fit = pdfLayout(portrait);
  assert.equal(fit.spread, true);
  assert.ok(595 * fit.scale * 2 + 16 <= portrait.width);
  assert.equal(pdfLayout({ ...portrait, zoom: 150 }).spread, false);
  assert.equal(pdfLayout({ ...portrait, width: 500 }).spread, false);
  assert.equal(pdfLayout({ ...portrait, pageCount: 1 }).spread, false);
});

test("ordinary view uses the available width without the former 900px cap", () => {
  const fit = pdfLayout({ ...portrait, fullscreen: false });
  assert.equal(fit.spread, false);
  assert.equal(fit.scale * portrait.pageWidth, portrait.width);
});

test("manual selection overrides automatic fullscreen layout", () => {
  assert.equal(pdfLayout({ ...portrait, mode: "single" }).spread, false);
  const fit = pdfLayout({ ...portrait, fullscreen: false, mode: "spread" });
  assert.equal(fit.spread, true);
  assert.ok(595 * fit.scale * 2 + 16 <= portrait.width);
  assert.equal(pdfLayout({ ...portrait, zoom: 150, mode: "spread" }).spread, true);
  assert.equal(pdfLayout({ ...portrait, pageCount: 1, mode: "spread" }).spread, false);
});

test("spread navigation advances pairs and reaches an unpaired final page", () => {
  assert.equal(adjacentPdfPage(1, 5, 1, true), 3);
  assert.equal(adjacentPdfPage(2, 5, 1, true), 3);
  assert.equal(adjacentPdfPage(3, 5, 1, true), 5);
  assert.equal(adjacentPdfPage(5, 5, -1, true), 3);
  assert.equal(adjacentPdfPage(1, 5, -1, true), 1);
  assert.equal(adjacentPdfPage(2, 5, 1, false), 3);
});
