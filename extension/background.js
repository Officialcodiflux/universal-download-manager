/* Downloads require extension UI messages; page player metadata is bounded and sanitized. */
if(typeof importScripts==='function') importScripts('hls.js','youtube-media.js');
const api = globalThis.browser || chrome;
const HOST = 'com.codiflux.udm';
const CACHE_KEY = 'mediaByTab';
let serial = Promise.resolve();
const youtubePlayers=new Map(), youtubeObserved=new Map();
function safeReferer(value, target) {
  const ref = httpUrl(value);
  if (!ref) return undefined;
  const page = new URL(ref);
  return page.origin === new URL(target).origin ? page.origin + page.pathname : undefined;
}
function httpUrl(value) {
  try { const u = new URL(value); return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password ? u.href : null; } catch { return null; }
}
function isDash(url, mime = '') { return /\.mpd(?:[?#]|$)/i.test(url) || /dash\+xml/i.test(mime); }
function isFragment(url) { return /\.(m4s|ts|aac)(?:[?#]|$)/i.test(url) || /\/init[^/]*\.mp4(?:[?#]|$)/i.test(url); }
const hlsSeen=new Map(); let hlsActive=0;
async function discoverHls(tabId,url) {
  if(tabId<0 || hlsActive>=8)return;
  let seen=hlsSeen.get(tabId);if(!seen){seen=new Set();hlsSeen.set(tabId,seen);if(hlsSeen.size>50)hlsSeen.delete(hlsSeen.keys().next().value);}
  if(seen.has(url)||seen.size>=20)return;seen.add(url);hlsActive++;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try {
    const response=await fetch(url,{signal:controller.signal,credentials:'omit'});
    if(!response.ok)throw new Error('Manifest fetch failed.');
    const reader=response.body.getReader();let size=0;const chunks=[];
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>1048576){await reader.cancel();throw new Error('Manifest too large.');}chunks.push(value);}
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    const variants=globalThis.parseHlsMaster(new TextDecoder().decode(bytes),response.url||url);
    let title='';try{title=(await api.tabs.get(tabId)).title||'';}catch{}
    if(hlsSeen.get(tabId)===seen)await remember(tabId,variants.map(item=>({...item,title})));
  } catch {} finally {clearTimeout(timer);hlsActive--;}
}
function nativeSend(payload) {
  return new Promise((resolve, reject) => {
    // Chrome callbacks retain useful runtime.lastError diagnostics.
    if (!globalThis.browser) chrome.runtime.sendNativeMessage(HOST, payload, result => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else if (!result?.ok) reject(new Error(result?.error || 'The desktop app did not accept this download.'));
      else resolve(result);
    });
    else browser.runtime.sendNativeMessage(HOST, payload).then(result => result?.ok ? resolve(result) : reject(new Error(result?.error || 'Desktop rejected download.')), reject);
  });
}
async function enqueue(item, tabId) {
  let sabr;
  if(item.sabrSelection){
    const player=youtubePlayers.get(tabId), selection=item.sabrSelection;
    const videoItag=selection.videoItag===undefined?undefined:Number(selection.videoItag), audioItag=Number(selection.audioItag);
    if(!player||!Number.isSafeInteger(audioItag)||audioItag<=0||videoItag!==undefined&&(!Number.isSafeInteger(videoItag)||videoItag<=0))throw new Error('The captured YouTube session expired. Reopen the menu.');
    const audio=player.formats.find(f=>f.itag===audioItag&&/^audio\/mp4/i.test(f.mimeType));
    const video=videoItag===undefined?undefined:player.formats.find(f=>f.itag===videoItag&&/^video\/mp4/i.test(f.mimeType));
    const serverAbrStreamingUrl=player.sabrUrl;
    if(!audio||videoItag!==undefined&&!video||!globalThis.youtubeMedia.sabrUrl(serverAbrStreamingUrl)||!player.ustreamerConfig)throw new Error('The captured YouTube SABR session is incomplete. Play the video briefly and reopen the menu.');
    // Native messaging is limited to 1 MiB. The desktop only needs the two
    // selected tracks, not every format advertised by YouTube's player.
    sabr={videoId:player.videoId,serverAbrStreamingUrl,videoPlaybackUstreamerConfig:player.ustreamerConfig,clientInfo:{clientName:player.clientName,clientVersion:player.clientVersion},formats:[video,audio].filter(Boolean),videoItag,audioItag};
  }
  const url = httpUrl(sabr?.serverAbrStreamingUrl||item.url);
  if (!url) throw new Error('Only direct HTTP and HTTPS links are supported.');
  if ([url,httpUrl(item.audioUrl),httpUrl(item.referer)].filter(Boolean).some(googlePrivate))
    throw new Error('Use the browser for Google account downloads.');
  if (item.unsupported) throw new Error(item.reason || 'Unsupported media.');
  return nativeSend({action: 'download', url, youtubeFormat:item.youtubeFormat, sabr, startNow:item.startNow===true, audioUrl:httpUrl(item.audioUrl)||undefined, outputFormat:item.outputFormat, filename: item.filename, referer: safeReferer(item.referer,url)});
}
function updateSession(key,change) {
  const next = serial.then(async () => {
    const data = await api.storage.session.get(key);
    const map = data[key] || {};
    await change(map);
    // Bound total tracked tabs as well as each tab's results.
    const keys = Object.keys(map);
    keys.slice(0, Math.max(0, keys.length - 50)).forEach(entry => delete map[entry]);
    await api.storage.session.set({[key]: map});
  });
  serial = next.catch(() => {});
  return next;
}
const updateCache=change=>updateSession(CACHE_KEY,change);
async function remember(tabId, items) {
  if (tabId < 0) return;
  await updateCache(map => {
    const prior = map[tabId] || [];
    for (const item of items.slice(0, 100)) {
      const url = httpUrl(item.url);
      if (!url || googlePrivate(url) || isFragment(url)) continue;
      const value={url, mime: String(item.mime || '').slice(0, 100), title: String(item.title || '').slice(0, 180), quality:String(item.quality||'').slice(0,40),bitrate:Number(item.bitrate)||0,format:String(item.format||'').slice(0,20),separateAudio:!!item.separateAudio,reason:String(item.reason||'').slice(0,180),unsupported: !!item.unsupported};
      if (isDash(url,item.mime)) value.format='DASH';
      value.language=String(item.language||'').slice(0,24);
      value.audioUrl=httpUrl(item.audioUrl)||undefined;
      value.codecs=String(item.codecs||'').slice(0,200);
      value.masterUrl=httpUrl(item.masterUrl)||undefined;
      const existing=prior.findIndex(v=>v.url===url && (!item.audioUrl || !v.audioUrl || v.audioUrl===item.audioUrl));
      if(existing>=0){const previous=prior[existing];if(previous.format==='HLS'&&!item.format){if(value.title)previous.title=value.title;continue;}prior[existing]={...previous,...value,audioUrl:value.audioUrl||previous.audioUrl,codecs:value.codecs||previous.codecs,masterUrl:value.masterUrl||previous.masterUrl,title:value.title||previous.title,quality:value.quality||previous.quality,bitrate:value.bitrate||previous.bitrate,format:value.format||previous.format,separateAudio:value.separateAudio||previous.separateAudio,unsupported:value.unsupported||previous.unsupported,reason:value.reason||previous.reason};continue;}
      prior.push(value);
    }
    map[tabId] = prior.slice(-100);
  });
}
const hints = new Map();
const WEB_PAGE = /^(?:text\/html|application\/xhtml\+xml|application\/json)(?:;|$)/i;
const DOWNLOAD_TYPE = /^(?:application\/(?:zip|pdf|gzip|x-7z-compressed|x-rar-compressed|x-msdownload)|(?:video|audio)\/[\w.+-]+)(?:;|$)/i;
function fileHint(details, mime) {
  if (![200,206].includes(details.statusCode) || details.incognito) return;
  const disposition = details.responseHeaders?.find(h=>h.name.toLowerCase()==='content-disposition')?.value || '';
  if (!disposition && !WEB_PAGE.test(mime) && details.method === 'GET') return;
  let name = /(?:^|;)\s*filename\s*=\s*"?([^";]+)/i.exec(disposition)?.[1];
  const encoded = /filename\*\s*=\s*UTF-8'[^']*'([^;]+)/i.exec(disposition)?.[1];
  if (encoded) try { name = decodeURIComponent(encoded); } catch {}
  hints.set(details.url,{name,mime,method:details.method,time:Date.now()});
  if (hints.size>128) hints.delete(hints.keys().next().value);
}
function candidate(item,url) {
  const cached=hints.get(url);
  const hint=cached && Date.now()-cached.time<30000 ? cached : {};
  if (hint.method && hint.method!=='GET' || WEB_PAGE.test(item.mime) || WEB_PAGE.test(hint.mime)) return;
  const filename=[item.filename,hint.name].filter(Boolean).map(s=>s.split(/[\\/]/).pop())
    .find(name=>name.length<=255 && !/[\x00-\x1f<>:"|?*]/.test(name) && AUTO_CATCH_FILE.test(name));
  if (filename || AUTO_CATCH_FILE.test(new URL(url).pathname) || DOWNLOAD_TYPE.test(item.mime || hint.mime)) return {filename};
}
function googlePrivate(url) {
  return /(^|\.)(?:(?:takeout|takeout-download\.usercontent|drive|drive\.usercontent|accounts)\.google\.com|googleusercontent\.com)$/i.test(new URL(url).hostname.replace(/\.+$/,''));
}
function privateSource(url) {
  return googlePrivate(url) || [...new URL(url).searchParams.keys()].some(key=>
    /^(?:token|access_token|auth|authkey|confirm|signature|sig|lsig|expires|policy|key-pair-id|resourcekey|x-amz-.+|x-goog-.+)$/i.test(key));
}
api.webRequest.onHeadersReceived.addListener(details => {
  const mime = details.responseHeaders?.find(h => h.name.toLowerCase() === 'content-type')?.value || '';
  if (details.incognito || googlePrivate(details.url)) return;
  fileHint(details,mime);
  const captured=globalThis.youtubeMedia?.mediaUrl(details.url);
  if(captured && details.tabId>=0 && [200,206].includes(details.statusCode) && /^(video|audio)\//i.test(mime)) {
    const urls=youtubeObserved.get(details.tabId)||[];
    if(!urls.includes(captured))urls.unshift(captured);
    youtubeObserved.set(details.tabId,urls.slice(0,100));
    if(youtubeObserved.size>50)youtubeObserved.delete(youtubeObserved.keys().next().value);
  }
  if (details.type === 'media' || /^(video|audio)\//i.test(mime) || isDash(details.url, mime)) {
    remember(details.tabId, [{url: details.url, mime}]).catch(() => {});
  }
  if(/\.m3u8(?:[?#]|$)/i.test(details.url)||/mpegurl/i.test(mime))discoverHls(details.tabId,details.url);
}, {urls: ['http://*/*', 'https://*/*']}, ['responseHeaders']);
api.tabs.onRemoved.addListener(tabId => {youtubePlayers.delete(tabId);youtubeObserved.delete(tabId);hlsSeen.delete(tabId);updateCache(map => { delete map[tabId]; }).catch(() => {});});
api.tabs.onUpdated.addListener((tabId, change) => { if (change.status === 'loading') {youtubePlayers.delete(tabId);youtubeObserved.delete(tabId);hlsSeen.delete(tabId);updateCache(map => { delete map[tabId]; }).catch(() => {});} });
api.runtime.onInstalled.addListener(async () => {
  try {
    await api.contextMenus.removeAll();
    api.contextMenus.create({id: 'udm-link', title: 'Download with UDM', contexts: ['link', 'video', 'audio']});
    api.contextMenus.create({id: 'udm-page', title: 'Find downloadable links on this page', contexts: ['page']});
  } catch (error) { await api.storage.local.set({lastError: error.message}); }
});
// A user-selected link is available once to our own queue tab. Never put
// the signed link itself in tab history, storage, badges or error messages.
const takeoutSelections=new Map();
api.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    if (info.menuItemId === 'udm-page') {
      if (api.action.openPopup) await api.action.openPopup();
      else await api.action.setBadgeText({tabId: tab.id, text: 'LINK'});
      return;
    }
    if (info.menuItemId==='udm-link' && !tab?.incognito && typeof info.linkUrl==='string' &&
        info.linkUrl.length<=8192 && /^https:\/\/takeout-download\.usercontent\.google\.com\/download\/[a-z0-9_][a-z0-9._-]{0,167}\.(zip|tgz|tar\.gz)(?:\?[^\s#\\]*)?$/i.test(info.linkUrl)) {
      const key=crypto.randomUUID();
      takeoutSelections.set(key,info.linkUrl);
      setTimeout(()=>takeoutSelections.delete(key),60000);
      await api.tabs.create({url:api.runtime.getURL('takeout.html')+'#'+key});
      return;
    }
    await enqueue({url: info.linkUrl || info.srcUrl, referer: tab?.url},tab?.id);
    await api.action.setBadgeText({tabId: tab.id, text: 'OK'});
  } catch (e) {
    await api.storage.local.set({lastError: e.message});
    if (tab?.id) await api.action.setBadgeText({tabId: tab.id, text: '!'});
  }
});
// Browser downloads of installers, archives, documents and media go to UDM instead.
// If UDM is not running, the browser keeps the download.
const AUTO_CATCH_FILE = /\.(exe|msi|zip|rar|7z|iso|dmg|pkg|apk|deb|rpm|tar|gz|bz2|xz|pdf|docx?|xlsx?|pptx?|mp4|mkv|avi|mov|webm|mp3|flac|wav|m4a|bin)$/i;
function selectable(value,preview=false) {
  const url=httpUrl(value);
  if(!url || privateSource(url)) return null;
  const u=new URL(url);
  if (AUTO_CATCH_FILE.test(u.pathname) || /\.(?:srt|vtt|m3u8|mpd|png|webp|jpe?g|gif|csv|txt)$/i.test(u.pathname)) return url;
  if (/^(?:www\.|m\.)?youtube\.com$/.test(u.hostname) && u.pathname==='/watch' && (!preview || u.searchParams.has('list'))) {
    const id=u.searchParams.get('v');
    if (/^[\w-]{11}$/.test(id||'')) return 'https://www.youtube.com/watch?v='+id;
  }
  return null;
}
const catching = new Set();
async function withDeadline(task, onLate) {
  let timer, expired = false;
  try {
    return await Promise.race([
      task.then(value => {
        if (expired) onLate?.(value);
        return value;
      }),
      new Promise((_,reject) => {
        timer = setTimeout(() => {
          expired = true;
          reject(new Error('UDM did not respond in time.'));
        }, 15000);
      })
    ]);
  } finally { clearTimeout(timer); }
}
function discardTicket(ticket) {
  if (ticket?.id) nativeSend({action:'discard',id:ticket.id}).catch(()=>{});
}
api.downloads?.onCreated?.addListener(async item => {
  const {id} = item;
  if (catching.has(id) || item.byExtensionId || item.incognito || item.paused || item.state !== 'in_progress') return;
  catching.add(id);
  let paused = false, owned = false, ticket;
  const current = async () => (await api.downloads.search({id}))[0];
  try {
    if ((await api.storage.local.get('autoCatch')).autoCatch === false) return;
    const url = httpUrl(item.finalUrl || item.url);
    if (!url || [url,httpUrl(item.url),httpUrl(item.referrer)].filter(Boolean).some(privateSource)) return;
    const file = candidate(item,url);
    if (!file) return;
    const sites = (await api.storage.local.get('browserSites')).browserSites || [];
    if ([url,httpUrl(item.url),httpUrl(item.referrer)].some(value=>value && sites.includes(new URL(value).hostname))) return;
    const before = await current();
    if (!before || before.paused || before.state !== 'in_progress') return;
    // A redirect or account referrer can become available after onCreated.
    if (httpUrl(before.finalUrl || before.url) !== url ||
        [before.url,before.finalUrl,before.referrer].map(httpUrl).filter(Boolean).some(privateSource)) return;
    await api.downloads.pause(id);
    paused = true;
    // Preparation is inert even if the reply gets lost. Only finish can start a job.
    ticket = await withDeadline(nativeSend({action:'prepare',url,filename:file.filename,referer:safeReferer(item.referrer,url)}), discardTicket);
    if (!ticket?.id) throw new Error('Missing UDM reservation.');
    const live = await current();
    if (!live?.paused || live.state !== 'in_progress' || httpUrl(live.finalUrl || live.url) !== url) return;
    await api.downloads.cancel(id);
    owned = true;
    await withDeadline(nativeSend({action:'finish',id:ticket.id}));
    await api.downloads.erase({id}).catch(()=>{});
  } catch (error) {
    const lastError = owned ? 'Check the paused download in UDM before retrying.' : 'UDM handoff unavailable. Check browser downloads.';
    await api.storage.local.set({lastError}).catch(()=>{});
  } finally {
    if (!owned) {
      discardTicket(ticket);
      if (paused) {
        const live = await current().catch(()=>null);
        if (live?.paused && live.state === 'in_progress') await api.downloads.resume(id).catch(()=>{});
      }
    }
    catching.delete(id);
  }
});
api.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== api.runtime.id) return false;
  const task = async () => {
    if (message.action==='takeoutSelection') {
      const key=message.key;
      const page=api.runtime.getURL('takeout.html');
      if (!sender.tab || sender.frameId!==0 || sender.url?.split('#')[0]!==page || !takeoutSelections.has(key))
        throw Error('No Takeout selection.');
      const link=takeoutSelections.get(key);
      takeoutSelections.delete(key);
      return {ok:true,link};
    }
    if(message.action==='playerResponse' && sender.tab) {
      const page=new URL(sender.url || sender.tab.url || 'https://invalid.local');
      if(!['www.youtube.com','youtube.com','m.youtube.com'].includes(page.hostname))throw new Error('Invalid player source.');
      const data=message.data;
      if(!data || !Array.isArray(data.formats) || data.formats.length>150)throw new Error('Invalid player data.');
      const clean=globalThis.youtubeMedia.sanitizePlayer(data);
      if(clean){
        const previous=youtubePlayers.get(sender.tab.id);
        if(previous&&previous.videoId!==clean.videoId){youtubeObserved.delete(sender.tab.id);}
        youtubePlayers.set(sender.tab.id,clean);if(youtubePlayers.size>50)youtubePlayers.delete(youtubePlayers.keys().next().value);
      }
      return {ok:true};
    }
    if (message.action === 'remember' && sender.tab) { await remember(sender.tab.id, message.items || []); return {ok: true}; }
    if (message.action === 'previewLinks' && !sender.tab) {
      const result = await api.tabs.sendMessage(message.tabId,{action:'collectLinks',preview:true},{frameId:0});
      const urls = [...new Set((result?.urls || []).map(url=>selectable(url,true)).filter(Boolean))];
      return {ok:true,urls:urls.slice(0,100)};
    }
    if (message.action === 'queueLinks' && !sender.tab) {
      const urls = [...new Set(message.urls.map(url=>selectable(url)))];
      if (!urls.length || urls.length>100 || urls.some(url=>!url)) throw new Error('Choose up to 100 direct file links.');
      return nativeSend({action:'queue',urls});
    }
    if (message.action === 'download') {
      const tabId=sender.tab?.id ?? message.tabId;
      return enqueue({...message.item, referer: sender.tab?.url || message.item?.referer},tabId);
    }
    if (message.action === 'list' && !sender.tab) {
      await serial;
      const data = await api.storage.session.get(CACHE_KEY);
      return {ok: true, items: data[CACHE_KEY]?.[message.tabId] || []};
    }
    if (message.action === 'listForFrame' && sender.tab) {
      const page=new URL(sender.tab.url||'https://invalid.local');
      if(['www.youtube.com','youtube.com','m.youtube.com'].includes(page.hostname)) {
        const id=page.searchParams.get('v')||/^\/shorts\/([\w-]{11})/.exec(page.pathname)?.[1];
        if(!/^[\w-]{11}$/.test(id||''))return {ok:true,items:[]};
        await api.tabs.sendMessage(sender.tab.id,{action:'refreshPlayer'}).catch(()=>{});
        const player=youtubePlayers.get(sender.tab.id);
        if(player?.videoId!==id)return {ok:true,items:[]};
        const items=globalThis.youtubeMedia.choices(player,youtubeObserved.get(sender.tab.id)||[]);
        return {ok:true,items};
      }
      await serial;
      const data = await api.storage.session.get(CACHE_KEY);
      return {ok:true, items:(data[CACHE_KEY]?.[sender.tab.id] || []).filter(item => item.unsupported || item.format==='DASH' || item.format==='HLS' || /^(video|audio)\//i.test(item.mime) || /\.(m3u8|mp4|webm|mov|m4v|mp3|m4a|ogg|wav)(?:[?#]|$)/i.test(item.url))};
    }
    throw new Error('Unsupported extension request.');
  };
  task().then(respond, error => respond({ok: false, error: error.message}));
  return true;
});
