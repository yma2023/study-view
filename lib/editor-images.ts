/** Give each image its own paragraph, including images pasted beside text. */
export function separateEditorImages(root: HTMLElement) {
  const document = root.ownerDocument;
  for (const paragraph of Array.from(root.querySelectorAll("p"))) {
    const images = Array.from(paragraph.querySelectorAll("img"));
    if (!images.length || (images.length === 1 && !paragraph.textContent?.trim() && !paragraph.querySelector("br"))) continue;
    const result = document.createDocumentFragment();
    const range = document.createRange();
    range.setStart(paragraph, 0);
    const appendText = () => {
      const content = range.cloneContents();
      if (!content.textContent?.trim() && !content.querySelector("img,br")) return;
      const line = paragraph.cloneNode(false);
      line.appendChild(content); result.appendChild(line);
    };
    for (const image of images) {
      range.setEndBefore(image); appendText();
      const line = document.createElement("p");
      const link = image.closest("a");
      if (link && paragraph.contains(link)) {
        const copy = link.cloneNode(false); copy.appendChild(image.cloneNode(true)); line.appendChild(copy);
      } else line.appendChild(image.cloneNode(true));
      result.appendChild(line);
      range.setStartAfter(image);
    }
    range.setEnd(paragraph, paragraph.childNodes.length); appendText();
    paragraph.replaceWith(result);
  }
}

/** A stale image click must never turn a later Backspace in text into image deletion. */
export function editorImageSelected(image: HTMLImageElement, selection: Selection | null) {
  if (!selection?.rangeCount || selection.isCollapsed) return false;
  const frame = image.closest(".resizable-note-image") ?? image;
  const range = selection.getRangeAt(0);
  const index = Array.from<Node>(frame.parentNode?.childNodes ?? []).indexOf(frame);
  return range.startContainer === frame.parentNode && range.endContainer === frame.parentNode
    && range.startOffset === index && range.endOffset === index + 1;
}

/** Stop native editing from merging a text line into an atomic image line. */
export function protectEditorImageBoundary(root: HTMLElement, selection: Selection | null, backward: boolean) {
  if (!selection?.isCollapsed || !selection.rangeCount) return false;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer)) return false;
  let block: Node = range.startContainer;
  while (block.parentNode && block.parentNode !== root) block = block.parentNode;
  let neighbor: Node | null;
  if (range.startContainer === root) {
    neighbor = root.childNodes[range.startOffset + (backward ? -1 : 0)] ?? null;
  } else {
    const edge = range.cloneRange(); edge.selectNodeContents(block);
    if (backward) edge.setEnd(range.startContainer, range.startOffset);
    else edge.setStart(range.startContainer, range.startOffset);
    const content = edge.cloneContents();
    if (content.textContent || content.querySelector("img")) return false;
    // A real line break within a nonempty paragraph is safe to delete normally.
    if (block.textContent && content.querySelector("br")) return false;
    neighbor = backward ? block.previousSibling : block.nextSibling;
  }
  while (neighbor?.nodeType === 3 && !neighbor.textContent?.trim()) neighbor = backward ? neighbor.previousSibling : neighbor.nextSibling;
  const element = neighbor?.nodeType === 1 ? neighbor as HTMLElement : null;
  if (block !== root && block.nodeType === 1 && (block as HTMLElement).querySelector("img")) {
    if (element?.matches("p,div") && !element.textContent?.trim() && !element.querySelector("img")) element.parentNode?.removeChild(element);
    return true;
  }
  if (!element || !(element.matches("img,.resizable-note-image") || element.querySelector("img"))) return false;
  if (block !== root && !block.textContent?.trim() && !(block as HTMLElement).querySelector?.("img")) {
    block.parentNode?.removeChild(block);
    const caret = root.ownerDocument.createRange();
    if (backward) caret.setStartAfter(element); else caret.setStartBefore(element);
    caret.collapse(true); selection.removeAllRanges(); selection.addRange(caret);
  }
  return true;
}
