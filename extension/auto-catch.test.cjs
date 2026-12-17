const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function harness({settings = {}, prepare, cancelFails, fastTimeout, finishFails} = {}) {
  const events = [], requests = [], data = {...settings};
  let fire, headers;
  const ev = {addListener() {}};
  const item = {id:5, state:'in_progress', url:'https://example.org/tool.zip?token=abc', referrer:'https://example.org/'};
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
