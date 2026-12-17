const test = require('node:test');
const assert = require('node:assert/strict');
const {platformSupport} = require('../desktop/platform.cjs');
test('development hosts cannot accidentally run Windows-only setup or x64 updates',()=>{
  for (const os of ['linux','darwin']) {
    const support=platformSupport(os,'x64');
    for(const key of ['nativeBrowser','loginItem','windowsShell','releaseUpdates','trayClose'])assert.equal(support[key],false);
  }
  assert.equal(platformSupport('win32','arm64').releaseUpdates,false);
  assert.equal(platformSupport('win32','x64').releaseUpdates,true);
});
