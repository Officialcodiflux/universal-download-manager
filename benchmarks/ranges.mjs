// Self-contained synthetic origin. Compare two revisions using the same Node runtime.
import { createServer } from 'node:http';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { DownloadEngine } from '../core/engine.mjs';

const shaped=process.env.UDM_SIMULATE_100==='1';
const size=(shaped?64:32)*1024*1024+43;
let nextWrite=0;
const data=Buffer.alloc(size);
for (let i=0;i<size;i++) data[i]=i%251;
const digest = bytes=>createHash('sha256').update(bytes).digest('hex');
const expected = digest(data);
const origin = createServer(async(req,res)=>{
  const [,start,end] = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range || '')?.map(Number) || [0,0,size-1];
  res.setHeader('Content-Length',end-start+1);
  res.setHeader('Accept-Ranges','bytes');
  res.setHeader('ETag','"test-file"');
  if (req.method==='HEAD') return res.end();
  res.writeHead(206,{'Content-Range':'bytes '+start+'-'+end+'/'+size});
  for (let offset=start;offset<=end && !res.destroyed;offset+=65536) {
    const block=data.subarray(offset,Math.min(end+1,offset+65536));
    if(shaped) {
      nextWrite=Math.max(nextWrite,performance.now())+block.length/12500;
      await wait(Math.max(0,nextWrite-performance.now()));
    }
    res.write(block);
    if(!shaped)await wait(start===0?6:1);
  }
  res.end();
});
origin.listen(0,'127.0.0.1');
await once(origin,'listening');
try {
  for (const connections of (process.argv.slice(2).length?process.argv.slice(2).map(Number):[1,2,4,8,16,32])) {
    for(let trial=1;trial<=3;trial++) {
      const root=await mkdtemp(join(tmpdir(),'udm-benchmark-'));
      const engine=await new DownloadEngine({dataDirectory:root,downloadDirectory:root}).init();
      try {
        await engine.updateSettings({connections});
        const start=performance.now(),usage=process.resourceUsage();
        await engine.add({url:'http://127.0.0.1:'+origin.address().port+'/bench.bin'});
        const d=engine.downloads[0];
        while(!['complete','error'].includes(d.status) && performance.now()-start<30000) await wait(10);
        const ms=Math.round(performance.now()-start), end=process.resourceUsage();
        if(d.status!=='complete'||digest(await readFile(d.path))!==expected) throw Error(d.error||'Verification failed');
        console.log(JSON.stringify({connections,trial,ms,MBps:+(size/ms/1000).toFixed(2),cpuMs:Math.round((end.userCPUTime+end.systemCPUTime-usage.userCPUTime-usage.systemCPUTime)/1000),peakKiB:end.maxRSS,fsWriteOps:end.fsWrite-usage.fsWrite}));
      } finally {await engine.close();await rm(root,{recursive:true,force:true});}
    }
  }
} finally {origin.close();}
