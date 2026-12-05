/** Explicit production migration. Never invoked by dev/build/check. */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
const root=resolve(import.meta.dirname,'..');process.chdir(root);
const folder=resolve(process.argv[2]||'backups/cloud-transfer-20261123');
if(!folder.startsWith(join(root,'backups')+'/'))throw Error('Transfer directory must be under backups/');
const manifest=JSON.parse(readFileSync(join(folder,'manifest.json'),'utf8'));
const reference=JSON.parse(readFileSync('config/access.production.json','utf8'));
const ledgerPath=join(folder,'cloud-state.json');
const ledger=existsSync(ledgerPath)?JSON.parse(readFileSync(ledgerPath,'utf8')):{suffix:randomBytes(4).toString('hex'),verified:[]};
const save=()=>writeFileSync(ledgerPath,JSON.stringify(ledger,null,2));
function run(args,extraEnv={}){
 const result=spawnSync(process.execPath,['--import','./scripts/sites-env.mjs','./node_modules/wrangler/bin/wrangler.js',...args],{encoding:'utf8',maxBuffer:32*1024*1024,env:{...process.env,...extraEnv,NO_COLOR:'1'}});
 if(result.status!==0){writeFileSync(join(folder,'last-error.log'),String(result.stderr||result.stdout||result.error));throw Error('Cloudflare command failed: '+args.slice(0,3).join(' ')+'; details: '+join(folder,'last-error.log'));}
 return result.stdout;
}
function json(args){const output=run(args);try{return JSON.parse(output);}catch{throw Error('Unexpected CLI JSON response; no changes were inferred');}}
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
if(sha(join(folder,'data.sql'))!==manifest.sqlSha256||sha(join(folder,'records.json'))!==manifest.recordsSha256)throw Error('Export checksum mismatch');
for(const obj of manifest.objects)if(sha(join(folder,obj.file))!==obj.sha256)throw Error('Object checksum mismatch');
const bytes=manifest.objects.reduce((n,o)=>n+o.size,0);
if(bytes>1024**3)throw Error('This migration is limited to 1 GiB; review storage costs first');
console.log('Transfer:',manifest.counts,'objects:',manifest.objects.length,'bytes:',bytes);
const user=json(['whoami','--json']);
if(!user.loggedIn)throw Error('Run npx wrangler login first');
const accounts=user.accounts||[];
const account=accounts.find(a=>a.id===process.env.CLOUDFLARE_ACCOUNT_ID)||(accounts.length===1?accounts[0]:null);
if(!account)throw Error('Multiple accounts: set CLOUDFLARE_ACCOUNT_ID explicitly');
if(ledger.account && ledger.account!==account.id)throw Error('Account mismatch');
ledger.account=account.id;save();process.env.CLOUDFLARE_ACCOUNT_ID=account.id;
console.log('Target:',reference.worker_name,'account:',account.name);
console.log('Workers/D1 remain on Free. R2 uses Standard storage with a free allowance, not a hard spending cap. No plan upgrade will be made.');
const dbName='study-view-production-'+ledger.suffix;
const bucketName='study-view-production-'+ledger.suffix;
let databases=json(['d1','list','--json']);
if(!databases.some(db=>db.name===dbName))run(['d1','create',dbName,'--update-config=false']);
databases=json(['d1','list','--json']);
const database=databases.find(db=>db.name===dbName);if(!database?.uuid)throw Error('D1 identity not returned');
ledger.databaseId=database.uuid;save();
if(!ledger.bucketCreated){
 const list=run(['r2','bucket','list']);
 const names=[...list.matchAll(/^name:\s*(\S+)/gm)].map(m=>m[1]);
 if(names.some(name=>name!==bucketName))throw Error('Other R2 buckets exist. Review total account storage and costs before migration.');
 if(!names.includes(bucketName))run(['r2','bucket','create',bucketName,'--storage-class','Standard','--update-config=false']);
 ledger.bucketCreated=true;save();
}
const config={name:reference.worker_name,account_id:account.id,main:'./build/sites-worker.ts',compatibility_date:'2026-05-15',compatibility_flags:['nodejs_compat'],workers_dev:true,preview_urls:false,assets:{binding:'ASSETS',run_worker_first:true},vars:{...reference.vars,ACCESS_ALLOWED_EMAILS:user.email},d1_databases:[{binding:'DB',database_name:dbName,database_id:database.uuid,migrations_dir:'./drizzle'}],r2_buckets:[{binding:'BUCKET',bucket_name:bucketName}]};
writeFileSync('wrangler.production.json',JSON.stringify(config,null,2));
for(const obj of manifest.objects){
 console.log('Uploading and verifying',obj.file,'('+obj.size+' bytes)');
 if(!ledger.verified.includes(obj.key)) run(['r2','object','put',bucketName+'/'+obj.key,'--remote','--file',join(folder,obj.file),'--content-type',obj.contentType,'--storage-class','Standard']);
 const check=join(folder,'remote-check.bin');
 run(['r2','object','get',bucketName+'/'+obj.key,'--remote','--file',check]);
 if(sha(check)!==obj.sha256)throw Error('Remote object checksum mismatch');unlinkSync(check);
 if(!ledger.verified.includes(obj.key)) ledger.verified.push(obj.key);save();
}
run(['d1','migrations','apply','DB','--remote','--config','wrangler.production.json']);
const expected=JSON.parse(readFileSync(join(folder,'records.json'),'utf8'));
function table(name){const batches=json(['d1','execute','DB','--remote','--config','wrangler.production.json','--command',`SELECT * FROM "${name}" ORDER BY 1`,'--json']);return batches.flatMap(batch=>batch.results||[]);}
let remote=Object.fromEntries(Object.keys(expected).map(t=>[t,table(t)]));
if(Object.values(remote).every(rows=>rows.length===0))run(['d1','execute','DB','--remote','--config','wrangler.production.json','--file',join(folder,'data.sql'),'--yes']);
remote=Object.fromEntries(Object.keys(expected).map(t=>[t,table(t)]));
const canonical=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
for(const t of Object.keys(expected))if(canonical(remote[t])!==canonical(expected[t]))throw Error('Remote D1 differs from backup: '+t+'; refusing to overwrite or deploy');
console.log('All database records and object checksums verified. Building production.');
const built=spawnSync('npm',['run','build'],{stdio:'inherit',env:{...process.env,STUDY_PRODUCTION_CONFIG:'./wrangler.production.json'}});
if(built.status!==0)throw Error('Production build failed');
const generated=JSON.parse(readFileSync('dist/server/wrangler.json','utf8'));
if(generated.name!==reference.worker_name||generated.vars?.STUDY_LOCAL_MODE||generated.d1_databases?.[0]?.database_id!==database.uuid||generated.assets?.run_worker_first!==true)throw Error('Unsafe deployment config');
run(['deploy','--config','dist/server/wrangler.json','--keep-vars']);
ledger.deployedAt=new Date().toISOString();save();
console.log('Deployed:',reference.public_origin);
console.log('Open this URL in Safari, log in, and verify PDF, notes, images, X and bookmarks. Keep the local app stopped to avoid editing two independent copies.');
