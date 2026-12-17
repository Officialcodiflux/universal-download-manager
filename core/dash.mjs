import sax from 'sax';
import { createHash } from 'node:crypto';
import { fetchPlaylist } from './hls.mjs';
import { validUrl } from './http.mjs';

// Static, single-period, unencrypted ISO BMFF. No external entities, remote
// BaseURL hosts, dynamic timelines, byte ranges or remote XML references.
function parse(text) {
  if (text.length>2097152 || /<!DOCTYPE|<!ENTITY/i.test(text)) throw Error('Unsafe DASH XML.');
  const parser=sax.parser(true,{trim:true});
  const stack=[];
  let root, count=0;
  parser.onopentag=tag=>{
    const name=tag.name.split(':').pop();
    if (++count>45000 || stack.length>24) throw Error('DASH manifest is too complex.');
    if (['ContentProtection','pssh','pro','Laurl'].includes(name)) throw Error('Encrypted DASH is unsupported.');
    if (name==='SegmentBase' || tag.attributes.mediaRange || tag.attributes.range) throw Error('DASH byte ranges are unsupported.');
    const node={name,a:tag.attributes,children:[],text:''};
    if (stack.length) stack.at(-1).children.push(node); else root=node;
    stack.push(node);
  };
  parser.ontext=parser.oncdata=text=>{if(stack.length)stack.at(-1).text+=text;};
  parser.onclosetag=()=>stack.pop();
  parser.write(text).close();
  return root;
}
const all=(node,name)=>node.children.filter(n=>n.name===name);
const child=(node,name)=>node.children.find(n=>n.name===name);
function seconds(value){
  const match=/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(value||'');
  return match ? Number(match[1]||0)*3600+Number(match[2]||0)*60+Number(match[3]||0) : 0;
}
export function parseDash(text,source) {
  const root=parse(text);
  if (root?.name!=='MPD' || (root.a.type && root.a.type!=='static') || all(root,'Period').length!==1)
    throw Error('Select a single-period static DASH video.');
  const period=child(root,'Period'), duration=seconds(period.a.duration || root.a.mediaPresentationDuration);
  const tracks=[];
  for(const set of all(period,'AdaptationSet')) for(const rep of all(set,'Representation')){
    const mime=rep.a.mimeType || set.a.mimeType;
    if (['video/mp4','audio/mp4'].includes(mime)) tracks.push({set,rep,mime,bitrate:Number(rep.a.bandwidth)||0});
  }
  tracks.sort((a,b)=>b.bitrate-a.bitrate);
  const best=type=>tracks.find(t=>t.mime===type+'/mp4');
  if (!best('video')) throw Error('No supported DASH video track.');
  function plan({set,rep}) {
    let base=source;
    const resolve=value=>{
      if (!value) throw Error('Missing DASH segment address.');
      const url=validUrl(new URL(value,base).href);
      if (new URL(url).origin!==new URL(source).origin) throw Error('External DASH segment host unsupported.');
      return url;
    };
    for(const node of [root,period,set,rep]) {
      const value=child(node,'BaseURL')?.text;
      if(value) base=resolve(value);
    }
    const list=child(rep,'SegmentList') || child(set,'SegmentList');
    const template=child(rep,'SegmentTemplate') || child(set,'SegmentTemplate');
    let urls=[];
    if (list) {
      const init=child(list,'Initialization');
      if(init) urls.push(resolve(init.a.sourceURL));
      const segments=all(list,'SegmentURL');
      if(!segments.length || segments.length>10000) throw Error('Unsupported DASH segment count.');
      urls.push(...segments.map(n=>resolve(n.a.media)));
    } else if(template){
      const inherited=child(set,'SegmentTemplate');
      const a={...inherited?.a,...template.a};
      const timescale=Number(a.timescale||1), start=Number(a.startNumber||1);
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(timescale) || timescale<1) throw Error('Invalid DASH timing.');
      function expand(pattern,index,time){
        if(!pattern)throw Error('Incomplete DASH template.');
        const result=pattern.replace(/\$(RepresentationID|Number|Time|Bandwidth)(?:%0(\d{1,2})d)?\$/g,(_,key,width)=>{
          const value={RepresentationID:rep.a.id,Number:start+index,Time:time,Bandwidth:rep.a.bandwidth}[key];
          if (value==null) throw Error('Missing DASH template value.');
          return String(value).padStart(Number(width||0),'0');
        });
        if(result.includes('$'))throw Error('Unsupported DASH template variable.');
        return resolve(result);
      }
      urls.push(expand(a.initialization,0,0));
      const timeline=child(template,'SegmentTimeline') || (inherited && child(inherited,'SegmentTimeline'));
      let index=0,time=0;
      const blocks=timeline?all(timeline,'S'):[{a:{d:a.duration,r:Math.ceil(duration*timescale/Number(a.duration))-1}}];
      for(const block of blocks){
        const repeat=Number(block.a.r || 0),step=Number(block.a.d);
        if(block.a.t!=null)time=Number(block.a.t);
        if (![repeat,step,time].every(Number.isSafeInteger) || step<1 || repeat<0 || index+repeat>=10000) throw Error('Unsupported DASH timeline.');
        for(let i=0;i<=repeat;i++,index++,time+=step)urls.push(expand(a.media,index,time));
      }
      if(!index)throw Error('Empty DASH timeline.');
    } else if (child(rep,'BaseURL')) urls=[base];
    else throw Error('Unsupported DASH representation.');
    return {source,duration,extension:'.mp4',urls,identity:createHash('sha256').update(JSON.stringify(urls)).digest('hex')};
  }
  const video=plan(best('video'));
  if(best('audio')) video.audio=plan(best('audio'));
  return video;
}
export async function resolveDash(url,headers,signal) {
  const manifest=await fetchPlaylist(url,headers,signal);
  return parseDash(manifest.text,manifest.url);
}
