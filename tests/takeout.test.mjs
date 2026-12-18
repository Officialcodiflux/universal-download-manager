import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DownloadEngine} from '../core/engine.mjs';
import {temporary} from '../core/recovery.mjs';
import {request} from '../core/http.mjs';
import {isTakeout,takeoutDestination,takeoutPage} from '../core/takeout.mjs';

const archive='https://takeout-download.usercontent.google.com/download/export-01.zip?j=fixture-secret';
const safe='https://example.org/public.zip';
test('only a genuine HTTPS Takeout archive can be opened directly after confirmation',()=>{
  assert.equal(takeoutDestination(archive),archive);
  assert.ok(temporary(archive));
  assert.ok(isTakeout('https://TAKEOUT.google.com./manage'));
  assert.ok(!isTakeout('https://takeout.google.com.example.org/file.zip'));
  for(const url of [archive.replace('https:','http:'),archive.replace('google.com','google.com.example.org'),
    archive.replace('google.com','google.com:8181'),archive.replace('/download/','/redirect/'),
    archive.replace('https://','https://name@'),archive+'#ignored',archive+'a'.repeat(2100),safe,'file:///x.zip'])
    assert.equal(takeoutDestination(url),takeoutPage);
});

test('manual and batch requests refuse Takeout before creating files, including replacement and audio URLs',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'udm-account-'));
  const e=await new DownloadEngine({dataDirectory:dir,downloadDirectory:dir}).init();
  t.after(async()=>{await e.close();await rm(dir,{recursive:true,force:true});});
  for(const options of [{url:archive},{urls:[safe,archive]},{url:safe,audioUrl:archive},{url:safe,referer:archive}])
    await assert.rejects(e.add(options),/Google Takeout/);
  assert.equal(e.downloads.length,0);
  const [id]=await e.add({url:safe,queueOnly:true});
  await assert.rejects(e.refreshAddress(id,archive),/Google Takeout/);
  assert.equal(e.downloads[0].url,safe);
  await assert.rejects(request(archive),{browserOnly:'takeout'});
});

test('upgrade sanitizes old Takeout history and never schedules stale links',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'udm-old-'));
  const e=new DownloadEngine({dataDirectory:dir,downloadDirectory:dir});
  t.after(async()=>{await e.close();await rm(dir,{recursive:true,force:true});});
  const history={settings:{},downloads:['error','queued','scheduled','complete'].map((status,i)=>({
    status,id:String(i),url:archive,filename:'part-'+i+'.zip',segments:[],downloaded:0,headers:{referer:archive}
  }))};
  for(const suffix of ['', '.backup']) await writeFile(e.statePath+suffix,JSON.stringify(history));
  await e.init();
  for(const suffix of ['', '.backup']) assert.doesNotMatch(await readFile(e.statePath+suffix,'utf8'),/fixture-secret/);
  assert.doesNotMatch(JSON.stringify(e.snapshot()),/fixture-secret/);
  assert.equal(e.downloads[3].status,'complete');
  assert.equal(e.downloads[0].browserOnly,'takeout');
  await assert.rejects(e.action('0','retry'),/Google Takeout/);
  await e.bulk({action:'retry'});
  assert.equal(e.jobs.size,0);
});

test('cancelled Takeout jobs with raw or already redacted addresses offer a browser action after upgrade',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'udm-cancelled-'));
  const e=new DownloadEngine({dataDirectory:dir,downloadDirectory:dir});
  t.after(async()=>{await e.close();await rm(dir,{recursive:true,force:true});});
  const filename='takeout-20260101T120000Z-2-001.zip';
  const downloads=[{url:archive,filename:'renamed.zip'},{filename},{filename:'other.zip'},
    {filename,url:safe},{filename,status:'complete'}].map((item,id)=>({
      id:String(id),status:'cancelled',url:'',needsAddress:true,segments:[],...item
    }));
  await writeFile(e.statePath,JSON.stringify({downloads,settings:{}}));
  await e.init();
  for(const d of e.downloads.slice(0,2)){
    assert.equal(d.status,'cancelled');
    assert.equal(d.browserOnly,'takeout');
    assert.equal(d.url,'');
    await assert.rejects(e.action(d.id,'retry'),/Google Takeout/);
  }
  for(const d of e.downloads.slice(2)) assert.equal(d.browserOnly,undefined);
  await e.bulk({action:'resume'});
  assert.equal(e.jobs.size,0);
});
