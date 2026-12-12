/** Move focus within one stage of the review drawer, wrapping at either end. */
export function moveReviewFocus(root: Pick<ParentNode, "querySelectorAll">, selector: string, current: EventTarget | null, step: number) {
  const items = Array.from(root.querySelectorAll<HTMLButtonElement>(selector)).filter(item => !item.disabled);
  if (!items.length) return;
  const index = items.findIndex(item => item === current);
  const next = items[(index + step + items.length) % items.length];
  next.focus();
  next.scrollIntoView?.({ block: "nearest", inline: "nearest" });
}
