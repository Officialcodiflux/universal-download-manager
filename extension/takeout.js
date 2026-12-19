'use strict';
// Keep signed URLs in memory in this extension tab.
function archiveLinks(input) {
  const files = new Map();
  const lines = input.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  if (lines.length > 500) throw Error('Paste at most 500 links.');
  for (const line of lines) {
    if (line.length > 8192 || !/^https:\/\/takeout-download\.usercontent\.google\.com\/download\/[a-z0-9_][a-z0-9._-]{0,167}\.(?:zip|tgz|tar\.gz)(?:\?[^\s#\\]*)?$/i.test(line))
      throw Error('Use only direct HTTPS archive links from Google Takeout.');
    const url = new URL(line);
    files.set(url.pathname, url.href);
  }
  return [...files.values()];
}

async function downloadArchive(downloads,url) {
  const id = await downloads.download({url,saveAs:false,conflictAction:'uniquify'});
  // Poll by the browser-assigned ID so even a transfer that finishes before
  // downloads.download resolves is checked. Other browser jobs are unrelated.
  for (;;) {
    const [file] = await downloads.search({id});
    if (!file || file.state==='interrupted' ||
        /^(?:text\/|application\/(?:xhtml\+xml|json))/i.test(file.mime || '') ||
        (file.finalUrl && new URL(file.finalUrl).hostname==='accounts.google.com'))
      throw Error('Check browser downloads.');
    if (file.state==='complete') {
      if (!(file.bytesReceived>0) || !/\.(?:zip|tgz|tar\.gz)$/i.test(file.filename))
        throw Error('Expected a nonempty archive.');
      return;
    }
    await new Promise(resolve=>setTimeout(resolve,1000));
  }
}

function setupQueue({downloads,runtime}) {
  const byId=id=>document.getElementById(id);
  const input=byId('links'), start=byId('start'), stop=byId('stop'), status=byId('status');
  const browserButton=byId('browser');
  let busy=false, pending=[];
  input.value='';
  input.oninput=()=>{
    pending=[];
    status.textContent='';
    try { pending=archiveLinks(input.value); }
    catch (error) { status.textContent=error.message; }
    byId('count').textContent=pending.length+(pending.length===1?' part':' parts');
    browserButton.disabled=start.disabled=!pending.length || busy;
  };
  if (location.hash) {
    const key=location.hash.slice(1);
    history.replaceState(null,'',location.pathname);
    runtime.sendMessage({action:'takeoutSelection',key}).then(reply=>{
      if (!input.value && !busy && reply?.link) {
        input.value=reply.link;
        input.oninput();
      }
    }).catch(()=>{status.textContent='Paste your Takeout archive link to continue.';});
  }
  stop.onclick=()=>{
    pending=[];
    stop.disabled=true;
    status.textContent='Waiting links cleared. The current transfer will continue.';
  };
  window.addEventListener('pagehide',()=>{pending=[];input.value='';});
  input.form.onsubmit=async event=>{
    event.preventDefault();
    if (busy || !pending.length) return;
    const total=pending.length, inUDM=event.submitter!==browserButton;
    let done=0;
    busy=input.disabled=browserButton.disabled=start.disabled=true;
    stop.disabled=false;
    input.value='';
    try {
      while (pending.length) {
        const url=pending.shift();
        status.textContent='Downloading '+(done+1)+' of '+total+' · '+new URL(url).pathname.split('/').pop();
        if (inUDM) await downloadInUDM(runtime,url,done===0);
        else await downloadArchive(downloads,url);
        done++;
      }
      status.textContent=done+' of '+total+' downloaded.'+(done<total?' Queue stopped.':'');
    } catch {
      status.textContent='Stopped at part '+(done+1)+' of '+total+'. '+(inUDM?'Check UDM and Browser setup. Use matching desktop and extension versions. ':'Check browser downloads. ')+'Sign in to Takeout and use fresh archive links.';
    } finally {
      busy=input.disabled=false;
      stop.disabled=true;
      pending=[];
      byId('count').textContent='0 parts';
    }
  };
}
if (typeof document!=='undefined') setupQueue(globalThis.browser || chrome);
if (typeof module!=='undefined') module.exports={archiveLinks,downloadArchive};
