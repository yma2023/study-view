import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

function harness(fetch, initial) {
 const queue=structuredClone(initial), cached=[];
 const context=vm.createContext({Request,Response,URL,fetch,console,
   self:{location:{origin:'https://study.test'},addEventListener(){}},
   caches:{open:async()=>({put:async(key,response)=>cached.push(await response.json())})}});
 vm.runInContext(readFileSync(new URL('../public/study-offline.js',import.meta.url),'utf8'),context);
 context.records=async()=>structuredClone(queue);
 context.change=async(action)=>{const store={delete:id=>{const i=queue.findIndex(r=>r.id===id);if(i>=0)queue.splice(i,1);},
   openCursor:()=>{const request={};let i=0;const tick=()=>queueMicrotask(()=>{
     request.result=i<queue.length?{value:structuredClone(queue[i]),update:value=>{queue[i]=structuredClone(value);},continue:()=>{i++;tick();}}:null;
     request.onsuccess();});tick();return request;}};
   action(store);await new Promise(resolve=>setImmediate(resolve));};
 return {queue,cached,sync:()=>vm.runInContext('synchronize()',context)};
}
const record=(id,content)=>({id,url:'https://study.test/api/notes',body:{date:'2026-11-23',content},base:'original'});

test('offline synchronization preserves pending notes after a server conflict or lost connection',async()=>{
 for(const fetch of [async()=>{throw Error('offline');},async()=>Response.json({note:{updatedAt:'changed-on-mac'}})]){
   const h=harness(fetch,[record(1,'iPad draft')]);
   await assert.rejects(h.sync());assert.equal(h.queue.length,1);assert.equal(h.queue[0].body.content,'iPad draft');
 }
});

test('ordered edits advance their server baseline and are removed only after acknowledgement',async()=>{
 let version='original';const sent=[];
 const h=harness(async(request,options)=>{
   if(!options?.method)return Response.json({note:{updatedAt:version}});
   const body=JSON.parse(options.body);assert.equal(body.baseUpdatedAt,version);sent.push(body.content);
   version='version-'+sent.length;return Response.json({note:{updatedAt:version,content:body.content}});
 },[record(1,'first edit'),record(2,'second edit')]);
 await h.sync();assert.deepEqual(sent,['first edit','second edit']);assert.equal(h.queue.length,0);assert.equal(h.cached.length,2);
});

test('an atomic server rejection does not discard the queued edit',async()=>{
 const h=harness(async(request,options)=>options?.method?Response.json({error:'conflict'},{status:409}):Response.json({note:{updatedAt:'original'}}),[record(1,'keep this')]);
 await assert.rejects(h.sync());assert.equal(h.queue.length,1);assert.equal(h.cached.length,0);
});
