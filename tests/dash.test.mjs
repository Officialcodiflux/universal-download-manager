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
