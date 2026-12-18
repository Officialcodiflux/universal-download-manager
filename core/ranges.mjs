import { stat, statfs, mkdir } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

// Split large files into a bounded pool. Faster workers claim more pieces.
// Piece starts stay immutable so a saved part always maps to the same bytes.
export function rangePlan(total, connections) {
  const count = Math.min(512, Math.ceil(total / (1024 * 1024)), connections * 8);
  return Array.from({length:count},(_,i)=>({
    start: Math.floor(total*i/count),end:Math.floor(total*(i+1)/count)-1,downloaded:0
  }));
}

export function orderedParts(parts,total) {
  const order=parts.map((_,i)=>i).sort((a,b)=>parts[a].start-parts[b].start);
  let next=0;
  for (const i of order) {
    const {start,end}=parts[i];
    if (start!==next || !Number.isSafeInteger(end) || end<start)
      throw new Error('Gap or overlap in saved byte ranges.');
    next=end+1;
  }
  if (next!==total) throw new Error('Incomplete byte range plan.');
  return order;
}

// A free worker may take half of a lagging range. Stop its writer and wait
// for close before changing bounds. Part filenames are stable across crashes.
export async function runPool(parts, limit, signal, transfer, onLimit, checkpoint) {
  const pending=parts.map((_,i)=>i).filter(i=>parts[i].downloaded < parts[i].end-parts[i].start+1);
  const active=new Map(), retries=new Set();
  const stop=new AbortController();
  const combined=AbortSignal.any([stop.signal,signal]);
  let parallel=limit, cooldown=0;
  const remaining=i=>parts[i].end+1-parts[i].start-parts[i].downloaded;
  const minTail=512*1024;
  const launch=i=>{
    const controller=new AbortController();
    const task=Promise.resolve().then(()=>transfer(i,AbortSignal.any([combined,controller.signal])))
      .then(()=>({i}),error=>({i,error}));
    active.set(i,{controller,task,since:Date.now()});
  };
  try {
    while (pending.length || active.size) {
      combined.throwIfAborted();
      if (pending.length && active.size<parallel && cooldown>Date.now())
        await sleep(cooldown-Date.now(),undefined,{signal:combined});
      while (pending.length && active.size<parallel) launch(pending.shift());
      if (checkpoint && !pending.length && active.size<parallel && parts.length<512 && !retries.size) {
        const candidates=[...active.keys()].filter(i=>remaining(i)>=minTail);
        const now=Date.now();
        const [victim]=candidates.filter(i=>now-active.get(i).since>=150)
          .sort((a,b)=>remaining(b)-remaining(a));
        if (victim===undefined && candidates.length) {
          const delay=Math.min(...candidates.map(i=>active.get(i).since+150-now));
          const timer=new AbortController();
          try {
            const done=[...active.values()].map(entry=>entry.task);
            if (!await Promise.race([sleep(delay,null,{signal:timer.signal}),...done])) continue;
          } finally { timer.abort(); }
        }
        if (victim!==undefined) {
          const {controller,task}=active.get(victim);
          controller.abort();
          const {error}=await task;
          active.delete(victim);
          combined.throwIfAborted();
          if (error && error.name!=='AbortError' && error.code!=='ECONNRESET' && error!==controller.signal.reason) throw error;
          const left=remaining(victim);
          if (left>=minTail) {
            const part=parts[victim], start=part.end+1-Math.floor(left/2);
            parts.push({start,end:part.end,downloaded:0});
            part.end=start-1;
            await checkpoint();
            pending.push(parts.length-1);
          }
          if (left>0) pending.push(victim);
          continue;
        }
      }
      const {i,error}=await Promise.race([...active.values()].map(entry=>entry.task));
      active.delete(i);
      combined.throwIfAborted();
      if (!error) continue;
      if (![403,429,503].includes(error.httpStatus) || retries.has(i) || !(error.retryDelay<=60000)) throw error;
      retries.add(i);
      parallel=Math.max(1,Math.floor(parallel/2));
      onLimit(parallel);
      cooldown=Math.max(cooldown,Date.now()+Math.max(250,error.retryDelay || 0));
      pending.push(i);
    }
  } finally {
    stop.abort();
    await Promise.all([...active.values()].map(entry=>entry.task));
  }
}

export async function checkSpace(parts, destination, remaining, total) {
  if (!Number.isSafeInteger(total) || total <= 0) return;
  await mkdir(destination,{recursive:true});
  const [temp,out,tempFs,outFs] = await Promise.all([stat(parts),stat(destination),statfs(parts),statfs(destination)]);
  if (tempFs.bavail*tempFs.bsize < remaining ||
      outFs.bavail*outFs.bsize < total + (temp.dev===out.dev ? remaining : 0))
    throw new Error('Insufficient free space for download parts and the assembled file.');
}
