'use strict';
// Invoked only from the extension's own queue page after the user selects
// Start in UDM. The URL and Google sign-in stay in this browser profile.
function nativePort(runtime) {
  const port=runtime.connectNative('com.codiflux.udm');
  let pending,closed=false;
  port.onDisconnect.addListener(()=>{
    void runtime.lastError;
    closed=true;
    pending?.reject(Error('UDM connection closed.'));
    pending=null;
  });
  port.onMessage.addListener(reply=>{
    if (!pending) return;
    const task=pending;pending=null;
    if (reply?.ok && reply.state) task.resolve(reply);
    else task.reject(Error('Install the matching desktop app and connect this browser.'));
  });
  return {
    send(message){
      if (closed || pending) throw Error('UDM connection unavailable.');
      return new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>{port.disconnect();closed=true;reject(Error('UDM timeout.'));},30000);
        pending={resolve:value=>{clearTimeout(timeout);resolve(value);},reject:error=>{clearTimeout(timeout);reject(error);}};
        port.postMessage({action:'takeout',...message});
      });
    },
    close(){if(!closed)port.disconnect();}
  };
}

const waitForUDM=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function encodeBlock(bytes) {
  let binary='';
  for(let i=0;i<bytes.length;i+=16384) binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return btoa(binary);
}

async function sendArchiveResponse(send,url,request,fetchFile) {
  const {generation,offset,validator}=request;
  const headers={};
  if (offset && validator) {
    headers.Range='bytes='+offset+'-';
    headers['If-Range']=validator;
  }
  const controller=new AbortController();
  let timer;
  const heartbeat=()=>{
    clearTimeout(timer);
    timer=setTimeout(()=>controller.abort(),90000);
  };
  const write=async payload=>{
    while(true) {
      const result=await send({...payload,generation});
      if (result.state==='busy') {await waitForUDM(15);continue;}
      if (result.state==='reset') return false;
      if (result.state!=='accepted') throw Error('UDM stopped this transfer.');
      return true;
    }
  };
  let reader;
  try {
    heartbeat();
    const res=await fetchFile(url,{credentials:'include',redirect:'error',referrerPolicy:'no-referrer',
      cache:'no-store',headers,signal:controller.signal});
    const get=name=>res.headers.get(name);
    if (![200,206].includes(res.status) || !res.body ||
        /^(?:text\/|application\/(?:json|xhtml))/i.test(get('content-type')||'') ||
        !/^(?:identity)?$/i.test(get('content-encoding')||''))
      throw Error('Google did not return an archive.');
    const tag=get('etag');
    if (!await write({op:'headers',status:res.status,length:get('content-length'),range:get('content-range'),
      etag:/^"[\x21\x23-\x7e]{1,240}"$/.test(tag||'')?tag:null})) return;
    reader=res.body.getReader();
    const block=new Uint8Array(384*1024);
    let used=0,position=offset;
    async function flush(){
      if (!await write({op:'chunk',position,data:encodeBlock(block.subarray(0,used))})) return false;
      position+=used;used=0;return true;
    }
    while(true) {
      heartbeat();
      const {value,done}=await reader.read();
      clearTimeout(timer);
      if (done) break;
      for(let i=0;i<value.length;) {
        const n=Math.min(value.length-i,block.length-used);
        block.set(value.subarray(i,i+n),used);
        used+=n;i+=n;
        if (used===block.length && !await flush()) return;
      }
    }
    if (used && !await flush()) return;
    await write({op:'end',position});
  } catch {
    const reply=await send({op:'fail',generation}).catch(()=>null);
    if (reply?.state!=='reset') throw Error('Check your Google sign-in and the archive link.');
  } finally {
    clearTimeout(timer);
    controller.abort();
    await reader?.cancel().catch(()=>{});
  }
}

async function downloadInUDM(runtime,url,show,fetchFile=fetch) {
  if (typeof url!=='string' || url.length>8192 ||
      !/^https:\/\/takeout-download\.usercontent\.google\.com\/download\/[a-z0-9_][a-z0-9._-]{0,167}\.(zip|tgz|tar\.gz)(?:\?[^\s#\\]*)?$/i.test(url))
    throw Error('Only direct Takeout archive links are supported.');
  const name=new URL(url).pathname.split('/').pop();
  const connection=nativePort(runtime);
  let id,finished=false;
  try {
    ({id}=await connection.send({op:'offer',name,show}));
    if (!id) throw Error('UDM did not accept this file.');
    const send=message=>connection.send({...message,id});
    for (;;) {
      const reply=await send({op:'poll'});
      if (reply.state==='complete') {finished=true;return;}
      if (reply.state==='fetch') await sendArchiveResponse(send,url,reply,fetchFile);
      else if (reply.state==='waiting'||reply.state==='paused') await waitForUDM(350);
      else throw Error('Check this file in UDM.');
    }
  } finally {
    try {if(id && !finished) await connection.send({op:'disconnect',id});}
    catch {} finally {connection.close();}
  }
}
if(typeof module!=='undefined') module.exports={downloadInUDM};
