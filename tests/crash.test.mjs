import test from 'node:test';
import {DownloadEngine} from '../core/engine.mjs';
import {fork} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtemp,readFile,rm,truncate,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as wait} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const open=async root=>new DownloadEngine({dataDirectory:root,downloadDirectory:join(root,'files'),tickMs:50}).init();
test('an interrupted process resumes from disk and keeps manual pauses', {timeout:45000},async t=>{

  const data=randomBytes(18*1024*1024+51),hash=buf=>createHash('sha256').update(buf).digest('hex');
  const root=await mkdtemp(join(tmpdir(),'udm-lost-process-'));
  let resumed=false,retrieved=0;
  const server=createServer(async(req,res)=>{
    const [,a,b]=/^bytes=(\d+)-(\d+)$/.exec(req.headers.range || '')?.map(Number)||[0,0,data.length-1];
    res.setHeader('etag','"constant"');res.setHeader('accept-ranges','bytes');res.setHeader('content-length',b-a+1);
    if(req.method==='HEAD')return res.end();
    if(resumed)retrieved+=b-a+1;
    res.writeHead(206,{'content-range':'bytes '+a+'-'+b+'/'+data.length});
    for(let i=a;i<=b && !res.destroyed;i+=32768){
      res.write(data.subarray(i,Math.min(i+32768,b+1)));
      await wait(resumed?1:a===0?450:7);
    }
    res.end();
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const child=fork(fileURLToPath(new URL('./fixtures/crash-child.mjs',import.meta.url)),['child',root,'http://127.0.0.1:'+server.address().port]);
  t.after(async()=>{
    if(child.exitCode===null && !child.signalCode) child.kill('SIGKILL');
    server.closeAllConnections();server.close();
    await rm(root,{recursive:true,force:true,maxRetries:5});
  });
  await Promise.race([once(child,'message',{signal:AbortSignal.timeout(20000)}),once(child,'exit').then(()=>{throw Error('child stopped early');})]);
  const exited=once(child,'exit');child.kill('SIGKILL');await exited;
  resumed=true;
  const history=join(root,"downloads.json");
  await writeFile(history,"{");
  const e=await open(root);
  try {
    const [paused,d]=e.downloads;
    assert.ok(d.segments.length>19);assert.equal(paused.status,'paused');assert.equal(d.status,'paused');
    await truncate(join(e.partsDirectory,d.id,"0.part"),128);
    e.settings.connections=1;
    await e.action(d.id,'resume');
    while(!['error','complete'].includes(d.status))await wait(10);
    assert.equal(d.status,'complete',d.error);
    assert.equal(hash(await readFile(d.path)),hash(data));
    assert.equal(paused.status,'paused');
    assert.ok(retrieved<data.length);
    console.log({total:data.length,retrieved,reused:data.length-retrieved,sha256:'matched',other:paused.status});
  } finally {await e.close();}
});
