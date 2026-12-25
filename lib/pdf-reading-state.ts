import type { PdfDisplayMode } from "./pdf-layout.ts";

// Relative offsets survive zoom and rotation. Top may be negative when a
// bookmark centers its page below the top edge of the viewport.
export type ReadingPosition = { page: number; top: number; left: number };
export type PdfReadingState = { position: ReadingPosition; zoom: number; displayMode: PdfDisplayMode; spreadShifted: boolean; sidebarOpen: boolean; filter: number | "bookmarks" | null };
type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;
const prefix = "study-view:pdf-reading:v1:";
const fraction = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
const verticalOffset = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? Math.min(1, value) : 0;
export const initialReadingState = (): PdfReadingState => ({ position: { page: 1, top: 0, left: 0 }, zoom: 100, displayMode: "auto", spreadShifted: false, sidebarOpen: true, filter: null });

export function normalizeReadingState(value: unknown): PdfReadingState {
  const result = initialReadingState();
  if (!value || typeof value !== "object") return result;
  const data = value as Partial<PdfReadingState>;
  if (typeof data.zoom === "number" && Number.isFinite(data.zoom)) result.zoom = Math.max(50, Math.min(200, data.zoom));
  if (data.displayMode === "auto" || data.displayMode === "single" || data.displayMode === "spread") result.displayMode = data.displayMode;
  result.spreadShifted = data.spreadShifted === true;
  if (typeof data.sidebarOpen === "boolean") result.sidebarOpen = data.sidebarOpen;
  if (data.filter === "bookmarks" || (typeof data.filter === "number" && Number.isInteger(data.filter) && data.filter >= 1 && data.filter <= 5)) result.filter = data.filter;
  if (data.position && typeof data.position === "object") result.position = {
    page: typeof data.position.page === "number" && Number.isFinite(data.position.page) ? Math.max(1, Math.floor(data.position.page)) : 1,
    top: verticalOffset(data.position.top), left: fraction(data.position.left),
  };
  return result;
}

function browserStorage() { return window.localStorage; }

export function readReadingState(documentId: string, storage?: Storage): PdfReadingState {
  try { return normalizeReadingState(JSON.parse((storage ?? browserStorage()).getItem(prefix + documentId) ?? "null")); }
  catch { return initialReadingState(); }
}

export function saveReadingState(documentId: string, update: Partial<PdfReadingState>, storage?: Storage) {
  try {
    const target = storage ?? browserStorage();
    target.setItem(prefix + documentId, JSON.stringify(normalizeReadingState({ ...readReadingState(documentId, target), ...update })));
  } catch { /* Reading remains usable when browser storage is unavailable. */ }
}

type ViewGeometry = { scrollTop: number; scrollLeft: number; maxScrollLeft: number; pageTop: number; pageHeight: number; viewportTop: number; paddingTop: number };
export function captureReadingPosition(page: number, geometry: ViewGeometry): ReadingPosition {
  return { page, top: verticalOffset((geometry.viewportTop + geometry.paddingTop - geometry.pageTop) / geometry.pageHeight),
    left: fraction(geometry.maxScrollLeft > 0 ? geometry.scrollLeft / geometry.maxScrollLeft : 0) };
}
export function readingScrollTarget(position: ReadingPosition, geometry: ViewGeometry) {
  return { top: Math.max(0, geometry.scrollTop + geometry.pageTop - geometry.viewportTop - geometry.paddingTop + position.top * geometry.pageHeight),
    left: Math.max(0, geometry.maxScrollLeft) * position.left };
}
