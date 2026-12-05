"use client";
import { useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";

export function OfflineSync() {
 const [status,setStatus]=useState(""),[busy,setBusy]=useState(false),[enabled,setEnabled]=useState(false),[secure,setSecure]=useState(false),[checked,setChecked]=useState(false);
 const send = async (action: string) => {
   const registration=await navigator.serviceWorker.ready;
   return new Promise<{pending:number;error?:string}>((resolve,reject)=>{
     const channel=new MessageChannel();const timer=setTimeout(()=>{channel.port1.close();reject(Error('接続を確認して再試行してください。未送信の内容は保持されています'));},30000);
     channel.port1.onmessage=event=>{clearTimeout(timer);channel.port1.close();resolve(event.data);};
     registration.active?.postMessage(action,[channel.port2]);
   });
 };
 useEffect(()=>{
   const available=window.isSecureContext&&'serviceWorker' in navigator;
   setSecure(available);
   if(!available){setStatus('この接続では端末保存・手動同期は使えません。iPadから開くURLをHTTPSにする必要があります。');setChecked(true);return;}
   void navigator.serviceWorker.getRegistration('/').then(async registration=>{
     if(!registration?.active?.scriptURL.endsWith('/study-offline.js')){
       setStatus('端末保存は未設定です。下のボタンで有効にしてください。');return;
     }
     setEnabled(true);
     const result=await send('status');
     setStatus(result.pending?`未送信のノート ${result.pending}件`:'未送信のノートはありません');
   }).catch(()=>setStatus('同期状態を確認できませんでした')).finally(()=>setChecked(true));
 },[]);
 const enable=async()=>{setBusy(true);try{
   await navigator.serviceWorker.register('/study-offline.js',{scope:'/'});
   await navigator.serviceWorker.ready;
   setEnabled(true);setStatus('有効にしました。一度再読み込みし、使うページを開いてください');
 }catch{setStatus('端末保存を開始できませんでした');}finally{setBusy(false);}};
 const sync=async()=>{setBusy(true);setStatus('同期中…');try{
   const result=await send('sync');setStatus(result.error??(result.pending?`未送信 ${result.pending}件`:'同期済み'));
 }catch(error){setStatus(error instanceof Error?error.message:'同期できませんでした');}finally{setBusy(false);}};
 return <section className="study-menu-section"><h2 className="study-menu-label">ノートの端末保存・手動同期</h2>
 <p className="px-2 text-sm font-medium">{!checked?'状態を確認中…':!secure?'手動同期は利用できません':enabled?'端末保存：有効':'端末保存：未設定'}</p>
 <button type="button" className="study-menu-action" disabled={busy||!checked||!secure||!enabled} onClick={()=>void sync()}><RefreshCw/>Macへノートを同期</button>
 {checked&&secure&&!enabled&&<button type="button" className="study-menu-action" disabled={busy} onClick={()=>void enable()}><Download/>この端末の保存を有効にする</button>}
 <p className="px-2 text-xs leading-5" role="status">{status}</p>
 {!secure&&checked&&<p className="px-2 text-xs leading-5 text-muted-foreground">接続中の通常保存はMacに直接反映されます。Macのlocalhostでは端末保存が使えても、iPadのHTTP接続では使えません。</p>}
 <p className="px-2 text-xs leading-5 text-muted-foreground">手動同期の対象：ノート本文・タイトル。X印・しおり・画像追加は接続中に操作してください。</p></section>;
}
