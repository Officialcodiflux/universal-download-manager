import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseDash} from '../core/dash.mjs';
const base='https://example.org/media/video.mpd';
const video='<AdaptationSet mimeType="video/mp4"><Representation id="hd" bandwidth="900"><SegmentTemplate media="$RepresentationID$-$Number%02d$.m4s" initialization="init.mp4" timescale="10" duration="20"/></Representation></AdaptationSet>';
const audio='<AdaptationSet mimeType="audio/mp4"><Representation id="en"><SegmentList><Initialization sourceURL="init-a.mp4"/><SegmentURL media="a-1.m4s"/></SegmentList></Representation></AdaptationSet>';
const xml='<MPD mediaPresentationDuration="PT4S"><Period>'+video+audio+'</Period></MPD>';
test('static DASH preserves initialization and audio/video ordering',()=>{
 const p=parseDash(xml,base);
 assert.deepEqual(p.urls.map(v=>new URL(v).pathname),['/media/init.mp4','/media/hd-01.m4s','/media/hd-02.m4s']);
 assert.equal(p.audio.urls[1],'https://example.org/media/a-1.m4s');
});
test('DASH rejects dynamic, encrypted, external and oversized templates',()=>{
 for(const invalid of [xml.replace('<MPD','<MPD type="dynamic"'),xml.replace('<Period>','<Period><ContentProtection/>'),xml.replace('init.mp4','https://other.example/secret'),xml.replace('PT4S','PT999999S'),'<!DOCTYPE MPD>'+xml]) assert.throws(()=>parseDash(invalid,base));
});

import {DownloadEngine} from '../core/engine.mjs';
import {createServer} from 'node:http';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as wait} from 'node:timers/promises';
test('an expired DASH manifest can be replaced with another static MPD',async t=>{
  const root=await mkdtemp(join(tmpdir(),'udm-mpd-refresh-'));
  const server=createServer((req,res)=>{
    if(req.url==='/expired.mpd'){res.writeHead(410);return res.end();}
    if(req.url==='/fresh.mpd')return res.end(xml.replace(audio,''));
    res.end(req.url);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const engine=await new DownloadEngine({dataDirectory:root,downloadDirectory:root}).init();
  t.after(async()=>{await engine.close();server.closeAllConnections();server.close();await rm(root,{recursive:true,force:true});});
  async function settled(){
    for(let i=0;engine.jobs.size && i<500;i++) await wait(10);
    assert.equal(engine.jobs.size,0);
  }
  const [id]=await engine.add({url:url+'/expired.mpd'});
  await settled();
  const d=engine.downloads[0];
  assert.match(d.error,/Refresh/);
  await engine.refreshAddress(id,url+'/fresh.mpd');
  await settled();
  assert.equal(d.status,'complete',d.error);
  assert.equal(await readFile(d.path,'utf8'),'/init.mp4/hd-01.m4s/hd-02.m4s');
});
