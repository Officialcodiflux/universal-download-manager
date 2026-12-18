import test from 'node:test';
import assert from 'node:assert/strict';
import {queueFinish} from '../desktop/queue-finish.cjs';

test('shutdown is session-only, confirmed once and rechecked for newly active work',async()=>{
  const engine={downloads:[{queue:'A',status:'complete'}],jobs:new Map()};
  let prompts=0,actions=0,answer=()=>false;
  const finish=queueFinish(engine,()=>{prompts++;return answer();},()=>actions++);
  await finish.finished('A');
  assert.equal(prompts,0);
  for(const status of ['error','paused','cancelled','scheduled']){
    engine.downloads[0].status=status;
    finish.set('A',true);
    await finish.finished('A');
  }
  assert.equal(prompts,0);
  engine.downloads[0].status='complete';
  await finish.finished('A');
  assert.equal(actions,0);
  assert.deepEqual(finish.list(),[]);
  answer=()=>{engine.downloads.push({queue:'B',status:'scheduled'});return true;};
  finish.set('A',true);
  await finish.finished('A');
  assert.equal(actions,0);
  engine.downloads.pop();
  answer=()=>true;
  finish.set('A',true);
  await finish.finished('A');
  await finish.finished('A');
  assert.equal(actions,1);
  assert.equal(prompts,3);
});
