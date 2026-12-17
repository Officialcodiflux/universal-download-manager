// Exercise a large queue using synthetic local ZIP files, never a signed export.
import { createHash } from 'node:crypto';
import { mkdtemp, rm, readFile, unlink } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { DownloadEngine } from '../core/engine.mjs';
import { queueReport } from '../core/queues.mjs';

const zip=Buffer.from('UEsDBBQAAAAAAK2tkV0hEZOHHAAAABwAAAALAAAAZXhhbXBsZS50eHRVRE0gdmVyaWZpY2F0aW9uIHNhbXBsZSBmaWxlUEsBAhQDFAAAAAAAra2RXSERk4ccAAAAHAAAAAsAAAAAAAAAAAAAAIABAAAAAGV4YW1wbGUudHh0UEsFBgAAAAABAAEAOQAAAEUAAAAAAA==','base64');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const checksum=hash(zip);
let current=0,peak=0;
const server=createServer(async(req,res)=>{
  if(req.url==='/part-50.zip') {res.writeHead(403);res.end();return;}
  const body=Buffer.from(zip);
  if(req.url==='/part-234.zip')body[50]^=1;
  res.setHeader('accept-ranges','bytes');
  const [,first,last]=/^bytes=(\d+)-(\d+)$/.exec(req.headers.range||'')?.map(Number)||[0,0,body.length-1];
  res.setHeader('Content-Length',last-first+1);
  if(req.headers.range) {
    res.statusCode=206;
    res.setHeader('content-range','bytes '+first+'-'+last+'/'+body.length);
  }
  res.setHeader('ETag','"fixture"');
  if (req.method==='HEAD') return res.end();
  peak=Math.max(peak,++current);
  res.on('close',()=>current--);
  await delay(10);
  res.end(body.subarray(first,last+1));
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port;
const root=await mkdtemp(join(tmpdir(),'udm-archive-batch-'));
const start=()=>new DownloadEngine({dataDirectory:root,downloadDirectory:join(root,'files'),tickMs:50}).init();
let engine=await start();
async function until(check){
  const deadline=Date.now()+180000;
  while(!check()) {if(Date.now()>deadline) throw Error('Queue stalled'); await delay(30);}
}
try {
  const urls=Array.from({length:348},(_,i)=>base+'/part-'+i+'.zip');
  await engine.setQueue({name:'Archive',speed:0,concurrency:3});
  await engine.add({urls,queue:'Archive',queueOnly:true});
  engine.downloads[234].sha256=checksum;
  await engine.bulk({action:'resume',name:'Archive'});
  await until(()=>engine.downloads.filter(d=>d.status==='complete').length>=70);
  await engine.close();
  engine=await start();
  await engine.bulk({action:'resume',name:'Archive'});
  await until(()=>!engine.jobs.size && engine.downloads.every(d=>['complete','error'].includes(d.status)));
  const expired=engine.downloads[50],damaged=engine.downloads[234];
  assert.match(expired.error,/403/);
  assert.match(damaged.error,/SHA-256/);
  await engine.refreshAddress(expired.id,base+'/refreshed.zip');
  await until(()=>!engine.jobs.size);
  assert.equal(expired.status,'complete');
  for(const d of engine.downloads.filter(d=>d.status==='complete')) assert.equal(hash(await readFile(d.path)),checksum);
  await unlink(engine.downloads[1].path);
  console.log(engine.downloads.filter(d=>d.status==='error').map(d=>[d.filename,d.error,d.downloaded]));
  const {counts}=await queueReport(engine.downloads);
  assert.deepEqual(counts,{complete:346,missing:1,error:1,duplicates:0});
  assert.ok(peak>=2 && peak<=3);
  console.log({peak,counts,verified:347,expiredRecovered:true,restarted:true});
} finally {
  await engine.close();
  server.close();
  await rm(root,{recursive:true,force:true});
}
