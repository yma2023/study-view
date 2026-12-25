/* Retire existing registrations without discarding unsent notes. */
const CACHE = 'study-offline-v1';
const DB = 'study-sync-v1';
function database() { return new Promise((resolve,reject) => { const r=indexedDB.open(DB,1); r.onupgradeneeded=()=>r.result.createObjectStore('queue',{keyPath:'id',autoIncrement:true}); r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error); }); }
async function records() { const db=await database(); try { return await new Promise((resolve,reject)=>{const r=db.transaction('queue').objectStore('queue').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);}); } finally {db.close();} }
async function change(action) { const db=await database(); try { await new Promise((resolve,reject)=>{const tx=db.transaction('queue','readwrite');action(tx.objectStore('queue'));tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);}); } finally {db.close();} }
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
async function retireIfEmpty() {
 if (!(await records()).length) await self.registration.unregister();
}
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 await self.clients.claim();
 await retireIfEmpty();
})()));
let syncing;
async function synchronize(){
 const cache=await caches.open(CACHE);
 for(const record of await records()) {
   const key=new Request(new URL('/api/notes?date='+record.body.date,self.location.origin));
   const response=await fetch(key,{cache:'no-store'});if(!response.ok)throw Error('Macから記録を取得できません');
   const remote=(await response.json()).note;
   if((remote?.updatedAt??null)!==record.base)throw Error(record.body.date+'：Mac側にも変更があります。未送信の内容はiPadに保持しています');
   const sent=await fetch(record.url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...record.body,baseUpdatedAt:record.base})});
   if(!sent.ok)throw Error(sent.status===409?'Mac側にも変更があります。未送信の内容はiPadに保持しています':'送信できませんでした');
   const result=await sent.clone().json();await cache.put(key,sent);
   // Advance the baseline of later edits to the same note, then remove only the acknowledged edit.
   await change(store=>{store.delete(record.id);const cursor=store.openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(!c)return;const item=c.value;if(item.id>record.id&&item.body.date===record.body.date){item.base=result.note.updatedAt;c.update(item);}c.continue();};});
   // Refresh records on the next pass so updated baselines are used.
   return synchronize();
 }
}
self.addEventListener('message',event=>{
 const port=event.ports[0];if(!port)return;
 event.waitUntil((async()=>{try{
 if(event.data==='sync'){if(!syncing)syncing=synchronize().finally(()=>{syncing=null;});await syncing;await retireIfEmpty();}
 port.postMessage({pending:(await records()).length});
 }catch(error){port.postMessage({error:error.message,pending:(await records()).length});}})());
});
