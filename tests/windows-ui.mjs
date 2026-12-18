// Use disposable browser profiles and a synthetic IPC API. No personal data,
// sign-in, network resources or real download links are used in this check.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {takeoutMessage} from '../core/takeout.mjs';

for (const channel of ['chrome','msedge']) {
  const browser=await chromium.launch({channel,headless:true});
  try {
    const page=await browser.newPage({viewport:{width:553,height:300}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(10000);
    await page.addInitScript(message=>{
      localStorage.setItem('udmTheme','dark');
      window.downloader={
        snapshot:async()=>({downloads:[{id:'fixture',status:'error',filename:'sample.zip',
          error:message,browserOnly:'takeout',url:'',downloaded:0,needsAddress:true}],settings:{}}),
        action:async data=>{window.lastAction=data;}, resizeProgress:async()=>{}
      };
      if (!location.search) window.downloader.snapshot=async()=>({settings:{}, downloads:Array.from({length:24},(_,i)=>({
        id:String(i),filename:'takeout-20260101T120000Z-2-'+String(i+1).padStart(3,'0')+'.zip',
        status:i===2?'complete':i===3?'error':i===4?'downloading':'cancelled',
        downloaded:0,total:null,url:'',browserOnly:i===0?'takeout':undefined,needsAddress:i<2
      }))});
    },takeoutMessage);
    await page.goto(new URL('../renderer/index.html?progress=fixture',import.meta.url).href);
    await page.locator('#toggle-details').click();
    assert.equal(await page.locator('#detail-resume').innerText(),'Open Takeout');
    assert.equal(await page.locator('#details-content').innerText().then(text=>text.includes('Checking')),false);
    assert.equal(await page.locator('#detail-error').isVisible(),true);
    assert.ok(await page.locator('#detail-error').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
    await page.locator('#detail-resume').click();
    await page.waitForFunction(()=>window.lastAction?.action==='takeout');
    for (const name of ['status','speed','completion']) {
      await page.locator('#tab-'+name).click();
      const panel=page.locator('#'+name+'-panel');
      assert.ok(await panel.isVisible());
      assert.equal(await panel.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(18, 32, 54)');
    }
    await page.setViewportSize({width:1104,height:614});
    await page.goto(new URL('../renderer/index.html',import.meta.url).href);
    await page.waitForSelector('.download-row');
    for (const [width,height] of [[1104,614],[1104,664],[760,416],[980,560],[1366,700]]) {
      await page.setViewportSize({width,height});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      const result=await page.evaluate(()=>{
        const el=document.querySelector('#table-scroll');
        const rows=[...el.querySelectorAll('tbody tr')];
        const bottom=el.getBoundingClientRect().bottom;
        return {
          overflow:el.scrollWidth-el.clientWidth,
          fit:rows.some(row=>Math.abs(row.getBoundingClientRect().bottom-bottom)<1),
          tabs:[...document.querySelectorAll('.view-tab')].every(tab=>tab.scrollWidth<=tab.clientWidth+1),
          suffix:rows[0].querySelector('.file-tail').innerText,
          size:rows[0].cells[2].innerText
        };
      });
      assert.deepEqual(result,{overflow:0,fit:true,tabs:true,suffix:'-2-001.zip',size:'Unknown'});
    }
    await page.locator('[data-id="0"]').click();
    await page.locator('#resume-selected').click();
    await page.waitForFunction(()=>window.lastAction?.action==='takeout');
    await page.locator('[data-id="1"]').click();
    await page.locator('#resume-selected').click();
    assert.ok(await page.locator('#fresh-url').isVisible());
    console.log(channel,'dashboard layout, full rows, Takeout and expired-link actions passed');
    assert.deepEqual(errors,[]);
    console.log(channel, browser.version(), 'dark mode, Takeout action and tab navigation passed');
  } finally { await browser.close(); }
}
