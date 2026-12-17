import { stat, statfs, mkdir } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

// Split large files into a bounded pool. Faster workers claim more pieces.
// Piece offsets stay immutable so a saved part always maps to the same bytes.
export function rangePlan(total, connections) {
  const count = Math.min(512, Math.ceil(total / (1024 * 1024)), connections * 8);
  return Array.from({length:count},(_,i)=>({
    start: Math.floor(total*i/count),end:Math.floor(total*(i+1)/count)-1,downloaded:0
  }));
}

export async function runPool(parts, limit, signal, transfer, onLimit) {
  const pending = parts.map((p,i)=>i).filter(i=>parts[i].downloaded < parts[i].end-parts[i].start+1);
  const stop = new AbortController();
  const combined = AbortSignal.any([stop.signal,signal]);
  let parallel = limit, failure, cooldown = 0;
  const retries = new Set();
  async function worker(index) {
    while (pending.length && index < parallel) {
      combined.throwIfAborted();
      if (cooldown>Date.now()) await sleep(cooldown-Date.now(),undefined,{signal:combined});
      if (!pending.length || index >= parallel) return;
      const i = pending.shift();
      try {
        await transfer(i,combined);
      } catch (error) {
        if (combined.aborted) throw error;
        if ([403,429,503].includes(error.httpStatus) && !retries.has(i) && error.retryDelay<=60000) {
          retries.add(i);
          parallel = Math.max(1, Math.floor(parallel/2));
          onLimit(parallel);
          cooldown = Math.max(cooldown,Date.now()+Math.max(250,error.retryDelay || 0));
          pending.push(i);
          continue;
        }
        failure = error;
        stop.abort();
        throw error;
      }
    }
  }
  const results = await Promise.allSettled(Array.from({length:Math.min(limit,pending.length)},(_,i)=>worker(i)));
  signal.throwIfAborted();
  if (failure) throw failure;
  const rejected = results.find(r=>r.status==='rejected');
  if (rejected) throw rejected.reason;
  if (pending.length) throw new Error('Unfinished byte ranges.');
}

export async function checkSpace(parts, destination, remaining, total) {
  if (!Number.isSafeInteger(total) || total <= 0) return;
  await mkdir(destination,{recursive:true});
  const [temp,out,tempFs,outFs] = await Promise.all([stat(parts),stat(destination),statfs(parts),statfs(destination)]);
  if (tempFs.bavail*tempFs.bsize < remaining ||
      outFs.bavail*outFs.bsize < total + (temp.dev===out.dev ? remaining : 0))
    throw new Error('Insufficient free space for download parts and the assembled file.');
}
