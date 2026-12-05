"use client";

import { useRef, useState } from "react";
import { X } from "lucide-react";
import { Popover } from "radix-ui";

type Props = {
  page: number;
  number?: number;
  label: string;
  active: boolean;
  disabled?: boolean;
  onOpen: () => void;
  onDelete: () => Promise<boolean>;
};

export function ReviewEntry({ page, number, label, active, disabled = false, onOpen, onDelete }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const cancel = useRef<HTMLButtonElement>(null);
  async function confirmDelete() {
    if (pending.current || disabled) return;
    pending.current = true; setBusy(true); setError("");
    try {
      if (await onDelete()) setOpen(false);
      else setError("削除できませんでした。再試行してください。");
    } catch { setError("削除できませんでした。再試行してください。"); }
    finally { pending.current = false; setBusy(false); }
  }
  return <Popover.Root open={open} onOpenChange={value => { if (!pending.current) { setOpen(value); setError(""); } }}>
    <Popover.Anchor asChild>
      <div className={`review-entry ${active ? "current" : ""}`}>
        <button type="button" className="review-entry-link" aria-label={`${label}へ移動`} aria-current={active ? "location" : undefined} onClick={onOpen}>
          {number !== undefined && <span className="review-entry-number">{number}</span>}
          <span className={number !== undefined ? "review-entry-page" : "review-entry-number"}>{page}p</span>
        </button>
        <Popover.Trigger asChild><button type="button" className="review-entry-close" aria-label={`${label}の削除を確認`} title="削除を確認" disabled={disabled || busy}><X size={12}/></button></Popover.Trigger>
      </div>
    </Popover.Anchor>
    <Popover.Portal>
      <Popover.Content side="top" align="center" sideOffset={7} collisionPadding={10} className="review-delete-popover" aria-label="削除の確認" onOpenAutoFocus={event => { event.preventDefault(); cancel.current?.focus(); }} onEscapeKeyDown={event => { if (pending.current) event.preventDefault(); }}>
        <p>{label}を削除？</p>
        {error && <p role="alert" className="review-delete-error">{error}</p>}
        <div className="review-delete-actions">
          <button ref={cancel} type="button" disabled={busy} onClick={() => setOpen(false)}>取消</button>
          <button type="button" className="review-delete-confirm" disabled={busy || disabled} onClick={() => void confirmDelete()}>{busy ? "削除中…" : "削除"}</button>
        </div>
        <Popover.Arrow className="review-delete-arrow"/>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
