// The public fixture is treated as opaque bytes. Never extract or execute it.
import {mkdtemp,rm} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {DownloadEngine} from '../core/engine.mjs';
import {temporary} from '../core/recovery.mjs';

const [address,sha256,mode]=process.argv.slice(2);
let source;
try {source=new URL(address);} catch {}
if (!source || source.protocol!=='https:' || source.username || source.password ||
    source.search || source.hash || temporary(address) || !/^[\da-f]{64}$/i.test(sha256||'') ||
    (mode && mode!=='--compare-capped'))
  throw Error('Usage: node benchmarks/line.mjs https://host/fixture.bin trusted-sha256 [--compare-capped]');
const builds={current:DownloadEngine};
if(mode) builds.baseline=(await import('../baseline/core/engine.mjs')).DownloadEngine;
const cap=mode?Math.floor(100000000/8/1024):0;
const rates={current:[],baseline:[]};
async function trial(name,index) {
  const root=await mkdtemp(join(tmpdir(),'udm-line-'));
  let engine;
  try {
    engine=await new builds[name]({dataDirectory:root,downloadDirectory:root}).init();
    await engine.updateSettings({connections:8,speedLimitKbps:cap});
    let assemblyStart=0;
    engine.on('change',()=>{
      if (!assemblyStart && engine.downloads[0]?.status==='assembling') assemblyStart=performance.now();
    });
    const start=performance.now();
    await engine.add({url:source.href});
    const [d]=engine.downloads;
    while(!['complete','error'].includes(d.status)) {
      if (performance.now()-start>180000) throw Error('Trial timed out.');
      await sleep(20);
    }
    const ms=performance.now()-start;
    if (d.status!=='complete') throw Error('Transfer failed. '+d.error);
    if (d.downloaded<64*1024*1024) throw Error('Use a fixture of at least 64 MiB.');
    const hash=createHash('sha256');
    for await(const chunk of createReadStream(d.path)) hash.update(chunk);
    if(hash.digest('hex')!==sha256.toLowerCase()) throw Error('Checksum mismatch.');
    const rate=d.downloaded/ms/1000;
    rates[name].push(rate);
    console.log(JSON.stringify({name,trial:index,capKiBps:cap,bytes:d.downloaded,ms:Math.round(ms),assemblyMs:assemblyStart?Math.round(ms+start-assemblyStart):null,ranges:d.segments.length,MBps:+rate.toFixed(2),verified:true}));
  } finally {
    await engine?.close();
    await rm(root,{recursive:true,force:true,maxRetries:5});
  }
}
for (let i=1;i<=3;i++){
  const names=Object.keys(builds);
  for(const name of i%2?names.reverse():names) {
    try {await trial(name,i);}
    catch (error) {
      if (!/socket hang up|ECONNRESET|ETIMEDOUT|EPIPE/i.test(error.message)) throw error;
      console.warn(name+' trial '+i+' disconnected. Retrying this trial once after a pause.');
      await sleep(3000);
      await trial(name,i);
    }
  }
}
for (const name of Object.keys(builds))
  console.log(JSON.stringify({name,medianMBps:+rates[name].sort((a,b)=>a-b)[1].toFixed(2)}));
