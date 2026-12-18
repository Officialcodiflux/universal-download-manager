const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function harness({settings = {}, prepare, cancelFails, fastTimeout, finishFails} = {}) {
  const events = [], requests = [], data = {...settings};
  let fire, headers;
  const ev = {addListener() {}};
  const item = {id:5, state:'in_progress', url:'https://example.org/tool.zip?version=2', referrer:'https://example.org/'};
  const browser = {
    runtime:{id:'extension-id', onMessage:ev, onInstalled:ev, async sendNativeMessage(host, payload) {
      events.push(payload.action);
      requests.push(structuredClone(payload));
      if (payload.action === 'prepare' && prepare) return prepare(item);
      if (payload.action === 'finish' && finishFails) throw Error('Lost acknowledgement');
      return {ok:true, id:'ticket'};
    }},
    storage:{session:{}, local:{async get(key){return {[key]:data[key]};}, async set(value){Object.assign(data,value);}}},
    webRequest:{onHeadersReceived:{addListener(fn){headers=fn;}},onBeforeRequest:ev,onBeforeSendHeaders:ev},
    tabs:{onRemoved:ev,onUpdated:ev}, contextMenus:{onClicked:ev},
    downloads:{
      onCreated:{addListener(fn){fire=fn;}},
      async search(){return [{...item}];},
      async pause(){events.push('pause');item.paused=true;},
      async resume(){events.push('resume');item.paused=false;},
      async cancel(){events.push('cancel');if(cancelFails)throw Error('cancel failed');item.state='interrupted';},
      async erase(){events.push('erase');},
      async download(){events.push('unexpected restart');}
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'background.js'),'utf8'),{
    browser, URL, URLSearchParams, clearTimeout, setTimeout:fastTimeout ? fn=>setTimeout(fn,5) : setTimeout
  });
  return {fire:overrides=>fire(Object.assign(item, overrides)),events,requests,data,item,headers};
}

test('a durable reservation precedes cancellation, then desktop takes ownership once', async()=>{
  const h=harness();
  await Promise.all([h.fire(),h.fire()]);
  assert.deepEqual(h.events,['pause','prepare','cancel','finish','erase']);
  assert.equal(h.requests[0].url,h.item.url);
  assert.equal(h.requests[0].referer,h.item.referrer);
  assert.equal(h.requests[1].id,'ticket');
});
test('native failure resumes the original browser item without restarting',async()=>{
  const h=harness({prepare:async()=>{throw Error('offline');}});
  await h.fire();
  assert.deepEqual(h.events,['pause','prepare','resume']);
});
test('late reservation after a timeout is discarded, never started',async()=>{
  const h=harness({fastTimeout:true, prepare:()=>new Promise(resolve=>setTimeout(()=>resolve({ok:true,id:'ticket'}),30))});
  await h.fire();
  assert.deepEqual(h.events,['pause','prepare','resume']);
  await new Promise(resolve=>setTimeout(resolve,50));
  assert.equal(h.events.at(-1),'discard');
});
test('user cancellation during prepare is final',async()=>{
  const h=harness({prepare:async item=>{item.state='interrupted';return {ok:true,id:'ticket'};}});
  await h.fire();
  assert.deepEqual(h.events,['pause','prepare','discard']);
});
test('failed browser cancel drops the reservation and keeps browser ownership',async()=>{
  const h=harness({cancelFails:true});
  await h.fire();
  assert.deepEqual(h.events,['pause','prepare','cancel','discard','resume']);
});
test('lost finish reply never starts a second copy or erases the original record',async()=>{
  const h=harness({finishFails:true});await h.fire();
  assert.deepEqual(h.events,['pause','prepare','cancel','finish']);
});
test('disabled, finished, paused, extension-originated and web page downloads stay untouched',async()=>{
  for (const item of [{url:'https://example.com/page.html'},{state:'complete'},{paused:true},{byExtensionId:'extension-id'}]){
    const h=harness();await h.fire(item);assert.deepEqual(h.events,[]);
  }
  const h=harness({settings:{autoCatch:false}});await h.fire();assert.deepEqual(h.events,[]);
});
test('response name, browser filename and MIME detect extensionless downloads after redirects',async()=>{
  const finalUrl='https://cdn.example.org/get';
  const h=harness();
  h.headers({url:finalUrl,method:'GET',statusCode:200,responseHeaders:[{name:'Content-Disposition',value:"attachment; filename*=UTF-8''report%20final.zip"}]});
  await h.fire({url:'https://example.org/download',finalUrl});
  assert.equal(h.requests[0].url,finalUrl);
  assert.equal(h.requests[0].filename,'report final.zip');
  assert.equal(h.requests[0].referer,undefined);
  for(const item of [{filename:'C:/Downloads/book.pdf'},{mime:'application/zip'}]){
    const other=harness();await other.fire({url:finalUrl,...item});assert.ok(other.events.includes('finish'));
  }
});
test('HTML, POST and site exclusions preserve the browser copy',async()=>{
  for(const item of [{mime:'text/html; charset=utf-8'},{method:'POST'},{url:'https://takeout.google.com/export.zip'}]){
    const h=harness();
    if(item.method)h.headers({url:h.item.url,method:item.method,statusCode:200,responseHeaders:[]});
    await h.fire(item);assert.deepEqual(h.events,[]);
  }
  const h=harness({settings:{browserSites:['example.org']}});
  await h.fire();assert.deepEqual(h.events,[]);
});
test('Google redirects and temporary storage links stay in the browser',async()=>{
  for (const item of [
    {referrer:'https://drive.google.com/file/d/example'},
    {finalUrl:'https://download.googleusercontent.com/export.zip'},
    {url:'https://drive.usercontent.google.com/download?id=1'},
    {finalUrl:'https://cdn.example.org/file.zip?X-Goog-Credential=one-use'},
    {url:'https://example.org/file.zip?resourcekey=temporary'}
  ]) {
    const h=harness();await h.fire(item);
    assert.deepEqual(h.events,[]);assert.equal(h.requests.length,0);
  }
});

test('Takeout archive URLs, final redirects and referrers stay entirely in the browser',async()=>{
  const archive='https://takeout-download.usercontent.google.com/download/part-01.zip?j=fixture';
  for (const item of [{url:archive},{finalUrl:archive},{referrer:archive},
    {url:archive,finalUrl:'https://cdn.example.org/public.zip'},
    {url:archive.replace('google.com','google.com.')}]) {
    const h=harness();
    await h.fire(item);
    assert.deepEqual(h.events,[]);
    assert.deepEqual(h.requests,[]);
    assert.equal(h.item.paused,undefined);
  }
});
