"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Coffee, Pause, Play } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";

const pad = (n: number) => String(n).padStart(2, "0");
const todayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

export function CompactTimer() {
  const [mode, setMode] = useState<"focus" | "break">("focus");
  const [remaining, setRemaining] = useState(1500);
  const [running, setRunning] = useState(false);
  const [pomodoros, setPomodoros] = useState(0);
  const [date, setDate] = useState(todayKey);
  const [error, setError] = useState("");
  const endAt = useRef(0);
  const [completed, setCompleted] = useState<"focus" | "break" | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const id = setInterval(() => setDate(todayKey()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`/api/notes?date=${date}`).then(async response => {
      if (!response.ok) throw new Error();
      const data = await response.json() as { note: { pomodoros: number } | null };
      if (active) { setPomodoros(data.note?.pomodoros ?? 0); setError(""); }
    }).catch(() => { if (active) setError("本日の回数を読み込めませんでした"); });
    return () => { active = false; };
  }, [date]);

  useEffect(() => {
    if (!running) return;
    let finished = false;
    const tick = () => {
      if (finished) return;
      const next = Math.max(0, Math.ceil((endAt.current - Date.now()) / 1000));
      setRemaining(next);
      if (next !== 0) return;
      finished = true;
      clearInterval(id);
      setCompleted(mode);
      setRunning(false);
      setMode(mode === "focus" ? "break" : "focus");
      setRemaining(mode === "focus" ? 300 : 1500);
      if (mode === "focus") {
        void fetch("/api/notes", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ date: todayKey(), pomodorosDelta: 1 }),
        }).then(async response => {
          if (!response.ok) throw new Error();
          const data = await response.json() as { note: { pomodoros: number } | null };
          setPomodoros(data.note?.pomodoros ?? 0);
          setError("");
        }).catch(() => setError("完了回数を保存できませんでした"));
      }
    };
    const id = setInterval(tick, 250);
    const onVisible = () => { if (!document.hidden) tick(); };
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", onVisible);
    tick();
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [running, mode]);

  return <>
  <div className="compact-timer" data-running={running} data-mode={mode} role="group" aria-label="ポモドーロタイマー" title={error || (mode === "focus" ? "集中タイマー" : "休憩タイマー")}>
    <span className="timer-time" aria-label={`${mode === "focus" ? "集中" : "休憩"} 残り${Math.floor(remaining / 60)}分${remaining % 60}秒`}>
      {mode === "break" && <span className="timer-break">休憩 </span>}{pad(Math.floor(remaining / 60))}:{pad(remaining % 60)}
    </span>
    <span className="timer-count">本日 <strong>{pomodoros}</strong>回{error && <span role="alert" className="text-red-600"> !</span>}</span>
    <button ref={toggle} type="button" className="timer-toggle" onClick={() => {
      if (!running) endAt.current = Date.now() + remaining * 1000;
      setRunning(value => !value);
    }}>{running ? <Pause size={14}/> : <Play size={14} fill="currentColor"/>}{running ? "ストップ" : "スタート"}</button>
  </div>
  <DialogPrimitive.Root open={completed !== null} onOpenChange={open => { if (!open) setCompleted(null); }}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="timer-completion-backdrop"/>
      <DialogPrimitive.Content className="timer-completion-screen" onPointerDownOutside={event => event.preventDefault()} onEscapeKeyDown={event => event.preventDefault()} onCloseAutoFocus={event => { event.preventDefault(); toggle.current?.focus(); }}>
        <div className="timer-completion-symbol" aria-hidden="true">{completed === "focus" ? <Check/> : <Coffee/>}</div>
        <p className="timer-completion-label">{completed === "focus" ? "SESSION COMPLETE" : "BREAK COMPLETE"}</p>
        <DialogPrimitive.Title className="timer-completion-title">{completed === "focus" ? "25分、おつかれさま。" : "5分休憩が終わりました。"}</DialogPrimitive.Title>
        <DialogPrimitive.Description className="timer-completion-description">{completed === "focus" ? "ひと息ついて、5分休みましょう。" : "次の25分を、自分のペースで。"}</DialogPrimitive.Description>
        {error && <p role="alert" className="timer-completion-error">{error}</p>}
        <div className="timer-completion-actions">
          <button type="button" className="timer-completion-primary" onClick={() => {
            endAt.current = Date.now() + remaining * 1000;
            setCompleted(null);
            setRunning(true);
          }}>{completed === "focus" ? "5分の休憩をはじめる" : "次の25分をはじめる"}</button>
          <button type="button" className="timer-completion-dismiss" onClick={() => setCompleted(null)}>閉じる</button>
        </div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>
  </>;
}
