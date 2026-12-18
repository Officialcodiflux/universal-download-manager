// Supply a stable HTTPS fixture and its independently known SHA-256.
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {DownloadEngine} from '../core/engine.mjs';
import {temporary} from '../core/recovery.mjs';

const [address,sha256]=process.argv.slice(2);
let source;
try {source=new URL(address);} catch {}
if (!source || source.protocol!=='https:' || source.username || source.password ||
    source.search || source.hash || temporary(address) || !/^[\da-f]{64}$/i.test(sha256||''))
  throw Error('Usage: node benchmarks/line.mjs https://host/fixture.bin trusted-sha256');
const rates=[];
for(let trial=1;trial<=3;trial++){
  const root=await mkdtemp(join(tmpdir(),'udm-line-'));
  let engine;
  try {
    engine=await new DownloadEngine({dataDirectory:root,downloadDirectory:root}).init();
    await engine.updateSettings({connections:8});
    const start=performance.now();
    await engine.add({url:source.href,sha256});
    const [d]=engine.downloads;
    while(!['complete','error'].includes(d.status)) {
      if (performance.now()-start>600000) throw Error('Trial timed out.');
      await sleep(25);
    }
    const ms=performance.now()-start;
    if (d.status!=='complete') throw Error('Transfer or checksum verification failed.');
    if (d.downloaded<64*1024*1024) throw Error('Use a fixture of at least 64 MiB.');
    const rate=d.downloaded/ms/1000;
    rates.push(rate);
    console.log({trial,bytes:d.downloaded,ms:Math.round(ms),MBps:+rate.toFixed(2)});
  } finally {
    await engine?.close();
    await rm(root,{recursive:true,force:true,maxRetries:5});
  }
}
console.log({medianMBps:+rates.sort((a,b)=>a-b)[1].toFixed(2)});
