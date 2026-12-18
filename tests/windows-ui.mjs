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
    assert.deepEqual(errors,[]);
    console.log(channel, browser.version(), 'dark mode, Takeout action and tab navigation passed');
  } finally { await browser.close(); }
}
