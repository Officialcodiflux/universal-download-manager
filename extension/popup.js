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
  const origin=new URL(tab.url).origin;
  if (/(^|\.)(?:(?:takeout|takeout-download\.usercontent|drive|drive\.usercontent|accounts)\.google\.com|googleusercontent\.com)$/i.test(host.replace(/\.+$/,'')))
    return report('Use this browser for Google account downloads. For direct Takeout archive links, open the queue below.');
  const key='udmProject';
  const session=api.storage.session;
  const saved=session && (await session.get(key))[key];
  const project=saved || {origin,urls:[]};
  const sameSite=project.origin===origin;
  const {urls:page=[]}=await api.runtime.sendMessage({action:'previewLinks',tabId:tab.id}).catch(()=>({}));
  const save=byId('save-project'), view=byId('view-project'), clear=byId('clear-project');
  const filter=byId('filter'), limit=byId('limit'), files=byId('files');
  let showing=sameSite && !page.length && !!project.urls.length;
  let boxes=[], busy=false;
  const visible=()=>boxes.filter(box=>!box.parentElement.hidden);
  const chosen=()=>visible().filter(box=>box.checked).map(box=>box.value);
  const max=()=>limit.checkValidity() && Number.isInteger(limit.valueAsNumber)?limit.valueAsNumber:0;
  function update(){
    const count=chosen().length;
    all.checked=count>0 && count===Math.min(visible().length,max());
    all.indeterminate=count>0 && !all.checked;
    queue.disabled=busy || !count || count>max();
    queue.textContent=count>max()?'Select at most '+max()+' files':'Queue selected ('+count+')';
    save.disabled=queue.disabled || showing || !sameSite;
    view.disabled=busy || !sameSite || !project.urls.length;
    view.textContent=showing?'View page':'View project';
    clear.disabled=busy || !project.urls.length;
    byId('project-summary').textContent=sameSite?'This site · '+project.urls.length+'/100 saved for this session':'Project open on '+new URL(project.origin).hostname+'. Clear it to switch sites.';
  }
  function render(){
    filter.value='';files.replaceChildren();
    boxes=(showing?project.urls:page).map(url=>{
      const target=new URL(url),label=document.createElement('label'),box=document.createElement('input');
      box.type='checkbox';box.value=url;box.onchange=update;
      label.append(box,target.hostname+(target.pathname==='/watch'?' / '+target.searchParams.get('v'):target.pathname));
      files.append(label);return box;
    });
    byId('links').hidden=!boxes.length && !project.urls.length;
    byId('project-controls').hidden=!session;
    report(!boxes.length?settings.lastError || 'No direct files on this page.':
      showing?'Saved project. Selected files enter UDM paused.':'Select files here or save selections across pages on this site.');
    update();
  }
  save.onclick=async()=>{
    const urls=chosen();
    if (!sameSite || urls.length>max() || !urls.length || busy) return;
    if (urls.some(value=>{
      const u=new URL(value);
      return u.origin!==origin || u.search || u.hash || value.length>2048;
    })) return report('Only simple links on this site can be saved. Queue other links directly.');
    const merged=[...new Set([...project.urls,...urls])];
    if (merged.length>100) return report('Project full. Choose fewer files or clear the project.');
    busy=true;update();
    try {await session.set({[key]:{origin,urls:merged}});project.urls=merged;report('Saved. Open another page on this site to add files.');}
    catch {report('Could not save this selection.');}
    finally {busy=false;update();}
  };
  view.onclick=()=>{showing=!showing;render();};
  clear.onclick=async()=>{
    if (busy) return;
    await session.remove(key);location.reload();
  };
  filter.oninput=()=>{
    for(const box of boxes)box.parentElement.hidden=!box.parentElement.textContent.toLowerCase().includes(filter.value.toLowerCase());
    update();
  };
  limit.oninput=update;
  all.onchange=()=>{visible().forEach((box,i)=>box.checked=all.checked && i<max());update();};
  queue.onclick=async()=>{
    const urls=chosen();
    if (busy || !urls.length || urls.length>max()) return;
    busy=true;update();
    try {
      const result=await api.runtime.sendMessage({action:'queueLinks',urls});
      if (!result?.ok) throw Error();
      byId('links').hidden=true;
      report(urls.length+' added. Start the queue in UDM.');
    } catch {report('Check UDM and the browser connection, then try again.');}
    finally {busy=false;update();}
  };
  render();
}
init().catch(()=>report('Reload the page to check for file links.'));
