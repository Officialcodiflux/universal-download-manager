// This integration test is only invoked by the fresh-install fixture in a
// disposable hosted Windows VM. Never register hosts on developer desktops.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {promises as fs} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {DownloadEngine} from '../core/engine.mjs';
import {startBridge} from '../core/bridge.mjs';
import {prepareNativeHost,registerBrowser} from '../desktop/browser-registration.cjs';

export async function checkInstalledBrowser(tmp,install) {
  assert.ok(process.platform==='win32' && process.env.GITHUB_ACTIONS==='true' &&
    process.env.RUNNER_ENVIRONMENT==='github-hosted' && process.env.UDM_REQUIRE_NSIS==='1');
  const {chromium}=await import('playwright');
  const integrationRoot=join(tmp,'BrowserIntegration');
  await fs.cp(join(install,'resources','browser'),integrationRoot,{recursive:true});
  await prepareNativeHost(integrationRoot,join(install,'UDM.exe'));
  const ext=join(integrationRoot,'extension');
  const context=await chromium.launchPersistentContext(join(tmp,'test-profile'),{
    channel:'chromium',headless:true,args:['--disable-extensions-except='+ext,'--load-extension='+ext]
  });
  const run=promisify(execFile),keys=[];
  let engine,bridge,server;
  try {
    const worker=context.serviceWorkers()[0] || await context.waitForEvent('serviceworker',{timeout:20000});
    const extensionId=new URL(worker.url()).hostname;
    assert.match(extensionId,/^[a-p]{32}$/);
    assert.equal(await worker.evaluate(()=>chrome.permissions.contains({permissions:['downloads','nativeMessaging','storage']})),true);
    const dataDirectory=join(homedir(),'.udm');
    await fs.mkdir(dataDirectory); // refuse to touch any preexisting user state
    for (const [browser,vendor] of [['Chrome','Google'],['Edge','Microsoft']]) {
      const key=['HKCU','Software',vendor,browser,'NativeMessagingHosts','com.codiflux.udm'].join('\\');
      await assert.rejects(run('reg.exe',['QUERY',key]),err=>err.code===1);
      const info=await registerBrowser({browser,extensionId},{dataDirectory,integrationRoot});
      keys.push(key);
      assert.ok((await run('reg.exe',['QUERY',key,'/ve'])).stdout.includes(info.manifestPath));
      const manifest=JSON.parse(await fs.readFile(info.manifestPath,'utf8'));
      assert.deepEqual(manifest.allowed_origins,['chrome-extension://'+extensionId+'/']);
    }
    engine=await new DownloadEngine({dataDirectory,downloadDirectory:tmp}).init();
    bridge=await startBridge(engine,{dataDirectory,port:0});
    const version=await worker.evaluate(()=>chrome.runtime.getManifest().version);
    const zip=await fs.readFile(join('release-extension','UDM-Extension-'+version+'.zip'));
    server=createServer((req,res)=>{
      if (req.url==='/sample.zip'){
        res.writeHead(200,{'Content-Type':'application/zip','Content-Length':zip.length});
        return res.end(zip);
      }
      res.writeHead(200,{'Content-Type':'text/html'});
      res.end('<a href="/sample.zip">Archive</a><a href="https://takeout-download.usercontent.google.com/download/part-01.zip?j=fixture">Private</a>');
    });
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const url='http://127.0.0.1:'+server.address().port+'/';
    const page=await context.newPage();
    await page.goto(url);
    let links;
    for(let n=0;n<30 && !links;n++){
      await wait(100);
      links=await worker.evaluate(async address=>{
        const tab=(await chrome.tabs.query({active:true,lastFocusedWindow:true})).find(t=>t.url===address);
        if(!tab)return null;
        const data=await chrome.tabs.sendMessage(tab.id,{action:'collectLinks',preview:true},{frameId:0}).catch(()=>null);
        return data?.urls.map(u=>selectable(u,true)).filter(Boolean) || null;
      },url);
    }
    assert.deepEqual(links,[url+'sample.zip']);
    const result=await worker.evaluate(urls=>nativeSend({action:'queue',urls}),links);
    assert.ok(result.ok);
    assert.equal(engine.downloads.length,1);
    assert.equal(engine.downloads[0].url,links[0]);
    assert.equal(engine.downloads[0].status,'paused');
    const prepare=()=>worker.evaluate(url=>nativeSend({action:'prepare',url}),links[0]);
    await assert.rejects(prepare(),/browser/i);
    await engine.action(engine.downloads[0].id,'cancel');
    const ticket=await prepare();
    const job=await worker.evaluate(id=>nativeSend({action:'finish',id}),ticket.id);
    const file=engine.downloads.find(d=>d.id===job.id);
    assert.ok(file?.needsReview);
    await engine.reviewDownload({id:job.id});
    for(let n=0;n<150 && !['error','complete'].includes(file.status);n++) await wait(100);
    assert.equal(file.status,'complete',file.error);
    assert.deepEqual(await fs.readFile(file.path),zip);
    console.log('Installed native host and browser handoff downloaded a byte-identical ZIP.');
    const queue=await context.newPage();
    await queue.goto('chrome-extension://'+extensionId+'/takeout.html');
    const input=queue.locator('#links');
    await input.fill(links[0]);
    assert.ok(await queue.locator('#start').isDisabled());
    await input.fill('https://takeout-download.usercontent.google.com/download/part-001.zip?j=fixture');
    assert.ok(await queue.locator('#start').isEnabled());
    // Only the Google network response is simulated. The installed
    // extension, native launcher, desktop bridge, disk and ZIP are real.
    await queue.evaluate(base64=>{
      const data=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
      globalThis.fetch=async (address,options)=>{
        if (!address.endsWith('part-001.zip?j=fixture') || options.credentials!=='include' || options.redirect!=='error')
          throw Error('Unexpected request.');
        return new Response(data,{headers:{'content-type':'application/zip','content-length':String(data.length)}});
      };
    },zip.toString('base64'));
    await queue.locator('#start').click();
    await queue.waitForFunction(()=>document.querySelector('#status').textContent.includes('1 of 1 downloaded.'),null,{timeout:30000});
    const archive=engine.downloads.at(-1);
    assert.equal(archive.takeout,true);
    assert.equal(archive.status,'complete');
    assert.deepEqual(await fs.readFile(archive.path),zip);
    assert.doesNotMatch(await fs.readFile(engine.statePath,'utf8'),/j=fixture/);
    console.log('Takeout queue passed a test ZIP through the installed native host into UDM with matching bytes.');
    console.log('Fresh Chromium profile, Chrome and Edge host registration, filtered links and installed native messaging passed.');
  } finally {
    await context.close();
    server?.closeAllConnections();server?.close();
    await bridge?.close();await engine?.close();
    for(const key of keys) await run('reg.exe',['DELETE',key,'/f']);
  }
}
