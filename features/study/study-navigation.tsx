"use client";

import { useState, type ReactNode } from "react";
import { House, Columns2, Ellipsis, FileText, NotebookPen } from "lucide-react";
import { PendingNotes } from "@/components/pending-notes";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type StudyLayout = "split" | "pdf" | "note";

export type StudyMenuOptions = {
  displayControls?: ReactNode;
  fileActions?: ReactNode;
  portalContainer?: HTMLElement | null;
};

export function StudyNavigation({ layout, onLayout, onBack, displayControls, fileActions, portalContainer }: {
  layout: StudyLayout;
  onLayout: (layout: StudyLayout) => void;
  onBack: () => void;
} & StudyMenuOptions) {
  const [open, setOpen] = useState(false);
  return <>
    <Button type="button" variant="ghost" size="icon" className="study-home-button" aria-label="ホームに戻る" title="ホームに戻る" onClick={onBack}><House size={18}/></Button>
    <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <Button variant="ghost" size="icon" className="study-menu-trigger" aria-label="学習メニュー" title="PDF操作・画面切り替え"><Ellipsis size={20}/></Button>
    </PopoverTrigger>
    <PopoverContent align="start" className="study-menu" aria-label="学習メニュー" portalContainer={portalContainer}>
      <section className="study-menu-section" aria-label="表示の設定">
        <h2 className="study-menu-label">表示</h2>
        <p className="study-menu-field">学習画面</p>
        <div className="study-menu-options" role="group" aria-label="学習画面の表示">
          {([{ value: "split", label: "分割", Icon: Columns2 }, { value: "pdf", label: "PDF", Icon: FileText }, { value: "note", label: "ノート", Icon: NotebookPen }] as const).map(({ value, label, Icon }) =>
            <button key={value} type="button" aria-pressed={layout === value} onClick={() => { setOpen(false); onLayout(value); }}><Icon size={15}/><span>{label}</span></button>)}
        </div>
        {displayControls}
      </section>
      {fileActions && <section className="study-menu-section" aria-label="PDFファイルの操作"><h2 className="study-menu-label">ファイル</h2>{fileActions}</section>}
      <PendingNotes/>
    </PopoverContent>
  </Popover>
  </>;
}
