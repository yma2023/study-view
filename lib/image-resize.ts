/** Identify repeated images independently without adding metadata to Markdown. */
export function imageWidthKey(src: string, occurrence: number) {
  return JSON.stringify([src, occurrence]);
}

export function boundedImageWidth(width: number, available: number) {
  const maximum = Math.max(48, Math.min(4096, available));
  return Math.round(Math.max(48, Math.min(maximum, width)));
}

/** Add resize controls to sanitized Markdown; persist only when a drag finishes. */
export function attachImageResizers(
  root: HTMLElement,
  widths: Record<string, number>,
  onResize: (key: string, width: number) => void,
) {
  const lifecycle = new AbortController();
  const options = { signal: lifecycle.signal };
  const occurrences = new Map<string, number>();
  const document = root.ownerDocument;

  const frames: { frame: HTMLElement; image: HTMLImageElement }[] = [];
  for (const image of Array.from(root.querySelectorAll("img"))) {
    const src = image.getAttribute("src") ?? "";
    const occurrence = occurrences.get(src) ?? 0;
    occurrences.set(src, occurrence + 1);
    const key = imageWidthKey(src, occurrence);
    const saved = widths[key];
    const frame = document.createElement("span");
    frame.className = "resizable-note-image";
    frame.contentEditable = "false";
    image.replaceWith(frame);
    frame.appendChild(image);
    frames.push({ frame, image });
    image.draggable = false;

    const handles: HTMLButtonElement[] = [];
    const setWidth = (width: number) => {
      frame.style.width = `${width}px`;
      for (const handle of handles) handle.setAttribute("aria-valuenow", String(Math.round(width)));
    };
    const initialWidth = () => {
      const natural = image.naturalWidth || 600;
      const heightLimit = image.naturalHeight > 600 ? natural * 600 / image.naturalHeight : natural;
      setWidth(Number.isFinite(saved) && saved >= 48 && saved <= 4096 ? saved : Math.min(natural, heightLimit));
    };
    initialWidth();
    image.addEventListener("load", initialWidth, options);

    const availableWidth = () => {
      const style = getComputedStyle(root);
      const contentWidth = root.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return Math.min(contentWidth, frame.parentElement?.clientWidth ?? contentWidth);
    };

    for (const edge of ["left", "right", "corner"] as const) {
      const handle = document.createElement("button");
      handle.type = "button";
      handle.dataset.resizeKey = key;
      handle.dataset.resizeEdge = edge;
      handle.className = `image-resize-handle image-resize-${edge}`;
      handle.setAttribute("role", "slider");
      handle.setAttribute("aria-label", `画像「${image.alt || "画像"}」のサイズ変更（${edge === "left" ? "左端" : edge === "right" ? "右端" : "右下"}）`);
      handle.setAttribute("aria-valuemin", "48");
      handle.setAttribute("aria-valuemax", "4096");
      handle.setAttribute("aria-valuenow", String(Math.round(parseFloat(frame.style.width))));
      handle.title = "ドラッグでサイズ変更・左右の矢印キーでも調整できます";
      handles.push(handle);
      frame.appendChild(handle);

      let drag: { id: number; x: number; y: number; width: number; ratio: number; original: string } | null = null;
      const finish = (cancelled: boolean) => {
        if (!drag) return;
        const current = drag;
        drag = null;
        frame.classList.remove("resizing");
        if (cancelled) setWidth(parseFloat(current.original));
        else {
          const width = boundedImageWidth(frame.getBoundingClientRect().width, availableWidth());
          if (Math.abs(width - current.width) >= 1) onResize(key, width);
        }
        if (handle.hasPointerCapture(current.id)) handle.releasePointerCapture(current.id);
      };
      handle.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); }, options);
      handle.addEventListener("pointerdown", event => {
        if (!event.isPrimary || event.button !== 0) return;
        event.preventDefault(); event.stopPropagation();
        const rect = image.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        handle.focus({ preventScroll: true });
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, width: rect.width,
          ratio: rect.width / rect.height, original: frame.style.width };
        frame.classList.add("resizing");
        handle.setPointerCapture(event.pointerId);
      }, options);
      handle.addEventListener("pointermove", event => {
        if (!drag || drag.id !== event.pointerId) return;
        // Images are centered: dragging one edge changes both halves equally.
        const dx = (event.clientX - drag.x) * 2;
        const dy = (event.clientY - drag.y) * drag.ratio;
        const delta = edge === "left" ? -dx : edge === "corner" && Math.abs(dy) > Math.abs(dx) ? dy : dx;
        setWidth(boundedImageWidth(drag.width + delta, availableWidth()));
      }, options);
      handle.addEventListener("pointerup", event => { if (drag?.id === event.pointerId) finish(false); }, options);
      handle.addEventListener("pointercancel", event => { if (drag?.id === event.pointerId) finish(true); }, options);
      handle.addEventListener("lostpointercapture", () => finish(true), options);
      handle.addEventListener("keydown", event => {
        if (event.key === "Escape" && drag) { event.preventDefault(); finish(true); return; }
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault(); event.stopPropagation();
        const width = boundedImageWidth(frame.getBoundingClientRect().width + (event.key === "ArrowRight" ? 1 : -1) * (event.shiftKey ? 40 : 10), availableWidth());
        setWidth(width);
        onResize(key, width);
      }, options);
    }
  }
  return () => {
    lifecycle.abort();
    for (const { frame, image } of frames) frame.replaceWith(image);
  };
}
