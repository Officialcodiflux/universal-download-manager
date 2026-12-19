import { randomBytes } from 'node:crypto';
import { archiveName, signInHelp } from './takeout-transfer.mjs';

const token=()=>randomBytes(32).toString('hex');
const disconnected='Takeout tab disconnected. Reopen the extension and choose Start in UDM.';
const maxBlock=384*1024;

// One outstanding desktop read per job. A paused, stopped or superseded
// request never accepts bytes from an earlier HTTP response.
class BrowserSource {
  browser=true;
  constructor(name){ this.name=name; this.serial=0; }
  async open(offset,validator,signal) {
    signal.throwIfAborted();
    if (this.closed) throw Error(disconnected);
    const generation=++this.serial;
    this.request={generation,offset,validator};
    const self=this;
    const close=()=>{
      if (self.request?.generation===generation) {
        self.request=null;
        self.fail(disconnected);
      }
    };
    try {
      const meta=await this.read('headers',signal);
      async function* body() {
        while(true) {
          const block=await self.read('data',signal);
          if (block===null) return;
          yield block;
        }
      }
      return {...meta,body:body(),close};
    } catch (error) {close();throw error;}
  }
  read(phase,signal) {
    signal.throwIfAborted();
    if (this.closed) throw Error(disconnected);
    return new Promise((resolve,reject)=>{
      const abort=()=>this.fail(disconnected);
      signal.addEventListener('abort',abort,{once:true});
      this.waiting={phase,finish:(value,error)=>{
        this.waiting=null;
        signal.removeEventListener('abort',abort);
        if(error) reject(Error(error)); else resolve(value);
      }};
    });
  }
  fail(message){ this.waiting?.finish(null,message); }
  accept(msg) {
    if (!this.request || msg.generation!==this.request.generation) return {state:'reset'};
    if (msg.op==='fail') {this.closed=true;this.fail(signInHelp);return {state:'failed'};}
    if (!this.waiting) return {state:'busy'};
    if (msg.op==='headers' && this.waiting.phase==='headers') {
      const {status,length,range,etag}=msg;
      if (![200,206].includes(status) || (length!==null && !/^\d{1,16}$/.test(String(length))) ||
          (range!==null && !/^bytes \d{1,16}-\d{1,16}\/\d{1,16}$/.test(range)) ||
          (etag!==null && (typeof etag!=='string' || !/^"[\x21\x23-\x7e]{1,240}"$/.test(etag))))
        throw Error('Invalid archive metadata.');
      this.position=this.request.offset;
      this.waiting.finish({status,length,range,etag});
    } else if (this.waiting.phase==='data' && msg.position===this.position) {
      if (msg.op==='end') this.waiting.finish(null);
      else {
        if (msg.op!=='chunk' || typeof msg.data!=='string' || !msg.data.length ||
            msg.data.length>maxBlock*4/3 || msg.data.length%4 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(msg.data))
          throw Error('Invalid archive block.');
        const value=Buffer.from(msg.data,'base64');
        this.position+=value.length;
        this.waiting.finish(value);
      }
    } else throw Error('Unexpected Takeout block or offset.');
    return {state:'accepted'};
  }
}

export function createTakeoutRelay(engine,onOpen) {
  const sessions=new Map();
  function drop(id) {
    const entry=sessions.get(id);
    if (!entry) return;
    sessions.delete(id);
    const {job,source}=entry;
    if (job && engine.archiveSources.get(job)===source && !['complete','assembling','cancelled'].includes(job.status)) {
      source.closed=true;
      source.fail(disconnected);
      job.needsAddress=true;
      engine.archiveSources.delete(job);
      if (!engine.jobs.has(job.id)) {
        job.status='error';job.error=disconnected;
        engine.persist().catch(()=>{});engine.changed();
      }
    }
  }
  const timer=setInterval(()=>{
    for (const [id,entry] of sessions) if(Date.now()-entry.last>120000) drop(id);
  },10000);
  timer.unref();
  return {
    async handle(msg) {
      if (msg.op==='offer') {
        if (typeof msg.name!=='string'||!archiveName.test(msg.name)||sessions.size>=8)
          throw Error('Invalid or busy Takeout queue.');
        const source=new BrowserSource(msg.name);
        const id=token(),entry={source,last:Date.now()};
        sessions.set(id,entry);
        try {
          const [jobId]=await engine.addTakeout({},source);
          entry.job=engine.downloads.find(d=>d.id===jobId);
          if (msg.show===true) await onOpen?.(jobId);
          return {id,state:'waiting'};
        } catch(error){drop(id);throw error;}
      }
      const entry=sessions.get(msg.id);
      if (!entry?.job) throw Error('Takeout transfer expired.');
      const {job,source}=entry;
      entry.last=Date.now();
      if (msg.op==='disconnect') {drop(msg.id);return {state:'stopped'};}
      if (!engine.downloads.includes(job)||['complete','cancelled','error'].includes(job.status)) {
        sessions.delete(msg.id);
        return {state:job.status==='complete'?'complete':'stopped'};
      }
      if (msg.op==='poll') {
        if (source.waiting?.phase==='headers') return {state:'fetch',...source.request};
        return {state:job.status==='paused'?'paused':'waiting'};
      }
      return source.accept(msg);
    },
    close(){clearInterval(timer);for(const id of sessions.keys())drop(id);}
  };
}
