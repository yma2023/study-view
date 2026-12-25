export function markdownHeadings(source: string) {
  const headings: { level: 1 | 2; text: string; source: string }[] = [];
  let fence: { char: string; length: number } | null = null;
  for (const line of source.split(/\r?\n/)) {
    const delimiter = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (delimiter) {
      const token = delimiter[1];
      if (!fence) fence = { char: token[0], length: token.length };
      else if (token[0] === fence.char && token.length >= fence.length && !delimiter[2].trim()) fence = null;
      continue;
    }
    if (fence) continue;
    const match = line.match(/^ {0,3}(#{1,2})(?:[\t ]+(.+?)|[\t ]*)$/);
    if (match) {
      const text = (match[2] ?? "").replace(/[\t ]+#+[\t ]*$/, "").trim();
      headings.push({ level: match[1] === "#" ? 1 : 2, text: text || "（無題）", source: line.trimStart() });
    }
  }
  return headings;
}
