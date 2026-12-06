// Count visible characters, including composed Japanese and emoji, rather than UTF-16 units.
export function reviewName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  const length = Array.from(new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(name)).length;
  return length >= 1 && length <= 3 && !/[\u0000-\u001f\u007f]/.test(name) ? name : null;
}
