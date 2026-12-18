import test from 'node:test';
import assert from 'node:assert/strict';
import { rangePlan, runPool } from '../core/ranges.mjs';
import { networkBackoff } from '../core/recovery.mjs';
test('ranges cover every byte exactly once for 1 to 32 connections',()=>{
  for(let n=1;n<=32;n++) {
    const size=650e9+13, ranges=rangePlan(size,n);
    let cursor=0;
    for(const part of ranges){assert.equal(part.start,cursor);cursor=part.end+1;}
    assert.equal(cursor,size);
  }
});
test('a throttled range re-enters the pool with a lower connection limit',async()=>{
  let rejected=false,limit;
  const done=[];
  await runPool(rangePlan(16e6,4),4,new AbortController().signal,async i=>{
    if(!rejected){rejected=true;throw Object.assign(Error('busy'),{httpStatus:429,retryDelay:0});}
    done.push(i);
  },n=>{limit=n;});
  assert.equal(limit,2);
  assert.equal(new Set(done).size,16);
  assert.equal(done.length,16);
});
test('network backoff stops after six retries and excludes permanent errors',()=>{
  assert.equal(networkBackoff({code:'ENETDOWN'},6),0);
  assert.equal(networkBackoff({code:'EACCES'},0),0);
  assert.equal(networkBackoff({code:'ENETDOWN'},0),2000);
});
import {orderedParts} from '../core/ranges.mjs';
test('reordered split ranges assemble by byte offset and reject gaps or overlap',()=>{
  const parts=[{start:0,end:3},{start:8,end:11},{start:4,end:7}];
  assert.deepEqual(orderedParts(parts,12),[0,2,1]);
  for(const start of [3,5])assert.throws(()=>orderedParts([...parts.slice(0,2),{start,end:7}],12),/Gap or overlap/);
  assert.throws(()=>orderedParts(parts,13),/Incomplete/);
});
