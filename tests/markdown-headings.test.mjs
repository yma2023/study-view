import test from "node:test";
import assert from "node:assert/strict";
import { markdownHeadings } from "../lib/markdown-headings.ts";

test("contents preserves the first two heading levels and repeated titles in source order", () => {
  const source = "# はじめ\n## 小見出し\n### 詳細\n# 次 ##\n## 重複\n# 重複\n## 重複";
  assert.deepEqual(markdownHeadings(source).map(h => [h.level, h.text]), [
    [1, "はじめ"], [2, "小見出し"], [1, "次"], [2, "重複"], [1, "重複"], [2, "重複"],
  ]);
});

test("contents excludes code, quotes, missing spaces and setext headings", () => {
  const source = '```md\n# コード\n## コード\n````\n~~~\n## 非表示\n~~~\n    # 字下げコード\n> ## 引用\n##タグ\n見出し\n===';
  assert.deepEqual(markdownHeadings(source), []);
});
