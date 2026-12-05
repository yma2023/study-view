export type PdfDisplayMode = "auto" | "single" | "spread";

type LayoutOptions = {
  width: number;
  height: number;
  pageWidth: number;
  pageHeight: number;
  pageCount: number;
  zoom: number;
  fullscreen: boolean;
  mode?: PdfDisplayMode;
};

export function pdfLayout(options: LayoutOptions) {
  const { width, height, pageWidth, pageHeight, pageCount, zoom, fullscreen, mode = "auto" } = options;
  const factor = zoom / 100;
  const heightScale = Math.max(1, height) / pageHeight;
  // Keep two pages at the requested size only when both fit horizontally.
  const spread = pageCount > 1 && (mode === "spread" || (mode === "auto" && fullscreen && width >= 720
    && pageWidth * heightScale * factor * 2 + 16 <= width));
  const widthScale = (width - (spread ? 16 : 0)) / (pageWidth * (spread ? 2 : 1));
  const scale = fullscreen
    ? Math.min(heightScale, widthScale) * factor
    : widthScale * factor;
  return { spread, scale };
}

export function adjacentPdfPage(page: number, total: number, direction: -1 | 1, spread: boolean) {
  const first = spread ? page - (page - 1) % 2 : page;
  return Math.max(1, Math.min(total, first + direction * (spread ? 2 : 1)));
}
