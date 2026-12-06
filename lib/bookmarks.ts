import type { PagePosition } from "./pdf-position";

export type ChapterBookmark = PagePosition & { id: string; label: string; name?: string | null };

export function bookmarkLabel(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const label = value.trim();
  return label.length > 0 && label.length <= 80 ? label : null;
}

export function bookmarkInput(value: unknown): (PagePosition & { label: string }) | null {
  if (!value || typeof value !== "object") return null;
  const { page, x, y, label: rawLabel } = value as Record<string, unknown>;
  const label = bookmarkLabel(rawLabel);
  if (!label || typeof page !== "number" || !Number.isSafeInteger(page) || page < 1
    || typeof x !== "number" || !Number.isFinite(x) || x < 0 || x > 1
    || typeof y !== "number" || !Number.isFinite(y) || y < 0 || y > 1) return null;
  return { page, x, y, label };
}
