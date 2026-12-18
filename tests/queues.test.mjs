import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { importLinks, queueReport } from '../core/queues.mjs';
import { DownloadEngine } from '../core/engine.mjs';

async function fixture(t) {
  const dir=await mkdtemp(join(tmpdir(),'udm-queues-'));
  const engine=await new DownloadEngine({dataDirectory:dir,downloadDirectory:dir,tickMs:25}).init();
  t.after(async()=>{await engine.close();await rm(dir,{recursive:true,force:true});});
  return engine;
}
const links=(start,n)=>Array.from({length:n},(_,i)=>'https://example.org/archive-'+(i+start)+'.zip');
test('CSV/TXT import handles BOM, quoted commas, duplicates, invalid links and 348 archive parts',()=>{
  const list=links(0,348);
  const csv='\uFEFFname,URL\r\n'+[...list,list[7]].map(url=>'"Part, A","'+url+'"').join('\r\n');
  assert.deepEqual(importLinks(csv,true),{urls:list,duplicates:1});
  assert.equal(importLinks(list.join('\n'),false,list.slice(1)).duplicates,347);
  assert.throws(()=>importLinks(csv+'\ninvalid',true));
});
test('1000 queued items respect per-batch limits, priority, stop, pause and cancellation',async t=>{
  const e=await fixture(t);
  await assert.rejects(e.add({urls:links(0,501),queueOnly:true}));
  await e.add({urls:links(0,500),queueOnly:true,queue:'Photos'});
  await e.add({urls:links(500,499),queueOnly:true,queue:'Other'});
  const [first]=await e.add({url:links(999,1)[0],queue:'Photos',priority:2,queueOnly:true});
  await e.setQueue({name:'Photos',concurrency:2,speed:0});
  e.run=async(d,signal)=>{d.status='downloading';await wait(30000,undefined,{signal});};
  await e.bulk({name:'Photos',action:'resume'});
  assert.equal(e.jobs.size,2);
  assert.equal([...e.jobs.keys()][0],first);
  await e.bulk({name:'Photos',action:'pause'});
  assert.equal(e.jobs.size,0);
  assert.equal(e.downloads.filter(d=>d.status==='paused').length,1000);
  await e.action(first,'cancel');
  await e.bulk({name:'Photos',action:'schedule',startAt:new Date(Date.now()+120000).toISOString()});
  assert.equal(e.downloads.filter(d=>d.status==='scheduled').length,500);
  assert.equal(e.downloads.at(-1).status,'cancelled');
  assert.equal(e.snapshot().downloads.length,1000);
});
test('report distinguishes missing files, duplicates and errors without including URLs',async t=>{
  const e=await fixture(t);
  await e.add({url:links(1,1)[0],queueOnly:true});
  const d={...e.downloads[0],status:'complete',path:e.statePath};
  await unlink(d.path);
  const report=await queueReport([d,{...d,status:'error'}]);
  assert.deepEqual(report.counts,{duplicates:1,missing:1,error:1});
  assert.ok(!JSON.stringify(report).includes('https://'));
});
test('per-file limits do not change global preferences or another download',async t=>{
  const e=await fixture(t);
  const [id]=await e.add({urls:links(0,2),queueOnly:true});
  await e.fileLimit(id,256);
  assert.equal(e.downloads[0].fileSpeed,256);
  assert.equal(e.downloads[1].fileSpeed,undefined);
  assert.equal(e.settings.speedLimitKbps,0);
  await assert.rejects(e.fileLimit(id,-1));
});

test('late timer credit is shared and bounded after a long idle interval',async t=>{
  const e=await fixture(t);
  e.settings.speedLimitKbps=1024;
  const signal=new AbortController().signal;
  const d={id:'test',queue:'A'};
  e.rateNext=performance.now()-5000;
  const start=performance.now();
  await e.throttle(128*1024,signal,d);
  assert.ok(e.rateNext>=start+74 && e.rateNext<=performance.now()+76);
  const due=e.rateNext;
  await e.throttle(128*1024,signal,d);
  assert.ok(performance.now()>=due-4);
});
