import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

test("timer announces completion once, waits for acknowledgement, and offers the next session", async () => {
  const states = [], refs = [], effects = [], intervals = new Map(), listeners = new Map(), requests = [];
  let cursor = 0, refCursor = 0, now = new Date("2026-12-05T03:00:00Z").getTime(), intervalId = 0;
  const target = {
    hidden: false,
    addEventListener(name, callback) { listeners.set(name, callback); },
    removeEventListener(name) { listeners.delete(name); },
  };
  const storage = new Map();
  const originalStorage = globalThis.localStorage;
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  globalThis.__timerTest = {
    useState(initial) {
      const i = cursor++;
      if (!(i in states)) states[i] = typeof initial === "function" ? initial() : initial;
      return [states[i], value => { states[i] = typeof value === "function" ? value(states[i]) : value; }];
    },
    useRef(initial) { const i = refCursor++; return refs[i] ??= { current: initial }; },
    useEffect(callback) { effects.push(callback); },
    now: () => now,
    setInterval(callback) { intervals.set(++intervalId, callback); return intervalId; },
    clearInterval(id) { intervals.delete(id); },
    target,
    async fetch(url, options) { requests.push({ url, options }); return { ok: requests.length > 1, json: async () => ({ note: { pomodoros: 1 } }) }; },
  };
  let source = readFileSync(new URL("../components/compact-timer.tsx", import.meta.url), "utf8")
    .replace('import { useEffect, useRef, useState } from "react";', 'const { useEffect, useRef, useState, setInterval, clearInterval, fetch } = globalThis.__timerTest; const window = globalThis.__timerTest.target; const document = window;')
    .replace('import { Check, Coffee, Pause, Play } from "lucide-react";', 'const Check = "check", Coffee = "coffee", Pause = "pause", Play = "play";')
    .replace('import { Dialog as DialogPrimitive } from "radix-ui";', 'const DialogPrimitive = { Root: "dialog", Portal: "portal", Overlay: "overlay", Content: "content", Title: "title", Description: "description" };')
    .replaceAll('Date.now()', 'globalThis.__timerTest.now()');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022, jsx: ts.JsxEmit.ReactJSX } });
  const code = outputText.replace('"react/jsx-runtime"', JSON.stringify(import.meta.resolve("react/jsx-runtime")));
  try {
    const { CompactTimer } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
    const render = () => { cursor = 0; refCursor = 0; effects.length = 0; return CompactTimer(); };
    const all = node => !node || typeof node !== "object" ? [] : [node, ...[node.props?.children].flat(Infinity).flatMap(all)];
    const get = (tree, type) => all(tree).find(node => node.type === type);
    let tree = render();
    all(tree).find(n => n.props?.className === "timer-toggle").props.onClick();
    render();
    let cleanup = effects[2]();
    now += 1500000;
    listeners.get("focus")();
    listeners.get("visibilitychange")();
    tree = render();
    effects[3]();
    await Promise.resolve(); await Promise.resolve();
    assert.equal(requests.length, 1, "focus and visibility events must not double-count completion");
    assert.equal(requests[0].url, "/api/pomodoros");
    assert.equal(JSON.parse(requests[0].options.body).minutes, 25);
    assert.equal(JSON.parse(storage.get("study-view:pending-pomodoros")).length, 1, "failed saves survive reloads");
    tree = render();
    all(tree).find(n => n.props?.children === "記録を再保存").props.onClick();
    render();
    effects[3]();
    await Promise.resolve(); await Promise.resolve();
    assert.equal(requests.length, 2);
    assert.equal(requests[0].options.body, requests[1].options.body, "retry uses the same completion ID");
    assert.equal(JSON.parse(storage.get("study-view:pending-pomodoros")).length, 0);
    tree = render();
    assert.equal(get(tree, "dialog").props.open, true);
    assert.equal(get(tree, "title").props.children, "25分、おつかれさま。");
    assert.equal(states[2], false, "break must wait for confirmation");
    assert.equal(states[1], 300);
    cleanup();
    all(tree).find(n => n.props?.className === "timer-completion-primary").props.onClick();
    tree = render();
    assert.equal(get(tree, "dialog").props.open, false);
    assert.equal(states[2], true);
    cleanup = effects[2]();
    now += 300000;
    listeners.get("visibilitychange")();
    tree = render();
    assert.equal(get(tree, "title").props.children, "5分休憩が終わりました。");
    assert.equal(requests.length, 2, "rest completion must not count as study");
    all(tree).find(n => n.props?.className === "timer-completion-dismiss").props.onClick();
    tree = render();
    assert.equal(get(tree, "dialog").props.open, false);
    assert.equal(states[2], false);
    cleanup();
    for (const saved of [
      { mode: "break", remaining: 300, running: false, endAt: 0, completed: null },
      { mode: "break", remaining: 240, running: true, endAt: now + 120000, completed: null },
      { mode: "focus", remaining: 10, running: true, endAt: now - 1000, completed: null },
      { mode: "break", remaining: 300, running: false, endAt: now, completed: "focus" },
    ]) {
      storage.set("study-view:timer", JSON.stringify(saved));
      render();
      effects[5]();
      assert.equal(states[0], saved.mode);
      assert.equal(states[1], saved.running ? Math.max(0, Math.ceil((saved.endAt - now) / 1000)) : saved.remaining);
      assert.equal(states[2], saved.running);
      assert.equal(states[6], saved.completed);
      render();
      effects[6]();
      assert.equal(JSON.parse(storage.get("study-view:timer")).mode, saved.mode);
    }
    states[0] = "focus"; states[1] = 1079; states[2] = false;
    tree = render();
    all(tree).find(n => n.props?.children === "途中まで登録").props.onClick();
    assert.equal(states[1], 1500);
    assert.equal(states[2], false);
    assert.equal(JSON.parse(storage.get("study-view:pending-pomodoros"))[0].minutes, 7);
    states[0] = "break"; states[1] = 200; states[2] = true;
    tree = render();
    all(tree).find(n => n.props?.children === "休憩をスキップ").props.onClick();
    assert.equal(states[0], "focus");
    assert.equal(states[1], 1500);
    assert.equal(states[2], false);
    states[1] = 1200;
    tree = render();
    all(tree).find(n => n.props?.children === "0分に戻す").props.onClick();
    assert.equal(states[1], 1500);
    assert.equal(JSON.parse(storage.get("study-view:pending-pomodoros")).length, 1);
  } finally { delete globalThis.__timerTest; if (originalStorage === undefined) delete globalThis.localStorage; else globalThis.localStorage = originalStorage; }
});
