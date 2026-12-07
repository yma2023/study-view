"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Coffee, Pause, Play } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";

const pad = (n: number) => String(n).padStart(2, "0");
const todayKey = (now = new Date()) => {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

function completionId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

type Completion = { id: string; date: string; minutes: number };
const pendingKey = "study-view:pending-pomodoros";
function readPending(): Completion[] {
  try {
    const values: unknown = JSON.parse(localStorage.getItem(pendingKey) ?? "[]");
    return Array.isArray(values) ? values.filter((item): item is Completion =>
      typeof item?.id === "string" && typeof item?.date === "string" && Number.isInteger(item?.minutes) && item.minutes >= 1 && item.minutes <= 25) : [];
  } catch { return []; }
}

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
  const [pending, setPending] = useState<Completion[]>([]);
  const [retry, setRetry] = useState(0);
  const [restored, setRestored] = useState(false);
  const sessionId = useRef("");

  useEffect(() => {
    const id = setInterval(() => setDate(todayKey()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`/api/pomodoros?date=${date}`).then(async response => {
      if (!response.ok) throw new Error();
      const data = await response.json() as { note?: { pomodoros: number } | null; pomodoros?: number };
      if (active) { setPomodoros(data.pomodoros ?? data.note?.pomodoros ?? 0); setError(""); }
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
        const completion = { id: sessionId.current || completionId(), date: todayKey(new Date(endAt.current)), minutes: 25 as const };
        const nextPending = [...readPending(), completion];
        try { localStorage.setItem(pendingKey, JSON.stringify(nextPending)); }
        catch { setError("端末に記録を保持できません。この画面を閉じずに保存してください"); }
        setPending(nextPending);
        sessionId.current = "";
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

  useEffect(() => {
    if (!pending.length) return;
    let active = true;
    void (async () => {
      for (const completion of pending) {
        try {
          const response = await fetch("/api/pomodoros", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify(completion),
          });
          if (!response.ok) throw new Error();
          const data = await response.json() as { note?: { pomodoros: number } | null; pomodoros?: number };
          if (!active) return;
          const remaining = readPending().filter(item => item.id !== completion.id);
          localStorage.setItem(pendingKey, JSON.stringify(remaining));
          setPending(current => current.filter(item => item.id !== completion.id));
          if (completion.date === todayKey()) setPomodoros(data.pomodoros ?? data.note?.pomodoros ?? 0);
          setError("");
        } catch {
          if (active) setError("学習記録が未保存です。再試行してください");
          return;
        }
      }
    })();
    return () => { active = false; };
  }, [pending, retry]);

  useEffect(() => {
    setPending(readPending());
    const retrySave = () => setRetry(value => value + 1);
    window.addEventListener("online", retrySave);
    return () => window.removeEventListener("online", retrySave);
  }, []);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("study-view:timer") ?? "null");
      if (saved && ["focus", "break"].includes(saved.mode) &&
          typeof saved.running === "boolean" && Number.isFinite(saved.remaining) &&
          saved.remaining >= 0 && saved.remaining <= (saved.mode === "focus" ? 1500 : 300) &&
          Number.isFinite(saved.endAt) && (!saved.running || saved.endAt > 0) &&
          [null, "focus", "break"].includes(saved.completed)) {
        endAt.current = saved.endAt;
        sessionId.current = typeof saved.sessionId === "string" ? saved.sessionId : completionId();
        setMode(saved.mode);
        setRemaining(saved.running ? Math.max(0, Math.ceil((saved.endAt - Date.now()) / 1000)) : saved.remaining);
        setCompleted(saved.completed);
        setRunning(saved.running);
      }
    } catch { /* Start with the default timer if stored state is unavailable. */ }
    setRestored(true);
  }, []);

  useEffect(() => {
    if (!restored) return;
    try {
      localStorage.setItem("study-view:timer", JSON.stringify({ mode, remaining, running,
        completed, endAt: endAt.current, sessionId: sessionId.current }));
    } catch { setError("タイマーの状態を端末に保存できません"); }
  }, [restored, mode, remaining, running, completed]);

  function resetTimer() {
    setRunning(false); setMode("focus"); setRemaining(1500); setCompleted(null);
    endAt.current = 0; sessionId.current = "";
  }
  function registerElapsed() {
    const seconds = running ? Math.max(0, Math.ceil((endAt.current - Date.now()) / 1000)) : remaining;
    const minutes = Math.min(25, Math.floor((1500 - seconds) / 60));
    if (minutes < 1) return;
    const completion = { id: sessionId.current || completionId(), date: todayKey(), minutes };
    const nextPending = [...readPending(), completion];
    try { localStorage.setItem(pendingKey, JSON.stringify(nextPending)); }
    catch { setError("端末に記録を保持できません。この画面を閉じずに保存してください"); }
    setPending(nextPending);
    resetTimer();
  }

  return <>
  <div className="compact-timer" data-running={running} data-mode={mode} role="group" aria-label="ポモドーロタイマー" title={error || (mode === "focus" ? "集中タイマー" : "休憩タイマー")}>
    <span className="timer-time" aria-label={`${mode === "focus" ? "集中" : "休憩"} 残り${Math.floor(remaining / 60)}分${remaining % 60}秒`}>
      {mode === "break" && <span className="timer-break">休憩 </span>}{pad(Math.floor(remaining / 60))}:{pad(remaining % 60)}
    </span>
    <span className="timer-count">本日 <strong>{pomodoros}</strong>回{error && <span role="alert" className="text-red-600"> !</span>}</span>
    {pending.length > 0 && <button type="button" className="timer-toggle" onClick={() => setRetry(value => value + 1)}>記録を再保存</button>}
    <button ref={toggle} type="button" className="timer-toggle" onClick={() => {
      if (!running) {
        endAt.current = Date.now() + remaining * 1000;
        if (!sessionId.current) sessionId.current = completionId();
      }
      setRunning(value => !value);
    }}>{running ? <Pause size={14}/> : <Play size={14} fill="currentColor"/>}{running ? "ストップ" : "スタート"}</button>
    {mode === "focus" && <button type="button" className="timer-toggle" disabled={!restored || remaining > 1440} onClick={registerElapsed}>途中まで登録</button>}
    <button type="button" className="timer-toggle" disabled={!restored} onClick={resetTimer}>{mode === "break" ? "休憩をスキップ" : "0分に戻す"}</button>
  </div>
  <DialogPrimitive.Root open={completed !== null} onOpenChange={open => { if (!open) setCompleted(null); }}>
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="timer-completion-backdrop"/>
      <DialogPrimitive.Content className="timer-completion-screen" onPointerDownOutside={event => event.preventDefault()} onEscapeKeyDown={event => event.preventDefault()} onCloseAutoFocus={event => { event.preventDefault(); toggle.current?.focus(); }}>
        <div className="timer-completion-symbol" aria-hidden="true">{completed === "focus" ? <Check/> : <Coffee/>}</div>
        <p className="timer-completion-label">{completed === "focus" ? "SESSION COMPLETE" : "BREAK COMPLETE"}</p>
        <DialogPrimitive.Title className="timer-completion-title">{completed === "focus" ? "25分、おつかれさま。" : "5分休憩が終わりました。"}</DialogPrimitive.Title>
        <DialogPrimitive.Description className="timer-completion-description">{completed === "focus" ? "25分を本日の学習時間とTOTALに記録します。ひと息ついて、5分休みましょう。" : "次の25分を、自分のペースで。"}</DialogPrimitive.Description>
        {error && <p role="alert" className="timer-completion-error">{error}</p>}
        <div className="timer-completion-actions">
          <button type="button" className="timer-completion-primary" onClick={() => {
            sessionId.current = completionId();
            endAt.current = Date.now() + remaining * 1000;
            setCompleted(null);
            setRunning(true);
          }}>{completed === "focus" ? "5分の休憩をはじめる" : "次の25分をはじめる"}</button>
          {completed === "focus" && <button type="button" className="timer-completion-dismiss" onClick={resetTimer}>休憩をスキップ</button>}
          <button type="button" className="timer-completion-dismiss" onClick={() => setCompleted(null)}>閉じる</button>
        </div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>
  </>;
}
