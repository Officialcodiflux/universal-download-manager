const api = globalThis.browser || chrome;
const byId = id => document.getElementById(id);
const auto = byId('auto'), site = byId('site'), all = byId('all'), queue = byId('queue');
const report = message => { byId('status').textContent = message; };
async function init() {
  const settings = await api.storage.local.get(['autoCatch','browserSites','lastError']);
  auto.checked = settings.autoCatch !== false;
  auto.disabled = false;
  auto.onchange = () => api.storage.local.set({autoCatch:auto.checked});
  const [tab] = await api.tabs.query({active:true,currentWindow:true});
  if (!tab?.url || !/^https?:/i.test(tab.url) || tab.incognito) return report('Open a regular web page to select files.');
  const host = new URL(tab.url).hostname;
  byId('host').textContent = host;
  site.checked = (settings.browserSites || []).includes(host);
  site.disabled = false;
  site.onchange = async () => {
    const hosts = new Set((await api.storage.local.get('browserSites')).browserSites || []);
    if (site.checked) hosts.add(host); else hosts.delete(host);
    await api.storage.local.set({browserSites:[...hosts]});
  };
  const {urls} = await api.runtime.sendMessage({action:'previewLinks',tabId:tab.id});
  if (!urls?.length) return report(settings.lastError || 'No direct files found on this page.');
  const boxes = [];
  const update = () => {
    const visible = boxes.filter(box=>!box.parentElement.hidden);
    const count = visible.filter(box=>box.checked).length;
    all.checked = count>0 && count === visible.length;
    all.indeterminate = count > 0 && !all.checked;
    queue.disabled = !count;
    queue.textContent = 'Queue selected (' + count + ')';
  };
  for (const url of urls) {
    const target = new URL(url);
    const label = document.createElement('label'), box = document.createElement('input');
    box.type = 'checkbox';
    box.onchange = update;
    boxes.push(box);
    label.append(box, target.hostname + ' / ' + (target.pathname==='/watch' ? target.searchParams.get('v') : target.pathname.split('/').pop()));
    byId('files').append(label);
  }
  byId('filter').oninput=event=>{
    for (const box of boxes) box.parentElement.hidden=!box.parentElement.textContent.toLowerCase().includes(event.target.value.toLowerCase());
    update();
  };
  all.onchange = () => { for (const box of boxes) if(!box.parentElement.hidden) box.checked = all.checked; update(); };
  queue.onclick = async () => {
    const chosen = urls.filter((_,i)=>boxes[i].checked && !boxes[i].parentElement.hidden);
    queue.disabled = true;
    try {
      const result = await api.runtime.sendMessage({action:'queueLinks',urls:chosen});
      if (!result?.ok) throw Error();
      byId('links').hidden = true;
      report(chosen.length + ' added. Start the queue in UDM.');
    } catch { report('Check UDM and the browser connection, then try again.'); update(); }
  };
  byId('links').hidden = false;
  report(urls.some(url=>url.includes('youtube.com/watch?'))?'Loaded playlist entries only. Requires the optional yt-dlp tool.':'Up to 100 direct links. Files are added paused.');
}
init().catch(()=>report('Reload the page to check for file links.'));
