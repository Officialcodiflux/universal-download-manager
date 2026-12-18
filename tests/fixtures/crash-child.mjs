import {DownloadEngine} from '../../core/engine.mjs';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
const open=async root=>new DownloadEngine({dataDirectory:root,downloadDirectory:join(root,'files'),tickMs:50}).init();

const e=await open(process.argv[3]);
await e.add({url:process.argv[4]+'/paused.bin',queueOnly:true});
await e.add({url:process.argv[4]+'/active.bin'});
while(e.downloads[1].segments.length<=19){
  const d=e.downloads[1];
  if(['error','complete'].includes(d.status))throw Error(JSON.stringify([d.status,d.error,d.segments.length,d.connections,d.pooled]));
  await wait(10);
}
await e.persist();
process.send('ready');
