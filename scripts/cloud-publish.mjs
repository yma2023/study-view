/** Publish source fixes to the existing cloud resources without reimporting data. */
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const config=JSON.parse(readFileSync('wrangler.production.json','utf8'));
const reference=JSON.parse(readFileSync('config/access.production.json','utf8'));
if(config.name!==reference.worker_name || config.vars?.STUDY_LOCAL_MODE || !config.d1_databases?.[0]?.database_id)throw Error('Invalid production config');
const migration=spawnSync(process.execPath,['--import','./scripts/sites-env.mjs','./node_modules/wrangler/bin/wrangler.js','d1','migrations','apply','DB','--remote','--config','wrangler.production.json','--yes'],{stdio:'inherit'});
if(migration.status!==0)process.exit(migration.status??1);
const result=spawnSync('npm',['run','build'],{stdio:'inherit',env:{...process.env,STUDY_PRODUCTION_CONFIG:'./wrangler.production.json'}});
if(result.status!==0)process.exit(result.status||1);
const built=JSON.parse(readFileSync('dist/server/wrangler.json','utf8'));
if(built.name!==config.name || built.vars?.STUDY_LOCAL_MODE || !built.assets?.run_worker_first || built.d1_databases?.[0]?.database_id!==config.d1_databases[0].database_id)throw Error('Unsafe build');
const deployed=spawnSync(process.execPath,['--import','./scripts/sites-env.mjs','./node_modules/wrangler/bin/wrangler.js','deploy','--config','dist/server/wrangler.json','--keep-vars'],{stdio:'inherit'});
process.exit(deployed.status??1);
