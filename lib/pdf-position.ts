export type PagePosition = { page: number; x: number; y: number };

export function pagePosition(
  page: number,
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): PagePosition {
  return {
    page,
    x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
  };
}

export function clampPage(page: number, total: number) {
  return Math.max(1, Math.min(total, Number.isFinite(page) ? Math.floor(page) : 1));
}
