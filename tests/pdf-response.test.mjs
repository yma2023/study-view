import assert from 'node:assert/strict';
import {test} from 'node:test';
import {pdfResponse} from '../lib/pdf-response.ts';
const bytes=new TextEncoder().encode('%PDF-1.7\nexample bytes\n%%EOF');
const bucket={head:async()=>({size:bytes.length}),get:async(key,options)=>{const offset=options?.range.offset??0,length=options?.range.length??bytes.length;return{httpEtag:'"test"',range:{offset,length},body:bytes.slice(offset,offset+length)};}};
test('full PDF uses 200 even when R2 returns range metadata',async()=>{const response=await pdfResponse(new Request('https://test/pdf'),bucket,'key','学習.pdf');assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'private, no-store, no-transform');assert.equal(response.headers.get('content-range'),null);assert.deepEqual(new Uint8Array(await response.arrayBuffer()),bytes);});
test('PDF partial reads return exactly the requested bytes and content range',async()=>{for(const range of ['bytes=0-7','bytes=8-','bytes=-5']){const response=await pdfResponse(new Request('https://test/pdf',{headers:{range}}),bucket,'key','x.pdf');assert.equal(response.status,206);const body=new Uint8Array(await response.arrayBuffer());const start=range==='bytes=0-7'?0:range==='bytes=8-'?8:bytes.length-5;assert.deepEqual(body,bytes.slice(start,range==='bytes=0-7'?8:bytes.length));assert.equal(response.headers.get('content-length'),String(body.length));assert.equal(response.headers.get('content-range'),`bytes ${start}-${start+body.length-1}/${bytes.length}`);}});
test('invalid and unsatisfiable ranges are rejected',async()=>{for(const range of ['bytes=999-','bytes=7-2','bytes=-0','bytes=0-1,3-4'])assert.equal((await pdfResponse(new Request('https://test/pdf',{headers:{range}}),bucket,'key','x')).status,416);});

test('direct R2 endpoint resolves document keys and preserves streamed PDF bytes',async()=>{
 const {storedPdfResponse}=await import('../lib/stored-pdf.ts');
 const env={DB:{prepare:()=>({bind:id=>({first:async()=>id==='doc'?{storageKey:'stored-key',name:'large.pdf'}:null})})},BUCKET:{...bucket,get:async(key,options)=>{assert.equal(key,'stored-key');const object=await bucket.get(key,options);return{...object,body:new ReadableStream({start(controller){controller.enqueue(object.body);controller.close();}})};}}};
 const response=await storedPdfResponse(new Request('https://test/api/documents/doc/file',{headers:{range:'bytes=0-7'}}),env,'doc');
 assert.equal(response.status,206);assert.equal(response.headers.get('x-study-pdf-source'),'r2-direct-v3');assert.deepEqual(new Uint8Array(await response.arrayBuffer()),bytes.slice(0,8));
 assert.equal((await storedPdfResponse(new Request('https://test/pdf'),env,'missing')).status,404);
});
