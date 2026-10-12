import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

test('initial cache preparation is fail closed and leaves existing baselines untouched',()=>{
  const dir=mkdtempSync(join(tmpdir(),'atelier-bootstrap-cache-'));
  try{
    const loader=join(dir,'fixture.mjs'), calls=join(dir,'calls.txt'), state=join(dir,'.runtime-logs/releases');
    const commit='a'.repeat(40), image='ghcr.io/test/atelier/web-gateway@sha256:'+ 'b'.repeat(64);
    writeFileSync(loader,`
      import cp from 'node:child_process';
      import {appendFileSync} from 'node:fs';
      import {syncBuiltinESMExports} from 'node:module';
      cp.execFileSync=(exe,args)=>{
        if(exe!=='docker')throw new Error('Unexpected executable');
        appendFileSync(process.env.FIXTURE_CALLS,JSON.stringify(args)+'\\n');
        if(args[0]==='info')return '/var/lib/docker\\n';
        if(args[0]==='run')return 'Filesystem 1024-blocks Used Available Capacity Mounted\\nroot 40000000 20000000 '+process.env.FIXTURE_FREE+' 50% /docker-data\\n';
        if(args[0]!=='pull')throw new Error('Container or volume mutation attempted');
        return '';
      };
      syncBuiltinESMExports();
    `);
    const run=(manifest,free='20000000')=>{
      writeFileSync(calls,'');
      try{
        execFileSync(process.execPath,['--import',pathToFileURL(loader).href,resolve('scripts/release-bootstrap-cache.mjs'),dir,commit],{input:JSON.stringify(manifest),env:{...process.env,FIXTURE_CALLS:calls,FIXTURE_FREE:free},stdio:'pipe'});
        return {ok:true,calls:readFileSync(calls,'utf8')};
      }catch{return {ok:false,calls:readFileSync(calls,'utf8')};}
    };
    const manifest={commit,images:{'web-gateway':image}};
    let result=run(manifest);
    assert.equal(result.ok,true);assert.ok(result.calls.includes(JSON.stringify(['pull',image])));
    result=run(manifest,'1');assert.equal(result.ok,false);assert.ok(!result.calls.includes('pull","ghcr'));
    result=run({...manifest,commit:'c'.repeat(40)});assert.equal(result.ok,false);assert.equal(result.calls,'');
    result=run({commit,images:{gateway:'ghcr.io/test/atelier:latest'}});assert.equal(result.ok,false);assert.equal(result.calls,'');
    mkdirSync(state,{recursive:true});writeFileSync(join(state,'current.json'),'{}');
    result=run(manifest);assert.equal(result.ok,false);assert.equal(result.calls,'');
    writeFileSync(join(state,'current.compose.json'),'{}');
    result=run(manifest);assert.equal(result.ok,true);assert.equal(result.calls,'');
  }finally{rmSync(dir,{recursive:true,force:true});}
});
