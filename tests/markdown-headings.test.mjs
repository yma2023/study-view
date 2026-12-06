import test from "node:test";
import assert from "node:assert/strict";
import { markdownHeadings } from "../lib/markdown-headings.ts";
test("contents lists only top-level ATX headings and skips fenced code and nested headings", () => {
  const source = '# はじめ\n## 小見出し\n### 詳細\n```md\n# コード\n````\n# 次 ##\n~~~\n# 非表示\n~~~\n    # 字下げコード\n> # 引用\n見出し\n===\n# 重複\n# 重複';
  assert.deepEqual(markdownHeadings(source).map(h => h.text), ['はじめ', '次', '重複', '重複']);
});
