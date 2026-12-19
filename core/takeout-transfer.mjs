import { promises as fs } from 'node:fs';
import path from 'node:path';
import { checkSpace } from './ranges.mjs';

export const signInHelp = 'Sign in to Google Takeout. Paste a fresh link in the UDM extension’s Takeout queue and choose Start in UDM.';
export const archiveName = /^[a-z0-9_][a-z0-9._-]{0,167}\.(?:zip|tgz|tar\.gz)$/i;

export function directArchive(address) {
  if(typeof address !== 'string' || address.length>8192 ||
      !/^https:\/\/takeout-download\.usercontent\.google\.com\/download\/[a-z0-9._-]+(?:\?[^\s#\\]*)?$/i.test(address))
    throw Error('Use a direct Google Takeout ZIP or TGZ archive link.');
  const url=new URL(address);
  const name=url.pathname.slice('/download/'.length);
  if (!archiveName.test(name)) throw Error('Invalid Google Takeout archive name.');
  return {name, async open(offset,validator,signal) {
    const headers={'Accept-Encoding':'identity'};
    if (offset && validator) {
      headers.Range='bytes='+offset+'-';
      headers['If-Range']=validator;
    }
    let response;
    try {
      response=await fetch(url,{headers,redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal});
    } catch { signal.throwIfAborted(); throw Error(signInHelp); }
    const get=name=>response.headers.get(name);
    if (![200,206].includes(response.status) || /^(?:text\/|application\/(?:json|xhtml))/i.test(get('content-type')||'') ||
        !/^(?:identity)?$/i.test(get('content-encoding')||'')) {
      await response.body?.cancel();
      throw Error(signInHelp);
    }
    return {status:response.status, length:get('content-length'), range:get('content-range'),
      etag:get('etag'), body:response.body, close:()=>response.body?.cancel().catch(()=>{})};
  }};
}

function verifyResume(d,reason) {
  d.restartRequired=true;
  d.notice=reason+' Partial data kept. Choose Restart from zero to replace it.';
  throw Error(d.notice);
}

function headerOK(zip,buf) {
  if (buf.length<4) return false;
  return zip ? [0x04034b50,0x06054b50].includes(buf.readUInt32LE(0))
    : buf[0]===31 && buf[1]===139 && buf[2]===8;
}

async function checkArchive(file,size,zip) {
  const length=Math.min(size,65535+22);
  const tail=Buffer.alloc(length);
  const {bytesRead}=await file.read(tail,0,length,size-length);
  if (bytesRead!==length) throw Error('Could not verify the archive.');
  if (!zip) {
    if (size<18) throw Error('Incomplete compressed archive.');
    return;
  }
  // A complete ZIP (including ZIP64) has an end record plus its optional comment.
  for(let i=length-22;i>=0;i--){
    if (tail.readUInt32LE(i)===0x06054b50 && i+22+tail.readUInt16LE(i+20)===length) return;
  }
  throw Error('Incomplete ZIP. Get a fresh Takeout link and try again.');
}

// Both sources run as regular desktop jobs. Only the selected transport owns
// the address. Neither renderer snapshots nor checkpoints need a signed URL.
export async function receiveArchive(engine,d,source,signal) {
  if (!source) throw Error(signInHelp);
  const zip=/\.zip$/i.test(source.name);
  const dir=path.join(engine.partsDirectory,d.id), part=path.join(dir,'0.part');
  await fs.mkdir(dir,{recursive:true});
  if(d.restartApproved) {
    await fs.rm(part,{force:true});
    d.restartApproved=d.restartRequired=false;
    d.downloaded=0; d.total=null; d.segments=[];
    source.validator=null;
  }
  const offset=await fs.stat(part).then(s=>s.size,e=>{if(e.code==='ENOENT')return 0;throw e;});
  if (offset && !source.validator) verifyResume(d,'The server did not provide a stable file version.');
  const stream=await source.open(offset,source.validator,signal);
  let file,timer;
  try {
    signal.throwIfAborted();
    const tag=typeof stream.etag==='string' && /^"[\x21\x23-\x7e]{1,240}"$/.test(stream.etag) ? stream.etag : null;
    const length=stream.length==null?null:Number(stream.length);
    if (length!==null && (!Number.isSafeInteger(length)||length<=0)) throw Error('Invalid archive length.');
    if (offset) {
      if (!tag || tag!==source.validator || stream.status!==206 ||
          stream.range!=='bytes '+offset+'-'+(d.total-1)+'/'+d.total ||
          length!==d.total-offset) verifyResume(d,'Google could not confirm the requested range.');
    } else if (stream.status!==200 || stream.range) throw Error('Expected a complete Takeout response.');
    const total=offset?d.total:length;
    if (!zip && !total) throw Error('A compressed Takeout archive needs a known length.');
    await checkSpace(dir,d.directory,total===null?0:total-offset,total);
    file=await fs.open(part,offset?'a+':'w+');
    source.validator=total ? tag : null;
    d.total=total; d.resumable=!!source.validator;
    d.downloaded=offset; d.connections=1;
    const segment={start:0,end:total===null?null:total-1,downloaded:offset};
    d.segments=[segment]; d.status='downloading';
    await engine.persist();engine.changed();
    let last=Date.now(),bytes=offset, prefix=Buffer.alloc(0);
    timer=setInterval(()=>{
      const now=Date.now();
      d.speed=(d.downloaded-bytes)*1000/Math.max(1,now-last);
      bytes=d.downloaded;last=now;engine.changed();
    },engine.tickMs);
    for await (const chunk of stream.body) {
      signal.throwIfAborted();
      let data=Buffer.from(chunk);
      if (!d.downloaded) {
        if (prefix.length) data=Buffer.concat([prefix,data]);
        if (data.length<4) {prefix=data;continue;}
        if (!headerOK(zip,data)) throw Error(signInHelp);
      }
      if (total!==null && d.downloaded+data.length>total) throw Error('Archive exceeds its declared length.');
      await engine.throttle(data.length,signal,d);
      await file.writeFile(data);
      d.downloaded+=data.length;
      segment.downloaded=d.downloaded;
    }
    signal.throwIfAborted();
    if (!d.downloaded || (total!==null && d.downloaded!==total)) throw Error('Incomplete Google Takeout transfer.');
    await checkArchive(file,d.downloaded,zip);
    await file.sync();
    segment.end=d.downloaded-1; segment.done=true; d.total=d.downloaded;
  } catch (error) {
    if (!signal.aborted && d.downloaded && (!source.validator || d.downloaded===d.total)) d.restartRequired=true;
    throw error;
  } finally {
    clearInterval(timer);
    try { await file?.close(); } finally { await stream.close(); }
  }
  await engine.assemble(d,dir,signal);
}
