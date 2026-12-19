import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {DownloadEngine} from '../core/engine.mjs';
import {startBridge} from '../core/bridge.mjs';
import {sanitizeRequest,submitDownload,readBridge} from '../integration/native-host.cjs';
import {downloadInUDM} from '../extension/takeout-udm.js';
import {directArchive} from '../core/takeout-transfer.mjs';

const address='https://takeout-download.usercontent.google.com/download/takeout-20261201T120000Z-2-001.zip?j=fixture-private';
const zip=Buffer.concat([Buffer.from('504b0304','hex'),Buffer.alloc(1024*1024+33,75),
  Buffer.from('504b0506','hex'),Buffer.alloc(18)]);
async function until(fn){
  for(let n=0;n<500;n++) {if(fn())return;await sleep(10);}
  assert.fail('Timed out waiting for transfer');
}
async function fixture(t){
  const dir=await mkdtemp(join(tmpdir(),'udm-native-archive-'));
  const engine=await new DownloadEngine({dataDirectory:dir,downloadDirectory:dir,tickMs:50}).init();
  const bridge=await startBridge(engine,{dataDirectory:dir,port:0});
  t.after(async()=>{await bridge.close();await engine.close();await rm(dir,{recursive:true,force:true});});
  const config=readBridge(join(dir,'bridge.json'));
  const send=msg=>submitDownload(sanitizeRequest({action:'takeout',...msg}),config);
  const runtime={connectNative(){
    let reply;
    return {
      onMessage:{addListener(fn){reply=fn;}},onDisconnect:{addListener(){}},disconnect(){},
      postMessage(msg){
        assert.doesNotMatch(JSON.stringify(msg),/fixture-private|https:|cookie|authorization/i);
        send(msg).then(reply,()=>reply({ok:false}));
      }
    };
  }};
  return {engine,runtime,dir,send};
}

test('desktop Add URL saves the selected Takeout ZIP locally, with no browser handoff or signed history',async t=>{
  const {engine}=await fixture(t);
  const requests=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    requests.push(String(url));assert.equal(options.redirect,'error');
    assert.equal(options.credentials,'omit');
    return new Response(zip,{headers:{'content-type':'application/zip','content-length':String(zip.length)}});
  });
  await engine.addTakeout({urls:[address,address]});
  const [job]=engine.downloads;
  await until(()=>!engine.jobs.size);
  assert.equal(job.status,'complete',job.error);
  assert.deepEqual(requests,[address]);
  assert.deepEqual(await readFile(job.path),zip);
  assert.doesNotMatch(JSON.stringify(engine.snapshot()),/fixture-private/);
  for (const suffix of ['', '.backup']) assert.doesNotMatch(await readFile(engine.statePath+suffix,'utf8'),/fixture-private/);
});

test('extension streams the archive via native messages into UDM without exposing the private URL',async t=>{
  const {engine,runtime}=await fixture(t);
  await downloadInUDM(runtime,address,true,async(url,options)=>{
    assert.equal(url,address);
    assert.equal(options.credentials,'include');
    assert.equal(options.redirect,'error');
    return new Response(zip,{headers:{'content-type':'application/octet-stream'}});
  });
  const [job]=engine.downloads;
  assert.equal(job.status,'complete',job.error);
  assert.equal(job.downloaded,zip.length);
  assert.deepEqual(await readFile(job.path),zip);
  assert.doesNotMatch(JSON.stringify(engine.snapshot()),/fixture-private/);
  assert.doesNotMatch(await readFile(engine.statePath,'utf8'),/fixture-private/);
});

test('HTML, incorrect lengths, disguised login data and truncated ZIPs never become completed files',async t=>{
  const {engine}=await fixture(t);
  const cases=[
    ['text/html',Buffer.from('<html>login</html>')],
    ['application/zip',Buffer.from('<html>login</html>')],
    ['application/zip',zip.subarray(0,zip.length-2)],
    ['application/zip',zip,zip.length+1],
    ['application/zip',zip,1200]
  ];
  for (const [type,body,length] of cases) {
    t.mock.method(globalThis,'fetch',async()=>new Response(body,{headers:{'content-type':type,'content-length':String(length||body.length)}}));
    await engine.addTakeout({urls:[address]});
    await until(()=>!engine.jobs.size);
    const job=engine.downloads.at(-1);
    assert.equal(job.status,'error');assert.equal(job.path,null);
    assert.deepEqual(await readdir(job.directory).catch(()=>[]),[]);
  }
});

test('unknown hosts, unsafe file names, private metadata and invalid relay tickets are refused',async t=>{
  const {send,engine}=await fixture(t);
  for (const link of [address.replace('https','http'),address.replace('google.com','google.com.example.org'),address.replace('zip','exe'),address+'#fragment',address.replace('/download/','/download/../download/')])
    assert.throws(()=>directArchive(link));
  await assert.rejects(engine.addTakeout({urls:[address],filename:'test.exe'}));
  assert.throws(()=>send({op:'offer',name:'../../a.zip'}));
  assert.deepEqual(sanitizeRequest({action:'takeout',op:'offer',name:'part.zip',url:address,directory:'C:/',headers:{}}),
    {action:'takeout',op:'offer',name:'part.zip',show:false});
  await assert.rejects(send({op:'poll',id:'a'.repeat(64)}),/expired/);
  assert.equal(engine.downloads.length,0);
});

test('pause stops the extension stream and resume only accepts the matching remaining range',async t=>{
  const {engine,send}=await fixture(t);
  const {id}=await send({op:'offer',name:'test.zip'});
  const [job]=engine.downloads;
  const poll=async()=>{
    for(let n=0;n<100;n++){
      const result=await send({op:'poll',id});
      if(result.state==='fetch')return result;
      await sleep(10);
    }
    assert.fail('No archive request');
  };
  const write=async msg=>{
    for(let n=0;n<100;n++){
      const {state}=await send({id,...msg});
      if(state!=='busy')return state;
      await sleep(10);
    }
    assert.fail('No desktop read');
  };
  const start=await poll();
  const etag='"export-1"';
  assert.equal(await write({op:'headers',generation:start.generation,status:200,etag,length:String(zip.length),range:null}),'accepted');
  const n=300000;
  assert.equal(await write({op:'chunk',generation:start.generation,position:0,data:zip.subarray(0,n).toString('base64')}),'accepted');
  await until(()=>job.downloaded===n);
  await engine.action(job.id,'pause');
  assert.equal((await send({op:'poll',id})).state,'paused');
  await engine.action(job.id,'resume');
  const {generation,offset,validator}=await poll();
  assert.equal(offset,n);assert.equal(validator,etag);
  assert.equal(await write({op:'end',generation:start.generation,position:n}),'reset');
  assert.equal(await write({op:'headers',generation,status:206,etag,length:String(zip.length-n),range:'bytes '+n+'-'+(zip.length-1)+'/'+zip.length}),'accepted');
  for(let position=n;position<zip.length;position+=n)
    assert.equal(await write({op:'chunk',generation,position,data:zip.subarray(position,position+n).toString('base64')}),'accepted');
  await write({op:'end',generation,position:zip.length});
  await until(()=>!engine.jobs.size);
  assert.equal(job.status,'complete',job.error);
  assert.deepEqual(await readFile(job.path),zip);
});

test('cancelling in UDM releases the source and blocks subsequent writes',async t=>{
  const {engine,send}=await fixture(t);
  const {id}=await send({op:'offer',name:'part.zip'});
  const [job]=engine.downloads;
  await engine.action(job.id,'cancel');
  assert.equal((await send({op:'poll',id})).state,'stopped');
  await assert.rejects(send({op:'poll',id}),/expired/);
  assert.equal(job.status,'cancelled');
  assert.equal(job.path,null);
});
