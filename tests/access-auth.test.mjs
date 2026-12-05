import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authorizeAccess } from '../lib/access-auth.ts';
const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const publicKey={...await crypto.subtle.exportKey('jwk',pair.publicKey),kid:'key1',alg:'RS256',use:'sig'};
const config={ACCESS_TEAM_DOMAIN:'https://study-test.cloudflareaccess.com',ACCESS_AUD:'study-audience',ACCESS_ALLOWED_EMAILS:'owner@example.com'};
const now=Math.floor(Date.now()/1000);
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
async function token(update={},header={}){const head=encode({alg:'RS256',kid:'key1',...header}),body=encode({iss:config.ACCESS_TEAM_DOMAIN,aud:[config.ACCESS_AUD],sub:'owner',email:'owner@example.com',iat:now,exp:now+600,...update});const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,new TextEncoder().encode(head+'.'+body));return head+'.'+body+'.'+Buffer.from(signature).toString('base64url');}
const keys=async url=>{assert.equal(url,config.ACCESS_TEAM_DOMAIN+'/cdn-cgi/access/certs');return Response.json({keys:[publicKey]});};
const request=(jwt,path='/',headers={})=>new Request('https://study.example'+path,{headers:{...(jwt?{'cf-access-jwt-assertion':jwt}:{}),...headers}});

test('all pages, PDF, images, APIs and offline assets require credentials',async()=>{
 for(const path of ['/','/focus','/api/notes','/api/documents/a/file','/api/images?key=a','/study-offline.js','/assets/app.js']){
  const denied=await authorizeAccess(request(null,path,{'oai-authenticated-user-id':'forged','cf-access-authenticated-user-email':'owner@example.com'}),config,false,keys);
  assert.equal(denied.status,401);assert.equal(denied.headers.get('cache-control'),'private, no-store');
 }
});
test('valid signed owner credentials are accepted',async()=>{assert.equal(await authorizeAccess(request(await token()),config,false,keys),null);});
test('invalid signatures, wrong audience, expired sessions and other users are rejected',async()=>{
 for(const update of [{aud:['another-app']},{iss:'https://evil.example'},{exp:now-1},{exp:'later'},{iat:now+600},{nbf:now+600},{email:'someone@example.com'},{sub:''}])
  assert.equal((await authorizeAccess(request(await token(update)),config,false,keys)).status,403);
 assert.equal((await authorizeAccess(request(await token({}, {alg:'none'})),config,false,keys)).status,403);
 const signed=await token();const parts=signed.split('.');parts[1]=encode({email:'owner@example.com',exp:now+600});
 assert.equal((await authorizeAccess(request(parts.join('.')),config,false,keys)).status,403);
});
test('missing configuration fails closed; local preview flag cannot exempt public URLs',async()=>{
 assert.equal((await authorizeAccess(request(null),{},false,keys)).status,503);
 assert.equal((await authorizeAccess(request(null),{STUDY_LOCAL_MODE:'true'},false,keys)).status,503);
 assert.equal(await authorizeAccess(new Request('http://127.0.0.1:8787'),{STUDY_LOCAL_MODE:'true'},false,keys),null);
 assert.equal((await authorizeAccess(request(null),{...config,ACCESS_TEAM_DOMAIN:'https://attacker.example'},false,()=>{throw Error('must not fetch');})).status,503);
});
test('signed credentials do not permit cross-site changes',async()=>{
 const jwt=await token();
 const cross=new Request('https://study.example/api/notes',{method:'POST',headers:{'cf-access-jwt-assertion':jwt,origin:'https://attacker.example'}});
 assert.equal((await authorizeAccess(cross,config,false,keys)).status,403);
 const same=new Request('https://study.example/api/notes',{method:'POST',headers:{'cf-access-jwt-assertion':jwt,origin:'https://study.example'}});
 assert.equal(await authorizeAccess(same,config,false,keys),null);
});

test('runtime fetch keeps its global receiver and does not require AbortSignal.timeout', async () => {
 const oldFetch=globalThis.fetch;
 const timeoutDescriptor=Object.getOwnPropertyDescriptor(AbortSignal,'timeout');
 const issuer='https://runtime-test.cloudflareaccess.com';
 try {
  Object.defineProperty(AbortSignal,'timeout',{value:undefined,configurable:true});
  globalThis.fetch=async function(url,options){
   if(this!==globalThis)throw new TypeError('Illegal invocation');
   assert.equal(url,issuer+'/cdn-cgi/access/certs');
   assert.ok(options.signal instanceof AbortSignal);
   return Response.json({keys:[publicKey]});
  };
  assert.equal(await authorizeAccess(request(await token({iss:issuer})),{...config,ACCESS_TEAM_DOMAIN:issuer}),null);
 } finally {
  globalThis.fetch=oldFetch;
  if(timeoutDescriptor)Object.defineProperty(AbortSignal,'timeout',timeoutDescriptor);
 }
});

test('Workers-compatible key fetch uses manual redirects and rejects redirect responses', async () => {
 const issuer='https://redirect-test.cloudflareaccess.com';
 const jwt=await token({iss:issuer});
 const response=await authorizeAccess(request(jwt),{...config,ACCESS_TEAM_DOMAIN:issuer},false,async (url,options)=>{
   assert.equal(options.redirect,'manual');
   return new Response(null,{status:302,headers:{location:'https://attacker.example/keys'}});
 });
 assert.equal(response.status,403);
 assert.equal((await response.json()).reason,'Keys unavailable');
});
