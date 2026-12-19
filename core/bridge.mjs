import { createTakeoutRelay } from './takeout-relay.mjs';
import http from 'node:http';
import { request, cleanHeaders } from './http.mjs';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {temporary} from './recovery.mjs';
import {youtubeFormats} from './youtube.mjs';

const { version } = createRequire(import.meta.url)('../package.json');

export async function startBridge(engine, { dataDirectory, port = 17843, onDownload, onHandoff } = {}) {
  const token = randomBytes(32).toString('hex');
  // A ticket can release only the job it reserved. A lost finish leaves a
  // recoverable review item, never an automatically running duplicate.
  const tickets = new Map();
  async function settle(key, action) {
    const entry = tickets.get(key);
    if (!entry) throw new Error('Unknown or expired handoff.');
    tickets.delete(key);
    clearTimeout(entry.timer);
    const d = engine.downloads.find(item=>item.id===entry.id);
    if (!d) throw new Error('Download no longer exists.');
    if (d.handoff === key) {
      delete d.handoff;
      if (action === 'discard') return engine.action(d.id,'remove');
      if (action === 'finish' && !engine.settings.confirmBrowserDownloads) {
        await engine.reviewDownload({id:d.id});
      } else {
        await engine.persist();
        engine.changed();
      }
    }
    if (action === 'finish') await onHandoff?.(d.id);
    return d.id;
  }
  const server = http.createServer(async (req, res) => {
    const answer = (status, data) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };
    // Browser pages cannot submit requests: no CORS and explicit origin rejection.
    if (req.headers.origin || req.headers.host !== `127.0.0.1:${server.address().port}`) return answer(403, { error: 'Forbidden origin or host.' });
    const auth = Buffer.from(req.headers.authorization || '');
    const expected = Buffer.from(`Bearer ${token}`);
    if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) return answer(401, { error: 'Unauthorized.' });
    if (req.method === 'GET' && req.url === '/health') return answer(200, { ok: true, version });
    if (req.method !== 'POST' || !['/takeout','/downloads','/formats','/queue','/handoff/prepare','/handoff/finish','/handoff/discard'].includes(req.url)) return answer(404, { error: 'Not found.' });
    if (!String(req.headers['content-type']).startsWith('application/json')) return answer(415, { error: 'JSON required.' });
    let size = 0;
    try {
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 1024 * 1024) { answer(413, { error: 'Request too large.' }); req.destroy(); return; }
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (req.url==='/takeout') return answer(200,{ok:true,...await relay.handle(body)});
      if(req.url==='/formats')return answer(200,{ok:true,items:await youtubeFormats(body.url)});
      // Browser callers cannot select filesystem destinations or arbitrary app actions.
      const payload = { url: body.url, youtubeFormat:body.youtubeFormat, sabr:body.sabr, startNow: body.startNow === true, audioUrl: body.audioUrl, outputFormat:body.outputFormat, urls: body.urls, filename: body.filename, referer: body.referer, headers: body.headers };
      if (req.url === '/queue') {
        if (!Array.isArray(body.urls) || body.urls.length>100 || body.urls.some(temporary)) throw new Error('Invalid link selection.');
        const ids=await engine.add({urls:body.urls,queueOnly:true});
        return answer(201,{ok:true,ids});
      }
      if (req.url === '/handoff/prepare') {
        if (tickets.size >= 64 || typeof body.url !== 'string' || body.urls) throw new Error('Invalid or busy handoff.');
        // Leave authentication challenges and non-replayable endpoints in
        // the browser. Never forward session credentials during this probe.
        if (temporary(body.referer)) throw new Error('Keep this transfer in the browser.');
        const check=await request(body.url,{method:'HEAD',headers:cleanHeaders(),signal:AbortSignal.timeout(5000),
          allowUrl:url=>!temporary(url)});
        check.destroy();
        if (![200,206].includes(check.statusCode) || /^(text\/html|application\/(?:xhtml\+xml|json))/i.test(check.headers['content-type']||''))
          throw new Error('Keep this transfer in the browser.');
        const key = randomBytes(32).toString('hex');
        const [id] = await engine.add({url:body.url, referer:body.referer, filename:body.filename,
          reviewOnly:true, reuseActive:true, handoff:key});
        const timer = setTimeout(()=>settle(key,'recover').catch(()=>{}),60000);
        timer.unref();
        tickets.set(key,{id,timer});
        return answer(201,{ok:true,id:key});
      }
      if (req.url.startsWith('/handoff/')) {
        const id = await settle(body.id,req.url.split('/').pop());
        return answer(200,{ok:true,id});
      }
      const ids = await (onDownload ? onDownload(payload) : engine.add(payload));
      answer(201, { ok: true, ids });
    } catch (error) { if (!res.headersSent) answer([429,422].includes(error.statusCode)?error.statusCode:400, { error: error.message }); }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  const actualPort = server.address().port;
  await fs.mkdir(dataDirectory, { recursive: true });
  const configPath = path.join(dataDirectory, 'bridge.json');
  try { await fs.writeFile(configPath, JSON.stringify({ port: actualPort, token }), { mode: 0o600 }); }
  catch (error) { server.close(); throw error; }
  const relay=createTakeoutRelay(engine,onHandoff);
  return { port: actualPort, async close() {
    relay.close();
    await new Promise(resolve => { server.close(resolve); server.closeIdleConnections(); });
    for (const entry of tickets.values()) clearTimeout(entry.timer);
    tickets.clear();
    try { const saved = JSON.parse(await fs.readFile(configPath, 'utf8')); if (saved.token === token) await fs.unlink(configPath); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  } };
}
