"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Popover } from "radix-ui";
import { moveReviewFocus } from "@/lib/review-keyboard";
import { reviewName } from "@/lib/review-name";

type Props = {
  page: number;
  number: number;
  name?: string | null;
  label: string;
  active: boolean;
  disabled?: boolean;
  onMenuOpenChange: (open: boolean) => void;
  onOpen: () => void;
  onDelete: () => Promise<boolean>;
  onRename: (name: string) => Promise<boolean>;
};

export function ReviewEntry({ page, number, name, label, active, disabled = false, onMenuOpenChange, onOpen, onDelete, onRename }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const pending = useRef(false);
  const openAction = useRef<HTMLButtonElement>(null);
  function changeOpen(value: boolean) {
    setOpen(value); onMenuOpenChange(value);
  }
  const dismissedByMouse = useRef(false);
  const dismiss = useEffectEvent(() => {
    if (!open || editing || pending.current) return;
    dismissedByMouse.current = true;
    changeOpen(false);
  });

  useEffect(() => {
    if (!open || editing || busy) return;
    let timer: number | undefined;
    function trackPointer(event: PointerEvent) {
      if (event.pointerType !== "mouse" || !(event.target instanceof Element)) return;
      // The portal sits above the PDF. Allow crossing the gap from the list to the menu.
      if (!event.target.closest(".pdf-workspace .viewer-section")) {
        window.clearTimeout(timer);
        timer = undefined;
      } else if (timer === undefined) {
        timer = window.setTimeout(dismiss, 180);
      }
    }
    document.addEventListener("pointerover", trackPointer, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerover", trackPointer, true);
    };
  }, [open, editing, busy]);

  async function perform(rename: boolean) {
    if (pending.current || disabled) return;
    const value = reviewName(draft);
    if (rename && !value) { setError("名称は1〜3文字で入力してください"); return; }
    pending.current = true; setBusy(true); setError("");
    try {
      if (await (rename ? onRename(value!) : onDelete())) changeOpen(false);
      else setError("保存できませんでした。再試行してください。");
    } catch { setError("保存できませんでした。再試行してください。"); }
    finally { pending.current = false; setBusy(false); }
  }
  return <Popover.Root open={open} onOpenChange={value => { if (!pending.current) { changeOpen(value); setEditing(false); setError(""); } }}>
    <div className={`review-entry ${active ? "current" : ""}`}>
      <Popover.Trigger asChild>
        <button type="button" className="review-entry-link" aria-label={`${name || label}の操作を開く`}
          title="開く・名称の変更・削除" aria-current={active ? "location" : undefined}>
          <span className="review-entry-number">{name || number}</span>
          <span className="review-entry-page">{page}p</span>
        </button>
      </Popover.Trigger>
    </div>
    <Popover.Portal>
      <Popover.Content side="top" align="center" sideOffset={7} collisionPadding={10} className="review-delete-popover"
        onCloseAutoFocus={event => {
          if (dismissedByMouse.current) event.preventDefault();
          dismissedByMouse.current = false;
        }} aria-label="項目の操作" onOpenAutoFocus={event => { event.preventDefault(); openAction.current?.focus(); }} onEscapeKeyDown={event => { if (pending.current) event.preventDefault(); }}>
        {editing ? <form onKeyDown={event => { if (event.key === "Enter" && event.nativeEvent.isComposing) event.preventDefault(); }} onSubmit={event => { event.preventDefault(); void perform(true); }}>
          <label>名称（3文字まで）<input autoFocus aria-label="名称（3文字まで）" value={draft} disabled={busy} onChange={event => setDraft(event.target.value)} /></label>
          <div className="review-delete-actions"><button type="button" disabled={busy} onClick={() => setEditing(false)}>戻る</button><button type="submit" disabled={busy}>{busy ? "保存中…" : "保存"}</button></div>
        </form> : <div className="review-entry-menu" onKeyDown={event => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault(); event.stopPropagation();
            moveReviewFocus(event.currentTarget, "button", event.target, event.key === "ArrowDown" ? 1 : -1);
          }
        }}>
          <button ref={openAction} type="button" disabled={busy} onClick={() => { changeOpen(false); onOpen(); }}>開く</button>
          <button type="button" disabled={busy || disabled} onClick={() => { setDraft(name || String(number)); setEditing(true); setError(""); }}>名称の変更</button>
          <button type="button" className="review-delete-confirm" disabled={busy || disabled} onClick={() => void perform(false)}>{busy ? "削除中…" : "削除"}</button>
          <button type="button" disabled={busy} onClick={() => changeOpen(false)}>閉じる</button>
        </div>}
        {error && <p role="alert" className="review-delete-error">{error}</p>}
        <Popover.Arrow className="review-delete-arrow"/>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
