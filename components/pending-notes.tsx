"use client";
import { useEffect, useState } from "react";

function requestQueue(worker: ServiceWorker, action: "status" | "sync") {
  return new Promise<{ pending: number; error?: string }>((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => { channel.port1.close(); reject(new Error("timeout")); }, 30000);
    channel.port1.onmessage = event => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(event.data);
    };
    worker.postMessage(action, [channel.port2]);
  });
}

export function PendingNotes() {
  const [worker, setWorker] = useState<ServiceWorker>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.getRegistration("/").then(async registration => {
      const active = registration?.active;
      if (!active?.scriptURL.endsWith("/study-offline.js")) return;
      const { pending } = await requestQueue(active, "status");
      if (pending) {
        setWorker(active);
        setMessage(`旧端末保存の未送信ノートが${pending}件あります`);
      }
    }).catch(() => setMessage("未送信ノートの確認に失敗しました。再読み込みしてください。"));
  }, []);

  async function recover() {
    if (!worker) return;
    setBusy(true);
    try {
      const result = await requestQueue(worker, "sync");
      setMessage(result.error ?? (result.pending ? `未送信 ${result.pending}件` : "送信しました。再読み込みして確認してください。"));
      if (!result.pending) setWorker(undefined);
    } catch {
      setMessage("送信を確認できません。再読み込みしてください。");
    } finally {
      setBusy(false);
    }
  }

  if (!message) return null;
  return <section className="study-menu-section">
    <p role="status">{message}</p>
    {worker && <button type="button" className="study-menu-action" disabled={busy} onClick={recover}>未送信分を送る</button>}
  </section>;
}
